// 剪贴板工具箱 · 开发者瑞士军刀主交互逻辑
const MAX_HISTORY = 40;
const EDIT_SNAPSHOT_DEBOUNCE_MS = 450;

const state = {
  activeCat: 'json',
  searchOpen: false,
  searchQuery: '',
  autoCopy: true,
  autoCopyUserOverridden: false,
  autoReadOnFocus: true,
  liveClipboardSync: true,
  jsonIndent: '2',
  timezoneMode: 'beijing',
  mode: 'desktop',
  undoStack: [],
  redoStack: [],
  lastCommittedText: '',
  lastClipboardText: null,
  pendingClipboardText: null,
  lastInspection: null,
  initialized: false,
  runningTool: false,
  lastFocusReadAt: 0,
  toastTimer: null,
  editSnapshotTimer: null,
};

const els = {
  editor: document.getElementById('editor'),
  statsText: document.getElementById('statsText'),
  hintTag: document.getElementById('hintTag'),
  colorSwatch: document.getElementById('colorSwatch'),
  smartActions: document.getElementById('smartActions'),
  catTabs: document.getElementById('catTabs'),
  toolGrid: document.getElementById('toolGrid'),
  readBtn: document.getElementById('readBtn'),
  historyBtn: document.getElementById('historyBtn'),
  clearBtn: document.getElementById('clearBtn'),
  searchToggleBtn: document.getElementById('searchToggleBtn'),
  searchWrap: document.getElementById('searchWrap'),
  toolSearchInput: document.getElementById('toolSearchInput'),
  searchClearBtn: document.getElementById('searchClearBtn'),
  autoCopyBtn: document.getElementById('autoCopyToggle'),
  clipNotice: document.getElementById('clipNotice'),
  clipNoticeText: document.getElementById('clipNoticeText'),
  clipNoticeLoadBtn: document.getElementById('clipNoticeLoadBtn'),
  clipNoticeDismissBtn: document.getElementById('clipNoticeDismissBtn'),
  undoBtn: document.getElementById('undoBtn'),
  redoBtn: document.getElementById('redoBtn'),
  pinHistoryBtn: document.getElementById('pinHistoryBtn'),
  copyBtn: document.getElementById('copyBtn'),
  toast: document.getElementById('toast'),
};

function getTransformOptions() {
  return {
    jsonIndent: state.jsonIndent,
    timezoneMode: state.timezoneMode,
  };
}

const TOAST_ICONS = {
  success: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/></svg>',
  error: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>',
  info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
};

function hideToast() {
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = null;
  els.toast.classList.remove('show');
}

// 结构化提示：标题 + 可选详情（最多 3 行），类型 success / error / info；兼容旧的 (message, isError) 调用
function showToast(message, kind = 'success', detail = '') {
  const type = kind === true ? 'error' : typeof kind === 'string' && TOAST_ICONS[kind] ? kind : 'success';
  if (state.toastTimer) clearTimeout(state.toastTimer);

  els.toast.className = `toast toast-${type}`;
  els.toast.replaceChildren();

  const icon = document.createElement('span');
  icon.className = 'toast-icon';
  icon.innerHTML = TOAST_ICONS[type];

  const body = document.createElement('div');
  body.className = 'toast-body';
  const title = document.createElement('div');
  title.className = 'toast-title';
  title.textContent = message;
  body.appendChild(title);
  if (detail) {
    const detailEl = document.createElement('div');
    detailEl.className = 'toast-detail';
    detailEl.textContent = detail;
    body.appendChild(detailEl);
  }

  els.toast.append(icon, body);
  // 下一帧再加 show，保证连续提示时过渡动画能重新播放
  requestAnimationFrame(() => els.toast.classList.add('show'));

  const duration = type === 'error' ? 3600 : detail ? 2400 : 1600;
  state.toastTimer = setTimeout(hideToast, duration);
}

// 短暂闪烁反馈：成功光晕 / 失败抖动标红
function flashElement(el, ok) {
  if (!el || !el.isConnected) return;
  el.classList.remove('flash-ok', 'flash-err');
  // 强制重排以重启同名动画
  void el.offsetWidth;
  const cls = ok ? 'flash-ok' : 'flash-err';
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), ok ? 600 : 900);
}

function persistPrefs(patch) {
  void callHost('storage.set', { data: patch }).catch(() => {});
}

function syncAutoCopyButton() {
  els.autoCopyBtn.classList.toggle('active', state.autoCopy);
  els.autoCopyBtn.setAttribute('aria-pressed', String(state.autoCopy));
}

function updateUndoRedoButtons() {
  els.undoBtn.disabled = state.undoStack.length === 0;
  els.redoBtn.disabled = state.redoStack.length === 0;
}

function pushUndoSnapshot(prevText) {
  if (state.undoStack.length > 0 && state.undoStack[state.undoStack.length - 1] === prevText) {
    return;
  }
  state.undoStack.push(prevText);
  if (state.undoStack.length > MAX_HISTORY) {
    state.undoStack.shift();
  }
  state.redoStack = [];
  updateUndoRedoButtons();
}

function flushPendingEditSnapshot() {
  if (state.editSnapshotTimer) {
    clearTimeout(state.editSnapshotTimer);
    state.editSnapshotTimer = null;
  }
  const current = els.editor.value;
  if (current !== state.lastCommittedText) {
    pushUndoSnapshot(state.lastCommittedText);
    state.lastCommittedText = current;
  }
}

function setTextWithHistory(nextText, recordHistory = true) {
  if (state.editSnapshotTimer) {
    clearTimeout(state.editSnapshotTimer);
    state.editSnapshotTimer = null;
  }
  const current = els.editor.value;
  if (recordHistory && current !== nextText) {
    if (current !== state.lastCommittedText) {
      pushUndoSnapshot(state.lastCommittedText);
    }
    pushUndoSnapshot(current);
  }
  els.editor.value = nextText;
  state.lastCommittedText = nextText;
  updateInspector();
}

function performUndo() {
  flushPendingEditSnapshot();
  if (state.undoStack.length === 0) return;
  const current = els.editor.value;
  const prev = state.undoStack.pop();
  state.redoStack.push(current);
  els.editor.value = prev;
  state.lastCommittedText = prev;
  updateInspector();
  updateUndoRedoButtons();
  showToast('已撤销上一步');
}

function performRedo() {
  if (state.redoStack.length === 0) return;
  const current = els.editor.value;
  const next = state.redoStack.pop();
  state.undoStack.push(current);
  els.editor.value = next;
  state.lastCommittedText = next;
  updateInspector();
  updateUndoRedoButtons();
  showToast('已重做');
}

function hideClipNotice() {
  state.pendingClipboardText = null;
  els.clipNotice.classList.add('hidden');
}

function showClipNotice(newText) {
  state.pendingClipboardText = newText;
  const snippet = newText.replace(/\s+/g, ' ').trim().slice(0, 24);
  els.clipNoticeText.textContent = snippet ? `新剪贴板：${snippet}${newText.length > 24 ? '…' : ''}` : '检测到新的剪贴板内容';
  els.clipNotice.classList.remove('hidden');
}

function updateInspector() {
  const val = els.editor.value || '';
  const info = inspectText(val);
  state.lastInspection = info;

  els.statsText.textContent = `${info.charCount} 字 · ${info.lineCount} 行`;
  els.statsText.title = `${info.charCount} 字符 · ${info.lineCount} 行 · ${info.byteCount} 字节 (UTF-8)`;
  els.hintTag.textContent = info.label;

  if (info.colorPreview) {
    els.colorSwatch.style.backgroundColor = info.colorPreview;
    els.colorSwatch.classList.remove('hidden');
  } else {
    els.colorSwatch.classList.add('hidden');
  }

  els.smartActions.innerHTML = '';
  for (const item of info.suggestions) {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'smart-pill';
    pill.textContent = item.label;
    pill.title = `一键执行：${item.label}`;
    pill.addEventListener('click', () => {
      void executeToolById(item.toolId, pill);
    });
    els.smartActions.appendChild(pill);
  }
}

// =========================
// 剪贴板读写与最近历史
// =========================
async function fetchRecentTextClips(syncFirst = false) {
  const list = await callHost('clipboard.read', {
    sync: syncFirst,
    kindFilter: 'all',
    keyword: '',
  });
  if (!Array.isArray(list)) return [];
  return list.filter(
    (entry) =>
      entry &&
      entry.kind !== 'image' &&
      typeof entry.content === 'string' &&
      entry.content.length > 0,
  );
}

async function readClipboard({ silentIfUnchanged = false, protectUnsaved = false, syncFirst = true } = {}) {
  try {
    const textEntries = await fetchRecentTextClips(syncFirst);
    const first = textEntries.length > 0 ? textEntries[0] : null;
    const content = first ? first.content : '';

    if (!content) {
      if (!silentIfUnchanged) {
        showToast('剪贴板暂无文本', 'info', '最近的剪贴板记录中没有可用文本');
      }
      return;
    }

    if (silentIfUnchanged && content === state.lastClipboardText) {
      return;
    }

    const current = els.editor.value;
    const editorHasManualDraft =
      protectUnsaved &&
      current.length > 0 &&
      current !== state.lastClipboardText;

    if (editorHasManualDraft) {
      if (content !== state.pendingClipboardText) {
        showClipNotice(content);
      }
      return;
    }

    state.lastClipboardText = content;
    hideClipNotice();
    setTextWithHistory(content, current.length > 0);
    if (!silentIfUnchanged) {
      showToast('已读取最新剪贴板');
    }
  } catch (err) {
    if (!silentIfUnchanged) {
      showToast('读取剪贴板失败', 'error', err?.message || '未知错误');
    }
  }
}

async function writeClipboard(text, successMsg) {
  if (typeof text !== 'string' || text.length === 0) {
    showToast('当前内容为空', 'info', '没有可以复制的文本');
    return false;
  }
  try {
    await callHost('clipboard.write', { text });
    state.lastClipboardText = text;
    hideClipNotice();
    showToast(successMsg || '已写回剪贴板');
    return true;
  } catch (err) {
    showToast('写入剪贴板失败', 'error', err?.message || '未知错误');
    return false;
  }
}

async function pinCurrentToHistory() {
  const text = els.editor.value;
  if (!text || !text.trim()) {
    showToast('当前内容为空', 'info', '没有可以存为星标的文本');
    return;
  }
  try {
    const isLink = /^https?:\/\/\S+$/i.test(text.trim());
    await callHost('clipboard.write', {
      action: 'insert',
      kind: isLink ? 'link' : 'text',
      content: text,
      pinned: true,
      fromClipboard: false,
    });
    showToast('已存入剪贴板历史', 'success', '已星标置顶，可在剪贴板历史卡片中找到');
  } catch (err) {
    showToast('存星标失败', 'error', err?.message || '未知错误');
  }
}

async function openRecentHistoryMenu(anchorEl) {
  try {
    const entries = await fetchRecentTextClips(true);
    const topItems = entries.slice(0, 6);
    if (topItems.length === 0) {
      showToast('暂无文本历史', 'info', '复制一些文本后再来看看');
      return;
    }
    const rect = anchorEl.getBoundingClientRect();
    const actions = topItems.map((entry, idx) => {
      const compact = entry.content.replace(/\s+/g, ' ').trim();
      const preview = compact.length > 36 ? `${compact.slice(0, 36)}…` : compact;
      return {
        id: `pick:${idx}`,
        label: `${entry.pinned ? '★ ' : ''}${preview || '(空白)'}`,
        icon: entry.kind === 'link' ? 'link' : 'copy',
        primary: idx === 0,
      };
    });
    const res = await callHost('ui.contextMenu', {
      title: '最近剪贴板历史',
      subtitle: '选择一条文本载入工具箱',
      badge: `${topItems.length} 条`,
      iconKind: 'clipboard',
      x: Math.round(rect.left),
      y: Math.round(rect.bottom + 4),
      actions,
    });
    if (!res || typeof res.actionId !== 'string' || !res.actionId.startsWith('pick:')) {
      return;
    }
    const idx = Number(res.actionId.slice(5));
    const chosen = topItems[idx];
    if (chosen) {
      state.lastClipboardText = chosen.content;
      hideClipNotice();
      setTextWithHistory(chosen.content, els.editor.value.length > 0);
      showToast('已载入所选历史记录');
    }
  } catch (err) {
    showToast('打开历史菜单失败', 'error', err?.message || '未知错误');
  }
}

async function openEditorContextMenu(event) {
  event.preventDefault();
  const hasText = Boolean(els.editor.value);
  const info = state.lastInspection || inspectText(els.editor.value);
  const actions = [];

  if (info.suggestions.length > 0) {
    const first = info.suggestions[0];
    actions.push({
      id: `tool:${first.toolId}`,
      label: `智能执行：${first.label}`,
      icon: 'check-square',
      primary: true,
    });
  }
  actions.push({ id: 'read', label: '读取最新剪贴板', icon: 'refresh' });
  if (hasText) {
    actions.push({ id: 'copy', label: '复制当前文本回剪贴板', icon: 'copy' });
    actions.push({ id: 'pin', label: '存为剪贴板星标历史', icon: 'star' });
    actions.push({ id: 'clear', label: '清空编辑区', icon: 'trash', danger: true });
  }

  try {
    const res = await callHost('ui.contextMenu', {
      title: '开发者瑞士军刀',
      subtitle: info.label !== '就绪' ? `当前识别：${info.label}` : '编辑区快捷操作',
      badge: hasText ? `${info.charCount}字` : undefined,
      iconKind: 'clipboard',
      x: Math.round(event.clientX),
      y: Math.round(event.clientY),
      actions,
    });
    if (!res || !res.actionId) return;
    if (res.actionId.startsWith('tool:')) {
      void executeToolById(res.actionId.slice(5));
    } else if (res.actionId === 'read') {
      void readClipboard({ silentIfUnchanged: false, protectUnsaved: false, syncFirst: true });
    } else if (res.actionId === 'copy') {
      void writeClipboard(els.editor.value, '已复制到剪贴板');
    } else if (res.actionId === 'pin') {
      void pinCurrentToHistory();
    } else if (res.actionId === 'clear') {
      setTextWithHistory('', true);
      showToast('已清空');
    }
  } catch {
    // 宿主菜单不可用时静默忽略
  }
}

// =========================
// 工具执行与渲染
// =========================
async function executeToolById(toolId, triggerEl) {
  if (state.runningTool) return;
  const tool = findToolById(toolId);
  if (!tool) {
    showToast('未知工具', 'error', toolId);
    return;
  }
  const input = els.editor.value;
  if (!tool.allowEmpty && !input.trim()) {
    flashElement(triggerEl, false);
    showToast('编辑区为空', 'info', '请先「读取」剪贴板，或直接粘贴/输入文本');
    return;
  }

  state.runningTool = true;
  if (triggerEl) triggerEl.disabled = true;
  try {
    const { result, label } = await runToolById(toolId, input, getTransformOptions());
    setTextWithHistory(result, true);
    flashElement(triggerEl, true);
    if (state.autoCopy) {
      await writeClipboard(result, `${label} · 已复制`);
    } else {
      showToast(label);
    }
  } catch (err) {
    flashElement(triggerEl, false);
    showToast(`${tool.title}失败`, 'error', err?.message || '输入格式无效');
  } finally {
    state.runningTool = false;
    if (triggerEl) triggerEl.disabled = false;
  }
}

function renderTabs() {
  els.catTabs.innerHTML = '';
  for (const cat of TOOL_CATEGORIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cat-tab${cat.id === state.activeCat ? ' active' : ''}`;
    btn.setAttribute('data-cat', cat.id);
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(cat.id === state.activeCat));
    btn.textContent = cat.label;
    els.catTabs.appendChild(btn);
  }
}

function renderTools() {
  const query = state.searchQuery.trim().toLowerCase();
  const isSearching = state.searchOpen && query.length > 0;
  els.catTabs.classList.toggle('hidden', isSearching);

  let tools;
  if (isSearching) {
    tools = getAllTools().filter((t) => {
      const hay = `${t.title} ${t.desc} ${t.keywords || ''} ${t.categoryLabel || ''}`.toLowerCase();
      return hay.includes(query);
    });
  } else {
    tools = TOOL_CATALOG[state.activeCat] || [];
  }

  els.toolGrid.innerHTML = '';
  if (tools.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'tool-empty';
    empty.textContent = '未找到匹配工具，换个关键词试试';
    els.toolGrid.appendChild(empty);
    return;
  }

  for (const tool of tools) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tool-btn${!isSearching && tool.span2 ? ' span-2' : ''}`;
    btn.title = `${tool.title} — ${tool.desc}`;

    const head = document.createElement('div');
    head.className = 'tool-head';

    const titleEl = document.createElement('span');
    titleEl.className = 'tool-title';
    titleEl.textContent = tool.title;
    head.appendChild(titleEl);

    if (isSearching && tool.categoryLabel) {
      const badge = document.createElement('span');
      badge.className = 'tool-cat-badge';
      badge.textContent = tool.categoryLabel;
      head.appendChild(badge);
    }

    const descEl = document.createElement('span');
    descEl.className = 'tool-desc';
    descEl.textContent = tool.desc;

    btn.appendChild(head);
    btn.appendChild(descEl);
    btn.addEventListener('click', () => {
      void executeToolById(tool.id, btn);
    });
    els.toolGrid.appendChild(btn);
  }
}

function setSearchOpen(open) {
  state.searchOpen = Boolean(open);
  els.searchWrap.classList.toggle('hidden', !state.searchOpen);
  els.searchToggleBtn.classList.toggle('active', state.searchOpen);
  els.searchToggleBtn.setAttribute('aria-pressed', String(state.searchOpen));
  if (state.searchOpen) {
    els.toolSearchInput.focus();
    els.toolSearchInput.select();
  } else {
    state.searchQuery = '';
    els.toolSearchInput.value = '';
    els.searchClearBtn.classList.add('hidden');
  }
  renderTools();
}

// =========================
// 事件绑定与快捷键
// =========================
els.catTabs.addEventListener('click', (ev) => {
  const tab = ev.target.closest('[data-cat]');
  if (!tab) return;
  const cat = tab.getAttribute('data-cat');
  if (!cat || cat === state.activeCat) return;
  state.activeCat = cat;
  persistPrefs({ _toolkitActiveCat: cat });
  renderTabs();
  renderTools();
});

els.editor.addEventListener('input', () => {
  updateInspector();
  clearTimeout(state.editSnapshotTimer);
  state.editSnapshotTimer = setTimeout(() => {
    flushPendingEditSnapshot();
  }, EDIT_SNAPSHOT_DEBOUNCE_MS);
});

els.editor.addEventListener('contextmenu', (event) => {
  void openEditorContextMenu(event);
});

els.readBtn.addEventListener('click', () => {
  void readClipboard({ silentIfUnchanged: false, protectUnsaved: false, syncFirst: true });
});

els.historyBtn.addEventListener('click', () => {
  void openRecentHistoryMenu(els.historyBtn);
});

els.clearBtn.addEventListener('click', () => {
  if (!els.editor.value) return;
  setTextWithHistory('', true);
  showToast('已清空');
});

els.searchToggleBtn.addEventListener('click', () => {
  setSearchOpen(!state.searchOpen);
});

els.toolSearchInput.addEventListener('input', (event) => {
  state.searchQuery = event.target.value;
  els.searchClearBtn.classList.toggle('hidden', !state.searchQuery);
  renderTools();
});

els.searchClearBtn.addEventListener('click', () => {
  state.searchQuery = '';
  els.toolSearchInput.value = '';
  els.searchClearBtn.classList.add('hidden');
  els.toolSearchInput.focus();
  renderTools();
});

els.autoCopyBtn.addEventListener('click', () => {
  state.autoCopy = !state.autoCopy;
  state.autoCopyUserOverridden = true;
  syncAutoCopyButton();
  persistPrefs({ _toolkitAutoCopy: state.autoCopy });
  showToast(state.autoCopy ? '已开启：转换后自动复制' : '已关闭自动复制');
});

els.clipNoticeLoadBtn.addEventListener('click', () => {
  if (typeof state.pendingClipboardText !== 'string') {
    hideClipNotice();
    return;
  }
  const next = state.pendingClipboardText;
  state.lastClipboardText = next;
  hideClipNotice();
  setTextWithHistory(next, els.editor.value.length > 0);
  showToast('已载入最新剪贴板');
});

els.clipNoticeDismissBtn.addEventListener('click', () => {
  if (typeof state.pendingClipboardText === 'string') {
    state.lastClipboardText = state.pendingClipboardText;
  }
  hideClipNotice();
});

els.undoBtn.addEventListener('click', performUndo);
els.toast.addEventListener('click', hideToast);
els.redoBtn.addEventListener('click', performRedo);
els.pinHistoryBtn.addEventListener('click', () => {
  void pinCurrentToHistory();
});
els.copyBtn.addEventListener('click', () => {
  void writeClipboard(els.editor.value, '已复制到剪贴板');
});

window.addEventListener('keydown', (event) => {
  const mod = event.ctrlKey || event.metaKey;
  if (mod && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    setSearchOpen(!state.searchOpen);
    return;
  }
  if (mod && event.shiftKey && event.key.toLowerCase() === 'c') {
    event.preventDefault();
    void writeClipboard(els.editor.value, '已复制到剪贴板');
    return;
  }
  if (mod && event.shiftKey && event.key.toLowerCase() === 'r') {
    event.preventDefault();
    void readClipboard({ silentIfUnchanged: false, protectUnsaved: false, syncFirst: true });
    return;
  }
  // 焦点不在输入框/文本域时，支持 Ctrl+Z / Ctrl+Y 操控转换历史栈
  if (document.activeElement !== els.editor && document.activeElement !== els.toolSearchInput) {
    if (mod && !event.shiftKey && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      performUndo();
      return;
    }
    if (mod && (event.key.toLowerCase() === 'y' || (event.shiftKey && event.key.toLowerCase() === 'z'))) {
      event.preventDefault();
      performRedo();
      return;
    }
  }
  if (event.key === 'Escape' && state.searchOpen) {
    event.preventDefault();
    setSearchOpen(false);
  }
});

// =========================
// 宿主上下文、实时事件与消息总线响应
// =========================
function maybeAutoReadOnWake(syncFirst) {
  if (!state.autoReadOnFocus || document.hidden) return;
  const now = Date.now();
  if (now - state.lastFocusReadAt < 500) return;
  state.lastFocusReadAt = now;
  void readClipboard({ silentIfUnchanged: true, protectUnsaved: true, syncFirst });
}

onHostContext((ctx) => {
  if (ctx.mode === 'desktop' || ctx.mode === 'drawer') {
    state.mode = ctx.mode;
    document.body.dataset.mode = ctx.mode;
  }
  const cfg = ctx.config || {};
  if (typeof cfg.autoReadOnFocus === 'boolean') {
    state.autoReadOnFocus = cfg.autoReadOnFocus;
  }
  if (typeof cfg.liveClipboardSync === 'boolean') {
    state.liveClipboardSync = cfg.liveClipboardSync;
  }
  if (typeof cfg.jsonIndent === 'string' && ['2', '4', 'tab'].includes(cfg.jsonIndent)) {
    state.jsonIndent = cfg.jsonIndent;
  }
  if (typeof cfg.timezoneMode === 'string' && ['beijing', 'local', 'utc'].includes(cfg.timezoneMode)) {
    state.timezoneMode = cfg.timezoneMode;
  }

  if (typeof cfg._toolkitAutoCopy === 'boolean' && !state.autoCopyUserOverridden) {
    state.autoCopy = cfg._toolkitAutoCopy;
  } else if (typeof cfg.autoCopyAfterTransform === 'boolean' && !state.autoCopyUserOverridden) {
    state.autoCopy = cfg.autoCopyAfterTransform;
  }
  syncAutoCopyButton();

  if (
    typeof cfg._toolkitActiveCat === 'string' &&
    TOOL_CATALOG[cfg._toolkitActiveCat] &&
    !state.initialized
  ) {
    state.activeCat = cfg._toolkitActiveCat;
    renderTabs();
    renderTools();
  }

  if (!state.initialized) {
    state.initialized = true;
    if (state.autoReadOnFocus) {
      void readClipboard({ silentIfUnchanged: true, protectUnsaved: false, syncFirst: true });
    }
  }
});

onHostEvent((eventName) => {
  if (eventName === 'clipboard.updated') {
    if (!state.liveClipboardSync || document.hidden) return;
    void readClipboard({ silentIfUnchanged: true, protectUnsaved: true, syncFirst: false });
    return;
  }
  if (eventName === 'drawer.shown' || eventName === 'window.focus') {
    maybeAutoReadOnWake(true);
  }
});

onBusCall((call) => {
  const replyOk = (data) =>
    callHost('bus.reply', { id: call.id, ok: true, data }).catch(() => {});
  const replyErr = (code, message) =>
    callHost('bus.reply', { id: call.id, ok: false, error: { code, message } }).catch(() => {});

  const params = call.params && typeof call.params === 'object' ? call.params : {};

  if (call.action === 'clipboard_toolkit.inspect') {
    const targetText = typeof params.text === 'string' ? params.text : els.editor.value;
    replyOk(inspectText(targetText));
    return;
  }

  if (call.action === 'clipboard_toolkit.get_text') {
    const text = els.editor.value;
    replyOk({ text, inspect: inspectText(text) });
    return;
  }

  if (call.action === 'clipboard_toolkit.set_text') {
    if (typeof params.text !== 'string') {
      replyErr('invalid_params', '缺少字符串参数 text');
      return;
    }
    setTextWithHistory(params.text, true);
    if (params.copyToClipboard) {
      void writeClipboard(params.text, '总线已写入并复制').then(() => {
        replyOk({ ok: true, length: params.text.length, copied: true });
      });
    } else {
      showToast('已接收外部写入文本');
      replyOk({ ok: true, length: params.text.length, copied: false });
    }
    return;
  }

  if (call.action === 'clipboard_toolkit.transform') {
    const toolId = typeof params.toolId === 'string' ? params.toolId : '';
    const input = typeof params.text === 'string' ? params.text : els.editor.value;
    const applyToEditor = params.applyToEditor !== false;
    const copyToClipboard = Boolean(params.copyToClipboard);

    void runToolById(toolId, input, getTransformOptions())
      .then(async ({ result, label }) => {
        if (applyToEditor) {
          setTextWithHistory(result, true);
        }
        let copied = false;
        if (copyToClipboard) {
          copied = await writeClipboard(result, `${label} · 已复制`);
        } else if (applyToEditor) {
          showToast(label);
        }
        replyOk({ toolId, result, label, copied });
      })
      .catch((err) => {
        replyErr('handler_error', err?.message || '文本转换失败');
      });
    return;
  }

  replyErr('not_found', `未支持的动作: ${call.action}`);
});

window.addEventListener('focus', () => maybeAutoReadOnWake(true));
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    maybeAutoReadOnWake(true);
  }
});

// 初始渲染
renderTabs();
renderTools();
syncAutoCopyButton();
updateInspector();
updateUndoRedoButtons();
