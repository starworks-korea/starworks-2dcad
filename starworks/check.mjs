// 게시 전 자동 시험: node starworks/check.mjs [dist/site]
// 실제 크롬에서 명령어로 그리고, 저장한 DWG를 다른 프로그램(LibreDWG)으로 다시 읽어 확인합니다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(process.argv[2] ?? 'dist/site');
const base = '/starworks-2dcad/';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((q, r) => {
  const url = decodeURIComponent(q.url.split('?')[0]);
  // 홈페이지에 있는 AI 연결 파일 자리. 받은 함수를 시험에서 직접 부릅니다.
  if (url === '/tools/starcad-mcp/swlink.js') return r.writeHead(200, { 'content-type': 'text/javascript' }).end('window.SWLink = { serve: (app, run) => { window.aiTool = run; } };');
  const file = path.join(root, url.slice(base.length) || 'index.html');
  if (!url.startsWith(base) || !file.startsWith(root) || !fs.existsSync(file)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(r);
}).listen(0);
const origin = `http://localhost:${server.address().port}`;

const results = [];
const test = (name, ok, note = '') => { results.push(ok); console.log(`${ok ? '통과' : '실패'}  ${name}${note ? '  — ' + note : ''}`); };

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, locale: 'ko-KR' });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
const outside = new Set(), missing = new Set(), crashes = [];
page.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(origin)) outside.add(r.url()); });
page.on('response', (r) => { if (r.status() === 404) missing.add(new URL(r.url()).pathname); });
page.on('pageerror', (e) => crashes.push(String(e).slice(0, 200)));
await page.addInitScript(() => localStorage.setItem('opencadstudio.automation', '1'));
await page.goto(origin + base);
await page.evaluate(() => window.ocsControl.ready.then(() => 1));
await page.waitForTimeout(2500);
await page.screenshot({ path: 'check-start.png' });

let n = 0;
const ask = (q) => page.evaluate((q) => window.ocsControl.request(q, { timeoutMs: 60000 }), { request_id: `check${++n}`, ...q });
const enter = async (...lines) => {
  for (const s of lines) { await page.keyboard.type(s, { delay: 20 }); await page.keyboard.press('Enter'); await page.waitForTimeout(300); }
};
const esc = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(200); };
const docId = async () => (await ask({ op: 'state' })).document_id;
const save = async (format) => {
  const r = await ask({ op: 'save', name: `t.${format}`, target_format: format, target_version: 'AC1032', document_id: await docId() });
  if (!r.result?.data_base64) throw new Error('저장 실패: ' + JSON.stringify(r).slice(0, 300));
  return Buffer.from(r.result.data_base64, 'base64');
};

const fresh = await ask({ op: 'new' });
if (!fresh.ok) { console.log('새 도면 요청 응답', JSON.stringify(fresh).slice(0, 200)); }
await page.waitForTimeout(3000);
// 시험용 컴퓨터에는 그래픽카드가 없어 안내 창이 뜹니다. 닫고 시작합니다.
await page.keyboard.press('Escape'); await page.waitForTimeout(500);
await page.mouse.move(900, 500);
await esc();
await enter('L', '0,0', '@200,0', '@0,100', '@-200,0', 'c', 'C', '100,50', '30');
await enter('REC', '20,20', '@40,20', 'A', '0,150', '50,180', '100,150', 'DLI', '0,0', '200,0', '100,-20');
await enter('TEXT', '20,75', '8', '0');
await page.waitForTimeout(500);
for (const ch of '한글치수') {
  await cdp.send('Input.imeSetComposition', { text: ch, selectionStart: 1, selectionEnd: 1 });
  await page.waitForTimeout(60);
  await cdp.send('Input.insertText', { text: ch });
  await page.waitForTimeout(60);
}
await page.keyboard.type(' A1');
await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
await esc();
await enter('Z', 'E');
await page.waitForTimeout(1500);
await page.screenshot({ path: 'check-draw.png' });

const dir = fileURLToPath(new URL('./node_modules/@mlightcad/libredwg-web', import.meta.url));
const lib = await import(pathToFileURL(path.join(dir, 'dist/libredwg-web.js')));
const reader = await lib.LibreDwg.create(path.join(dir, 'wasm'));
const entities = (dwg) => reader.convert(reader.dwg_read_data(dwg.buffer.slice(dwg.byteOffset, dwg.byteOffset + dwg.length), 0)).entities;
const count = (list) => list.reduce((c, e) => ((c[e.type] = (c[e.type] ?? 0) + 1), c), {});

const drawn = entities(await save('dwg'));
const c = count(drawn);
test('명령어 작도 → DWG 저장', c.LINE === 4 && c.CIRCLE === 1 && c.ARC === 1 && c.LWPOLYLINE === 1 && c.DIMENSION === 1, JSON.stringify(c));
const radius = drawn.find((e) => e.type === 'CIRCLE')?.radius;
test('원 반지름 30', Math.abs(radius - 30) < 1e-9, String(radius));
const text = drawn.find((e) => e.type === 'TEXT')?.text;
test('한글 입력', (text?.text ?? text) === '한글치수 A1', String(text?.text ?? text));

const dirty = async () => (await ask({ op: 'state' })).documents.find((d) => !d.start)?.dirty;
await enter('L', '0,-50', '50,-50', '');
const copy = await ask({ op: 'save', name: 't.dxf', target_format: 'dxf', target_version: 'AC1032', keep_dirty: true, document_id: await docId() });
test('CAM 으로 보내도 저장 안 한 표시 유지', copy.ok && await dirty() === true, String(await dirty()));
await enter('U');
test('CAM 단추', await page.locator('#sw-cam-btn').isVisible());

const dxf = await save('dxf');
const opened = await ask({ op: 'open', name: 'again.dxf', data_base64: dxf.toString('base64') });
await page.waitForTimeout(1500);
test('새 도면 단위 mm', /\$INSUNITS\r?\n\s*70\r?\n\s*4\r?\n/.test(dxf.toString('latin1')));
const again = opened.ok ? count(entities(await save('dwg'))) : {};
test('DXF 저장 → 다시 열기', JSON.stringify(again) === JSON.stringify(c), JSON.stringify(again));
const ai = await page.evaluate(async () => {
  try { const r = await window.aiTool('draft_run', { commands: ['CIRCLE 300,300 12.5'] }); return { text: r.text, read: (await window.aiTool('draft_read', {})).text }; } catch (e) { return { error: String(e) }; }
});
test('AI 연결: 명령으로 그리고 읽기', !ai.error && /12\.5/.test(ai.read ?? ''), ai.error ?? '');
test('외부 접속 없음', outside.size === 0, [...outside].slice(0, 5).join(' '));
test('빠진 파일 없음', missing.size === 0, [...missing].join(' '));
test('실행 오류 없음', crashes.length === 0, crashes.slice(0, 3).join(' | '));

const ko = fs.readFileSync('locales/ko-KR/opencadstudio.ftl', 'utf8');
test('번역 파일 있음', ko.length > 100000);
await browser.close();
server.close();
if (results.includes(false)) { console.log('검사 실패: 게시하지 않습니다.'); process.exit(1); }
console.log('모든 검사 통과');
process.exit(0);
