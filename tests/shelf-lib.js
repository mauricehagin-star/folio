// Shared by the shelf-photo and scanner suites: a static server, and a stand-in for Open
// Library that searches a fixed list of records the way the real one does (every word has
// to be there; author:"x y" wants the name; isbn: and key: are exact).
const http = require('http'), fs = require('fs'), path = require('path');
const APP = path.join(__dirname, '..'), REPO = fs.existsSync(path.join(APP, 'app.js')) ? APP : '/home/user/folio';
const MIME = { html:'text/html', js:'text/javascript', css:'text/css', json:'application/json', svg:'image/svg+xml', webmanifest:'application/manifest+json', wasm:'application/wasm', gz:'application/gzip', png:'image/png' };
function serve(port){
  const srv = http.createServer((req, res) => {
    let p = path.join(REPO, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
    fs.readFile(p, (e, d) => { if(e){ res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': MIME[p.split('.').pop()] || 'application/octet-stream' }); res.end(d); });
  });
  return new Promise(r => srv.listen(port, () => r(srv)));
}
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function ask(docs, q, limit){
  let m;
  if((m = q.match(/^key:\((.+)\)$/))) return docs.filter(d => m[1].split(' OR ').includes(d.key));
  if((m = q.match(/^key:(.+)$/))) return docs.filter(d => d.key === m[1]);
  if((m = q.match(/^isbn:(\d+)$/))) return docs.filter(d => (d.isbn || []).includes(m[1]));
  if((m = q.match(/^author:"(.+)"$/))) return docs.filter(d => d.author_name.some(a => ` ${norm(a)} `.includes(` ${norm(m[1])} `))).slice(0, limit);
  const w = norm(q).split(' ');
  return docs.filter(d => { const all = ` ${norm([d.title, d.subtitle, ...(d.editions?.docs || []).map(e => e.title), ...d.author_name].join(' '))} `; return w.every(x => all.includes(` ${x} `)); }).slice(0, limit);
}
/* A recording of the real thing beside a private photo: {docs, asked: {search: [places in docs]}}.
   A search that was recorded gets its real answer back; any other is looked up in the docs. */
function recording(file){
  const r = JSON.parse(fs.readFileSync(file));
  return Array.isArray(r) ? { docs: r, asked: {} } : r;
}
/* As much as was asked for and no more: the real one stops at the limit, and only names an
   edition when the fields say so. */
function answer(state, q, limit, fields){
  const docs = (state.asked?.[q]?.map(i => state.docs[i]) || ask(state.docs, q, limit)).slice(0, limit);
  return /\beditions\b/.test(fields || 'editions') ? docs : docs.map(({ editions, ...d }) => d);
}
/* Mocks every outside host on the page; state.docs is what it knows, state.asked the answers it
   has by heart, state.down turns it off. Returns the list of searches that were made. */
async function mockOL(page, state){
  const asked = [];
  await page.route(/^https?:\/\/(?!localhost)/, r => {
    const u = new URL(r.request().url());
    if(u.hostname !== 'openlibrary.org' || u.pathname !== '/search.json' || state.down) return r.abort();
    const q = u.searchParams.get('q'); if(q === null) return r.abort(); asked.push(q);
    r.fulfill({ contentType:'application/json', headers:{ 'access-control-allow-origin':'*' }, body: JSON.stringify({ docs: answer(state, q, +u.searchParams.get('limit') || 20, u.searchParams.get('fields')) }) });
  });
  return asked;
}
module.exports = { REPO, serve, mockOL, recording };
