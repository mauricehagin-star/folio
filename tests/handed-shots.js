/* handed-shots: dark(default)+light captures at 390x660 and 375x550 — deck front, back, saved, library */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const APPDIR = '/home/user/folio';
const MIME = {html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',
  svg:'image/svg+xml',webmanifest:'application/manifest+json'};
const srv = http.createServer((req,res) => {
  let p = path.join(APPDIR, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/,'') || 'index.html');
  if(p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e,d) => { if(e){res.writeHead(404);res.end();return}
    res.writeHead(200, {'content-type': MIME[p.split('.').pop()]||'application/octet-stream'}); res.end(d); });
});
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==', 'base64');

(async () => {
  await new Promise(r => srv.listen(4319, r));
  const browser = await chromium.launch();
  const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, {recursive:true});
  const errors = [];
  for(const vp of [{w:390,h:660},{w:375,h:550}]){
    const page = await browser.newPage({viewport:{width:vp.w,height:vp.h}, deviceScaleFactor:2});
    page.on('console', m => { if(m.type()==='error' && !/Failed to load resource/.test(m.text())) errors.push(vp.w+': '+m.text()); });
    page.on('pageerror', e => errors.push(vp.w+' PAGEERROR: '+e.message));
    for(const pat of ['**/openlibrary.org/**', '**/www.googleapis.com/**', '**/api.nytimes.com/**', '**/rss.applemarketingtools.com/**'])
      await page.route(pat, route => route.fulfill({contentType:'application/json',
        headers:{'access-control-allow-origin':'*'}, body:'{}'}));
    await page.route('**/images.gr-assets.com/**', route => route.fulfill({contentType:'image/jpeg', body:JPEG}));
    await page.route('**/covers.openlibrary.org/**', route => route.abort());
    const shot = n => page.screenshot({path: path.join(SHOTS, `h-${n}-${vp.w}.png`)});

    await page.goto('http://localhost:4319/');
    await page.waitForTimeout(900);
    await page.click('#skip'); await page.waitForTimeout(700);
    await page.evaluate(() => {
      seedToTier('sapiens-a-brief-history-of-humankind', 'loved');
      S.saved = []; S.savedMeta = {};
      for(const id of ['the-shining', 'stoner', 'the-martian']){
        S.saved.push(id); S.savedMeta[id] = { d: Date.now(), m: 'the shop' };
      }
      rebuildProfile();
      // bring a hand-sold (tier-1) card to the top so shots show the pitch hierarchy
      const i = S.deck.findIndex((id, k) => k >= S.deckPos && BY[id] && BY[id].sell);
      if(i > S.deckPos){ const [id] = S.deck.splice(i, 1); S.deck.splice(S.deckPos, 0, id); }
      persist();
    });
    await page.click('[data-tab="saved"]'); await page.waitForTimeout(300);
    for(const theme of ['dark', 'light']){
      if(theme === 'light'){ await page.click('#themeb'); await page.waitForTimeout(400); }
      await page.click('[data-tab="discover"]'); await page.waitForTimeout(600);
      await shot(`deck-${theme}`);
      // card back
      await page.evaluate(() => document.querySelector('.deck .card:last-child').classList.add('flipped')); await page.waitForTimeout(700);
      await shot(`back-${theme}`);
      await page.evaluate(() => document.querySelector('.deck .card:last-child').classList.remove('flipped')); await page.waitForTimeout(500);
      await page.click('[data-tab="saved"]'); await page.waitForTimeout(500);
      await shot(`saved-${theme}`);
      await page.click('[data-tab="you"]'); await page.waitForTimeout(500);
      await shot(`library-${theme}`);
      await page.click('[data-tab="discover"]'); await page.waitForTimeout(300);
    }
    await page.close();
  }
  console.log('ERRORS:', JSON.stringify(errors));
  await browser.close(); srv.close();
})();
