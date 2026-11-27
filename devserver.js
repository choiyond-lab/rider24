// 개발 서버 (2026-11-24): python -m http.server 대신. 하는 일은 같다(던전가자 폴더 전체를 그대로 보여 줌) + 🐞 버그 제보 저장 API
//   node 라이더24시/새월드맵/devserver.js [포트=8765] [루트=현재 폴더]
//   GET    /__bugs              → 버그 목록 (버그리포트/BUG-0001.json …)
//   POST   /__bugs              → 새 제보 { …, shot: 'data:image/jpeg;base64,…' } → BUG-000N.json + BUG-000N.jpg
//   PATCH  /__bugs/BUG-0001     → 고치기 (resolved·fixNote·comment·category)
//   DELETE /__bugs/BUG-0001     → 버그리포트/지운것/ 으로 옮김
//   바뀔 때마다 버그리포트/목록.md (체크리스트) 를 다시 쓴다
//   POST   /__tests             → 🤖 자동 테스트 결과 (autotest.js) → 테스트결과/RUN-날짜-시각-seed.json + 화면 .jpg
//   GET    /__tests             → 테스트 결과 파일 목록
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = +process.argv[2] || 8765;
const ROOT = path.resolve(process.argv[3] || process.cwd());
const BUGS = path.join(__dirname, '버그리포트');
const TESTS = path.join(__dirname, '테스트결과');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.wasm': 'application/wasm',
};

/* ---------- 버그 제보 ---------- */
const ID_RE = /^BUG-\d{4,}$/;
const lt = iso => { if (!iso) return ''; const d = new Date(iso), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
function bugList() {
  if (!fs.existsSync(BUGS)) return [];
  return fs.readdirSync(BUGS).filter(f => /^BUG-\d+\.json$/.test(f)).map(f => { try { return JSON.parse(fs.readFileSync(path.join(BUGS, f), 'utf8')); } catch (e) { return null; } })
    .filter(Boolean).sort((a, b) => a.id < b.id ? -1 : 1);
}
function nextId() {
  let n = 0;
  for (const dir of [BUGS, path.join(BUGS, '지운것')]) if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) { const m = /^BUG-(\d+)\.json$/.exec(f); if (m) n = Math.max(n, +m[1]); }
  return 'BUG-' + String(n + 1).padStart(4, '0');
}
const writeBug = b => fs.writeFileSync(path.join(BUGS, b.id + '.json'), JSON.stringify(b, null, 2), 'utf8');
function writeIndex() {
  const L = bugList(), open = L.filter(b => !b.resolved), done = L.filter(b => b.resolved);
  const line = b => {
    const g = b.game || {}, loc = g.where ? `${g.where} (${Math.round(g.x)}, ${Math.round(g.z)})` : g.x != null ? `(${Math.round(g.x)}, ${Math.round(g.z)})` : '';
    return `- [${b.resolved ? 'x' : ' '}] **${b.id}** · ${lt(b.at)} · ${b.category || '기타'} · ${loc}\n  - ${String(b.comment || '(코멘트 없음)').replace(/\n/g, ' ')}${b.shot ? `\n  - 화면: ${b.shot}` : ''}${b.fixNote ? `\n  - ✅ 처리: ${b.fixNote}` : ''}`;
  };
  const md = `# 🐞 버그 제보 목록\n\n게임에서 F9(또는 Tab 메뉴 › 🐞 버그)로 제보한 것들. 한 건 = BUG-000N.json (+ .jpg 화면). 관리 화면: 버그리포트.html\n\n미해결 ${open.length}건 · 해결 ${done.length}건 (최종 갱신 ${new Date().toLocaleString('ko-KR')})\n\n## 미해결\n${open.map(line).join('\n') || '(없음)'}\n\n## 해결됨\n${done.map(line).join('\n') || '(없음)'}\n`;
  fs.writeFileSync(path.join(BUGS, '목록.md'), md, 'utf8');
}
function body(req) { return new Promise((res, rej) => { const ch = []; let n = 0; req.on('data', c => { n += c.length; if (n > 12e6) { rej(new Error('too big')); req.destroy(); } else ch.push(c); }); req.on('end', () => res(Buffer.concat(ch).toString('utf8'))); req.on('error', rej); }); }
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
async function bugApi(req, res, rest) {
  fs.mkdirSync(BUGS, { recursive: true });
  if (req.method === 'GET' && !rest) return json(res, 200, bugList());
  if (req.method === 'POST' && !rest) {
    const b = JSON.parse(await body(req)), id = nextId(), shot = b.shot; delete b.shot;
    const bug = Object.assign({ id, at: new Date().toISOString(), resolved: false, fixNote: '' }, b, { id });
    if (typeof shot === 'string' && shot.startsWith('data:image/')) {
      const ext = shot.startsWith('data:image/png') ? '.png' : '.jpg';
      fs.writeFileSync(path.join(BUGS, id + ext), Buffer.from(shot.split(',')[1], 'base64')); bug.shot = id + ext;
    }
    writeBug(bug); writeIndex();
    console.log(`[버그] ${id} ${bug.category || ''} ${String(bug.comment || '').slice(0, 40)}`);
    return json(res, 200, { id });
  }
  const id = rest; if (!ID_RE.test(id || '')) return json(res, 400, { error: 'bad id' });
  const f = path.join(BUGS, id + '.json'); if (!fs.existsSync(f)) return json(res, 404, { error: 'not found' });
  if (req.method === 'PATCH') {
    const up = JSON.parse(await body(req)), bug = JSON.parse(fs.readFileSync(f, 'utf8'));
    for (const k of ['resolved', 'fixNote', 'comment', 'category']) if (k in up) bug[k] = up[k];
    if ('resolved' in up) bug.resolvedAt = up.resolved ? new Date().toISOString() : null;
    writeBug(bug); writeIndex(); return json(res, 200, bug);
  }
  if (req.method === 'DELETE') {
    const dd = path.join(BUGS, '지운것'); fs.mkdirSync(dd, { recursive: true });
    for (const ext of ['.json', '.jpg', '.png']) { const p = path.join(BUGS, id + ext); if (fs.existsSync(p)) fs.renameSync(p, path.join(dd, id + ext)); }
    writeIndex(); return json(res, 200, { ok: true });
  }
  json(res, 405, { error: 'method' });
}

/* ---------- 🤖 자동 테스트 결과 ---------- */
async function testApi(req, res) {
  fs.mkdirSync(TESTS, { recursive: true });
  if (req.method === 'GET') return json(res, 200, fs.readdirSync(TESTS).filter(f => /^(RUN|ECON)-.*\.json$/.test(f)).sort());
  if (req.method !== 'POST') return json(res, 405, { error: 'method' });
  const R = JSON.parse(await body(req)), d = new Date(), p = n => String(n).padStart(2, '0');
  const id = `${R.kind === 'econ' ? 'ECON-' + String(R.style || '').replace(/[^\w가-힣]/g, '') + '-' : 'RUN-'}${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-s${R.seed}`;
  (R.shots || []).forEach((s, i) => {
    if (typeof s.data === 'string' && s.data.startsWith('data:image/')) { const f = `${id}-${i + 1}.jpg`; fs.writeFileSync(path.join(TESTS, f), Buffer.from(s.data.split(',')[1], 'base64')); s.file = f; }
    delete s.data;
  });
  R.id = id;
  fs.writeFileSync(path.join(TESTS, id + '.json'), JSON.stringify(R, null, 2), 'utf8');
  console.log(`[테스트] ${id} ${R.summary || ''}`);
  json(res, 200, { id });
}

/* ---------- 🎨 가공한 그림 저장 (art/에셋가공.html) — POST /__asset { path: 'art/npc/x.png', data: 'data:image/png;base64,…' } ---------- */
async function assetApi(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'method' });
  const b = JSON.parse(await body(req)), rel = String(b.path || '').replace(/\\/g, '/');
  if (!/^art\/(npc|bg|acc|icon|tex|_webp\/npc|_webp\/bg|_webp\/icon|_webp\/tex)\/[\w.-]+\.(png|webp|json)$/.test(rel)) return json(res, 400, { error: 'bad path' });
  const fp = path.join(__dirname, rel); fs.mkdirSync(path.dirname(fp), { recursive: true });
  if (rel.endsWith('.json')) fs.writeFileSync(fp, JSON.stringify(b.data, null, 1), 'utf8');
  if (rel === 'art/acc/layout.json') fs.writeFileSync(fp.replace(/\.json$/, '.js'), "// 자동으로 만든 파일 — art/acc/layout.json 과 같은 값 (파일로 열었을 때(file://) fetch 가 막혀도 조합 위치가 적용되게). 고치려면 조합콘솔에서 저장\n" + 'window.ACC_LAYOUT = ' + JSON.stringify(b.data) + ';\n', 'utf8');   // 파일로 열었을 때용 (acccompose.js)
  else fs.writeFileSync(fp, Buffer.from(String(b.data).split(',')[1], 'base64'));
  json(res, 200, { ok: true, path: rel });
}

/* ---------- 정적 파일 (python http.server 처럼) ---------- */
function serveStatic(req, res, urlPath) {
  let rel; try { rel = decodeURIComponent(urlPath); } catch (e) { res.writeHead(400); return res.end('bad url'); }
  const fp = path.join(ROOT, rel);
  if (!fp.startsWith(ROOT)) { res.writeHead(403); return res.end('forbidden'); }
  fs.stat(fp, (err, st) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('404 Not Found'); }
    if (st.isDirectory()) {
      if (!urlPath.endsWith('/')) { res.writeHead(301, { Location: urlPath + '/' }); return res.end(); }
      const idx = path.join(fp, 'index.html');
      if (fs.existsSync(idx)) return sendFile(req, res, idx, fs.statSync(idx));
      const items = fs.readdirSync(fp, { withFileTypes: true }).map(d => d.name + (d.isDirectory() ? '/' : ''));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(`<!doctype html><meta charset="utf-8"><title>${rel}</title><h1>${rel}</h1><ul>${items.map(n => `<li><a href="${encodeURIComponent(n.replace(/\/$/, '')) + (n.endsWith('/') ? '/' : '')}">${n}</a></li>`).join('')}</ul>`);
    }
    sendFile(req, res, fp, st);
  });
}
function sendFile(req, res, fp, st) {
  const type = MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream';
  const head = { 'Content-Type': type, 'Last-Modified': st.mtime.toUTCString(), 'Cache-Control': 'no-cache', 'Accept-Ranges': 'bytes' };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && st.size) {
    const a = range[1] ? +range[1] : st.size - +range[2], b = range[1] && range[2] ? Math.min(+range[2], st.size - 1) : st.size - 1;
    if (a >= st.size || a > b) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, Object.assign(head, { 'Content-Range': `bytes ${a}-${b}/${st.size}`, 'Content-Length': b - a + 1 }));
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(fp, { start: a, end: b }).pipe(res);
  }
  const ims = req.headers['if-modified-since'];
  if (ims && new Date(ims) >= new Date(st.mtime.toUTCString())) { res.writeHead(304, head); return res.end(); }
  res.writeHead(200, Object.assign(head, { 'Content-Length': st.size }));
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(fp).pipe(res);
}

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    const m = /^\/__bugs(?:\/([^/]+))?\/?$/.exec(u.pathname);
    if (m) return await bugApi(req, res, m[1] && decodeURIComponent(m[1]));
    if (/^\/__tests\/?$/.test(u.pathname)) return await testApi(req, res);
    if (u.pathname === '/__asset') return await assetApi(req, res);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    serveStatic(req, res, u.pathname);
  } catch (e) { console.error(e); if (!res.headersSent) json(res, 500, { error: String(e.message || e) }); else res.end(); }
}).listen(PORT, () => console.log(`라이더24시 개발 서버: http://localhost:${PORT}/  (루트 ${ROOT}) · 버그 제보 → ${BUGS}`));
