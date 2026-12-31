const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const APPDIR = '/home/user/folio';
const srv = http.createServer((req,res) => {
  let p = path.join(APPDIR, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/,'') || 'index.html');
  if(p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e,d) => { if(e){res.writeHead(404);res.end();return}
    res.writeHead(200, {'content-type': p.endsWith('js')?'text/javascript':p.endsWith('css')?'text/css':p.endsWith('json')?'application/json':'text/html'}); res.end(d); });
});
(async () => {
  await new Promise(r => srv.listen(4317, r));
  const b = await chromium.launch();
  const page = await b.newPage({viewport:{width:390,height:660}});
  for(const pat of ['**/openlibrary.org/**','**/www.googleapis.com/**','**/api.nytimes.com/**','**/covers.openlibrary.org/**','**/images.gr-assets.com/**'])
    await page.route(pat, r => r.abort());
  await page.goto('http://localhost:4317/'); await page.waitForTimeout(700);
  await page.click('#skip'); await page.waitForTimeout(500);
  await page.evaluate(() => { S.deck.unshift('abundance'); S.deckPos = 0; });
  await page.click('[data-tab="discover"]'); await page.waitForTimeout(600);
  await page.locator('.deck .card:not(.ask)').last().click(); await page.waitForTimeout(800);
  const r = await page.evaluate(() => {
    const card = document.querySelector('.deck .card.flipped');
    const like = card.querySelector('[data-like]');
    const cr = card.getBoundingClientRect(), lr = like.getBoundingClientRect();
    const back = card.querySelector('.cback');
    return { inCard: lr.bottom <= cr.bottom + 1 && lr.height > 0, lb: lr.bottom, cb: cr.bottom,
      scrollable: back.scrollHeight > back.clientHeight };
  });
  console.log(JSON.stringify(r));
  await b.close(); srv.close();
})();
