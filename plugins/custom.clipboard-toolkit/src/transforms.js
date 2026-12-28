// 开发者瑞士军刀核心纯函数引擎：零外部依赖，兼容浏览器内联与 Node.js 单测导入
const BJ_OFFSET_MS = 8 * 60 * 60 * 1000;

function pad2(num) {
  return String(num).padStart(2, '0');
}

function pad3(num) {
  return String(num).padStart(3, '0');
}

function resolveJsonIndent(options) {
  const raw = options && options.jsonIndent;
  if (raw === '4' || raw === 4) return 4;
  if (raw === 'tab' || raw === '\t') return '\t';
  return 2;
}

function resolveTimezoneMode(options) {
  const mode = options && options.timezoneMode;
  if (mode === 'local' || mode === 'utc' || mode === 'beijing') return mode;
  return 'beijing';
}

function timezoneLabel(mode) {
  if (mode === 'local') return '本地时间';
  if (mode === 'utc') return 'UTC 时间';
  return '北京时间';
}

// ==========================================
// 1. JSON 与数据工具
// ==========================================
function parseJsonWithLocation(text) {
  try {
    return JSON.parse(text);
  } catch (err) {
    const msg = err && err.message ? err.message : 'JSON 语法错误';
    const posMatch = /position\s+(\d+)/i.exec(msg);
    if (posMatch) {
      const pos = Number(posMatch[1]);
      const prefix = text.slice(0, pos);
      const lines = prefix.split(/\r\n|\r|\n/);
      const line = lines.length;
      const col = lines[lines.length - 1].length + 1;
      throw new Error(`第 ${line} 行第 ${col} 列语法错误`);
    }
    throw new Error(msg);
  }
}

function sortObjectKeysDeep(value) {
  if (Array.isArray(value)) {
    return value.map(sortObjectKeysDeep);
  }
  if (value !== null && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort((a, b) => a.localeCompare(b))) {
      sorted[key] = sortObjectKeysDeep(value[key]);
    }
    return sorted;
  }
  return value;
}

export function jsonFormat(text, options) {
  const parsed = parseJsonWithLocation(text);
  return JSON.stringify(parsed, null, resolveJsonIndent(options));
}

export function jsonMinify(text) {
  const parsed = parseJsonWithLocation(text);
  return JSON.stringify(parsed);
}

export function jsonSortKeys(text, options) {
  const parsed = parseJsonWithLocation(text);
  return {
    result: JSON.stringify(sortObjectKeysDeep(parsed), null, resolveJsonIndent(options)),
    label: '已按 Key 字典序美化',
  };
}

export function jsonEscape(text) {
  return JSON.stringify(text).slice(1, -1);
}

export function jsonUnescape(text) {
  const trimmed = text.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    const parsed = JSON.parse(trimmed);
    if (typeof parsed === 'string') return parsed;
  }
  // 兼容无外层引号的转义片段（如 {\"a\":1}\n\"b\"）
  let escaped = '';
  let backslashes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\\') {
      backslashes += 1;
      escaped += ch;
      continue;
    }
    if (ch === '"' && backslashes % 2 === 0) {
      escaped += '\\"';
    } else {
      escaped += ch;
    }
    backslashes = 0;
  }
  return JSON.parse(`"${escaped}"`);
}

export function jsonQueryToggle(text, options) {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('请输入 JSON 对象或 Query 参数');

  // 情况 1：JSON 对象 -> Query 字符串
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    const parsed = parseJsonWithLocation(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('仅支持扁平或嵌套 JSON 对象转 Query');
    }
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(parsed)) {
      if (v === undefined || v === null) continue;
      if (Array.isArray(v)) {
        for (const item of v) {
          params.append(k, typeof item === 'object' ? JSON.stringify(item) : String(item));
        }
      } else if (typeof v === 'object') {
        params.append(k, JSON.stringify(v));
      } else {
        params.append(k, String(v));
      }
    }
    return { result: params.toString(), label: 'JSON 已转为 Query 参数' };
  }

  // 情况 2：URL 或 Query 字符串 -> JSON 对象
  let queryStr = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    const url = new URL(trimmed);
    queryStr = url.search.replace(/^\?/, '');
  } else {
    const qIdx = trimmed.indexOf('?');
    if (qIdx >= 0) queryStr = trimmed.slice(qIdx + 1);
    const hashIdx = queryStr.indexOf('#');
    if (hashIdx >= 0) queryStr = queryStr.slice(0, hashIdx);
  }
  if (!queryStr || !queryStr.includes('=')) {
    throw new Error('未识别到有效的 JSON 对象或 Query 参数');
  }

  const params = new URLSearchParams(queryStr);
  const obj = {};
  for (const [k, v] of params.entries()) {
    if (Object.prototype.hasOwnProperty.call(obj, k)) {
      if (Array.isArray(obj[k])) obj[k].push(v);
      else obj[k] = [obj[k], v];
    } else {
      obj[k] = v;
    }
  }
  return {
    result: JSON.stringify(obj, null, resolveJsonIndent(options)),
    label: 'Query 参数已转为 JSON',
  };
}

// ==========================================
// 2. 编解码与协议工具
// ==========================================
export function base64Encode(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64Decode(text) {
  let normalized = text.trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!normalized || !/^[A-Za-z0-9+/=]+$/.test(normalized)) {
    throw new Error('包含非法 Base64 字符');
  }
  const mod = normalized.length % 4;
  if (mod === 2) normalized += '==';
  else if (mod === 3) normalized += '=';
  else if (mod === 1) throw new Error('无效的 Base64 长度');

  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

export function urlEncode(text) {
  return encodeURIComponent(text);
}

export function urlDecode(text) {
  return decodeURIComponent(text.trim().replace(/\+/g, '%20'));
}

export function unicodeEncode(text) {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code > 127) {
      out += '\\u' + code.toString(16).padStart(4, '0');
    } else {
      out += text[i];
    }
  }
  return out;
}

export function unicodeDecode(text) {
  const hasEscape = /\\u[0-9a-fA-F]{4}|\\u\{[0-9a-fA-F]+\}/.test(text);
  if (!hasEscape) {
    throw new Error('未发现 \\uXXXX 转义序列');
  }
  return text
    .replace(/\\u\{([0-9a-fA-F]+)\}/g, (full, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    })
    .replace(/\\u([0-9a-fA-F]{4})/g, (_m, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
}

const HTML_ENTITY_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function htmlEncode(text) {
  return text.replace(/[&<>"']/g, (ch) => HTML_ENTITY_MAP[ch]);
}

export function htmlDecode(text) {
  const named = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
  };
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, entity) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    const lower = entity.toLowerCase();
    return Object.prototype.hasOwnProperty.call(named, lower) ? named[lower] : full;
  });
}

export function jwtDecode(text, options) {
  const raw = text.trim().replace(/^Bearer\s+/i, '');
  const parts = raw.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1]) {
    throw new Error('不是标准三段式 JWT Token');
  }
  let header;
  let payload;
  try {
    header = JSON.parse(base64Decode(parts[0]));
    payload = JSON.parse(base64Decode(parts[1]));
  } catch {
    throw new Error('JWT Header 或 Payload 解析失败');
  }

  const tzMode = resolveTimezoneMode(options);
  const meta = {};
  if (typeof payload.iat === 'number') {
    meta.issuedAt = formatTimestampByMode(payload.iat * 1000, tzMode, false);
  }
  if (typeof payload.nbf === 'number') {
    meta.notBefore = formatTimestampByMode(payload.nbf * 1000, tzMode, false);
  }
  if (typeof payload.exp === 'number') {
    const expMs = payload.exp * 1000;
    const expired = Date.now() > expMs;
    meta.expiresAt = formatTimestampByMode(expMs, tzMode, false);
    meta.status = expired ? '已过期' : '有效期内';
  }

  const out = {
    header,
    payload,
    signature: parts[2] ? `${parts[2].slice(0, 16)}... (${parts[2].length} chars)` : '(unsigned)',
  };
  if (Object.keys(meta).length > 0) {
    out._timeInfo = meta;
  }

  return {
    result: JSON.stringify(out, null, resolveJsonIndent(options)),
    label: meta.status ? `JWT 解码完成 (${meta.status})` : 'JWT 解码完成',
  };
}

export function urlParse(text, options) {
  const raw = text.trim();
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('请输入包含协议的完整 URL (如 https://...)');
  }
  const query = {};
  for (const [k, v] of parsed.searchParams.entries()) {
    if (Object.prototype.hasOwnProperty.call(query, k)) {
      if (Array.isArray(query[k])) query[k].push(v);
      else query[k] = [query[k], v];
    } else {
      query[k] = v;
    }
  }
  const info = {
    protocol: parsed.protocol.replace(/:$/, ''),
    host: parsed.host,
    hostname: parsed.hostname,
    port: parsed.port || '(default)',
    pathname: parsed.pathname,
    query,
    hash: parsed.hash || '',
  };
  return {
    result: JSON.stringify(info, null, resolveJsonIndent(options)),
    label: `URL 解析完成 (${Object.keys(query).length} 个参数)`,
  };
}

// ==========================================
// 3. 时间工具（支持 北京时间 / 本地时间 / UTC）
// ==========================================
export function formatTimestampByMode(ms, tzMode, includeMs) {
  const mode = tzMode || 'beijing';
  const baseDate = new Date(ms);
  if (Number.isNaN(baseDate.getTime())) {
    throw new Error('无效的时间戳');
  }

  let y;
  let m;
  let d;
  let hh;
  let mm;
  let ss;
  let msPart;

  if (mode === 'local') {
    y = baseDate.getFullYear();
    m = pad2(baseDate.getMonth() + 1);
    d = pad2(baseDate.getDate());
    hh = pad2(baseDate.getHours());
    mm = pad2(baseDate.getMinutes());
    ss = pad2(baseDate.getSeconds());
    msPart = pad3(baseDate.getMilliseconds());
  } else {
    const shifted = new Date(mode === 'beijing' ? ms + BJ_OFFSET_MS : ms);
    y = shifted.getUTCFullYear();
    m = pad2(shifted.getUTCMonth() + 1);
    d = pad2(shifted.getUTCDate());
    hh = pad2(shifted.getUTCHours());
    mm = pad2(shifted.getUTCMinutes());
    ss = pad2(shifted.getUTCSeconds());
    msPart = pad3(shifted.getUTCMilliseconds());
  }

  const text = `${y}-${m}-${d} ${hh}:${mm}:${ss}`;
  return includeMs ? `${text}.${msPart}` : text;
}

export function parseToEpochMs(rawText, options) {
  const s = (rawText || '').trim();
  if (!s) throw new Error('请输入时间戳或日期字符串');

  if (/^-?\d{10}$/.test(s)) {
    return { ms: Number(s) * 1000, kind: 'sec', hasMs: false };
  }
  if (/^-?\d{13}$/.test(s)) {
    return { ms: Number(s), kind: 'ms', hasMs: true };
  }
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    const parsed = Date.parse(s);
    if (!Number.isNaN(parsed)) {
      return { ms: parsed, kind: 'date', hasMs: /\.\d{1,3}/.test(s) };
    }
  }

  const match = s.match(
    /^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})[日]?(?:[ T](\d{1,2})(?::(\d{1,2})(?::(\d{1,2})(?:\.(\d{1,3}))?)?)?)?$/,
  );
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const hour = Number(match[4] || 0);
    const min = Number(match[5] || 0);
    const sec = Number(match[6] || 0);
    const msPart = Number((match[7] || '0').padEnd(3, '0'));
    const tzMode = resolveTimezoneMode(options);
    let epochMs;
    if (tzMode === 'local') {
      epochMs = new Date(year, month, day, hour, min, sec, msPart).getTime();
    } else if (tzMode === 'utc') {
      epochMs = Date.UTC(year, month, day, hour, min, sec, msPart);
    } else {
      epochMs = Date.UTC(year, month, day, hour, min, sec, msPart) - BJ_OFFSET_MS;
    }
    return { ms: epochMs, kind: 'date', hasMs: Boolean(match[7]) };
  }

  const fallback = Date.parse(s);
  if (!Number.isNaN(fallback)) {
    return { ms: fallback, kind: 'date', hasMs: /\.\d{1,3}/.test(s) };
  }
  throw new Error('无法识别的时间格式');
}

export function timeSmartConvert(text, options) {
  const tzMode = resolveTimezoneMode(options);
  const info = parseToEpochMs(text, options);
  if (info.kind === 'sec') {
    return {
      result: formatTimestampByMode(info.ms, tzMode, false),
      label: `已转为${timezoneLabel(tzMode)}`,
    };
  }
  if (info.kind === 'ms') {
    return {
      result: formatTimestampByMode(info.ms, tzMode, true),
      label: `已转为${timezoneLabel(tzMode)}(含毫秒)`,
    };
  }
  const out = info.hasMs ? String(info.ms) : String(Math.floor(info.ms / 1000));
  return {
    result: out,
    label: info.hasMs ? '已转为 13 位毫秒时间戳' : '已转为 10 位秒时间戳',
  };
}

export function timeToSec(text, options) {
  const info = parseToEpochMs(text, options);
  return String(Math.floor(info.ms / 1000));
}

export function timeToMs(text, options) {
  const info = parseToEpochMs(text, options);
  return String(info.ms);
}

export function timeToIso(text, options) {
  const info = parseToEpochMs(text, options);
  return new Date(info.ms).toISOString();
}

export function timeNow(_text, options) {
  const tzMode = resolveTimezoneMode(options);
  const now = Date.now();
  const formatted = formatTimestampByMode(now, tzMode, false);
  return {
    result: `${formatted}\n${Math.floor(now / 1000)}\n${now}`,
    label: `已生成当前${timezoneLabel(tzMode)}与时间戳`,
  };
}

// ==========================================
// 4. 命名风格转换（支持多行逐行转换）
// ==========================================
function splitWords(line) {
  const normalized = line
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[_\-.\s/\\]+/g, ' ')
    .trim();
  if (!normalized) return [];
  return normalized.split(' ').filter(Boolean);
}

function convertLinesNaming(text, formatter) {
  return text
    .split(/\r\n|\r|\n/)
    .map((line) => {
      if (!line.trim()) return '';
      const words = splitWords(line);
      if (words.length === 0) return line;
      return formatter(words);
    })
    .join('\n');
}

export function toCamelCase(text) {
  return convertLinesNaming(text, (words) =>
    words
      .map((w, idx) => {
        const lower = w.toLowerCase();
        return idx === 0 ? lower : lower.charAt(0).toUpperCase() + lower.slice(1);
      })
      .join(''),
  );
}

export function toPascalCase(text) {
  return convertLinesNaming(text, (words) =>
    words
      .map((w) => {
        const lower = w.toLowerCase();
        return lower.charAt(0).toUpperCase() + lower.slice(1);
      })
      .join(''),
  );
}

export function toSnakeCase(text) {
  return convertLinesNaming(text, (words) => words.map((w) => w.toLowerCase()).join('_'));
}

export function toKebabCase(text) {
  return convertLinesNaming(text, (words) => words.map((w) => w.toLowerCase()).join('-'));
}

export function toUpperCase(text) {
  return convertLinesNaming(text, (words) => words.map((w) => w.toUpperCase()).join('_'));
}

export function toTitleCase(text) {
  return convertLinesNaming(text, (words) =>
    words
      .map((w) => {
        const lower = w.toLowerCase();
        return lower.charAt(0).toUpperCase() + lower.slice(1);
      })
      .join(' '),
  );
}

// ==========================================
// 5. 文本清理、排序与结构化提取
// ==========================================
export function cleanSpacesAndBlankLines(text) {
  const lines = text
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim().replace(/[ \t\u00A0]+/g, ' '));

  const cleaned = [];
  let prevEmpty = true;
  for (let i = 0; i < lines.length; i += 1) {
    const isEmpty = lines[i] === '';
    if (isEmpty) {
      if (!prevEmpty) {
        cleaned.push('');
        prevEmpty = true;
      }
    } else {
      cleaned.push(lines[i]);
      prevEmpty = false;
    }
  }
  while (cleaned.length > 0 && cleaned[cleaned.length - 1] === '') {
    cleaned.pop();
  }
  return cleaned.join('\n');
}

export function dedupeLines(text) {
  const lines = text.split(/\r\n|\r|\n/);
  const seen = new Set();
  const result = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!seen.has(lines[i])) {
      seen.add(lines[i]);
      result.push(lines[i]);
    }
  }
  const removed = lines.length - result.length;
  return {
    result: result.join('\n'),
    label: removed > 0 ? `行去重完成，移除 ${removed} 行` : '无重复行',
  };
}

export function sortLinesAsc(text) {
  const lines = text.split(/\r\n|\r|\n/);
  const sorted = [...lines].sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }));
  return { result: sorted.join('\n'), label: `已升序排列 ${sorted.length} 行` };
}

export function sortLinesDesc(text) {
  const lines = text.split(/\r\n|\r|\n/);
  const sorted = [...lines].sort((a, b) => b.localeCompare(a, 'zh-CN', { numeric: true }));
  return { result: sorted.join('\n'), label: `已降序排列 ${sorted.length} 行` };
}

export function extractUrls(text) {
  const regex = /(?:https?|ftp):\/\/[^\s<>"'`\u3000\uFF0C\u3002\uFF1B\uFF09\u3011]+/gi;
  const matches = text.match(regex) || [];
  const cleaned = [];
  const seen = new Set();
  for (let i = 0; i < matches.length; i += 1) {
    const url = matches[i].replace(/[.,;:!?)\]]+$/, '');
    if (url && !seen.has(url)) {
      seen.add(url);
      cleaned.push(url);
    }
  }
  if (cleaned.length === 0) {
    throw new Error('未提取到任何 URL');
  }
  return {
    result: cleaned.join('\n'),
    label: `已提取 ${cleaned.length} 条 URL`,
  };
}

export function extractEmailsAndIps(text) {
  const emailRe = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  const ipRe = /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g;
  const found = [];
  const seen = new Set();
  for (const item of [...(text.match(emailRe) || []), ...(text.match(ipRe) || [])]) {
    if (!seen.has(item)) {
      seen.add(item);
      found.push(item);
    }
  }
  if (found.length === 0) {
    throw new Error('未提取到邮箱或 IPv4 地址');
  }
  return {
    result: found.join('\n'),
    label: `已提取 ${found.length} 条邮箱/IP`,
  };
}

export function linesToSqlIn(text) {
  const items = text
    .split(/[\r\n,，;；\t]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (items.length === 0) {
    throw new Error('未识别到可转换的列表项');
  }
  const unique = Array.from(new Set(items));
  const allNumeric = unique.every((item) => /^-?\d+(?:\.\d+)?$/.test(item));
  const formatted = allNumeric
    ? `(${unique.join(', ')})`
    : `(${unique.map((s) => `'${s.replace(/'/g, "''")}'`).join(', ')})`;
  return {
    result: formatted,
    label: `已生成 SQL IN 列表 (${unique.length} 项)`,
  };
}

// ==========================================
// 6. 哈希、生成与颜色转换工具
// ==========================================
async function webCryptoHash(algorithm, text) {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('当前环境不支持 Web Crypto 哈希');
  }
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest(algorithm, data);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashSha256(text) {
  const hex = await webCryptoHash('SHA-256', text);
  return { result: hex, label: 'SHA-256 计算完成' };
}

export async function hashSha1(text) {
  const hex = await webCryptoHash('SHA-1', text);
  return { result: hex, label: 'SHA-1 计算完成' };
}

// 纯 JS 标准 RFC 1321 MD5（完整支持 UTF-8）
function md5LeftRotate(x, c) {
  return (x << c) | (x >>> (32 - c));
}

export function hashMd5(text) {
  const bytes = new TextEncoder().encode(text);
  const bitLen = bytes.length * 8;
  const withOneLen = bytes.length + 1;
  const padZeroLen = (56 - (withOneLen % 64) + 64) % 64;
  const totalLen = withOneLen + padZeroLen + 8;
  const buf = new Uint8Array(totalLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;

  const view = new DataView(buf.buffer);
  view.setUint32(totalLen - 8, bitLen >>> 0, true);
  view.setUint32(totalLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

  const shifts = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i += 1) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let offset = 0; offset < totalLen; offset += 64) {
    const M = new Uint32Array(16);
    for (let j = 0; j < 16; j += 1) {
      M[j] = view.getUint32(offset + j * 4, true);
    }

    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i += 1) {
      let F;
      let g;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      const sum = (A + F + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + md5LeftRotate(sum, shifts[i])) >>> 0;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return {
    result: Array.from(out, (b) => b.toString(16).padStart(2, '0')).join(''),
    label: 'MD5 计算完成',
  };
}

export function generateUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return { result: crypto.randomUUID(), label: '已生成 UUID v4' };
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return {
    result: `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`,
    label: '已生成 UUID v4',
  };
}

export function generateRandomToken() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return { result: hex, label: '已生成 32 位随机 Hex Token' };
}

function clampByte(n) {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) h = ((bn - rn) / d + 2) / 6;
    else h = ((rn - gn) / d + 4) / 6;
  }
  return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
}

function hslToRgb(h, s, l) {
  const hn = ((h % 360) + 360) % 360 / 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  if (sn === 0) {
    const v = clampByte(ln * 255);
    return [v, v, v];
  }
  const hue2rgb = (p, q, t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return [
    clampByte(hue2rgb(p, q, hn + 1 / 3) * 255),
    clampByte(hue2rgb(p, q, hn) * 255),
    clampByte(hue2rgb(p, q, hn - 1 / 3) * 255),
  ];
}

export function parseColorString(raw) {
  const text = (raw || '').trim();
  if (!text) return null;

  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(text);
  if (hexMatch) {
    const h = hexMatch[1];
    if (h.length === 3) {
      return {
        r: Number.parseInt(h[0] + h[0], 16),
        g: Number.parseInt(h[1] + h[1], 16),
        b: Number.parseInt(h[2] + h[2], 16),
        a: 1,
      };
    }
    const r = Number.parseInt(h.slice(0, 2), 16);
    const g = Number.parseInt(h.slice(2, 4), 16);
    const b = Number.parseInt(h.slice(4, 6), 16);
    const a = h.length === 8 ? Number((Number.parseInt(h.slice(6, 8), 16) / 255).toFixed(2)) : 1;
    return { r, g, b, a };
  }

  const rgbMatch =
    /^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(
      text,
    );
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    if (r > 255 || g > 255 || b > 255) return null;
    let a = 1;
    if (rgbMatch[4]) {
      a = rgbMatch[4].endsWith('%')
        ? Number.parseFloat(rgbMatch[4]) / 100
        : Number.parseFloat(rgbMatch[4]);
      a = Math.max(0, Math.min(1, Number(a.toFixed(2))));
    }
    return { r, g, b, a };
  }

  const hslMatch =
    /^hsla?\(\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)%\s*[,\s]\s*(\d+(?:\.\d+)?)%(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(
      text,
    );
  if (hslMatch) {
    const [r, g, b] = hslToRgb(Number(hslMatch[1]), Number(hslMatch[2]), Number(hslMatch[3]));
    let a = 1;
    if (hslMatch[4]) {
      a = hslMatch[4].endsWith('%')
        ? Number.parseFloat(hslMatch[4]) / 100
        : Number.parseFloat(hslMatch[4]);
      a = Math.max(0, Math.min(1, Number(a.toFixed(2))));
    }
    return { r, g, b, a };
  }

  return null;
}

export function convertColor(text) {
  const parsed = parseColorString(text);
  if (!parsed) {
    throw new Error('支持 #RGB / #RRGGBB、rgb()、hsl() 格式，例如 #2563eb');
  }
  const { r, g, b, a } = parsed;
  const hexBase =
    '#' +
    [r, g, b].map((v) => clampByte(v).toString(16).padStart(2, '0')).join('').toUpperCase();
  const hex =
    a < 1 ? hexBase + clampByte(a * 255).toString(16).padStart(2, '0').toUpperCase() : hexBase;
  const rgb = a < 1 ? `rgba(${r}, ${g}, ${b}, ${a})` : `rgb(${r}, ${g}, ${b})`;
  const [h, s, l] = rgbToHsl(r, g, b);
  const hsl = a < 1 ? `hsla(${h}, ${s}%, ${l}%, ${a})` : `hsl(${h}, ${s}%, ${l}%)`;
  return {
    result: `HEX: ${hex}\nRGB: ${rgb}\nHSL: ${hsl}`,
    label: `颜色转换完成 (${hex})`,
  };
}

// ==========================================
// 7. 工具目录与智能内容嗅探
// ==========================================
export const TOOL_CATEGORIES = [
  { id: 'json', label: 'JSON' },
  { id: 'encode', label: '编码' },
  { id: 'time', label: '时间' },
  { id: 'naming', label: '命名' },
  { id: 'clean', label: '清理' },
  { id: 'gen', label: '哈希/生成' },
];

export const TOOL_CATALOG = {
  json: [
    { id: 'json-format', title: 'JSON 美化', desc: '按设定缩进格式化', keywords: 'format pretty beautify', run: jsonFormat },
    { id: 'json-minify', title: 'JSON 压缩', desc: '去除空白转单行', keywords: 'minify compact single', run: jsonMinify },
    { id: 'json-sort', title: 'Key 排序美化', desc: '递归字典序便于 Diff', keywords: 'sort keys diff', run: jsonSortKeys },
    { id: 'json-query', title: 'JSON ↔ Query', desc: '对象与查询参数互转', keywords: 'querystring params url', run: jsonQueryToggle },
    { id: 'json-escape', title: 'JSON 转义', desc: '转义引号与换行符', keywords: 'escape string', run: jsonEscape },
    { id: 'json-unescape', title: 'JSON 反转义', desc: '还原转义字符串', keywords: 'unescape string', run: jsonUnescape },
  ],
  encode: [
    { id: 'jwt-dec', title: 'JWT 解码', desc: '解析 Header/Payload 与过期态', keywords: 'jwt token bearer', run: jwtDecode },
    { id: 'url-parse', title: 'URL 结构解析', desc: '拆解域名路径与 Query', keywords: 'url parse query host', run: urlParse },
    { id: 'b64-enc', title: 'Base64 编码', desc: 'UTF-8 安全编码', keywords: 'base64 encode', run: base64Encode },
    { id: 'b64-dec', title: 'Base64 解码', desc: '兼容 URL-Safe 格式', keywords: 'base64 decode', run: base64Decode },
    { id: 'url-enc', title: 'URL 编码', desc: 'encodeURIComponent', keywords: 'url encode percent', run: urlEncode },
    { id: 'url-dec', title: 'URL 解码', desc: 'decodeURIComponent', keywords: 'url decode percent', run: urlDecode },
    { id: 'unicode-enc', title: '中文 → Unicode', desc: '转为 \\uXXXX 转义', keywords: 'unicode escape', run: unicodeEncode },
    { id: 'unicode-dec', title: 'Unicode → 中文', desc: '还原 \\uXXXX 序列', keywords: 'unicode unescape', run: unicodeDecode },
    { id: 'html-enc', title: 'HTML 实体编码', desc: '转义 < > & 引号', keywords: 'html escape xss', run: htmlEncode },
    { id: 'html-dec', title: 'HTML 实体解码', desc: '还原 &lt; &#x 实体', keywords: 'html unescape', run: htmlDecode },
  ],
  time: [
    { id: 'time-smart', title: '时间戳 ↔ 日期', desc: '自动识别秒/毫秒/日期', keywords: 'timestamp date smart', run: timeSmartConvert },
    { id: 'time-now', title: '插入当前时间', desc: '当前日期 + 秒/毫秒戳', keywords: 'now current clock', allowEmpty: true, run: timeNow },
    { id: 'time-sec', title: '转 10 位秒戳', desc: 'Unix 秒级时间戳', keywords: 'unix seconds 10', run: timeToSec },
    { id: 'time-ms', title: '转 13 位毫秒戳', desc: 'Unix 毫秒时间戳', keywords: 'unix milliseconds 13', run: timeToMs },
    { id: 'time-iso', title: '转 ISO-8601', desc: '标准 UTC ISO 字符串', keywords: 'iso8601 utc', span2: true, run: timeToIso },
  ],
  naming: [
    { id: 'name-camel', title: 'camelCase', desc: '小驼峰命名', keywords: 'camel variable js', run: toCamelCase },
    { id: 'name-pascal', title: 'PascalCase', desc: '大驼峰类名', keywords: 'pascal class type', run: toPascalCase },
    { id: 'name-snake', title: 'snake_case', desc: '下划线命名', keywords: 'snake python sql', run: toSnakeCase },
    { id: 'name-kebab', title: 'kebab-case', desc: '短横线命名', keywords: 'kebab css slug', run: toKebabCase },
    { id: 'name-upper', title: 'UPPER_CASE', desc: '全大写常量', keywords: 'upper constant env', run: toUpperCase },
    { id: 'name-title', title: 'Title Case', desc: '英文标题首字母大写', keywords: 'title heading', run: toTitleCase },
  ],
  clean: [
    { id: 'clean-space', title: '去空行与多余空格', desc: '修剪首尾并整理空白', keywords: 'trim whitespace blank', run: cleanSpacesAndBlankLines },
    { id: 'clean-dedupe', title: '行去重', desc: '保留首次出现顺序', keywords: 'dedupe unique lines', run: dedupeLines },
    { id: 'clean-sort-asc', title: '行自然升序', desc: 'A→Z 与数字顺序排列', keywords: 'sort asc order', run: sortLinesAsc },
    { id: 'clean-sort-desc', title: '行自然降序', desc: 'Z→A 与数字倒序排列', keywords: 'sort desc reverse', run: sortLinesDesc },
    { id: 'clean-sql-in', title: '转 SQL IN 列表', desc: "自动加引号生成 ('a', 'b')", keywords: 'sql in list comma quote', run: linesToSqlIn },
    { id: 'clean-url', title: '提取全部 URL', desc: '去重并逐行输出链接', keywords: 'extract url link http', run: extractUrls },
    { id: 'clean-contact', title: '提取邮箱与 IP', desc: '提取 Email 与 IPv4 地址', keywords: 'extract email ip ipv4', span2: true, run: extractEmailsAndIps },
  ],
  gen: [
    { id: 'gen-sha256', title: 'SHA-256 哈希', desc: '64 位十六进制摘要', keywords: 'hash sha256 digest', run: hashSha256 },
    { id: 'gen-md5', title: 'MD5 哈希', desc: '32 位摘要（UTF-8）', keywords: 'hash md5 digest', run: hashMd5 },
    { id: 'gen-sha1', title: 'SHA-1 哈希', desc: '40 位十六进制摘要', keywords: 'hash sha1 digest', run: hashSha1 },
    { id: 'gen-color', title: '颜色格式互转', desc: 'HEX / RGB / HSL 互转', keywords: 'color hex rgb hsl', run: convertColor },
    { id: 'gen-uuid', title: '生成 UUID v4', desc: '密码学随机标准 UUID', keywords: 'uuid guid random', allowEmpty: true, run: generateUuid },
    { id: 'gen-token', title: '随机 32 位 Token', desc: '128-bit 随机 Hex 密钥', keywords: 'token secret hex random', allowEmpty: true, run: generateRandomToken },
  ],
};

export function findToolById(toolId) {
  for (const cat of Object.keys(TOOL_CATALOG)) {
    const found = TOOL_CATALOG[cat].find((t) => t.id === toolId);
    if (found) return { ...found, category: cat };
  }
  return null;
}

export function getAllTools() {
  const list = [];
  for (const cat of TOOL_CATEGORIES) {
    const items = TOOL_CATALOG[cat.id] || [];
    for (const item of items) {
      list.push({ ...item, category: cat.id, categoryLabel: cat.label });
    }
  }
  return list;
}

export async function runToolById(toolId, input, options) {
  const tool = findToolById(toolId);
  if (!tool) {
    throw new Error(`未知工具 ID: ${toolId}`);
  }
  const text = typeof input === 'string' ? input : '';
  if (!tool.allowEmpty && !text.trim()) {
    throw new Error('请先读取剪贴板或输入文本');
  }
  const raw = await tool.run(text, options || {});
  if (raw && typeof raw === 'object' && typeof raw.result === 'string') {
    return {
      tool,
      result: raw.result,
      label: raw.label || `${tool.title}完成`,
    };
  }
  return {
    tool,
    result: String(raw),
    label: `${tool.title}完成`,
  };
}

// 智能内容嗅探：识别文本类型并推荐 1~2 个一键动作
export function inspectText(text) {
  const val = typeof text === 'string' ? text : '';
  const trimmed = val.trim();
  const charCount = val.length;
  const lineCount = val.length === 0 ? 0 : val.split(/\r\n|\r|\n/).length;
  const byteCount = new TextEncoder().encode(val).length;

  const base = {
    charCount,
    lineCount,
    byteCount,
    kind: 'empty',
    label: '就绪',
    colorPreview: null,
    suggestions: [],
  };

  if (!trimmed) return base;

  // 1. JWT Token
  const jwtCandidate = trimmed.replace(/^Bearer\s+/i, '');
  if (/^[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*$/.test(jwtCandidate)) {
    try {
      const hdr = JSON.parse(base64Decode(jwtCandidate.split('.')[0]));
      if (hdr && typeof hdr === 'object' && (hdr.alg || hdr.typ)) {
        return {
          ...base,
          kind: 'jwt',
          label: `JWT (${hdr.alg || 'Token'})`,
          suggestions: [{ toolId: 'jwt-dec', label: '解码 JWT' }],
        };
      }
    } catch {
      // 非 JWT，继续向下检测
    }
  }

  // 2. 颜色值
  const color = parseColorString(trimmed);
  if (color) {
    return {
      ...base,
      kind: 'color',
      label: '颜色值',
      colorPreview: `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a})`,
      suggestions: [{ toolId: 'gen-color', label: 'HEX/RGB/HSL' }],
    };
  }

  // 3. 时间戳
  if (/^-?\d{10}$/.test(trimmed)) {
    return {
      ...base,
      kind: 'timestamp_sec',
      label: '10位秒时间戳',
      suggestions: [
        { toolId: 'time-smart', label: '转日期' },
        { toolId: 'time-iso', label: '转 ISO' },
      ],
    };
  }
  if (/^-?\d{13}$/.test(trimmed)) {
    return {
      ...base,
      kind: 'timestamp_ms',
      label: '13位毫秒时间戳',
      suggestions: [
        { toolId: 'time-smart', label: '转日期' },
        { toolId: 'time-sec', label: '转10位秒' },
      ],
    };
  }

  // 4. JSON（区分单行压缩与多行美化）
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      const parsed = JSON.parse(trimmed);
      const isObj = parsed !== null && !Array.isArray(parsed) && typeof parsed === 'object';
      const isMultiline = trimmed.includes('\n');
      return {
        ...base,
        kind: 'json',
        label: isObj ? 'JSON 对象' : 'JSON 数组',
        suggestions: isMultiline
          ? [
              { toolId: 'json-minify', label: '压缩 JSON' },
              { toolId: 'json-sort', label: '键排序' },
            ]
          : [
              { toolId: 'json-format', label: '美化 JSON' },
              { toolId: 'json-sort', label: '键排序' },
            ],
      };
    } catch {
      return {
        ...base,
        kind: 'json_invalid',
        label: '疑似非法 JSON',
        suggestions: [{ toolId: 'json-format', label: '诊断错位' }],
      };
    }
  }

  // 5. URL（区分是否含查询参数或编码字符）
  if (/^https?:\/\/\S+$/i.test(trimmed)) {
    const suggestions = [{ toolId: 'url-parse', label: '解析 URL' }];
    if (/%[0-9a-fA-F]{2}/.test(trimmed)) {
      suggestions.unshift({ toolId: 'url-dec', label: 'URL 解码' });
    } else if (trimmed.includes('?')) {
      suggestions.push({ toolId: 'json-query', label: '提取 Query' });
    }
    return {
      ...base,
      kind: 'url',
      label: 'URL 链接',
      suggestions: suggestions.slice(0, 2),
    };
  }

  // 6. 转义 JSON 字符串或 Unicode 转义
  if (/\\u[0-9a-fA-F]{4}/.test(trimmed)) {
    return {
      ...base,
      kind: 'unicode',
      label: 'Unicode 转义',
      suggestions: [{ toolId: 'unicode-dec', label: '还原中文' }],
    };
  }
  if (/\\"/.test(trimmed) && (trimmed.includes('{') || trimmed.startsWith('"'))) {
    return {
      ...base,
      kind: 'escaped_json',
      label: '转义字符串',
      suggestions: [{ toolId: 'json-unescape', label: '反转义' }],
    };
  }

  // 7. 含 URL 百分号编码文本
  if (/%[0-9a-fA-F]{2}/.test(trimmed) && !/\s/.test(trimmed)) {
    return {
      ...base,
      kind: 'urlencoded',
      label: 'URL 编码串',
      suggestions: [{ toolId: 'url-dec', label: 'URL 解码' }],
    };
  }

  // 8. Query 参数串（如 a=1&b=2）
  if (/^[^=\s&]+=[^&\s]*(?:&[^=\s&]+=[^&\s]*)+$/.test(trimmed)) {
    return {
      ...base,
      kind: 'query',
      label: 'Query 参数',
      suggestions: [{ toolId: 'json-query', label: '转 JSON' }],
    };
  }

  // 9. 日期时间
  if (/^\d{4}[-/年]\d{1,2}[-/月]\d{1,2}/.test(trimmed)) {
    return {
      ...base,
      kind: 'datetime',
      label: '日期时间',
      suggestions: [
        { toolId: 'time-sec', label: '转秒戳' },
        { toolId: 'time-ms', label: '转毫秒戳' },
      ],
    };
  }

  // 10. UUID
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)) {
    return {
      ...base,
      kind: 'uuid',
      label: 'UUID',
      suggestions: [{ toolId: 'gen-uuid', label: '新 UUID' }],
    };
  }

  // 11. 十六进制摘要（MD5 / SHA-1 / SHA-256）
  const HEX_DIGEST_LABELS = { 32: 'MD5 摘要 / Hex Token', 40: 'SHA-1 摘要', 64: 'SHA-256 摘要' };
  if (/^[0-9a-f]+$/i.test(trimmed) && HEX_DIGEST_LABELS[trimmed.length]) {
    return {
      ...base,
      kind: 'hex_digest',
      label: HEX_DIGEST_LABELS[trimmed.length],
      suggestions: [{ toolId: 'name-upper', label: '转大写' }],
    };
  }

  // 12. 疑似 Base64（长度 >= 12，4 的倍数或带 = 填充，且解码后是可读 UTF-8 文本）
  if (
    trimmed.length >= 12 &&
    trimmed.length <= 8192 &&
    /^[A-Za-z0-9+/=_-]+$/.test(trimmed) &&
    (trimmed.endsWith('=') || trimmed.length % 4 === 0) &&
    /[+/=_-]/.test(trimmed)
  ) {
    try {
      const decoded = base64Decode(trimmed);
      if (decoded && !/[\x00-\x08\x0E-\x1F]/.test(decoded)) {
        return {
          ...base,
          kind: 'base64',
          label: '疑似 Base64',
          suggestions: [{ toolId: 'b64-dec', label: 'Base64 解码' }],
        };
      }
    } catch {
      // 忽略
    }
  }

  // 13. 多行文本检测
  if (lineCount >= 3) {
    return {
      ...base,
      kind: 'multiline',
      label: `多行文本 (${lineCount}行)`,
      suggestions: [
        { toolId: 'clean-dedupe', label: '行去重' },
        { toolId: 'clean-sql-in', label: 'SQL IN' },
      ],
    };
  }

  return {
    ...base,
    kind: 'text',
    label: '文本',
    suggestions: [],
  };
}
