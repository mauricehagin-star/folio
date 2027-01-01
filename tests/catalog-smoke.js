/* catalog-smoke: the 10k second shelf — load, dedupe, clean tier-2 rendering,
   jacket copy, deck speed, and the aborted-fetch fallback to the 233. */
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

const LONG_DESC = ('In the ruins of a place once known as North America lies the nation of Panem, a shining Capitol ' +
  'surrounded by twelve outlying districts. The Capitol keeps the districts in line by forcing them all to send ' +
  'one boy and one girl between the ages of twelve and eighteen to participate in the annual Hunger Games, a ' +
  'fight to the death on live TV. [source][1] https://example.com/x');

async function wire(page, { cat2 = true } = {}){
  if(!cat2) await page.route('**/catalog2.json', r => r.abort());
  await page.route('**/openlibrary.org/isbn/**', r => r.fulfill({contentType:'application/json',
    body: JSON.stringify({ works:[{key:'/works/OLJW1'}] })}));
  await page.route('**/openlibrary.org/works/OLJW1.json', r => r.fulfill({contentType:'application/json',
    body: JSON.stringify({ description: { value: LONG_DESC } })}));
  await page.route('**/openlibrary.org/works/**/ratings.json', r => r.fulfill({contentType:'application/json',
    body: JSON.stringify({summary:{average:4.1,count:900},counts:{1:20,2:40,3:150,4:300,5:390}})}));
  await page.route('**/openlibrary.org/search.json*', r => r.fulfill({contentType:'application/json', body: JSON.stringify({docs: []})}));
  await page.route('**/openlibrary.org/trending/**', r => r.fulfill({contentType:'application/json', body: JSON.stringify({works: []})}));
  await page.route('**/www.googleapis.com/books/**', r => r.fulfill({contentType:'application/json', body: JSON.stringify({items: []})}));
  await page.route('**/rss.applemarketingtools.com/**', r => r.fulfill({contentType:'application/json', body: JSON.stringify({feed:{results: []}})}));
  await page.route('**/images.gr-assets.com/**', r => r.fulfill({contentType:'image/jpeg', body: JPEG}));
  await page.route('**/covers.openlibrary.org/**', r => r.abort());
}

(async () => {
  await new Promise(r => srv.listen(4316, r));
  const browser = await chromium.launch();
  const checks = [];
  const check = (name, ok, extra) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? '  [' + extra + ']' : ''}`);
  const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, {recursive:true});

  /* ---------- part 1: full shelf ---------- */
  let page = await browser.newPage({viewport:{width:390,height:800}, deviceScaleFactor:2});
  const errors = [];
  page.on('console', m => { if(m.type()==='error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR: '+e.message));
  await wire(page);
  await page.goto('http://localhost:4316/');
  // skip onboarding so a deck exists
  await page.waitForSelector('#go', {timeout: 8000});
  await page.click('#go'); await page.waitForTimeout(400);
  const skip = await page.$('#done'); if(skip) await skip.click();
  await page.waitForTimeout(400);
  const skip2 = await page.$('.foot .btn'); if(skip2 && await page.$('.view.life')) { await skip2.click(); await page.waitForTimeout(400); }
  // wait for catalog2 to land
  await page.waitForFunction(() => {
    try { return CATALOG.length > 9000; } catch(e){ return false; }
  }, {timeout: 20000});

  const stats = await page.evaluate(() => {
    const ids = new Set(CATALOG.map(b => b.id));
    const t2 = CATALOG.filter(b => !b.sell);
    return { n: CATALOG.length, uniq: ids.size === CATALOG.length,
      by: Object.keys(BY).length >= CATALOG.length, t2: t2.length,
      twoTags: CATALOG.filter(b => (b.tags||[]).length >= 2).length };
  });
  check('catalog holds the full shelf (>9000)', stats.n > 9000, stats.n + ' books');
  check('every id unique and indexed', stats.uniq && stats.by);
  check('tag coverage: >=2 tags on >95%', stats.twoTags / stats.n > 0.95, (100*stats.twoTags/stats.n).toFixed(1) + '%');

  // deck build timing over the full pool
  const ms = await page.evaluate(() => {
    const t0 = performance.now(); buildDeck(); const t1 = performance.now();
    const t2 = performance.now(); buildDeck(); const t3 = performance.now();
    return Math.max(t1 - t0, t3 - t2);
  });
  check('deck build under 80ms over ~9.8k pool, for a stranger', ms < 80, ms.toFixed(1) + 'ms');

  // eight tier-2 cards render with no "undefined" and no empty bolds
  const whySample = await page.evaluate(() => {
    const t2 = CATALOG.filter(b => !b.sell && !b.live_ratings && b.dist);
    const picks = [0, 1200, 2400, 3600, 4800, 6000, 7200, 8400].map(i => t2[i % t2.length]);
    return picks.map(b => {
      S.deck = [b.id]; S.deckPos = 0;
      const el = document.createElement('div');
      S.mode = 'genre';
      el.innerHTML = whyHtml(b) + '|' + frontHtml(b); S.mode = 'foryou';
      return { id: b.id, title: b.title, text: el.textContent, raw: el.innerHTML };
    });
  });
  const dirty = whySample.filter(s => /undefined|\bnull\b|NaN/.test(s.text) || /<b>\s*<\/b>/.test(s.raw) || !s.text.replace('|','').trim());
  check('8 tier-2 whys clean (no undefined/empty)', dirty.length === 0, dirty.map(d => d.id).join(',') || 'all clean');

  // put a real tier-2 book on top of the deck and look at the front
  const t2id = await page.evaluate(() => {
    S.tiers.loved = ['the-remains-of-the-day', 'the-martian', 'circe']; rebuildProfile();
    const b = CATALOG.find(b => !b.sell && b.gr_id && (b.tags||[]).length >= 2 && b.isbn13 && b.ratings_count > 100000 && hasWhy(b) && !known(b.id));
    S.mode = 'foryou'; S.tab = 'discover'; S.view = 'main';
    S.deck = [b.id]; S.deckPos = 0; render();
    return b.id;
  });
  await page.waitForTimeout(600);
  const front = await page.locator('.deck .card .cfront').last().textContent();
  check('tier-2 front card clean', !/undefined|NaN/.test(front) && front.length > 40);
  check('tier-2 front shows a rating', /★/.test(front));
  await page.screenshot({path: path.join(SHOTS, 'cat1-tier2-front.png')});

  // detail sheet: histogram + jacket copy from mocked Open Library
  await page.evaluate(id => openSheet(BY[id]), t2id);
  await page.waitForTimeout(900);
  const sheetTxt = await page.locator('.sheet').textContent();
  check('tier-2 sheet renders clean', !/undefined|NaN/.test(sheetTxt));
  check('tier-2 sheet shows the real histogram', await page.locator('.sheet .distrow, .sheet [data-shdist] .bar, .sheet .hist').count() > 0
    || /ratings/.test(sheetTxt));
  const jacket = await page.locator('.sheet [data-jacket]').textContent();
  check('"What it\'s about" pulled from Open Library', /What it's about/.test(jacket) && /Panem/.test(jacket));
  check('jacket copy is kept whole, to the end of its last sentence', /live TV\.$/.test(jacket.trim()) && !/…/.test(jacket), jacket.slice(-40));
  check('jacket cruft stripped (no urls/markdown)', !/https?:|\[source\]|\[1\]/.test(jacket));
  await page.screenshot({path: path.join(SHOTS, 'cat2-tier2-sheet.png')});
  await page.evaluate(() => document.querySelectorAll('.sheet,.sheetveil').forEach(x => x.remove()));

  // adopt() dedupes an imported edition onto the tier-2 copy (isbn, fingerprint, subtitle)
  const dd = await page.evaluate(id => {
    const b = BY[id];
    const viaIsbn = adopt({ id:'olx1', title: b.title + ': Movie Tie-in Edition', author: b.author, isbn13: b.isbn13 });
    const viaFp  = adopt({ id:'olx2', title: b.title + ': The Deluxe Anniversary Edition', author: b.author });
    // a DIFFERENT work wearing this book's isbn (real goodbooks noise) must NOT join
    const noisy  = adopt({ id:'olx3', title:'A Completely Unrelated Chronicle', author:'Someone Else', isbn13: b.isbn13 });
    return { viaIsbn, viaFp, noisy };
  }, t2id);
  check('import dedupes onto tier-2 by isbn (same title)', dd.viaIsbn === t2id);
  check('import dedupes onto tier-2 by fingerprint', dd.viaFp === t2id);
  check('a different work wearing the same isbn does not join', dd.noisy !== t2id);

  // local search answers from the big shelf without the network
  const ls = await page.evaluate(() => localSearch('the name of the wind').map(b => b.title));
  check('local search finds a tier-2 book instantly', ls.some(t => /Name of the Wind/i.test(t)), ls[0] || 'none');

  check('no console errors with the full shelf', errors.length === 0, errors.slice(0,2).join(' | '));

  /* ---------- part 2: catalog2 unreachable — the app runs on the 233 ---------- */
  const page2 = await browser.newPage({viewport:{width:390,height:800}, deviceScaleFactor:1});
  const errors2 = [];
  page2.on('console', m => { if(m.type()==='error' && !/Failed to load resource/.test(m.text())) errors2.push(m.text()); });
  page2.on('pageerror', e => errors2.push('PAGEERROR: '+e.message));
  await wire(page2, { cat2: false });
  await page2.goto('http://localhost:4316/');
  await page2.waitForSelector('#go', {timeout: 8000});
  await page2.click('#go'); await page2.waitForTimeout(400);
  const d2 = await page2.$('#done'); if(d2) await d2.click();
  await page2.waitForTimeout(800);
  const n2 = await page2.evaluate(() => CATALOG.length);
  check('aborted catalog2: app boots on the first shelf', n2 === 233, n2 + ' books');
  const deckOk = await page2.evaluate(() => { S.tiers.loved = ['the-martian', 'circe']; S.mode = 'foryou'; buildDeck(); return S.deck.length > 0 && S.deck.every(i => isAsk(i) || hasWhy(BY[i])); });
  check('aborted catalog2: a deck still deals', deckOk);
  check('aborted catalog2: zero console errors', errors2.length === 0, errors2.slice(0,2).join(' | '));

  console.log(checks.join('\n'));
  const fails = checks.filter(c => c.startsWith('FAIL')).length;
  console.log(`\n${checks.length - fails}/${checks.length} passed`);
  await browser.close(); srv.close();
  process.exit(fails ? 1 : 0);
})();
