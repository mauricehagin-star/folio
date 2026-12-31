/* founder-shots: clean light+dark captures of the four new surfaces at 390x660 */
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
  await new Promise(r => srv.listen(4316, r));
  const browser = await chromium.launch();
  const page = await browser.newPage({viewport:{width:390,height:660}, deviceScaleFactor:2});
  for(const pat of ['**/openlibrary.org/**', '**/www.googleapis.com/**', '**/api.nytimes.com/**'])
    await page.route(pat, route => route.fulfill({contentType:'application/json',
      headers:{'access-control-allow-origin':'*'}, body:'{}'}));
  await page.route('**/images.gr-assets.com/**', route => route.fulfill({contentType:'image/jpeg', body:JPEG}));
  await page.route('**/covers.openlibrary.org/**', route => route.abort());
  const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, {recursive:true});
  const shot = n => page.screenshot({path: path.join(SHOTS, n + '.png')});

  await page.goto('http://localhost:4316/');
  await page.waitForTimeout(800);
  await page.click('#skip'); await page.waitForTimeout(600);
  await page.evaluate(() => {
    seedToTier('sapiens-a-brief-history-of-humankind', 'loved');
    S.mutedAuthors = ['Yuval Noah Harari'];
    S.saved = []; S.savedMeta = {};
    for(const id of ['the-shining', 'stoner', 'the-martian']){
      S.saved.push(id); S.savedMeta[id] = { d: Date.now(), m: 'the shop' };
    }
    rebuildProfile(); persist();
  });

  for(const theme of ['light', 'dark']){
    if(theme === 'dark'){ await page.click('#themeb'); await page.waitForTimeout(400); }
    // 1. nightstand with the swipe action revealed
    await page.click('[data-tab="saved"]'); await page.waitForTimeout(500);
    const bb = await page.locator('#rows .rowb.ns').first().boundingBox();
    await page.mouse.move(bb.x + bb.width*0.5, bb.y + 16);
    await page.mouse.down();
    await page.mouse.move(bb.x + bb.width*0.5 - 110, bb.y + 16, {steps: 8});
    await page.mouse.up(); await page.waitForTimeout(500);
    await shot(`ns-swipe-${theme}`);
    // 2. abundance card back (the rewritten sell)
    await page.evaluate(() => { S.mode = 'foryou'; buildDeck(); S.deck.unshift('abundance'); S.deckPos = 0; });
    await page.click('[data-tab="discover"]'); await page.waitForTimeout(700);
    await page.locator('.deck .card:not(.ask)').last().click(); await page.waitForTimeout(900);
    await shot(`abundance-back-${theme}`);
    // 3. more-like-this deck with the exit chip
    await page.evaluate(() => openSheet(BY['piranesi'])); await page.waitForTimeout(400);
    await page.click('#likeb'); await page.waitForTimeout(800);
    await shot(`likedeck-${theme}`);
    await page.click('#likechip'); await page.waitForTimeout(400);
    // 4. muted authors row on You
    await page.click('[data-tab="you"]'); await page.waitForTimeout(500);
    await page.evaluate(() => document.querySelector('#mutedcard').scrollIntoView({block:'center'}));
    await page.waitForTimeout(400);
    await shot(`muted-${theme}`);
  }
  console.log('shots done');
  await browser.close(); srv.close();
})();
