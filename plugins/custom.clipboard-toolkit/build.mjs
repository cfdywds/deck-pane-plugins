// 零外部依赖单文件构建脚本：将 src/template.html + styles.css + bridge.js + transforms.js + main.js 内联为 dist/index.html
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.join(ROOT, 'src');
const OUT_FILE = path.join(ROOT, 'dist', 'index.html');

function escapeInlineScript(code) {
  return code.replace(/<\/script>/gi, '<\\/script>');
}

// 剥离 ESM export 关键字，使 transforms.js 既可被 Node.js 单测直接 import，也能零构建打包进单文件 IIFE
function stripModuleExports(code) {
  return code
    .replace(/^\s*export\s+(async\s+function|function|const|let|var|class)\s+/gm, '$1 ')
    .replace(/^\s*export\s*\{[\s\S]*?\};?\s*$/gm, '');
}

function buildOnce() {
  const template = fs.readFileSync(path.join(SRC_DIR, 'template.html'), 'utf8');
  const css = fs.readFileSync(path.join(SRC_DIR, 'styles.css'), 'utf8');
  const bridge = fs.readFileSync(path.join(SRC_DIR, 'bridge.js'), 'utf8');
  const transforms = stripModuleExports(
    fs.readFileSync(path.join(SRC_DIR, 'transforms.js'), 'utf8'),
  );
  const main = fs.readFileSync(path.join(SRC_DIR, 'main.js'), 'utf8');

  const bundledJs = `(() => {\n'use strict';\n${bridge}\n\n${transforms}\n\n${main}\n})();`;
  const html = template
    .replace('/* __INLINE_STYLES__ */', () => css)
    .replace('/* __INLINE_SCRIPT__ */', () => escapeInlineScript(bundledJs));

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, html, 'utf8');
  const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
  console.log(`[clipboard-toolkit] 已构建 dist/index.html (${kb} KB)`);
}

buildOnce();

if (process.argv.includes('--watch')) {
  let timer = null;
  console.log('[clipboard-toolkit] 监听 src/ 变更中...');
  fs.watch(SRC_DIR, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        buildOnce();
      } catch (err) {
        console.error('[clipboard-toolkit] 构建失败:', err);
      }
    }, 80);
  });
}
