/* Freshness-and-depth round smoke: post-2017 extension catalog, live OL ratings with
   honest thresholds + labeling, bounded recency lean, visible mid-deck re-sort, and
   two-sentence hand-sell whys. */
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

const BOOKS = JSON.parse(fs.readFileSync(path.join(APPDIR, 'books.json'), 'utf8'));
const EXT = BOOKS.filter(b => b.live_ratings);
const checks = [];
const check = (name, ok, note='') => checks.push(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : '  <<' + note}`);

/* ---------- part 1: catalog validator (node-side) ---------- */
{
  const old = BOOKS.filter(b => !b.live_ratings);
  check('catalog holds the 143 originals + 70..95 extension books',
    old.length === 143 && EXT.length >= 70 && EXT.length <= 95, `old=${old.length} ext=${EXT.length}`);
  const ids = new Set(BOOKS.map(b => b.id));
  check('ids unique', ids.size === BOOKS.length);
  const norm = s => String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const fp = b => norm(String(b.title).split(':')[0].replace(/\s*\([^)]*\)\s*$/,'')) + '|' + (norm(b.author).split(' ').pop()||'');
  const fps = new Set(BOOKS.map(fp));
  check('fingerprints unique (no duplicate books)', fps.size === BOOKS.length);
  const vocab = new Set(old.flatMap(b => b.tags));
  check('extension tags all in existing vocabulary', EXT.every(b => b.tags.every(t => vocab.has(t))));
  check('extension years 2018-2026', EXT.every(b => b.year >= 2018 && b.year <= 2026));
  check('extension carries no fake snapshot numbers', EXT.every(b => b.rating === null && b.ratings_count === 0 && !b.dist));
  check('axes are 4 values in [0,1]', BOOKS.every(b => b.axes.length === 4 && b.axes.every(v => v >= 0 && v <= 1)));
  const isbnOk = s => /^97[89]\d{10}$/.test(s) &&
    s.split('').reduce((a,c,i) => a + (+c) * (i % 2 ? 3 : 1), 0) % 10 === 0;
  check('every extension isbn13 passes its checksum', EXT.every(b => !b.isbn13 || isbnOk(b.isbn13)));
  const sellOk = b => {
    const s = b.sell || '', plain = s.replace(/\*\*/g, '');
    return s.includes('**') && plain.length >= 80 && plain.length <= 220 && !/\d+%\s*(match|sure|confident)/i.test(plain);
  };
  check('every book has a two-sentence hand-sell within limits', BOOKS.every(sellOk),
    BOOKS.filter(b => !sellOk(b)).map(b => b.id).slice(0,5).join(','));
}

(async () => {
  await new Promise(r => srv.listen(4324, r));
  const browser = await chromium.launch();
  const page = await browser.newPage({viewport:{width:390,height:800}, deviceScaleFactor:1});
  const errors = [];
  page.on('console', m => { if(m.type()==='error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR: '+e.message));

  // olid fixtures: first ext book with an olid gets a healthy crowd (histogram),
  // the second gets 12 ratings (below the show-anything threshold)
  const withOlid = EXT.filter(b => b.olid);
  const E1 = withOlid[0], E2 = withOlid[1];
  await page.route('**/catalog2.json', r2 => r2.fulfill({status:404, body:''}));   // these checks pin the 233-book shelf
  await page.route('**/openlibrary.org/works/*/ratings.json', r => {
    const olid = r.request().url().match(/works\/([^/]+)\//)[1];
    const body = olid === E1.olid
      ? { summary:{average:4.23, count:120}, counts:{1:2,2:6,3:22,4:40,5:50} }
      : olid === E2.olid
      ? { summary:{average:4.6, count:12}, counts:{1:0,2:0,3:2,4:4,5:6} }
      : { summary:{average:null, count:0}, counts:{} };
    r.fulfill({contentType:'application/json', body: JSON.stringify(body), headers:{'access-control-allow-origin':'*'}});
  });
  await page.route('**/openlibrary.org/search.json*', r =>
    r.fulfill({contentType:'application/json', body:'{"docs":[]}', headers:{'access-control-allow-origin':'*'}}));
  await page.route('**/openlibrary.org/trending/**', r =>
    r.fulfill({contentType:'application/json', body:'{"works":[]}', headers:{'access-control-allow-origin':'*'}}));
  await page.route('**/www.googleapis.com/books/**', r =>
    r.fulfill({contentType:'application/json', body:'{"items":[]}', headers:{'access-control-allow-origin':'*'}}));
  await page.route('**/images.gr-assets.com/**', r => r.fulfill({contentType:'image/jpeg', body:JPEG}));
  await page.route('**/covers.openlibrary.org/**', r => r.fulfill({contentType:'image/jpeg', body:JPEG}));
  const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, {recursive:true});

  await page.goto('http://localhost:4324/');
  await page.waitForTimeout(800);
  await page.click('#skip'); await page.waitForTimeout(800);

  /* ---------- part 2: a nonfiction lover sees recent books ---------- */
  const r1 = await page.evaluate(() => {
    S.tiers.loved = ['sapiens-a-brief-history-of-humankind','thinking-fast-and-slow','into-thin-air','the-devil-in-the-white-city','freakonomics'];
    S.mode = 'foryou'; rebuildProfile(); buildDeck();
    const top12 = S.deck.filter(id => !String(id).startsWith('ask:')).slice(0, 12).map(id => BY[id]);
    return {
      recent: top12.filter(b => b.year >= 2018).length,
      titles: top12.map(b => `${b.title} (${b.year})`),
    };
  });
  check('nonfiction profile: >=2 post-2017 books in top 12', r1.recent >= 2, r1.titles.join(' | '));

  /* ---------- part 3: recency is bounded (never beats a real taste match) ---------- */
  const r2 = await page.evaluate(() => {
    const oldFit = score(BY['the-sixth-extinction'], {recency:true});   // 2014, nonfiction/science
    const newMiss = score(BY['fourth-wing'], {recency:true});           // 2023, fantasy/romance
    const flat = score(BY['the-wager']) - score(BY['the-wager'], {recency:true});
    return { oldFit, newMiss, recTerm: Math.abs(flat) };
  });
  check('good-fit old book still outranks bad-fit new book', r2.oldFit > r2.newMiss, JSON.stringify(r2));
  check('recency term bounded to 0.12', r2.recTerm <= 0.1201, String(r2.recTerm));

  /* ---------- part 4: live OL ratings — labels and thresholds ---------- */
  await page.evaluate(id => openSheet(BY[id]), E1.id);
  await page.waitForTimeout(900);
  const sheet1 = await page.locator('.sheet').innerText();
  check('healthy OL crowd: rating shown and labeled "on Open Library"',
    /4\.23/.test(sheet1) && /on Open Library/.test(sheet1), sheet1.slice(0,200));
  check('healthy OL crowd: histogram rendered', await page.locator('.sheet .dist .dr').count() === 5);
  await page.screenshot({path: path.join(SHOTS, 'd1-ol-rated-sheet.png')});
  await page.evaluate(() => document.querySelectorAll('.sheet,.sheetveil').forEach(x => x.remove()));
  await page.evaluate(id => openSheet(BY[id]), E2.id);
  await page.waitForTimeout(900);
  const sheet2 = await page.locator('.sheet').innerText();
  check('tiny OL crowd (12): no rating claimed at all',
    !/on Open Library/.test(sheet2) && !/4\.6/.test(sheet2) && await page.locator('.sheet .dist .dr').count() === 0,
    sheet2.slice(0,200));
  await page.evaluate(() => document.querySelectorAll('.sheet,.sheetveil').forEach(x => x.remove()));

  /* ---------- part 5: the why = both hand-sell sentences + at most one tie ---------- */
  const r3 = await page.evaluate(() => {
    S.compLog = [['sapiens-a-brief-history-of-humankind','the-night-circus']];
    rebuildProfile(); resetWhyState();
    const b = BY['the-wager'];
    const d = document.createElement('div'); d.innerHTML = aboutHtml(b);
    const txt = d.textContent;
    const plain = b.sell.replace(/\*\*/g, '');
    const [s1] = plain.split(/(?<=[.!?])\s+/);
    return {
      hasS1: txt.includes(s1),
      hasAll: txt.includes(plain),
      bolded: d.querySelectorAll('b').length >= 1,
      ties: (txt.match(/you put |vein as your Loved|fits the life|squares with what you told/g) || []).length,
    };
  });
  check('"What it\'s about" is the full two-sentence hand-sell', r3.hasS1 && r3.hasAll, JSON.stringify(r3));
  check('why keeps selective bolding', r3.bolded);
  check('why carries at most one shelf tie', r3.ties <= 1, String(r3.ties));

  /* ---------- part 6: re-sort after every 4th swipe ---------- */
  const r4 = await page.evaluate(() => {
    // profile loves literary; deck seeded with thrillers high up, then 4 thriller passes
    S.tiers.loved = ['the-secret-history','stoner','the-remains-of-the-day'];
    S.passes = []; S.saved = []; S.compLog = []; S.swipes = 0; S.resortNoted = false;
    S.mode = 'foryou'; rebuildProfile();
    S.hunches = [];
    S.deck = ['gone-girl','the-silent-patient','the-housemaid','the-girl-on-the-train',
      'the-da-vinci-code','verity','the-guest-list' in BY ? 'the-guest-list' : 'shutter-island',
      'a-little-life','the-goldfinch','hamnet','demon-copperhead','the-dutch-house','north-woods'];
    S.deck = S.deck.filter(id => BY[id]);
    S.deckPos = 0;
    return S.deck.slice(0, 6);
  });
  await page.evaluate(() => { S.tab = 'discover'; S.view = 'main'; render(); });
  await page.waitForTimeout(600);
  for(let i = 0; i < 4; i++){
    await page.locator('.deck .card:not(.ask)').last().focus();
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(500);
  }
  const r5 = await page.evaluate(() => ({
    swipes: S.swipes,
    next3: S.deck.slice(S.deckPos + 1, S.deckPos + 4).map(id => BY[id].tags.join(',')),
    topIsStable: true,
    noted: S.resortNoted,
    integrity: new Set(S.deck).size === S.deck.length && S.deck.every(id => BY[id] || isAsk(id)),
  }));
  check('4 swipes counted', r5.swipes === 4);
  check('deck re-sorted after 4th swipe (one-time note fired)', r5.noted, JSON.stringify(r5));
  check('after passing 4 thrillers, the next cards lean literary, not thriller',
    r5.next3.filter(t => /literary/.test(t)).length >= 2 && r5.next3.filter(t => /thriller/.test(t)).length <= 1,
    r5.next3.join(' | '));
  check('deck integrity after re-sort (no dupes, no ghosts)', r5.integrity);

  /* ---------- part 7: screenshots of a new book, light + dark ---------- */
  await page.evaluate(id => {
    S.deck = [id, 'hamnet', 'the-dutch-house']; S.deckPos = 0; S.hunches = [];
    S.tab = 'discover'; S.view = 'main'; render();
  }, E1.id);
  await page.waitForTimeout(1100);
  await page.screenshot({path: path.join(SHOTS, 'd2-newbook-front.png')});
  const frontTxt = await page.locator('.deck .card').last().innerText();
  check('new-book card front shows live OL rating with label',
    /on Open Library/.test(frontTxt) && /4\.23/.test(frontTxt), frontTxt.slice(0,160));
  await page.locator('.deck .card').last().click();
  await page.waitForTimeout(600);
  await page.screenshot({path: path.join(SHOTS, 'd3-newbook-back.png')});
  const backTxt = await page.locator('.deck .card').last().innerText();
  const e1plain = E1.sell.replace(/\*\*/g, '');
  const frontSell = await page.locator('.deck .card .cfront .sell').last().textContent().catch(()=> ''), aboutTxt = await page.locator('.deck .card .cback [data-about]').last().textContent();
  check('new-book card: the reason on the front, the full hand-sell behind it', /The Secret History|you loved|You loved/.test(frontSell) && !frontSell.includes(e1plain.slice(0, 60)) && aboutTxt.includes(e1plain.slice(0, 60)), frontSell.slice(0,200));
  check('card back labels the OL crowd too', /on Open Library/.test(backTxt));
  await page.evaluate(() => document.documentElement.setAttribute('data-theme','dark'));
  await page.waitForTimeout(300);
  await page.screenshot({path: path.join(SHOTS, 'd4-newbook-back-dark.png')});
  await page.evaluate(id => openSheet(BY[id]), E1.id);
  await page.waitForTimeout(800);
  await page.screenshot({path: path.join(SHOTS, 'd5-ol-sheet-dark.png')});

  check('zero console errors', errors.length === 0, errors.join(' || '));
  console.log(checks.join('\n'));
  console.log(checks.some(c => c.startsWith('FAIL')) ? 'RESULT: FAIL' : 'RESULT: ALL PASS');
  await browser.close(); srv.close();
  process.exit(checks.some(c => c.startsWith('FAIL')) ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
