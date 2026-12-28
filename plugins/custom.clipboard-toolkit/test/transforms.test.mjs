import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  TOOL_CATALOG,
  base64Decode,
  base64Encode,
  cleanSpacesAndBlankLines,
  convertColor,
  dedupeLines,
  extractEmailsAndIps,
  extractUrls,
  generateRandomToken,
  generateUuid,
  getAllTools,
  hashMd5,
  hashSha1,
  hashSha256,
  htmlDecode,
  htmlEncode,
  inspectText,
  jsonEscape,
  jsonFormat,
  jsonMinify,
  jsonQueryToggle,
  jsonSortKeys,
  jsonUnescape,
  jwtDecode,
  linesToSqlIn,
  runToolById,
  sortLinesAsc,
  sortLinesDesc,
  timeSmartConvert,
  timeToIso,
  timeToMs,
  timeToSec,
  toCamelCase,
  toKebabCase,
  toPascalCase,
  toSnakeCase,
  toTitleCase,
  toUpperCase,
  unicodeDecode,
  unicodeEncode,
  urlDecode,
  urlEncode,
  urlParse,
} from '../src/transforms.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('manifest busContract toolId 枚举与 TOOL_CATALOG 完全一致', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const transformApi = manifest.contributes.cardTypes[0].busContract.apis.find(
    (api) => api.id === 'clipboard_toolkit.transform',
  );
  assert.ok(transformApi, '缺少 clipboard_toolkit.transform API 声明');
  const manifestIds = [...transformApi.inputSchema.properties.toolId.enum].sort();
  const catalogIds = getAllTools().map((t) => t.id).sort();
  assert.deepEqual(manifestIds, catalogIds);
  assert.equal(catalogIds.length, 40);
});

test('JSON 格式化、压缩、键排序、转义与 Query 互转', () => {
  const raw = '{"b":1,"a":{"d":4,"c":3}}';
  assert.equal(jsonFormat(raw, { jsonIndent: '2' }), '{\n  "b": 1,\n  "a": {\n    "d": 4,\n    "c": 3\n  }\n}');
  assert.equal(jsonFormat(raw, { jsonIndent: 'tab' }), '{\n\t"b": 1,\n\t"a": {\n\t\t"d": 4,\n\t\t"c": 3\n\t}\n}');
  assert.equal(jsonMinify('{\n  "a": 1\n}'), '{"a":1}');

  const sorted = jsonSortKeys(raw, { jsonIndent: '2' });
  assert.equal(sorted.result, '{\n  "a": {\n    "c": 3,\n    "d": 4\n  },\n  "b": 1\n}');

  const escaped = jsonEscape('hello "deck"\nline2');
  assert.equal(escaped, 'hello \\"deck\\"\\nline2');
  assert.equal(jsonUnescape(escaped), 'hello "deck"\nline2');
  assert.equal(jsonUnescape(`"${escaped}"`), 'hello "deck"\nline2');

  const query = jsonQueryToggle('{"name":"测试","tag":["a","b"]}');
  assert.equal(query.result, 'name=%E6%B5%8B%E8%AF%95&tag=a&tag=b');
  const backJson = jsonQueryToggle('https://example.com/api?name=%E6%B5%8B%E8%AF%95&tag=a&tag=b');
  assert.deepEqual(JSON.parse(backJson.result), { name: '测试', tag: ['a', 'b'] });
});

test('编解码、JWT 与 URL 解析', () => {
  const utf8 = 'Deck Pane 瑞士军刀 🚀';
  const b64 = base64Encode(utf8);
  assert.equal(base64Decode(b64), utf8);
  // URL-Safe Base64 无 padding
  assert.equal(base64Decode(b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')), utf8);

  const encUrl = urlEncode('a=1&b=你好');
  assert.equal(urlDecode(encUrl), 'a=1&b=你好');

  const uni = unicodeEncode('Hi 中文');
  assert.equal(uni, 'Hi \\u4e2d\\u6587');
  assert.equal(unicodeDecode(uni), 'Hi 中文');
  assert.equal(unicodeDecode('\\u{1F680} \\u{110000} \\u{FFFFFF}'), '🚀 \\u{110000} \\u{FFFFFF}');

  const html = htmlEncode('<div class="a">&\'x\'</div>');
  assert.equal(html, '&lt;div class=&quot;a&quot;&gt;&amp;&#39;x&#39;&lt;/div&gt;');
  assert.equal(htmlDecode(html), '<div class="a">&\'x\'</div>');
  assert.equal(htmlDecode('&#x1F680; &#xFFFFFF; &#9999999;'), '🚀 &#xFFFFFF; &#9999999;');

  // 构造标准 JWT
  const header = base64Encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).replace(/=+$/, '');
  const payload = base64Encode(JSON.stringify({ sub: 'u1', iat: 1735689600, exp: 1893456000 })).replace(/=+$/, '');
  const jwt = `Bearer ${header}.${payload}.signature_part_123456`;
  const decodedJwt = JSON.parse(jwtDecode(jwt, { timezoneMode: 'beijing' }).result);
  assert.equal(decodedJwt.header.alg, 'HS256');
  assert.equal(decodedJwt.payload.sub, 'u1');
  assert.equal(decodedJwt._timeInfo.issuedAt, '2025-01-01 08:00:00');

  const parsedUrl = JSON.parse(urlParse('https://deckpane.dev:8443/api/v1?q=hello&tag=1&tag=2#top').result);
  assert.equal(parsedUrl.hostname, 'deckpane.dev');
  assert.equal(parsedUrl.port, '8443');
  assert.deepEqual(parsedUrl.query, { q: 'hello', tag: ['1', '2'] });
  assert.equal(parsedUrl.hash, '#top');
});

test('多时区时间转换', () => {
  assert.equal(timeSmartConvert('1735689600', { timezoneMode: 'beijing' }).result, '2025-01-01 08:00:00');
  assert.equal(timeSmartConvert('1735689600', { timezoneMode: 'utc' }).result, '2025-01-01 00:00:00');
  assert.equal(timeToSec('2025-01-01 08:00:00', { timezoneMode: 'beijing' }), '1735689600');
  assert.equal(timeToMs('2025-01-01 08:00:00.250', { timezoneMode: 'beijing' }), '1735689600250');
  assert.equal(timeToIso('1735689600'), '2025-01-01T00:00:00.000Z');
});

test('6 种命名风格逐行转换', () => {
  const input = 'user_profile_id\nHTTPResponseCode';
  assert.equal(toCamelCase(input), 'userProfileId\nhttpResponseCode');
  assert.equal(toPascalCase(input), 'UserProfileId\nHttpResponseCode');
  assert.equal(toSnakeCase(input), 'user_profile_id\nhttp_response_code');
  assert.equal(toKebabCase(input), 'user-profile-id\nhttp-response-code');
  assert.equal(toUpperCase(input), 'USER_PROFILE_ID\nHTTP_RESPONSE_CODE');
  assert.equal(toTitleCase(input), 'User Profile Id\nHttp Response Code');
});

test('文本清理、排序、提取与 SQL IN 生成', () => {
  assert.equal(cleanSpacesAndBlankLines('\n  a   b  \n\n\n  c \n'), 'a b\n\nc');
  assert.equal(dedupeLines('a\nb\na\nc').result, 'a\nb\nc');
  assert.equal(sortLinesAsc('item10\nitem2\nitem1').result, 'item1\nitem2\nitem10');
  assert.equal(sortLinesDesc('item1\nitem2\nitem10').result, 'item10\nitem2\nitem1');

  const urls = extractUrls('访问 https://a.com/x, 以及 https://b.dev/y?k=1。重复 https://a.com/x');
  assert.equal(urls.result, 'https://a.com/x\nhttps://b.dev/y?k=1');

  const contacts = extractEmailsAndIps('ops@deckpane.dev 192.168.1.10 10.0.0.1 ops@deckpane.dev');
  assert.equal(contacts.result, 'ops@deckpane.dev\n192.168.1.10\n10.0.0.1');

  assert.equal(linesToSqlIn('101\n102\n101').result, '(101, 102)');
  assert.equal(linesToSqlIn("alice\nbob's\nalice").result, "('alice', 'bob''s')");
});

test('哈希（MD5/SHA-1/SHA-256）、生成器与颜色互转', async () => {
  assert.equal(hashMd5('hello').result, '5d41402abc4b2a76b9719d911017c592');
  assert.equal(hashMd5('你好').result, '7eca689f0d3389d9dea66ae112e5cfd7');
  assert.equal((await hashSha1('hello')).result, 'aaf4c61ddcc5e8a2dabede0f3b482cd9aea9434d');
  assert.equal(
    (await hashSha256('hello')).result,
    '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
  );

  const uuid = generateUuid().result;
  assert.match(uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  const token = generateRandomToken().result;
  assert.match(token, /^[0-9a-f]{32}$/);

  const colorOut = convertColor('#2563eb').result;
  assert.ok(colorOut.includes('HEX: #2563EB'));
  assert.ok(colorOut.includes('RGB: rgb(37, 99, 235)'));
  assert.ok(colorOut.includes('HSL: hsl(221, 83%, 53%)'));
});

test('智能内容嗅探与 runToolById 调度', async () => {
  const tsInfo = inspectText('1735689600');
  assert.equal(tsInfo.kind, 'timestamp_sec');
  assert.equal(tsInfo.suggestions[0].toolId, 'time-smart');

  const jsonInfo = inspectText('{"a":1}');
  assert.equal(jsonInfo.kind, 'json');
  assert.equal(jsonInfo.suggestions[0].toolId, 'json-format');

  const colorInfo = inspectText('#38bdf8');
  assert.equal(colorInfo.kind, 'color');
  assert.equal(colorInfo.colorPreview, 'rgba(56, 189, 248, 1)');

  const res = await runToolById('gen-md5', 'hello');
  assert.equal(res.result, '5d41402abc4b2a76b9719d911017c592');
  assert.equal(inspectText(res.result).kind, 'hex_digest');
  assert.equal(
    inspectText('2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824').label,
    'SHA-256 摘要',
  );

  await assert.rejects(() => runToolById('unknown-tool', 'x'), /未知工具/);
  assert.ok(Object.keys(TOOL_CATALOG).length === 6);
});
