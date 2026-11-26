// 라이더 24시 서버 — 이 폴더를 http://localhost:8765/ 로 보여 주고 브라우저를 연다 (버그 제보는 버그리포트/ 에)
//   node 서버.js [포트=8765]
const port = process.argv[2] || '8765';
process.argv[2] = port; process.argv[3] = __dirname;
const srv = require('./devserver.js');
const url = 'http://localhost:' + port + '/index.html';
setTimeout(() => { const c = require('child_process'); if (process.platform === 'win32') c.exec('start "" "' + url + '"'); else c.exec((process.platform === 'darwin' ? 'open ' : 'xdg-open ') + url); }, 700);
process.on('uncaughtException', e => { if (e.code === 'EADDRINUSE') { console.log('이미 켜져 있는 서버가 있어 그쪽으로 엽니다: ' + url); setTimeout(() => process.exit(0), 1500); } else { console.error(e); } });
void srv;
