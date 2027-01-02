/* hand-smoke: today's hand (the five-card ritual), the compilation filter,
   favorites pinning and the canvas bookplate export. */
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

async function wire(page){
  // gr-assets answers WITHOUT CORS headers: the bookplate's crossorigin load must
  // fail onto the painted-spine path, exactly like production
  await page.route('**/images.gr-assets.com/**', r => r.fulfill({contentType:'image/jpeg', body: JPEG}));
  await page.route('**/covers.openlibrary.org/**', r => r.abort());
  await page.route('**/openlibrary.org/**', r => r.fulfill({contentType:'application/json',
    headers:{'access-control-allow-origin':'*'},
    body: r.request().url().includes('ratings') ? '{"summary":{"average":null,"count":0},"counts":{}}'
        : r.request().url().includes('search') ? '{"docs":[]}'
        : r.request().url().includes('trending') ? '{"works":[]}' : '{}'}));
  await page.route('**/www.googleapis.com/**', r => r.fulfill({contentType:'application/json',
    headers:{'access-control-allow-origin':'*'}, body:'{"items":[]}'}));
  await page.route('**/rss.applemarketingtools.com/**', r => r.fulfill({contentType:'application/json',
    headers:{'access-control-allow-origin':'*'}, body:'{"feed":{"results":[]}}'}));
}
const markTxt = p => p.evaluate(() => document.querySelector('.handline .handmark')?.textContent || '');
const fly = (p, dir) => p.evaluate(d => { const c = [...document.querySelectorAll('.deck .card')].reverse().find(x => x._fly); c._fly(d); }, dir);

(async () => {
  await new Promise(r => srv.listen(4318, r));
  const browser = await chromium.launch();
  const checks = globalThis.__checks = [];
  const check = (name, ok, extra) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? '  [' + extra + ']' : ''}`);
  const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, {recursive:true});
  const page = await browser.newPage({viewport:{width:390,height:800}, deviceScaleFactor:2});
  const errors = [];
  page.on('console', m => { if(m.type()==='error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR: '+e.message));
  await wire(page);
  await page.goto('http://localhost:4318/');
  await page.waitForSelector('#skip', {timeout: 8000});
  await page.click('#skip');                       // straight to the deck, cold start
  await page.waitForSelector('.deck .card', {timeout: 8000});
  await page.waitForFunction(() => { try { return CATALOG.length > 9000; } catch(e){ return false; } }, {timeout: 20000});
  // a stranger is dealt wild cards; the hand is for someone we know something about
  check('"Just show me books" shows books: wild cards, and no hand counted', await page.evaluate(() => S.mode === 'surprise' && document.querySelectorAll('.deck .card').length > 0 && !document.querySelector('.handmark')));
  await page.evaluate(() => { S.tiers.loved = ['the-remains-of-the-day', 'the-martian', 'educated']; render(); });
  check('…and the first loved book turns it into For you', await page.evaluate(() => S.mode === 'foryou' && S.deck.every(i => !BY[i] || hasWhy(BY[i]))));
  await page.waitForTimeout(400);

  // --- the marker ---
  let m = await markTxt(page);
  check('card 1 carries "Hand 1 of 5 · today", in full and on screen', m === 'Hand 1 of 5 · today' && await page.locator('.handline .handmark').isVisible(), m);
  await page.screenshot({path: path.join(SHOTS, 'l-hand1-dark-390.png')});
  await fly(page, -1); await page.waitForTimeout(400);
  await fly(page, 1);  await page.waitForTimeout(400);
  m = await markTxt(page);
  check('after two placements the marker reads Hand 3 of 5', /^Hand 3 of 5/.test(m), m);

  // --- never outside For You ---
  await page.click('[data-m="surprise"]'); await page.waitForTimeout(500);
  check('no marker in Surprise me', !(await page.$('.handmark')));
  await fly(page, -1); await page.waitForTimeout(350);   // surprise swipes don't consume the hand
  await page.click('[data-m="foryou"]'); await page.waitForTimeout(500);
  m = await markTxt(page);
  check('back in For you the hand resumes where it stood', /^Hand 3 of 5/.test(m), m);

  // --- "I've read this" consumes a card of the hand ---
  await page.evaluate(() => { const c = [...document.querySelectorAll('.deck .card')].reverse().find(x => x._fly);
    c.querySelector('[data-read]').click(); });
  await page.waitForSelector('[data-t="loved"]'); await page.click('[data-t="loved"]');
  await page.waitForTimeout(500);
  m = await markTxt(page);
  check('a read placement also advances the hand (Hand 4 of 5)', /^Hand 4 of 5/.test(m), m);

  // --- undo gives the card back ---
  await fly(page, -1); await page.waitForTimeout(400);
  m = await markTxt(page);
  check('fifth card shows Hand 5 of 5', /^Hand 5 of 5/.test(m), m);
  await page.click('.rewind'); await page.waitForTimeout(500);
  m = await markTxt(page);
  check('undo hands the card back (Hand 5 steps back to Hand 4)', /^Hand 4 of 5/.test(m), m);

  // --- the closing card ---
  await fly(page, -1); await page.waitForTimeout(400);
  await fly(page, -1); await page.waitForTimeout(500);
  const closeTxt = await page.evaluate(() => document.querySelector('.handclose')?.textContent || '');
  check('after the fifth, the closing card appears', /That's today's hand\./.test(closeTxt) && /Five more tomorrow\. Or keep going\./.test(closeTxt), closeTxt.slice(0, 60));
  check('closing card never guilts (no streak/missed language)', !/streak|missed|don.t break|come back or/i.test(closeTxt));
  const keep = await page.$('#keepb');
  check('"Keep browsing" is a first-class button', !!keep && await keep.evaluate(x => x.classList.contains('btn')));
  await page.screenshot({path: path.join(SHOTS, 'l-handclose-dark-390.png')});
  // persists across a reload (state, not a session flag)
  await page.reload(); await page.waitForTimeout(900);
  check('the closing card survives a reload', !!(await page.$('.handclose')));
  await page.click('#keepb'); await page.waitForTimeout(500);
  check('keep browsing deals on, marker gone', !!(await page.$('.deck .card')) && !(await page.$('.handmark')));
  await fly(page, -1); await page.waitForTimeout(350);
  check('browsing past the hand stays markerless', !(await page.$('.handmark')));

  // --- tomorrow resets, free flag included ---
  await page.evaluate(() => { S.hand = { d: '2000-01-01', n: 5, free: true }; render(); });
  await page.waitForTimeout(400);
  m = await markTxt(page);
  check('a new day deals a new hand (Hand 1 of 5)', /^Hand 1 of 5/.test(m), m);

  // --- tier-2 cards in the hand carry the marker too ---
  await page.evaluate(() => { const b = CATALOG.find(x => !x.sell && !known(x.id) && hasWhy(x));
    S.deck = [b.id]; S.deckPos = 0; render(); });
  await page.waitForTimeout(400);
  m = await markTxt(page);
  check('tier-2 card (no sell) carries the marker', /^Hand 1 of 5/.test(m), m);

  // --- compilation filter ---
  const comp = await page.evaluate(() => ({
    held: CATALOG.filter(b => isCompilation(b)).length,
    maus: isCompilation({title:'The Complete Maus'}),
    boxset: isCompilation({title:'Harry Potter Boxset'}),
    range: isCompilation({title:'A Series of Unfortunate Events Box: The Complete Wreck (Books 1-13)'}),
    bible: isCompilation({title:'ESV Study Bible'}),
    single: isCompilation({title:'The Goldfinch'}),
  }));
  check('compilations identified in the 10k shelf (20+)', comp.held >= 20, String(comp.held));
  check('The Complete Maus is NOT a compilation (conservative match)', comp.maus === false);
  check('boxsets, book-ranges and study bibles ARE', comp.boxset && comp.range && comp.bible && !comp.single);
  const dealt = await page.evaluate(() => {
    const out = [];
    for(let i = 0; i < 6; i++){ S.hand = null; buildDeck(); out.push(...S.deck.filter(id => !String(id).startsWith('ask:'))); }
    return out.filter(id => isCompilation(BY[id])).map(id => BY[id].title);
  });
  check('no compilation is ever dealt', dealt.length === 0, dealt[0]);

  // --- tier-2 fronts: personal line leads, the jacket speaks under it ---
  // the generic umbrella never speaks, even heavily weighted
  const sup = await page.evaluate(() => {
    S.tagW['memoir'] = 2;
    const out = frontTeaser({ id:'x1', title:'X', author:'Nobody Q', tags:['memoir'], axes:[.5,.5,.5,.5] });
    delete S.tagW['memoir'];
    return out;
  });
  check('broad-tag-only evidence yields no personal line', sup === '', sup.slice(0, 60));

  // a specific tag with a named neighbor still speaks
  const tieR = await page.evaluate(() => {
    const sells = CATALOG.filter(x => x.sell);
    const b = CATALOG.find(x => !x.sell && !known(x.id) && !isGrave(x) && specific(x.tags || []).length && x.isbn13 && sells.some(n => kinship(n, x) && specific(n.tags)[0] === specific(x.tags)[0]));
    const t = specific(b.tags)[0];
    const n = sells.find(x => kinship(x, b) && specific(x.tags)[0] === t);
    seedToTier(n.id, 'loved');
    S.tagW[t] = 1.2;
    window.__t2b = b; window.__t2tag = t;
    return { tie: frontTeaser(b), t };
  });
  check('specific shared tag + named neighbor still speaks', tieR.tie.includes(tieR.t.replace(/-/g, ' ')) && /<b>/.test(tieR.tie), tieR.tie.slice(0, 70));

  // excerpt selection follows the reader: two profiles, two different excerpts
  const picks = await page.evaluate(() => {
    const b = { desc: 'A sweeping family saga across three generations of mothers and daughters. A detective closes in on a murderer through the fog. The language is lyrical, a meditation in prose.' };
    const save = { ax: S.ax.slice(), tw: S.tagW };
    S.tagW = { mystery: 1.5 }; S.ax = [.5, .5, .2, .5];
    const p1 = pickJacket(b, 100);   // room for one sentence
    S.tagW = { 'family-saga': 1.5 }; S.ax = [.5, .5, .9, .5];
    const p2 = pickJacket(b, 100);
    S.ax = save.ax; S.tagW = save.tw;
    return { p1, p2 };
  });
  check('jacket excerpt is chosen for the reader (two profiles differ)',
    picks.p1 !== picks.p2 && /detective|murderer/i.test(picks.p1) && !/detective|murderer/i.test(picks.p2),
    (picks.p1 || '').slice(0, 50) + ' || ' + (picks.p2 || '').slice(0, 50));

  // on the browsing shelves the book's own words share the front (For you keeps them behind Details)
  // hierarchy on the card: personal line largest, jacket under it, labeled
  await page.evaluate(() => {
    const b = window.__t2b;
    S.tagW[window.__t2tag] = 1.2;
    b.desc = 'From the ruins of an old world, a story of escape and survival. The writing is lyrical and strange.';
    S.deck = [b.id]; S.deckPos = 0; S.hand = null; S.mode = 'genre'; S.genre = 'literary'; render();
  });
  await page.waitForTimeout(450);
  const hier = await page.evaluate(() => {
    const lead = document.querySelector('.card .t2lead'), sub = document.querySelector('.card .jsub');
    const fs = el => el ? parseFloat(getComputedStyle(el).fontSize) : 0;
    return { lead: !!lead, sub: !!sub, ok: fs(lead) >= fs(sub) && fs(lead) > 0,
      label: (sub?.textContent || '').includes("What it's about") };
  });
  check('tier-2 hierarchy: personal line ≥ jacket excerpt, excerpt labeled', hier.lead && hier.sub && hier.ok && hier.label, JSON.stringify(hier));
  await page.screenshot({path: path.join(SHOTS, 'l-t2jacket-dark-390.png')});

  // with no personal line, the jacket excerpt takes the pitch slot — still labeled
  const primary = await page.evaluate(() => {
    const b = CATALOG.find(x => !x.sell && !known(x.id) && x !== window.__t2b);
    b.tags = ['memoir']; b.desc = 'A quiet account of one ordinary life, told over a single winter. It became a word-of-mouth classic.';
    S.deck = [b.id]; S.deckPos = 0; render();
    return new Promise(res => setTimeout(() => {
      const t2 = document.querySelector('.card .sell.t2');
      res({ t2: !!t2, lead: !!document.querySelector('.card .t2lead'),
        label: (t2?.textContent || '').includes("What it's about"),
        words: (t2?.textContent || '').includes('ordinary life') });
    }, 350));
  });
  check('no personal evidence: jacket leads the card, still labeled', primary.t2 && !primary.lead && primary.label && primary.words, JSON.stringify(primary));

  // hydration fills the reserved slot without moving the card
  await page.route('**/openlibrary.org/isbn/**', r => r.fulfill({contentType:'application/json',
    headers:{'access-control-allow-origin':'*'}, body: JSON.stringify({ works:[{key:'/works/OLJX'}] })}));
  await page.route('**/openlibrary.org/works/OLJX.json', r => r.fulfill({contentType:'application/json',
    headers:{'access-control-allow-origin':'*'},
    body: JSON.stringify({ description: 'An orphan inherits a locked library and the debts that come with it. Every borrowed book must be returned to its rightful century.' })}));
  const hyd = await page.evaluate(() => {
    localStorage.removeItem('old-desc-v4');   // earlier prefetches cached empty answers from the old route
    const b = CATALOG.find(x => !x.sell && !known(x.id) && x.isbn13 && x.desc === undefined && specific(x.tags || []).length);
    S.tagW[specific(b.tags)[0]] = 1.2;    // give it a personal lead so the jacket lands in the sub slot
    window.__hb = b;
    S.deck = [b.id]; S.deckPos = 0; render();
    return new Promise(res => setTimeout(() => res({
      h0: document.querySelector('.card .cface')?.getBoundingClientRect().height,
      empty: (document.querySelector('.card .jsub') || {}).innerHTML === '' }), 200));
  });
  await page.waitForFunction(() => window.__hb.desc !== undefined, {timeout: 8000});
  await page.waitForTimeout(400);
  const hyd2 = await page.evaluate(() => { const s = document.querySelector('.card [data-jacket]'); return {
    h1: document.querySelector('.card .cface')?.getBoundingClientRect().height,
    desc: (window.__hb.desc || '').slice(0, 40),
    filled: /what it's about/i.test(s?.textContent || ''),
    words: /locked library|rightful century/.test(s?.textContent || '') }; });
  check('jacket copy hydrates in place', hyd2.filled && hyd2.words, JSON.stringify(hyd2));
  check('card height stable through hydration', Math.abs((hyd.h0 || 0) - (hyd2.h1 || 1)) < 1, `${hyd.h0} -> ${hyd2.h1}`);

  // a wordless tier-2 card steps back while worded candidates remain
  const demo = await page.evaluate(() => {
    const dry = CATALOG.find(x => !x.sell && !known(x.id) && x !== window.__hb && x !== window.__t2b && specific(x.tags||[]).every(t => !S.tagW[t]));
    dry.desc = null; dry.tags = ['memoir'];
    const wet = CATALOG.find(x => x.sell && !known(x.id) && hasWhy(x));
    S.deck = [dry.id, wet.id]; S.deckPos = 0; render();
    return new Promise(res => setTimeout(() => res({
      top: document.querySelector('.deck .card:last-child')?.dataset.bid, dry: dry.id, wet: wet.id }), 350));
  });
  check('wordless tier-2 card steps back for a worded one', demo.top === demo.wet, JSON.stringify(demo));

  // --- the bookplate and its picker (the pins' one home) ---
  await page.evaluate(() => {
    CATALOG.filter(b => b.sell).slice(0, 5).forEach((b, i) => seedToTier(b.id, i < 4 ? 'loved' : 'fine'));
    S.tab = 'you'; S.hand = null; render();
  });
  await page.waitForTimeout(500);
  check('no pins on the shelf rows', !(await page.$('.favpin')) && !/[☆★]/.test(await page.textContent('#rank')));
  await page.click('#plateb'); await page.waitForTimeout(500);
  const pins = await page.$$('.pick');
  const shelfN = await page.evaluate(() => S.tiers.loved.length);
  check('the picker offers every loved book and no other', pins.length === shelfN && shelfN >= 3, `${pins.length}/${shelfN}`);
  const was = await page.evaluate(() => plateFour());
  await pins[1].click(); await pins[2].click(); await page.waitForTimeout(200);   // two of the four off…
  await pins[shelfN - 1].click(); await page.waitForTimeout(200);                  // …and the last book on
  const faves = await page.evaluate(() => ({ f: [...S.faves], four: plateFour(), last: S.tiers.loved.at(-1) }));
  check('choices land in S.faves and lead the plate four', faves.f.join() === [was[0], was[3], faves.last].join() && faves.four.slice(0, 3).join() === faves.f.join(), JSON.stringify(faves));
  await page.click('.sheetx'); await page.waitForTimeout(200);
  const capped = await page.evaluate(() => {
    const ids = S.tiers.loved.filter(id => !S.faves.includes(id));
    toggleFave(ids[0]);
    return { four: S.faves.length, fifth: toggleFave(ids[1]), still: S.faves.length };
  });
  check('a fifth pin is refused politely', capped.four === 4 && capped.fifth === false && capped.still === 4);
  await page.evaluate(() => render()); await page.waitForTimeout(400);
  await page.screenshot({path: path.join(SHOTS, 'l-library-pins-dark-390.png')});

  await page.click('#plateb'); await page.waitForTimeout(600);
  const plateTxt = await page.evaluate(() => document.querySelector('.platesheet')?.textContent + document.querySelector('.platesheet .sendcard img').alt);
  check('the bookplate says which lane it is, and describes itself', /For a friend/.test(plateTxt) && /Your shelf, to show/.test(plateTxt) && /Your bookplate: /.test(plateTxt), plateTxt);
  await page.screenshot({path: path.join(SHOTS, 'l-plate-dark-390.png')});

  // canvas export: spines painted (CDN has no CORS), canvas untainted, real PNG out
  const blob = await page.evaluate(() => plateBlob().then(b => b && { size: b.size, type: b.type }));
  check('plateBlob renders a real PNG past the tainted-canvas trap', !!blob && blob.type === 'image/png' && blob.size > 20000, JSON.stringify(blob));
  await page.click('#shareplate');
  await page.waitForFunction(() => /✓|instead/.test(document.querySelector('#shareplate')?.textContent || ''), {timeout: 15000});
  const btnTxt = await page.evaluate(() => document.querySelector('#shareplate').textContent);
  check('share button lands on Saved/Shared ✓ (download fallback in headless)', /✓/.test(btnTxt), btnTxt);

  // --- light theme spot ---
  await page.evaluate(() => { document.querySelector('.sheetx')?.click(); S.tab = 'discover'; S.hand = null; S.mode = 'foryou'; buildDeck(); render(); });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.evaluate(() => { document.documentElement.setAttribute('data-theme', 'light'); localStorage.setItem('handed-theme','light'); });
  await page.waitForTimeout(500);
  m = await markTxt(page);
  check('light theme: marker present on the deck', /^Hand 1 of 5/.test(m), m);
  await page.screenshot({path: path.join(SHOTS, 'l-hand1-light-390.png')});

  check('zero console errors', errors.length === 0, errors[0]);
  await browser.close(); srv.close();
  checks.forEach(c => console.log(c));
  const fails = checks.filter(c => c.startsWith('FAIL')).length;
  console.log(`${checks.length - fails}/${checks.length} passed`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FATAL', e); (globalThis.__checks || []).forEach(c => console.log(c)); process.exit(1); });
