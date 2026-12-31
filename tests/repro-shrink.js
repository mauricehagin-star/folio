const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = '/home/user/folio';
const srv = http.createServer((q,s)=>{ let p = q.url.split('?')[0]; if(p==='/') p='/index.html';
  const f = path.join(ROOT,p); if(!fs.existsSync(f)){s.writeHead(404);return s.end();}
  const ext = path.extname(f); s.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'}[ext]||'application/octet-stream'}); s.end(fs.readFileSync(f)); });
(async()=>{ await new Promise(r=>srv.listen(4399,r));
  const br = await chromium.launch(); const pg = await br.newPage({viewport:{width:390,height:800}});
  await pg.route(/openlibrary\.org|covers\.openlibrary|gr-assets|googleapis|nytimes|books\.google/, r=>r.abort());
  pg.on('console',m=>m.type()==='error'&&console.log('CERR',m.text().slice(0,200)));
  await pg.goto('http://localhost:4399/');
  // seed a profile quickly via state injection then reload
  await pg.evaluate(()=>{ const s = JSON.parse(localStorage.getItem('folio-v1')||'{}');});
  // go through intro fast: click "I'll start from zero" style path — inspect intro buttons
  const txt = await pg.textContent('body');
  // just seed state directly
  await pg.evaluate(()=>{
    S.view='main'; S.tiers.loved=['sapiens-a-brief-history-of-humankind','educated','the-martian'];
    S.tiers.fine=['the-help']; S.seeded=[...S.tiers.loved,...S.tiers.fine]; rebuildProfile(); buildDeck(); persist(); render();
  });
  const count0 = await pg.evaluate(()=>({len:S.deck.length,pos:S.deckPos}));
  console.log('built deck', count0);
  // swipe 8 times, log deck length each time
  for(let i=1;i<=26;i++){
    const r = await pg.evaluate(()=>{ const c=[...document.querySelectorAll('.deck .card')].reverse().find(x=>x._fly);
      if(!c) return {dead:true,len:S.deck.length,pos:S.deckPos};
      c._fly ? c._fly(-1) : null; return {bid:c.dataset.bid,len:S.deck.length,pos:S.deckPos}; });
    await pg.waitForTimeout(450);
    const after = await pg.evaluate(()=>({len:S.deck.length,pos:S.deckPos,swipes:S.swipes,visible:!!document.querySelector('.deck .card[data-bid]'),empty:document.querySelector('.empty')?.textContent?.slice(0,60)||null}));
    console.log('swipe',i,JSON.stringify(after));
    if(after.empty) break;
  }
  await br.close(); srv.close();
})();
