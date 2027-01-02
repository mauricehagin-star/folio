/* library-smoke: author mute, excitement-pass sells, nightstand reorder/buy/boost,
   queue-vein whys, sheet fit on phones, More-like-this seeded decks. */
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
  await new Promise(r => srv.listen(4315, r));
  const browser = await chromium.launch();
  const page = await browser.newPage({viewport:{width:390,height:660}, deviceScaleFactor:1});
  const errors = [];
  page.on('console', m => { if(m.type()==='error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR: '+e.message));
  await page.route('**/catalog2.json', r2 => r2.fulfill({status:404, body:''}));   // these checks pin the 233-book shelf
  for(const pat of ['**/openlibrary.org/**', '**/www.googleapis.com/**', '**/api.nytimes.com/**'])
    await page.route(pat, route => route.fulfill({contentType:'application/json',
      headers:{'access-control-allow-origin':'*'}, body:'{}'}));
  await page.route('**/images.gr-assets.com/**', route => route.fulfill({contentType:'image/jpeg', body:JPEG}));
  await page.route('**/covers.openlibrary.org/**', route => route.abort());
  const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, {recursive:true});
  const shot = n => page.screenshot({path: path.join(SHOTS, n + '.png')});
  const checks = [];
  const check = (name, ok) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);

  await page.goto('http://localhost:4315/');
  await page.waitForTimeout(800);
  await page.click('#skip'); await page.waitForTimeout(600);

  // ---------- B. the excitement pass ----------
  const sells = await page.evaluate(() => {
    const ab = BY['abundance'];
    return {
      allBounded: CATALOG.every(b => b.sell && b.sell.length >= 30 && b.sell.length <= 240),
      abHook: ab.hook, abSell: ab.sell,
      five: ['nexus','outlive','tomorrow-and-tomorrow-and-tomorrow','the-body-bryson','becoming']
        .map(id => (BY[id]?.sell || BY[id]?.hook || '').length),
      synopsisLeftovers: CATALOG.filter(b => /\b(examines|explores why|is a book about)\b/i.test(b.sell)).map(b => b.id),
    };
  });
  check('every catalog book has a bounded sell', sells.allBounded);
  check('Abundance hook no longer the flat synopsis', !/Why America can't build/.test(sells.abHook)
    && /scarcity is a political choice/i.test(sells.abHook));
  check('Abundance sell is a pitch (furious, then hopeful)', /furious, then hopeful/.test(sells.abSell));
  check('five rewritten entries within bounds', sells.five.every(n => n > 20 && n <= 240));
  check('no synopsis-voice leftovers', sells.synopsisLeftovers.length === 0);

  // ---------- A. author mute ----------
  // shelf a Harari book first: muting must never touch the shelf
  await page.evaluate(() => { seedToTier('sapiens-a-brief-history-of-humankind', 'loved'); });
  await page.evaluate(() => openSheet(BY['nexus']));
  await page.waitForTimeout(500);
  check('sheet offers the mute action', /Don't show me Yuval Noah Harari/.test(await page.textContent('.sheet')));
  await page.click('#muteb'); await page.waitForTimeout(500);
  check('mute toast names the author and the fix', /No more Yuval Noah Harari\..*Undo/s.test(await page.textContent('.toast').catch(()=>'')));
  const mute1 = await page.evaluate(() => {
    const out = { muted: S.mutedAuthors.length === 1, shelfKept: S.tiers.loved.includes('sapiens-a-brief-history-of-humankind'), dealt: false };
    for(let i = 0; i < 5; i++){ S.mode = 'foryou'; buildDeck();
      if(S.deck.some(id => BY[id] && BY[id].author === 'Yuval Noah Harari')) out.dealt = true; }
    return out;
  });
  check('muted author never dealt (5 decks)', !mute1.dealt);
  check('muting keeps the shelved Harari book', mute1.shelfKept);
  check('mutedAuthors recorded once', mute1.muted);
  // reload-stable
  await page.reload(); await page.waitForTimeout(900);
  const mute2 = await page.evaluate(() => {
    let dealt = false;
    for(let i = 0; i < 3; i++){ S.mode = 'foryou'; buildDeck();
      if(S.deck.some(id => BY[id] && BY[id].author === 'Yuval Noah Harari')) dealt = true; }
    return { persisted: (S.mutedAuthors || []).length === 1, dealt };
  });
  check('mute survives reload', mute2.persisted && !mute2.dealt);
  // You tab row + unmute
  await page.click('[data-tab="you"]'); await page.waitForTimeout(500);
  check('You tab lists the muted author', !!(await page.$('#mutedcard')));
  await shot('lib-muted-row');
  await page.click('[data-unmute="0"]'); await page.waitForTimeout(500);
  const unmuted = await page.evaluate(() =>
    (S.mutedAuthors || []).length === 0 &&
    CATALOG.some(b => b.author === 'Yuval Noah Harari' && !known(b.id) && !isMuted(b)));
  check('unmute restores the author to the pool', unmuted);
  check('muted card gone after unmute', !(await page.$('#mutedcard')));

  // ---------- C. nightstand: order, reorder, buy, boost ----------
  await page.evaluate(() => {
    // a clean, known queue: horror on top, then literary, then sci-fi
    S.saved = []; S.savedMeta = {};
    for(const id of ['the-shining', 'stoner', 'the-martian']){
      S.saved.push(id); S.savedMeta[id] = { d: Date.now(), m: 'the shop' };
    }
    rebuildProfile(); persist();
  });
  await page.click('[data-tab="saved"]'); await page.waitForTimeout(500);
  check('nightstand heading', /book(s)? saved/i.test(await page.textContent('.view.main h1')));
  check('rows render in our order: the best score on top, the rest behind it', await page.evaluate(() => {
    const on = [...document.querySelectorAll('#rows .rowb.ns')].map(r => r.dataset.id), sc = on.map(pileScore);
    return on.length === 3 && on.join() === S.saved.join() && sc[0] > sc[1] && sc[1] > sc[2]; }));
  check('drag handles present', (await page.$$eval('.nshandle', h => h.length)) === 3);
  await shot('lib-nightstand');
  // queue boost: top-of-queue tags outweigh bottom
  const boost = await page.evaluate(() => {
    const w = pins => { S.pins = pins; rebuildProfile(); return S.tagW['horror'] || 0; };
    const top = w({ 'the-shining': 0 }), bottom = w({ 'the-shining': 2 }), ours = w({}); persist();
    return { top, bottom, ours };
  });
  check('a book put on top weighs more than one put at the bottom', boost.top > boost.bottom + 0.05);
  check('and our own order adds nothing', boost.ours < boost.bottom - 0.02 && boost.ours > 0);
  // drag row 3 to the top, by mouse on the handle
  const was = await page.evaluate(() => [...S.saved]);
  const h3 = await page.locator('#rows .rowb.ns .nshandle').nth(2).boundingBox();
  const r1 = await page.locator('#rows .rowb.ns').first().boundingBox();
  await page.mouse.move(h3.x + h3.width/2, h3.y + h3.height/2);
  await page.mouse.down();
  await page.mouse.move(h3.x + h3.width/2, r1.y + 4, {steps: 10});
  await page.mouse.up(); await page.waitForTimeout(600);
  const order = await page.evaluate(() => S.saved.join(','));
  check('drag-reorder moves the third book to the top and pins it', order.split(',')[0] === was[2] && order.split(',').length === 3 && await page.evaluate(id => S.pins[id] === 0 && Object.keys(S.pins).length === 1, was[2]));
  await page.reload(); await page.waitForTimeout(900);
  check('queue order survives reload', (await page.evaluate(() => S.saved.join(','))) === order);
  // queue-vein why: candidate sharing the top book's strong tag cites the nightstand
  const qwhy = await page.evaluate(() => {
    S.saved = ['the-shining', 'stoner', 'the-martian'];   // horror on top
    S.compLog = []; rebuildProfile(); resetWhyState();
    S.tagW['horror'] = Math.max(S.tagW['horror'] || 0, 1.2);
    const cand = CATALOG.find(b => !known(b.id) && (b.tags || []).includes('horror') && kinship(b, BY['the-shining']));
    S.deck = [];   // judged on its own: inside a hand another card may already be citing The Shining
    const hit = cand ? whyHtml(cand) : '';
    resetWhyState();
    const topTags = new Set(['the-shining','stoner','the-martian'].flatMap(id => BY[id].tags || []));
    const far = CATALOG.find(b => !known(b.id) && !(b.tags || []).some(t => topTags.has(t)));
    const miss = far ? whyHtml(far) : '';
    S.saved = ['the-martian', 'the-shining', 'stoner']; rebuildProfile(); persist();
    return { hit, miss, cand: !!cand, far: !!far };
  });
  check('queue-vein why cites the top nightstand book on a shared tag',
    qwhy.cand && /top of your saved list|top of your list|on your saved list|you saved|caught your eye/i.test(qwhy.hit) && /The Shining/.test(qwhy.hit));
  check('no shared tag, no nightstand citation', qwhy.far && !/saved list|top of your list|you saved/i.test(qwhy.miss));
  // the saved book's sheet jumps to GET A COPY
  await page.click('[data-tab="saved"]'); await page.waitForTimeout(500);
  await page.locator('.nsrows .rowb .t').first().click(); await page.waitForTimeout(400); await page.click('#copyb'); await page.waitForTimeout(700);
  const buyJump = await page.evaluate(() => {
    const inner = document.querySelector('.sheet .inner');
    return inner ? { scrolled: inner.scrollTop > 40, hasBuy: !!document.querySelector('#buy') } : null;
  });
  check('a saved book\'s sheet jumps to GET A COPY', !!buyJump && buyJump.hasBuy && buyJump.scrolled);
  await page.click('.sheetx'); await page.waitForTimeout(300);

  // ---------- F. more like this ----------
  await page.evaluate(() => openSheet(BY['piranesi']));
  await page.waitForTimeout(400);
  check('sheet offers More like this', !!(await page.$('#likeb')));
  await page.click('#likeb'); await page.waitForTimeout(700);
  const like1 = await page.evaluate(() => {
    const seed = BY['piranesi'], st = new Set(seed.tags || []);
    const ids = S.deck.filter(id => BY[id]);
    return {
      mode: S.mode, n: ids.length,
      similar: ids.filter(id => (BY[id].tags || []).some(t => st.has(t))).length,
      noKnown: ids.every(id => !known(id)),
      whySeed: /piranesi/i.test(whyBack(BY[ids[0]]).html) && /piranesi/i.test(document.querySelector('.deck .card:last-child .cfront').textContent),
      chip: !!document.querySelector('#likechip'),
    };
  });
  check('like mode dealt a seeded deck', like1.mode === 'like' && like1.n >= 8);
  check('seeded deck is actually similar (≥8 share a tag)', like1.similar >= 8);
  check('seeded deck excludes read/saved', like1.noKnown);
  check('seeded why names the seed book', like1.whySeed);
  check('Like chip shows with an exit', like1.chip);
  await shot('lib-likedeck');
  // mute inside like mode: author drops from the seeded deck too
  const likeMute = await page.evaluate(() => {
    const victim = BY[S.deck.find(id => BY[id])];
    muteAuthor(victim);
    buildDeck();
    const out = !S.deck.some(id => BY[id] && BY[id].author === victim.author);
    unmuteAuthor(victim.author); buildDeck();
    return out;
  });
  check('mute reaches the seeded deck', likeMute);
  await page.waitForTimeout(300);
  await page.click('#likechip'); await page.waitForTimeout(600);
  const exited = await page.evaluate(() => ({ mode: S.mode, chip: !!document.querySelector('#likechip') }));
  check('exit chip returns to For-you', exited.mode === 'foryou' && !exited.chip);
  // session-only: a persisted like deck resets at boot
  await page.evaluate(() => { S.mode = 'like'; S.likeId = 'piranesi'; buildDeck(); persist(); });
  await page.waitForTimeout(400);
  await page.reload(); await page.waitForTimeout(900);
  check('like mode does not survive reload', (await page.evaluate(() => S.mode)) === 'foryou');

  // ---------- D. sheet fit on real-phone sizes ----------
  for(const [w, h] of [[390, 660], [375, 550]]){
    await page.setViewportSize({width: w, height: h});
    await page.evaluate(() => openSheet(BY['the-seven-deaths-of-evelyn-hardcastle'] || CATALOG[0]));
    await page.waitForTimeout(500);
    const fit = await page.evaluate(() => {
      const d = document.querySelector('.sheet'), inner = d.querySelector('.inner');
      const vw = window.innerWidth;
      let overflow = false;
      inner.querySelectorAll('*').forEach(el => { const r = el.getBoundingClientRect();
        if(r.right > vw + 1 || r.left < -1) overflow = true; });
      const hero = d.querySelector('.prow.hero');
      hero.scrollIntoView({block:'center'});
      const hr = hero.getBoundingClientRect();
      const bar = d.querySelector('.slimbar button'), act = { height: bar.offsetHeight - parseFloat(getComputedStyle(bar, '::after').top) * 2 };
      return { w: d.getBoundingClientRect().width, vw, overflow,
        heroVisible: hr.height > 30 && hr.width > 200, actH: act.height,
        docOverflow: document.documentElement.scrollWidth <= vw + 1 };
    });
    check(`sheet fills ${w}px width exactly`, Math.abs(fit.w - fit.vw) < 2);
    check(`no horizontal overflow in sheet at ${w}x${h}`, !fit.overflow && fit.docOverflow);
    check(`buy hero usable at ${w}x${h}`, fit.heroVisible);
    check(`sheet status bar ≥44px to the thumb at ${w}x${h}`, fit.actH >= 44);
    if(w === 375) await shot('lib-sheet-375');
    await page.click('.sheetx'); await page.waitForTimeout(300);
  }

  // ---------- dark-mode eyeballs ----------
  await page.setViewportSize({width: 390, height: 660});
  await page.click('#themeb'); await page.waitForTimeout(400);
  await page.click('[data-tab="saved"]'); await page.waitForTimeout(400);
  await shot('lib-nightstand-dark');
  await page.evaluate(() => { S.deck.unshift('abundance'); S.deckPos = 0; });
  await page.click('[data-tab="discover"]'); await page.waitForTimeout(600);
  await page.locator('.deck .card:not(.ask)').last().click(); await page.waitForTimeout(900);
  await shot('lib-abundance-back-dark');

  console.log(checks.join('\n'));
  const fails = checks.filter(c => c.startsWith('FAIL'));
  console.log(`\n${checks.length - fails.length}/${checks.length} passed`);
  if(errors.length) console.log('CONSOLE ERRORS:\n' + errors.join('\n'));
  else console.log('zero console errors');
  await browser.close(); srv.close();
  process.exit(fails.length || errors.length ? 1 : 0);
})();
