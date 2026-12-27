// 剪贴板历史沙箱插件主逻辑：分类检索、图片预览灯箱、回写剪贴板、Shift 多选批删与宿主右键菜单
const state = {
  activeKind: 'all',
  keyword: '',
  items: [],
  loading: true,
  hasLoaded: false,
  copyingId: null,
  selectionMode: false,
  selectedIds: [],
  lastSelectedId: null,
  confirmClearOpen: false,
  clearing: false,
  batchDeleting: false,
  previewEntryId: null,
  brokenImages: Object.create(null),
  lastLimitsKey: '',
  loadError: '',
};

// 兼容桌面端 tdclip://[localhost/]<hash>.png 与 Windows WebView2 Tauri v2 的 http(s)://tdclip.localhost/<hash>.png
const SAFE_TDCLIP_URL_RE =
  /^(?:tdclip:\/\/(?:localhost\/)?|https?:\/\/tdclip\.localhost\/)[0-9a-f]{16,64}\.png$/;
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i;

// 仅放行宿主托管 tdclip 协议合法 hex 图片或常见位图 base64 Data URL，阻止 SVG 与外联地址
function isSafeImageSrc(src) {
  if (typeof src !== 'string') return false;
  const trimmed = src.trim();
  if (!trimmed) return false;
  return SAFE_TDCLIP_URL_RE.test(trimmed) || SAFE_DATA_IMAGE_RE.test(trimmed);
}

// 仅放行 http/https 协议链接，避免向宿主透传危险协议
function isSafeHttpUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

let refreshSeq = 0;
let searchTimer = null;
let toastTimer = null;

const ICON_EYE_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"></path><circle cx="12" cy="12" r="3"></circle></svg>';
const ICON_STAR_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>';
const ICON_TRASH_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>';

const els = {
  searchInput: document.getElementById('searchInput'),
  refreshSpinner: document.getElementById('refreshSpinner'),
  selectModeBtn: document.getElementById('selectModeBtn'),
  clearBtn: document.getElementById('clearBtn'),
  selectionBar: document.getElementById('selectionBar'),
  selectAllBtn: document.getElementById('selectAllBtn'),
  selectionCount: document.getElementById('selectionCount'),
  batchDeleteBtn: document.getElementById('batchDeleteBtn'),
  exitSelectBtn: document.getElementById('exitSelectBtn'),
  confirmClearBar: document.getElementById('confirmClearBar'),
  confirmClearTitle: document.getElementById('confirmClearTitle'),
  clearUnpinnedBtn: document.getElementById('clearUnpinnedBtn'),
  clearAllBtn: document.getElementById('clearAllBtn'),
  cancelClearBtn: document.getElementById('cancelClearBtn'),
  tabs: document.getElementById('tabs'),
  list: document.getElementById('list'),
  toast: document.getElementById('toast'),
};

function kindLabel(kind) {
  if (kind === 'image') return '图片';
  if (kind === 'link') return '链接';
  return '文本';
}

function clearScopeLabel() {
  if (state.activeKind === 'all') return '历史记录';
  return `${kindLabel(state.activeKind)}记录`;
}

function showToast(message) {
  if (toastTimer) clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.classList.add('show');
  toastTimer = setTimeout(() => {
    toastTimer = null;
    els.toast.classList.remove('show');
  }, 1400);
}

function findEntryById(id) {
  return state.items.find((item) => item.id === id) || null;
}

function buildPreviewActions(entry) {
  return [
    { id: 'copy', label: '复制图片', icon: 'copy', primary: true },
    { id: 'pin', label: entry.pinned ? '已星标' : '星标', icon: 'star' },
    { id: 'delete', label: '删除', icon: 'trash', danger: true },
  ];
}

async function openImagePreview(entry) {
  if (!entry || entry.kind !== 'image' || !entry.imagePath || state.brokenImages[entry.id]) {
    showToast('图片文件不可用');
    return;
  }
  state.previewEntryId = entry.id;
  try {
    await callHost('ui.previewImage', {
      action: 'open',
      imagePath: entry.imagePath,
      imageSrc: entry.imageSrc,
      title: entry.content || '剪贴板图片',
      actions: buildPreviewActions(entry),
    });
  } catch (err) {
    state.previewEntryId = null;
    showToast(err instanceof Error ? err.message : '打开预览失败');
  }
}

async function syncOpenPreview(toastText) {
  if (!state.previewEntryId) return;
  const entry = findEntryById(state.previewEntryId);
  if (!entry || !entry.imagePath) {
    state.previewEntryId = null;
    await callHost('ui.previewImage', { action: 'close' }).catch(() => {});
    return;
  }
  await callHost('ui.previewImage', {
    action: 'update',
    imagePath: entry.imagePath,
    imageSrc: entry.imageSrc,
    title: entry.content || '剪贴板图片',
    actions: buildPreviewActions(entry),
    toast: toastText === undefined ? undefined : toastText,
  }).catch(() => {});
}

function exitSelectionMode() {
  state.selectionMode = false;
  state.selectedIds = [];
  state.lastSelectedId = null;
  render();
}

function enterSelectionMode(initialId) {
  state.confirmClearOpen = false;
  state.selectionMode = true;
  if (initialId && !state.selectedIds.includes(initialId)) {
    state.selectedIds = [...state.selectedIds, initialId];
    state.lastSelectedId = initialId;
  }
  render();
}

function toggleSelectEntry(entryId, shiftKey = false) {
  const anchorId = state.lastSelectedId;
  state.lastSelectedId = entryId;
  if (shiftKey && anchorId) {
    const anchorIdx = state.items.findIndex((item) => item.id === anchorId);
    const targetIdx = state.items.findIndex((item) => item.id === entryId);
    if (anchorIdx >= 0 && targetIdx >= 0) {
      const start = Math.min(anchorIdx, targetIdx);
      const end = Math.max(anchorIdx, targetIdx);
      const next = new Set(state.selectedIds);
      for (let i = start; i <= end; i += 1) {
        next.add(state.items[i].id);
      }
      state.selectedIds = Array.from(next);
      render();
      return;
    }
  }
  if (state.selectedIds.includes(entryId)) {
    state.selectedIds = state.selectedIds.filter((id) => id !== entryId);
  } else {
    state.selectedIds = [...state.selectedIds, entryId];
  }
  render();
}

async function refresh(syncFirst = false) {
  const seq = ++refreshSeq;
  state.loading = true;
  renderToolbarState();
  try {
    const list = await callHost('clipboard.read', {
      sync: syncFirst,
      kindFilter: state.activeKind,
      keyword: state.keyword,
    });
    if (seq !== refreshSeq) return;
    const safeList = Array.isArray(list) ? list : [];
    state.items = safeList;
    state.loadError = '';
    const validIds = new Set(safeList.map((item) => item.id));
    state.selectedIds = state.selectedIds.filter((id) => validIds.has(id));
    for (const id of Object.keys(state.brokenImages)) {
      if (!validIds.has(id)) delete state.brokenImages[id];
    }
    if (state.previewEntryId) {
      void syncOpenPreview();
    }
  } catch (err) {
    if (seq !== refreshSeq) return;
    // 刷新失败时保留旧列表，避免误导用户认为历史记录已丢失
    state.loadError = err?.message || '加载剪贴板历史失败';
    if (state.items.length > 0) {
      showToast(state.loadError);
    }
  } finally {
    if (seq === refreshSeq) {
      state.loading = false;
      state.hasLoaded = true;
      render();
    }
  }
}

async function copyEntry(entry, fromPreview = false) {
  if (!entry) return;
  state.copyingId = entry.id;
  render();
  try {
    if (entry.kind === 'image') {
      if (!entry.imagePath) {
        showToast('图片数据不可用');
        return;
      }
      await callHost('clipboard.write', {
        action: 'copyImage',
        imagePath: entry.imagePath,
      });
      if (fromPreview) {
        await syncOpenPreview('已复制图片到剪贴板');
      } else {
        showToast('已复制图片到剪贴板');
      }
      return;
    }
    await callHost('clipboard.write', { text: entry.content });
    showToast('已复制到剪贴板');
  } catch (err) {
    const msg = err instanceof Error && err.message ? err.message : '复制失败';
    if (fromPreview) {
      await syncOpenPreview(msg);
    } else {
      showToast(msg);
    }
  } finally {
    if (state.copyingId === entry.id) {
      state.copyingId = null;
      render();
    }
  }
}

async function togglePinEntry(entry, fromPreview = false) {
  if (!entry) return;
  try {
    const res = await callHost('clipboard.write', {
      action: 'pin',
      id: entry.id,
    });
    const pinned = Boolean(res && res.pinned);
    state.items = state.items.map((item) =>
      item.id === entry.id ? { ...item, pinned } : item,
    );
    const tip = pinned ? '已星标置顶' : '已取消星标置顶';
    if (fromPreview) {
      await syncOpenPreview(tip);
    } else {
      showToast(tip);
    }
    void refresh(false);
  } catch {
    showToast('切换星标失败');
  }
}

async function deleteEntry(entry) {
  if (!entry) return;
  try {
    const res = await callHost('clipboard.write', {
      action: 'delete',
      id: entry.id,
    });
    if (res && res.deleted) {
      state.items = state.items.filter((item) => item.id !== entry.id);
      state.selectedIds = state.selectedIds.filter((id) => id !== entry.id);
      if (state.previewEntryId === entry.id) {
        state.previewEntryId = null;
        await callHost('ui.previewImage', { action: 'close' }).catch(() => {});
      }
      showToast('已删除记录');
      render();
      void refresh(false);
    } else {
      showToast('记录不存在');
      void refresh(false);
    }
  } catch {
    showToast('删除失败');
  }
}

async function batchDeleteSelected() {
  if (state.batchDeleting || state.selectedIds.length === 0) return;
  const targets = [...state.selectedIds];
  state.batchDeleting = true;
  renderToolbarState();
  try {
    const res = await callHost('clipboard.write', {
      action: 'deleteBatch',
      ids: targets,
    });
    const targetSet = new Set(targets);
    state.items = state.items.filter((item) => !targetSet.has(item.id));
    if (state.previewEntryId && targetSet.has(state.previewEntryId)) {
      state.previewEntryId = null;
      await callHost('ui.previewImage', { action: 'close' }).catch(() => {});
    }
    exitSelectionMode();
    const deleted = Number(res && res.deleted) || 0;
    showToast(deleted > 0 ? `已删除 ${deleted} 条记录` : '没有可删除的记录');
    void refresh(false);
  } catch {
    showToast('批量删除失败');
  } finally {
    state.batchDeleting = false;
    renderToolbarState();
  }
}

async function clearHistory(keepPinned) {
  if (state.clearing) return;
  state.clearing = true;
  renderToolbarState();
  try {
    const res = await callHost('clipboard.write', {
      action: 'clear',
      keepPinned,
      kindFilter: state.activeKind,
    });
    state.confirmClearOpen = false;
    state.selectedIds = [];
    state.lastSelectedId = null;
    if (state.previewEntryId) {
      const previewEntry = findEntryById(state.previewEntryId);
      const matchesKind =
        !previewEntry ||
        state.activeKind === 'all' ||
        previewEntry.kind === state.activeKind;
      const shouldClose =
        matchesKind && (!keepPinned || !previewEntry || !previewEntry.pinned);
      if (shouldClose) {
        state.previewEntryId = null;
        await callHost('ui.previewImage', { action: 'close' }).catch(() => {});
      }
    }
    const deleted = Number(res && res.deleted) || 0;
    showToast(deleted > 0 ? `已清空 ${deleted} 条记录` : '没有可清空的记录');
    void refresh(false);
  } catch {
    showToast('清空失败');
  } finally {
    state.clearing = false;
    renderToolbarState();
  }
}

async function openEntryContextMenu(event, entry) {
  event.preventDefault();
  event.stopPropagation();

  const isImage = entry.kind === 'image';
  const isLink = entry.kind === 'link';
  const canShowImage = Boolean(
    isImage && isSafeImageSrc(entry.imageSrc) && !state.brokenImages[entry.id],
  );
  const actions = [
    {
      id: 'copy',
      label: isImage ? '复制图片到剪贴板' : '复制到剪贴板',
      icon: 'copy',
      primary: true,
    },
  ];
  if (canShowImage) {
    actions.push({ id: 'preview', label: '查看大图预览', icon: 'eye' });
  }
  if (isLink && isSafeHttpUrl(entry.content)) {
    actions.push({ id: 'open-link', label: '在浏览器中打开', icon: 'open' });
  }
  actions.push(
    {
      id: 'pin',
      label: entry.pinned ? '取消星标置顶' : '星标置顶',
      icon: 'star',
    },
    {
      id: 'select-toggle',
      label: state.selectionMode
        ? state.selectedIds.includes(entry.id)
          ? '取消勾选此项'
          : '勾选此项'
        : '多选此项',
      icon: 'check-square',
    },
    { id: 'delete', label: '删除此记录', icon: 'trash', danger: true },
  );
  if (state.selectionMode && state.selectedIds.length > 0) {
    actions.push({
      id: 'delete-selected',
      label: `删除已选 ${state.selectedIds.length} 条记录`,
      icon: 'trash',
      danger: true,
    });
  }

  try {
    const res = await callHost('ui.contextMenu', {
      x: event.clientX,
      y: event.clientY,
      title: entry.content || (isImage ? '剪贴板图片' : '剪贴板条目'),
      subtitle: entry.pinned
        ? '已星标置顶（自动豁免配额淘汰）'
        : isImage && !canShowImage
          ? '图片文件不可用'
          : '点击或右键快捷操作',
      badge: kindLabel(entry.kind),
      iconKind: isImage ? 'image' : isLink ? 'url' : 'clipboard',
      previewImagePath: canShowImage ? entry.imagePath : undefined,
      actions,
    });
    const actionId = res && res.actionId;
    if (!actionId) return;
    if (actionId === 'copy') await copyEntry(entry);
    else if (actionId === 'preview') await openImagePreview(entry);
    else if (actionId === 'open-link') {
      const targetUrl = entry.content.trim();
      if (!isSafeHttpUrl(targetUrl)) {
        showToast('仅支持打开 http/https 链接');
        return;
      }
      await callHost('url.open', { url: targetUrl }).catch((err) =>
        showToast(err?.message || '打开链接失败'),
      );
    } else if (actionId === 'pin') await togglePinEntry(entry);
    else if (actionId === 'select-toggle') {
      if (state.selectionMode) toggleSelectEntry(entry.id);
      else enterSelectionMode(entry.id);
    } else if (actionId === 'delete') await deleteEntry(entry);
    else if (actionId === 'delete-selected') await batchDeleteSelected();
  } catch {
    // 忽略宿主菜单调用异常
  }
}

async function openBlankContextMenu(event) {
  event.preventDefault();
  event.stopPropagation();

  const hasKeyword = Boolean(state.keyword.trim());
  const unpinnedCount = state.items.filter((item) => !item.pinned).length;
  const allSelected = state.items.length > 0 && state.selectedIds.length === state.items.length;
  const scope = clearScopeLabel();
  const actions = [
    { id: 'sync', label: '同步系统剪贴板', icon: 'refresh', primary: true },
  ];

  if (state.items.length > 0) {
    if (state.selectionMode) {
      actions.push(
        {
          id: 'select-all',
          label: allSelected ? '取消全选' : '全选当前列表',
          icon: 'check-square',
        },
        { id: 'exit-select', label: '退出多选模式', icon: 'remove' },
      );
    } else {
      actions.push({ id: 'enter-select', label: '多选批量删除', icon: 'check-square' });
    }
  }

  if (hasKeyword) {
    actions.push({ id: 'clear-keyword', label: '清除搜索关键词', icon: 'remove' });
  }
  if (state.selectionMode && state.selectedIds.length > 0) {
    actions.push({
      id: 'delete-selected',
      label: `删除已选 ${state.selectedIds.length} 条记录`,
      icon: 'trash',
      danger: true,
    });
  }
  if (unpinnedCount > 0 || hasKeyword) {
    actions.push({
      id: 'clear-unpinned',
      label: hasKeyword ? `清空全部未星标${scope}` : `清空未星标${scope}`,
      icon: 'trash',
      danger: true,
    });
  }
  if (state.items.length > 0 || hasKeyword) {
    actions.push({
      id: 'clear-all-confirm',
      label: hasKeyword ? `清空全部${scope}（含未匹配项）…` : `清空全部${scope}…`,
      icon: 'trash',
      danger: true,
    });
  }

  try {
    const res = await callHost('ui.contextMenu', {
      x: event.clientX,
      y: event.clientY,
      title: '剪贴板历史',
      subtitle: state.selectionMode
        ? `多选模式：已选 ${state.selectedIds.length} / ${state.items.length} 条`
        : `当前共 ${state.items.length} 条记录`,
      badge: state.activeKind === 'all' ? '全部' : kindLabel(state.activeKind),
      iconKind: 'clipboard',
      actions,
    });
    const actionId = res && res.actionId;
    if (!actionId) return;
    if (actionId === 'sync') {
      await refresh(true);
      if (!state.loadError) {
        showToast('已同步系统剪贴板');
      }
    } else if (actionId === 'enter-select') enterSelectionMode();
    else if (actionId === 'exit-select') exitSelectionMode();
    else if (actionId === 'select-all') {
      state.selectedIds = allSelected ? [] : state.items.map((item) => item.id);
      if (allSelected) state.lastSelectedId = null;
      render();
    } else if (actionId === 'clear-keyword') {
      state.keyword = '';
      els.searchInput.value = '';
      void refresh(false);
    } else if (actionId === 'delete-selected') await batchDeleteSelected();
    else if (actionId === 'clear-unpinned') await clearHistory(true);
    else if (actionId === 'clear-all-confirm') {
      state.selectionMode = false;
      state.selectedIds = [];
      state.lastSelectedId = null;
      state.confirmClearOpen = true;
      render();
    }
  } catch {
    // 忽略宿主菜单调用异常
  }
}

function renderToolbarState() {
  els.refreshSpinner.classList.toggle('hidden', !(state.loading && state.hasLoaded));

  els.selectModeBtn.disabled = state.items.length === 0 && !state.selectionMode;
  els.selectModeBtn.classList.toggle('active', state.selectionMode);
  els.selectModeBtn.setAttribute('aria-pressed', String(state.selectionMode));
  els.selectModeBtn.title = state.selectionMode ? '退出多选模式' : '多选批量删除';

  els.clearBtn.disabled = state.items.length === 0;
  els.clearBtn.title = `清空${clearScopeLabel()}`;

  els.selectionBar.classList.toggle('hidden', !state.selectionMode);
  if (state.selectionMode) {
    const allSelected = state.items.length > 0 && state.selectedIds.length === state.items.length;
    els.selectAllBtn.textContent = allSelected ? '取消全选' : '全选';
    els.selectAllBtn.disabled = state.items.length === 0;
    els.selectionCount.textContent = `已选 ${state.selectedIds.length}/${state.items.length}`;
    els.batchDeleteBtn.textContent = `删除选中 (${state.selectedIds.length})`;
    els.batchDeleteBtn.disabled = state.selectedIds.length === 0 || state.batchDeleting;
    els.exitSelectBtn.disabled = state.batchDeleting;
  }

  els.confirmClearBar.classList.toggle('hidden', !state.confirmClearOpen);
  if (state.confirmClearOpen) {
    const unpinnedCount = state.items.filter((item) => !item.pinned).length;
    els.confirmClearTitle.textContent = `确认清空当前${clearScopeLabel()}？`;
    els.clearUnpinnedBtn.disabled = state.clearing || (unpinnedCount === 0 && !state.keyword.trim());
    els.clearAllBtn.disabled = state.clearing;
    els.cancelClearBtn.disabled = state.clearing;
  }
}

function render() {
  renderToolbarState();
  const listEl = els.list;
  listEl.innerHTML = '';

  if (state.items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = state.loadError
      ? state.loadError
      : state.hasLoaded
        ? state.keyword.trim()
          ? '未找到匹配的剪贴板记录'
          : '暂无剪贴板历史（自动跳过保险箱敏感凭据）'
        : '正在加载剪贴板历史...';
    listEl.appendChild(empty);
    return;
  }

  if (state.loadError) {
    const errBanner = document.createElement('div');
    errBanner.className = 'load-error';
    errBanner.setAttribute('role', 'alert');
    errBanner.textContent = state.loadError;
    listEl.appendChild(errBanner);
  }

  const selectedSet = new Set(state.selectedIds);
  for (const entry of state.items) {
    const isImage = entry.kind === 'image';
    const isSelected = selectedSet.has(entry.id);
    const row = document.createElement('div');
    row.className = `entry${isSelected ? ' selected' : ''}${state.copyingId === entry.id ? ' copying' : ''}`;
    row.addEventListener('click', (event) => {
      if (state.selectionMode) {
        toggleSelectEntry(entry.id, event.shiftKey);
      } else {
        void copyEntry(entry);
      }
    });
    row.addEventListener('contextmenu', (event) => {
      void openEntryContextMenu(event, entry);
    });

    if (state.selectionMode) {
      const box = document.createElement('span');
      box.className = `select-box${isSelected ? ' checked' : ''}`;
      box.textContent = isSelected ? '✓' : '';
      row.appendChild(box);
    }

    if (isImage) {
      const thumbWrap = document.createElement('div');
      thumbWrap.className = 'thumb-wrap';
      if (isSafeImageSrc(entry.imageSrc) && !state.brokenImages[entry.id]) {
        const img = document.createElement('img');
        img.className = 'thumb-img';
        img.src = entry.imageSrc.trim();
        img.alt = entry.content || '剪贴板图片';
        img.loading = 'lazy';
        img.addEventListener('error', () => {
          // 仅就地替换为占位元素，避免单张坏图触发全量列表重建
          state.brokenImages[entry.id] = true;
          const fallback = document.createElement('span');
          fallback.className = 'thumb-fallback';
          fallback.textContent = '图';
          img.replaceWith(fallback);
        });
        img.addEventListener('click', (event) => {
          if (state.selectionMode) return;
          event.stopPropagation();
          void openImagePreview(entry);
        });
        thumbWrap.appendChild(img);
      } else {
        const fallback = document.createElement('span');
        fallback.className = 'thumb-fallback';
        fallback.textContent = '图';
        thumbWrap.appendChild(fallback);
      }
      row.appendChild(thumbWrap);
    }

    const body = document.createElement('div');
    body.className = 'entry-body';

    const text = document.createElement('div');
    text.className = 'entry-text';
    text.textContent = entry.content || (isImage ? '剪贴板图片' : '');
    body.appendChild(text);

    const meta = document.createElement('div');
    meta.className = 'entry-meta';
    const badge = document.createElement('span');
    badge.className = 'kind-badge';
    badge.textContent = kindLabel(entry.kind);
    meta.appendChild(badge);
    if (entry.pinned) {
      const pinTag = document.createElement('span');
      pinTag.textContent = '已置顶';
      meta.appendChild(pinTag);
    } else if (!isImage && entry.content) {
      const lenTag = document.createElement('span');
      lenTag.textContent = `${entry.content.length} 字符`;
      meta.appendChild(lenTag);
    }
    body.appendChild(meta);
    row.appendChild(body);

    if (!state.selectionMode) {
      const actions = document.createElement('div');
      actions.className = 'entry-actions';

      if (isImage && isSafeImageSrc(entry.imageSrc) && !state.brokenImages[entry.id]) {
        const viewBtn = document.createElement('button');
        viewBtn.type = 'button';
        viewBtn.className = 'icon-btn';
        viewBtn.title = '查看大图预览';
        viewBtn.setAttribute('aria-label', '查看大图预览');
        viewBtn.innerHTML = ICON_EYE_SVG;
        viewBtn.addEventListener('click', (event) => {
          event.stopPropagation();
          void openImagePreview(entry);
        });
        actions.appendChild(viewBtn);
      }

      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = `icon-btn${entry.pinned ? ' pinned' : ''}`;
      pinBtn.title = entry.pinned ? '取消星标置顶' : '星标置顶';
      pinBtn.setAttribute('aria-label', pinBtn.title);
      pinBtn.innerHTML = ICON_STAR_SVG;
      pinBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        void togglePinEntry(entry);
      });
      actions.appendChild(pinBtn);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'icon-btn danger';
      delBtn.title = '删除此记录';
      delBtn.setAttribute('aria-label', '删除此记录');
      delBtn.innerHTML = ICON_TRASH_SVG;
      delBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        void deleteEntry(entry);
      });
      actions.appendChild(delBtn);

      row.appendChild(actions);
    }

    listEl.appendChild(row);
  }
}

// 绑定交互事件
els.searchInput.addEventListener('input', (event) => {
  state.keyword = event.target.value;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    void refresh(false);
  }, 140);
});

els.selectModeBtn.addEventListener('click', () => {
  if (state.selectionMode) exitSelectionMode();
  else enterSelectionMode();
});

els.clearBtn.addEventListener('click', () => {
  state.selectionMode = false;
  state.selectedIds = [];
  state.lastSelectedId = null;
  state.confirmClearOpen = !state.confirmClearOpen;
  render();
});

els.selectAllBtn.addEventListener('click', () => {
  const allSelected = state.items.length > 0 && state.selectedIds.length === state.items.length;
  state.selectedIds = allSelected ? [] : state.items.map((item) => item.id);
  if (allSelected) state.lastSelectedId = null;
  render();
});

els.batchDeleteBtn.addEventListener('click', () => {
  void batchDeleteSelected();
});

els.exitSelectBtn.addEventListener('click', () => {
  exitSelectionMode();
});

els.clearUnpinnedBtn.addEventListener('click', () => {
  void clearHistory(true);
});

els.clearAllBtn.addEventListener('click', () => {
  void clearHistory(false);
});

els.cancelClearBtn.addEventListener('click', () => {
  state.confirmClearOpen = false;
  render();
});

els.tabs.addEventListener('click', (event) => {
  const btn = event.target.closest('.tab');
  if (!btn) return;
  const nextKind = btn.getAttribute('data-kind');
  if (!nextKind || nextKind === state.activeKind) return;
  state.activeKind = nextKind;
  state.confirmClearOpen = false;
  state.selectedIds = [];
  state.lastSelectedId = null;
  for (const tab of els.tabs.querySelectorAll('.tab')) {
    const active = tab === btn;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  }
  void refresh(false);
});

els.list.addEventListener('contextmenu', (event) => {
  if (event.target.closest('.entry')) return;
  void openBlankContextMenu(event);
});

window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (state.previewEntryId) {
    event.preventDefault();
    state.previewEntryId = null;
    void callHost('ui.previewImage', { action: 'close' }).catch(() => {});
    return;
  }
  if (state.selectionMode) {
    exitSelectionMode();
  }
});

// 订阅宿主配置（maxText / maxImages 配额自动同步至后端）
onHostContext((ctx) => {
  const cfg = ctx.config || {};
  const maxText = Number(cfg.maxText);
  const maxImages = Number(cfg.maxImages);
  const hasMaxText = Number.isFinite(maxText) && maxText > 0;
  const hasMaxImages = Number.isFinite(maxImages) && maxImages > 0;
  if (!hasMaxText && !hasMaxImages) return;
  const key = `${hasMaxText ? Math.round(maxText) : ''}:${hasMaxImages ? Math.round(maxImages) : ''}`;
  if (key === state.lastLimitsKey) return;
  // 仅在宿主确认成功后记录已同步键，避免首次失败后永不重试
  void callHost('clipboard.write', {
    action: 'setLimits',
    maxText: hasMaxText ? Math.round(maxText) : undefined,
    maxImages: hasMaxImages ? Math.round(maxImages) : undefined,
  })
    .then(() => {
      state.lastLimitsKey = key;
    })
    .catch(() => {});
});

// 订阅宿主实时事件与灯箱动作回传
onHostEvent((eventName, payload) => {
  if (eventName === 'clipboard.updated') {
    void refresh(false);
    return;
  }
  if (eventName === 'drawer.shown' || eventName === 'window.focus') {
    if (!document.hidden) {
      void refresh(true);
    }
    return;
  }
  if (eventName === 'previewImage.closed') {
    state.previewEntryId = null;
    return;
  }
  if (eventName === 'previewImage.action') {
    const entry = state.previewEntryId ? findEntryById(state.previewEntryId) : null;
    if (!entry) return;
    if (payload.actionId === 'copy') void copyEntry(entry, true);
    else if (payload.actionId === 'pin') void togglePinEntry(entry, true);
    else if (payload.actionId === 'delete') void deleteEntry(entry);
  }
});

// 首次加载触发一次系统剪贴板同步
void refresh(true);
