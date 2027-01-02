/* Live-catalog layer smoke: OL trending + Google Books mocked, Apple charts, dedupe,
   per-source failure, for-you injection, keepLive persistence. */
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

/* dates are counted back from today, so the suite doesn't go stale */
const ago = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), YEAR = +ago(60).slice(0, 4);
const OL_TRENDING = { works: [
  { key:'/works/T1', title:'The Martian', author_name:['Andy Weir'], first_publish_year:2011, cover_i:101 },      // catalog dup → must dedupe
  { key:'/works/T2', title:'Intermezzo', author_name:['Sally Rooney'], first_publish_year:YEAR, cover_i:201 },
  { key:'/works/T3', title:'Wandering Stars', author_name:['Tommy Orange'], first_publish_year:YEAR, cover_i:202 },
  { key:'/works/T4', title:'The 48 Laws of Power', author_name:['Robert Greene'], first_publish_year:1998, cover_i:203 },  // perennial: 12-month cutoff must drop it
]};
const GB = { items: [
  { volumeInfo: { title:'Martyr!', authors:['Kaveh Akbar'], publishedDate:ago(220),
      categories:['Fiction / Literary'], industryIdentifiers:[{type:'ISBN_13',identifier:'9780593537619'}],
      imageLinks:{ thumbnail:'http://books.google.com/books/content?id=xx&img=1&zoom=1&edge=curl' },
      averageRating:4.5, ratingsCount:1200 } },
  { volumeInfo: { title:'Kids Puzzle Fun', authors:['Some Author'], publishedDate:ago(350),
      categories:['Juvenile Nonfiction'], industryIdentifiers:[{type:'ISBN_13',identifier:'9780000000001'}] } },  // filtered
  { volumeInfo: { title:'Dateless Wonder', authors:['No Date'],
      categories:['Fiction / Literary'], industryIdentifiers:[{type:'ISBN_13',identifier:'9780000000002'}],
      imageLinks:{ thumbnail:'http://books.google.com/books/content?id=zz&img=1' } } },                           // no date → excluded
  { volumeInfo: { title:'Intermezzo', authors:['Sally Rooney'], publishedDate:ago(95),
      categories:['Fiction / Literary'], industryIdentifiers:[{type:'ISBN_13',identifier:'9780374602635'}],
      imageLinks:{ thumbnail:'http://books.google.com/books/content?id=yy&img=1' } } },                           // dup of trending → dedupe
]};
const APPLE = { feed: { results: [
  { kind:'books', name:'Sunrise on the Reaping', artistName:'Suzanne Collins', releaseDate:ago(60),
    genres:[{name:'Sci-Fi & Fantasy'}], artworkUrl100:'https://is1-ssl.mzstatic.com/image/thumb/x/100x100bb.jpg' },
  { kind:'books', name:'The Emperor of Gladness', artistName:'Ocean Vuong', releaseDate:ago(200),
    genres:[{name:'Fiction & Literature'},{name:'Literary Fiction'}], artworkUrl100:'https://is1-ssl.mzstatic.com/image/thumb/y/100x100bb.jpg' },
  { kind:'books', name:'The Wide Wide Sea', artistName:'Hampton Sides', releaseDate:ago(200),
    genres:[{name:'History'}], artworkUrl100:null },
  { kind:'books', name:'The 48 Laws of Power', artistName:'Robert Greene', releaseDate:'1998-09-01',
    genres:[{name:'Self-Development'}], artworkUrl100:null },
  { kind:'podcasts', name:'Not A Book', artistName:'Nobody', releaseDate:ago(60), genres:[] },
] } };

(async () => {
  await new Promise(r => srv.listen(4321, r));
  const browser = await chromium.launch();
  const checks = [];
  const check = (name, ok) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, {recursive:true});

  const wire = async (page, { ol = true, gb = true, ap = true, ed = true } = {}) => {
    await page.route('**/catalog2.json', r2 => r2.fulfill({status:404, body:''}));   // these checks pin the 233-book shelf
    await page.route('**/editorial.json', r =>
      ed ? r.continue() : r.fulfill({status:404, contentType:'application/json', body:'[]'}));
    page.on('console', m => { if(m.type()==='error' && !/Failed to load resource/.test(m.text())) page._errs.push(m.text()); });
    page.on('pageerror', e => page._errs.push('PAGEERROR: ' + e.message));
    await page.route('**/openlibrary.org/trending/**', r =>
      ol ? r.fulfill({contentType:'application/json', body: JSON.stringify(OL_TRENDING), headers:{'access-control-allow-origin':'*'}}) : r.abort());
    await page.route('**/openlibrary.org/works/*/ratings.json', r =>
      r.fulfill({contentType:'application/json', body:'{"summary":{"average":null,"count":0},"counts":{}}', headers:{'access-control-allow-origin':'*'}}));
    await page.route('**/openlibrary.org/works/*.json', r =>
      r.fulfill({contentType:'application/json', body: JSON.stringify({subjects:
        /T2/.test(r.request().url()) ? ['Literary fiction','Brothers','Chess'] :
        /T3/.test(r.request().url()) ? ['Historical fiction','Family'] : []}),
        headers:{'access-control-allow-origin':'*'}}));
    await page.route('**/openlibrary.org/isbn/**', r =>   // jacket lookups: never the live site
      r.fulfill({contentType:'application/json', body:'{}', headers:{'access-control-allow-origin':'*'}}));
    await page.route('**/openlibrary.org/search.json*', r =>
      r.fulfill({contentType:'application/json', body: JSON.stringify({docs:[]}), headers:{'access-control-allow-origin':'*'}}));
    await page.route('**/www.googleapis.com/books/**', r =>
      gb ? r.fulfill({contentType:'application/json', body: JSON.stringify(GB), headers:{'access-control-allow-origin':'*'}}) : r.abort());
    await page.route('**/rss.applemarketingtools.com/**', r =>
      ap ? r.fulfill({contentType:'application/json', body: JSON.stringify(APPLE), headers:{'access-control-allow-origin':'*'}}) : r.abort());
    await page.route('**/images.gr-assets.com/**', r => r.fulfill({contentType:'image/jpeg', body:JPEG}));
    await page.route('**/books.google.com/**', r => r.fulfill({contentType:'image/jpeg', body:JPEG}));
    await page.route('**/storage.googleapis.com/**', r => r.fulfill({contentType:'image/jpeg', body:JPEG}));
    await page.route('**/covers.openlibrary.org/**', r => r.abort());
  };

  // --- main journey ---
  const page = await browser.newPage({viewport:{width:390,height:800}, deviceScaleFactor:1});
  page._errs = [];
  await wire(page);
  await page.goto('http://localhost:4321/');
  await page.waitForTimeout(700);
  await page.click('#skip'); await page.waitForTimeout(900);

  // New & notable without a key: OL + GB only
  await page.click('[data-m="fresh"]'); await page.waitForTimeout(1200);
  const cards = await page.locator('.deck .card').count();
  check('fresh mode deals cards', cards > 0);
  const f1 = await page.evaluate(() => ({
    n: FRESH.length,
    srcs: [...new Set(FRESH.map(b => b.src))].sort(),
    dupMartian: FRESH.some(b => /martian/i.test(b.title)),
    tagged: (FRESH.find(b => /intermezzo/i.test(b.title))?.tags || []).includes('literary'),
    beeStingCount: FRESH.filter(b => /intermezzo/i.test(b.title)).length,
    juvenile: FRESH.some(b => /puzzle/i.test(b.title)),
    allLiveDeck: S.deck.every(id => BY[id] && (BY[id].live || BY[id].fresh)),
    oldLaw: FRESH.some(b => /48 laws/i.test(b.title)),
    dateless: FRESH.some(b => /dateless/i.test(b.title)),
    edCount: FRESH.filter(b => b.src === 'editorial').length,
    edLine: (() => { const e = FRESH.find(b => b.src === 'editorial'); return e ? srcNote(e) : ''; })(),
  }));
  check('pool merged from OL+GB', f1.n >= 3 && f1.srcs.includes('ol-trend') && f1.srcs.includes('gb-new'));
  check('catalog dup (The Martian) deduped out', !f1.dupMartian);
  check('cross-source dup (Intermezzo) kept once', f1.beeStingCount === 1);
  check('trending book enriched with subject tags', f1.tagged);
  check('juvenile filtered', !f1.juvenile);
  check('fresh deck is all live/fresh books', f1.allLiveDeck);
  check('12-month cutoff drops the 1998 perennial from every source', !f1.oldLaw);
  check('a book with no parseable date is excluded', !f1.dateless);
  check('editorial layer present with honest source lines', f1.edCount >= 5 && /(Gates|NYT's 10 Best)/.test(f1.edLine));
  await page.screenshot({path: path.join(SHOTS, 'fr1-fresh-deck.png')});

  // flip the top card: book-first why, no invented ratings
  await page.locator('.deck .card').last().click();
  await page.waitForTimeout(600);
  const back = await page.locator('.deck .card').last().innerText();
  check('card back renders honest copy (no NaN / undefined)', !/NaN|undefined/i.test(back));
  await page.screenshot({path: path.join(SHOTS, 'fr2-fresh-back.png')});

  // Apple Books charts: keyless, filtered, ranked
  await page.click('[data-tab="you"]'); await page.waitForTimeout(500);
  const rowTxt = await page.evaluate(() => document.body.innerText);
  check('Reader file names Apple Books charts, no key UI', /Apple Books charts/.test(rowTxt) && !document_has_key_ui(rowTxt));
  function document_has_key_ui(t){ return /NYT Books API key|Add key/.test(t); }
  await page.screenshot({path: path.join(SHOTS, 'fr3-apple-row.png')});
  const f2 = await page.evaluate(() => ({
    apple: FRESH.filter(b => b.src === 'apple').length,
    rank: FRESH.find(b => b.title === 'Sunrise on the Reaping')?.apRank,
    oldLaw: FRESH.some(b => /48 Laws/.test(b.title)),
    nonBook: FRESH.some(b => b.title === 'Not A Book'),
    art: FRESH.find(b => b.title === 'Sunrise on the Reaping')?.cover,
  }));
  check('Apple chart books joined keylessly', f2.apple >= 2);
  check('Apple rank carried', f2.rank === 1);
  check('1998 perennial and non-book kinds excluded', !f2.oldLaw && !f2.nonBook);
  check('artwork upscaled from 100x100 to 600x0w', /600x0w\.jpg$/.test(f2.art || ''));

  // fresh deck shows an Apple source somewhere
  await page.click('[data-tab="discover"]'); await page.waitForTimeout(400);
  await page.click('[data-m="fresh"]'); await page.waitForTimeout(900);
  const hasApCard = await page.evaluate(() => S.deck.some(id => BY[id]?.src === 'apple'));
  check('Apple chart book dealt into New & notable', hasApCard);

  // save a fresh book → survives reload (keepLive)
  const savedTitle = await page.evaluate(() => {
    const id = S.deck[S.deckPos];
    return BY[id].title;
  });
  await page.locator('.deck .card').last().focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(700);
  // for-you injection while pool is warm
  await page.evaluate(() => { S.tiers.loved = ['the-martian', 'circe', 'the-remains-of-the-day', 'never-let-me-go', 'educated'].filter(i => BY[i]); S.blind = false; rebuildProfile(); });   // For you needs someone to pick for
  await page.click('[data-m="foryou"]'); await page.waitForTimeout(700);
  const injected = await page.evaluate(() => S.deck.filter(id => BY[id]?.live).length);
  check('for-you deck interleaves fresh books (≤3)', injected >= 1 && injected <= 3);
  await page.reload(); await page.waitForTimeout(1000);
  const stillSaved = await page.evaluate(t =>
    S.saved.some(id => BY[id] && BY[id].title === t), savedTitle);
  check('saved fresh book survives reload', stillSaved);
  check('zero console errors (main)', page._errs.length === 0);
  if(page._errs.length) console.log('ERRORS:', page._errs);
  await page.close();

  // --- all sources down: honest empty state, no errors ---
  const p2 = await browser.newPage({viewport:{width:390,height:800}, deviceScaleFactor:1});
  p2._errs = [];
  await wire(p2, { ol:false, gb:false, ap:false, ed:false });
  await p2.goto('http://localhost:4321/');
  await p2.evaluate(() => localStorage.clear());
  await p2.reload(); await p2.waitForTimeout(700);
  await p2.click('#skip'); await p2.waitForTimeout(700);
  await p2.click('[data-m="fresh"]'); await p2.waitForTimeout(1200);
  const emptyTxt = await p2.locator('#deckarea').innerText();
  check('all-sources-down shows honest empty state', /couldn't reach the new shelves/i.test(emptyTxt));
  await p2.screenshot({path: path.join(SHOTS, 'fr4-fresh-offline.png')});
  check('zero console errors (offline path)', p2._errs.length === 0);
  if(p2._errs.length) console.log('ERRORS2:', p2._errs);
  await p2.close();

  // --- one source down (GB only survives): mode still works ---
  const p3 = await browser.newPage({viewport:{width:390,height:800}, deviceScaleFactor:1});
  p3._errs = [];
  await wire(p3, { ol:false, gb:true, ap:false, ed:false });
  await p3.goto('http://localhost:4321/');
  await p3.evaluate(() => localStorage.clear());
  await p3.reload(); await p3.waitForTimeout(700);
  await p3.click('#skip'); await p3.waitForTimeout(700);
  await p3.click('[data-m="fresh"]'); await p3.waitForTimeout(1200);
  const partial = await p3.evaluate(() => FRESH.length > 0 && FRESH.every(b => b.src === 'gb-new'));
  check('single surviving source still fills the shelf', partial);
  check('zero console errors (partial path)', p3._errs.length === 0);
  await p3.close();

  // --- dark theme look ---
  const p4 = await browser.newPage({viewport:{width:390,height:800}, deviceScaleFactor:1, colorScheme:'dark'});
  p4._errs = [];
  await wire(p4);
  await p4.goto('http://localhost:4321/');
  await p4.waitForTimeout(600);
  await p4.click('#skip'); await p4.waitForTimeout(700);
  await p4.click('[data-m="fresh"]'); await p4.waitForTimeout(1100);
  await p4.screenshot({path: path.join(SHOTS, 'fr5-fresh-dark.png')});
  await p4.locator('.deck .card').last().click(); await p4.waitForTimeout(500);
  await p4.screenshot({path: path.join(SHOTS, 'fr6-fresh-dark-back.png')});
  await p4.close();

  console.log(checks.join('\n'));
  console.log(checks.some(c => c.startsWith('FAIL')) ? 'RESULT: FAIL' : 'RESULT: ALL PASS');
  await browser.close(); srv.close();
  process.exit(checks.some(c => c.startsWith('FAIL')) ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
