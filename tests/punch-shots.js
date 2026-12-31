/* punch-shots: the green room at 390x660 + 375x550, dark+light — deck, library with
   DNF corner + swipe revealed, counter's notes chips, tier sheet with Couldn't finish,
   note card, duel with the reason strip. */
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
  await new Promise(r => srv.listen(4320, r));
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
    const shot = n => page.screenshot({path: path.join(SHOTS, `m-${n}-${vp.w}.png`)});

    await page.goto('http://localhost:4320/');
    await page.waitForTimeout(900);
    await page.click('#skip'); await page.waitForTimeout(700);
    await page.evaluate(() => {
      seedToTier('sapiens-a-brief-history-of-humankind', 'loved');
      seedToTier('the-martian', 'loved');
      seedToTier('stoner', 'fine');
      markDnf('the-shining');
      S.lifeNotes = ['I do triathlons', 'two kids under five'];
      S.placeQueue = []; S.seeded = {};
      rebuildProfile(); refreshTasteTitle();
      const i = S.deck.findIndex((id, k) => k >= S.deckPos && BY[id] && BY[id].sell);
      if(i > S.deckPos){ const [id] = S.deck.splice(i, 1); S.deck.splice(S.deckPos, 0, id); }
      persist();
    });
    for(const theme of ['dark', 'light']){
      if(theme === 'light'){ await page.evaluate(() => document.querySelector('#themeb')?.click()); await page.waitForTimeout(400); }
      await page.click('[data-tab="discover"]'); await page.waitForTimeout(700);
      await shot(`deck-${theme}`);
      // tier sheet with Couldn't finish
      await page.evaluate(() => { const c = [...document.querySelectorAll('.deck .card')].reverse().find(x => x._fly);
        c.querySelector('[data-read]')?.click(); });
      await page.waitForTimeout(400);
      if(await page.$('[data-t="dnf"]')) await shot(`tiersheet-${theme}`);
      await page.evaluate(() => { document.querySelector('.sheetveil')?.click(); });
      await page.waitForTimeout(250);
      // library: DNF corner + a swiped-open rank row
      await page.click('[data-tab="you"]'); await page.waitForTimeout(600);
      await page.evaluate(() => {
        const s = document.querySelector('#rank .rowb.rank.ns .rowslide');
        if(s){ s.style.transition = 'none'; s.style.transform = 'translateX(-88px)'; s.closest('.rowb').classList.add('open'); }
      });
      await page.waitForTimeout(250);
      await shot(`library-${theme}`);
      // counter's notes chips
      await page.evaluate(() => document.querySelector('#lifecard')?.scrollIntoView({block:'start'}));
      await page.waitForTimeout(300);
      await shot(`notes-${theme}`);
      // note card
      await page.evaluate(() => openNoteCard(rankAll()[0], 'main'));
      await page.waitForTimeout(400);
      await shot(`notecard-${theme}`);
      await page.evaluate(() => { NOTE_CTX = null; S.view = 'main'; render(); });
      await page.waitForTimeout(300);
    }
    await page.close();
  }
  console.log('shots done; ERRORS:', JSON.stringify(errors));
  await browser.close(); srv.close(); process.exit(errors.length ? 1 : 0);
})();
