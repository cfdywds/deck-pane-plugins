// 零外部依赖单文件构建脚本：将 src/template.html + styles.css + bridge.js + main.js 内联为 dist/index.html
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.join(ROOT, 'src');
const OUT_FILE = path.join(ROOT, 'dist', 'index.html');

function escapeInlineScript(code) {
  return code.replace(/<\/script>/gi, '<\\/script>');
}

function buildOnce() {
  const template = fs.readFileSync(path.join(SRC_DIR, 'template.html'), 'utf8');
  const css = fs.readFileSync(path.join(SRC_DIR, 'styles.css'), 'utf8');
  const bridge = fs.readFileSync(path.join(SRC_DIR, 'bridge.js'), 'utf8');
  const main = fs.readFileSync(path.join(SRC_DIR, 'main.js'), 'utf8');

  const bundledJs = `(() => {\n${bridge}\n\n${main}\n})();`;
  const html = template
    .replace('/* __INLINE_STYLES__ */', () => css)
    .replace('/* __INLINE_SCRIPT__ */', () => escapeInlineScript(bundledJs));

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, html, 'utf8');
  const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
  console.log(`[plugin-clipboard] 已构建 dist/index.html (${kb} KB)`);
}

buildOnce();

if (process.argv.includes('--watch')) {
  let timer = null;
  console.log('[plugin-clipboard] 监听 src/ 变更中...');
  fs.watch(SRC_DIR, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        buildOnce();
      } catch (err) {
        console.error('[plugin-clipboard] 构建失败:', err);
      }
    }, 80);
  });
}
