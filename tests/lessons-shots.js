/* lessons-shots: dark+light at 390x660 and 375x550 — hand marker on the deck,
   the closing card, the bookplate, Library with pins, tier-2 jacket card. */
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
  await new Promise(r => srv.listen(4321, r));
  const browser = await chromium.launch();
  const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, {recursive:true});
  const errors = [];
  for(const vp of [{w:390,h:660},{w:375,h:550}]){
    const page = await browser.newPage({viewport:{width:vp.w,height:vp.h}, deviceScaleFactor:2});
    page.on('console', m => { if(m.type()==='error' && !/Failed to load resource/.test(m.text())) errors.push(vp.w+': '+m.text()); });
    page.on('pageerror', e => errors.push(vp.w+' PAGEERROR: '+e.message));
    for(const pat of ['**/openlibrary.org/**', '**/www.googleapis.com/**', '**/rss.applemarketingtools.com/**'])
      await page.route(pat, route => route.fulfill({contentType:'application/json',
        headers:{'access-control-allow-origin':'*'}, body:'{}'}));
    await page.route('**/images.gr-assets.com/**', route => route.fulfill({contentType:'image/jpeg', body:JPEG}));
    await page.route('**/covers.openlibrary.org/**', route => route.abort());
    const shot = n => page.screenshot({path: path.join(SHOTS, `l-${n}-${vp.w}.png`)});

    await page.goto('http://localhost:4321/');
    await page.waitForTimeout(900);
    await page.click('#skip'); await page.waitForTimeout(700);
    await page.waitForFunction(() => { try { return CATALOG.length > 9000; } catch(e){ return false; } }, {timeout: 20000});
    await page.evaluate(() => {
      for(const id of ['sapiens-a-brief-history-of-humankind', 'the-martian', 'educated-westover'])
        if(BY[id]) seedToTier(id, 'loved');
      S.faves = ['sapiens-a-brief-history-of-humankind', 'the-martian'].filter(id => BY[id]);
      rebuildProfile();
      const i = S.deck.findIndex((id, k) => k >= S.deckPos && BY[id] && BY[id].sell);
      if(i > S.deckPos){ const [id] = S.deck.splice(i, 1); S.deck.splice(S.deckPos, 0, id); }
      persist(); render();
    });
    for(const theme of ['dark', 'light']){
      if(theme === 'light'){ await page.click('#themeb'); await page.waitForTimeout(400); }
      await page.evaluate(() => { S.tab = 'discover'; S.hand = null;
        const i = S.deck.findIndex((id, k) => k >= S.deckPos && BY[id] && BY[id].sell);
        if(i > S.deckPos){ const [id] = S.deck.splice(i, 1); S.deck.splice(S.deckPos, 0, id); }
        render(); });
      await page.waitForTimeout(700);
      await shot(`deck-hand-${theme}`);
      // tier-2 card with a jacket excerpt under a personal line
      await page.evaluate(() => {
        const b = CATALOG.find(x => !x.sell && !known(x.id) && (x.tags || []).filter(t => !GENERIC_TAGS.has(t)).length);
        const t = b.tags.find(x => !GENERIC_TAGS.has(x));
        S.tagW[t] = 1.2;
        b.desc = 'An unlikely friendship, a vanished manuscript, and one long summer in which everything a family believed about itself comes quietly apart. The kind of story passed across the counter with both hands.';
        S.deck = [b.id, ...S.deck.slice(S.deckPos + 1)]; S.deckPos = 0; render();
      });
      await page.waitForTimeout(600);
      await shot(`deck-t2jacket-${theme}`);
      // the closing card
      await page.evaluate(() => { S.hand = { d: (() => { const d = new Date();
        return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); })(), n: 5, free: false }; render(); });
      await page.waitForTimeout(600);
      await shot(`handclose-${theme}`);
      await page.evaluate(() => { S.hand = null; });
      // library with pins
      await page.evaluate(() => { S.tab = 'you'; render(); });
      await page.waitForTimeout(600);
      await shot(`library-${theme}`);
      // the bookplate sheet
      await page.click('#plateb'); await page.waitForTimeout(700);
      await shot(`plate-${theme}`);
      await page.evaluate(() => document.querySelector('.sheetx')?.click());
      await page.waitForTimeout(300);
    }
    await page.close();
  }
  await browser.close(); srv.close();
  console.log(errors.length ? 'ERRORS: ' + errors.join(' | ') : 'CLEAN');
})().catch(e => { console.log('FATAL', e); process.exit(1); });
