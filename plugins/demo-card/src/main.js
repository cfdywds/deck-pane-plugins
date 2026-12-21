// 插件运行在 sandbox iframe 里，只能通过 window.tdHostBridge / postMessage 与宿主通信
import './style.css';

const PLUGIN_ID = 'custom.demo_card';
const bridge = window.tdHostBridge;
let rpcSeq = 0;

function callHostRpc(method, params) {
  if (window.parent && window.parent !== window) {
    window.parent.postMessage(
      {
        type: 'td-rpc-request',
        pluginId: PLUGIN_ID,
        reqId: `demo-${++rpcSeq}`,
        method,
        params: params ?? {},
      },
      '*',
    );
  }
}

async function main() {
  const ctx = bridge ? await bridge.ready() : null;
  const config = ctx?.config ?? {};
  let noteText = `模式：${ctx?.mode ?? '未知'}`;

  const root = document.getElementById('app');
  root.innerHTML = `
    <div class="card">
      <h1>演示卡片</h1>
      <p class="muted">${noteText}</p>
      <button id="ping">点一下</button>
    </div>
  `;

  const muted = root.querySelector('.muted');

  document.getElementById('ping').addEventListener('click', () => {
    noteText = `配置：${JSON.stringify(config)}`;
    muted.textContent = noteText;
    callHostRpc('bus.publish', {
      topic: 'demo.note_changed',
      payload: { text: noteText },
    });
  });

  // 订阅来自宿主的 bus:call（command / query）并通过 bus.reply 回传执行结果
  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type !== 'td-bus-call' || !msg.call) return;
    const call = msg.call;
    if (call.action === 'demo.ping') {
      callHostRpc('bus.reply', {
        id: call.id,
        ok: true,
        data: { mode: ctx?.mode ?? 'unknown', noteText, config },
      });
      return;
    }
    if (call.action === 'demo.set_note') {
      const next = typeof call.params?.text === 'string' ? call.params.text : '';
      noteText = next;
      muted.textContent = noteText;
      callHostRpc('bus.publish', {
        topic: 'demo.note_changed',
        payload: { text: next },
      });
      callHostRpc('bus.reply', {
        id: call.id,
        ok: true,
        data: { text: next },
      });
      return;
    }
    callHostRpc('bus.reply', {
      id: call.id,
      ok: false,
      error: { code: 'not_found', message: `未知动作: ${call.action}` },
    });
  });

  bridge?.onResize?.((size) => {
    root.dataset.size = `${size.width}x${size.height}`;
  });
}

main();
