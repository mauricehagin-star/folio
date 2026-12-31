const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = '/home/user/folio';
const srv = http.createServer((q,s)=>{ let p=q.url.split('?')[0]; if(p==='/')p='/index.html';
  const f=path.join(ROOT,p); if(!fs.existsSync(f)){s.writeHead(404);return s.end();}
  s.writeHead(200,{'Content-Type':{'html':'text/html','js':'text/javascript','css':'text/css','json':'application/json','svg':'image/svg+xml'}[path.extname(f).slice(1)]||'text/plain'}); s.end(fs.readFileSync(f)); });
(async()=>{ await new Promise(r=>srv.listen(4393,r));
  const br = await chromium.launch();
  for(const theme of ['light','dark']){
    const pg = await br.newPage({viewport:{width:390,height:660}, deviceScaleFactor:1});
    await pg.route(/openlibrary|gr-assets|googleapis|nytimes|books\.google|archive\.org/, r=>r.abort());
    await pg.goto('http://localhost:4393/');
    await pg.evaluate((th)=>{ if(th==='dark') document.documentElement.setAttribute('data-theme','dark');
      S.view='main'; S.tiers.loved=['sapiens-a-brief-history-of-humankind','educated'];
      S.seeded=[...S.tiers.loved]; rebuildProfile(); buildDeck(); persist(); render(); }, theme);
    await pg.waitForTimeout(400);
    await pg.evaluate(()=>{ const c=[...document.querySelectorAll('.deck .card')].reverse().find(x=>x._fly);
      c.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1})); });
    await pg.waitForTimeout(800);
    await pg.screenshot({path:`shots/pitch-back-390-${theme}.png`});
    await pg.close();
  }
  await br.close(); srv.close(); console.log('done');
})();
