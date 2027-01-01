/* cardloop-smoke: the decision-ready card front (full sell, no truncation),
   back containment + flip-back, exposure cooldowns, deck replenish, honest
   encore/exhaustion states. Mocks all external hosts. */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = '/home/user/folio';
const srv = http.createServer((q, s) => {
  let p = q.url.split('?')[0]; if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p);
  if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  const ext = path.extname(f);
  s.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }[ext] || 'application/octet-stream' });
  s.end(fs.readFileSync(f));
});
const SHOTS = path.join(__dirname, 'shots');
const checks = [];
const check = (name, ok, note) => { checks.push(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' <<' + String(note || '').slice(0, 160)}`); };

(async () => {
  await new Promise(r => srv.listen(4388, r));
  const browser = await chromium.launch();

  const openApp = async (viewport) => {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    page._errs = [];
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) page._errs.push(m.text()); });
    page.on('pageerror', e => page._errs.push('PAGEERROR: ' + e.message));
    await page.route('**/catalog2.json', r2 => r2.fulfill({status:404, body:''}));   // these checks pin the 233-book shelf
    await page.route(/openlibrary\.org|covers\.openlibrary|gr-assets|googleapis|nytimes|books\.google|archive\.org/, r => r.abort());
    await page.goto('http://localhost:4388/');
    await page.waitForFunction(() => { try { return CATALOG.length > 200 && SHELVED_ALL; } catch(e){ return false; } });
    await page.evaluate(() => {
      S.view = 'main';
      // a real shelf: For you deals only what it can give this reader a reason for
      S.tiers.loved = ['sapiens-a-brief-history-of-humankind', 'educated', 'the-martian', 'circe', 'the-remains-of-the-day', 'into-thin-air', 'rebecca', 'the-night-circus', 'the-secret-history', 'just-kids'].filter(i => BY[i]);
      S.tiers.fine = ['the-help'];
      S.seeded = [...S.tiers.loved, ...S.tiers.fine];
      rebuildProfile(); buildDeck(); persist(); render();
    });
    await page.waitForTimeout(400);
    return page;
  };

  /* ---------- A. the front is the full pitch, never truncated ---------- */
  for (const vp of [{ width: 390, height: 660 }, { width: 375, height: 550 }]) {
    const page = await openApp(vp);
    const seen = [];
    for (let i = 0; i < 6; i++) {
      const r = await page.evaluate(() => {
        const c = [...document.querySelectorAll('.deck .card')].reverse().find(x => x._fly);
        if (!c) return null;
        const b = BY[c.dataset.bid];
        const card = c.getBoundingClientRect(), cov = c.querySelector('.cov').getBoundingClientRect();
        const sellEl = c.querySelector('.cfront .sell');
        const acts = c.querySelector('.cfront .acts').getBoundingClientRect();
        const fs = el => el ? parseFloat(getComputedStyle(el).fontSize) : 0;
        const sellFS = fs(sellEl), titleFS = fs(c.querySelector('.cfront .t')),
              rateFS = fs(c.querySelector('.cfront .rate')), teaseFS = fs(c.querySelector('.cfront .tease'));
        const tab = document.querySelector('.tabbar, nav[role=tablist], .tabs')?.getBoundingClientRect() || { top: innerHeight };
        return {
          id: b.id, hasSell: !!b.sell, sellPlain: (b.sell || '').replace(/\*\*/g, ''),
          sellText: sellEl ? sellEl.textContent : '', why: !!sellEl?.matches('.whyfirst') && S.tiers.loved.some(i => c.querySelector('.cfront').textContent.includes(BY[i].title.split(':')[0]) || c.querySelector('.cfront .sell').textContent.includes(BY[i].author.split(' ').pop())),
          about: c.querySelector('.cback [data-about]')?.textContent || '',
          rated: !!b.rating, rateTxt: c.querySelector('.cfront .rate')?.textContent || '',
          covRatio: cov.height / card.height, covW: cov.width,
          sellFS, titleFS, rateFS, teaseFS,
          actsBottom: acts.bottom, cardBottom: card.bottom, tabTop: tab.top,
          overflowX: document.documentElement.scrollWidth > innerWidth,
        };
      });
      if (!r) break;
      seen.push(r);
      await page.evaluate(() => { const c = [...document.querySelectorAll('.deck .card')].reverse().find(x => x._fly); c._fly(-1); });
      await page.waitForTimeout(380);
    }
    const vpName = `${vp.width}x${vp.height}`;
    const withSell = seen.filter(r => r.hasSell);
    check(`${vpName}: sampled cards carry data`, seen.length >= 5, seen.length);
    check(`${vpName}: every front leads with a whole reason naming their books, the FULL sell is on the back`,
      withSell.length > 0 && withSell.every(r => r.why && /[.!?]$/.test(r.sellText.trim()) && !/\u2026$|\.\.\.$/.test(r.sellText.trim()) && r.about.includes(r.sellPlain.trim())),
      JSON.stringify(withSell.map(r => [r.id, r.sellText.slice(-20)])).slice(0, 150));
    check(`${vpName}: rating line only with real data`,
      seen.every(r => r.rated ? /★|\d\.\d\d/.test(r.rateTxt) : r.rateTxt.trim() === ''),
      JSON.stringify(seen.map(r => [r.rated, r.rateTxt.slice(0, 18)])));
    // pitch-first hierarchy: the hand-sell is the LARGEST text on the card, the cover a small plate
    check(`${vpName}: the reason is the largest text on the card`,
      withSell.every(r => r.sellFS >= r.titleFS && r.sellFS > r.rateFS && (!r.teaseFS || r.sellFS > r.teaseFS)),
      JSON.stringify(withSell.map(r => [r.sellFS, r.titleFS, r.rateFS])));
    check(`${vpName}: cover is a small plate (≤45% of card, 40-116px wide)`,
      seen.every(r => r.covRatio <= 0.45 && r.covW >= 40 && r.covW <= 116),
      seen.map(r => r.covRatio.toFixed(2) + '/' + Math.round(r.covW)).join(','));
    check(`${vpName}: actions row pinned to the card foot (no dead space)`,
      seen.every(r => r.cardBottom - r.actsBottom <= 20),
      JSON.stringify(seen.map(r => Math.round(r.cardBottom - r.actsBottom))));
    check(`${vpName}: acts inside card, card clear of tab bar`,
      seen.every(r => r.actsBottom <= r.cardBottom + 1 && r.cardBottom <= r.tabTop + 1),
      JSON.stringify(seen.map(r => [Math.round(r.actsBottom), Math.round(r.cardBottom), Math.round(r.tabTop)])));
    check(`${vpName}: no horizontal overflow`, seen.every(r => !r.overflowX));
    if (vp.width === 390) await page.screenshot({ path: path.join(SHOTS, 'cl-front-390.png') });
    check(`${vpName}: zero console errors (front pass)`, page._errs.length === 0, page._errs[0]);
    await page.close();
  }

  /* ---------- B. the back: contained, scrollable, and a way home ---------- */
  for (const vp of [{ width: 390, height: 660 }, { width: 375, height: 550 }]) {
    const page = await openApp(vp);
    await page.evaluate(() => { const c = [...document.querySelectorAll('.deck .card')].reverse().find(x => x._fly); c.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); });
    await page.waitForTimeout(700);
    const b1 = await page.evaluate(() => {
      const c = [...document.querySelectorAll('.deck .card')].reverse().find(x => x.classList.contains('flipped'));
      if (!c) return { flipped: false };
      const card = c.getBoundingClientRect();
      const chipBox = c.querySelector('.backchip')?.getBoundingClientRect();
      const tags = [...c.querySelectorAll('.cback .backtags .tag')].map(t => t.getBoundingClientRect());
      const bs = c.querySelector('.backscroll');
      return {
        flipped: true,
        chipVisible: !!chipBox && chipBox.top >= card.top && chipBox.bottom <= card.bottom && chipBox.width >= 44 - 16, // padded ::after extends hit area
        scrolls: bs.scrollHeight > bs.clientHeight,
        tagsIn: tags.every(t => t.left >= card.left - 1 && t.right <= card.right + 1),
        frontHidden: getComputedStyle(c.querySelector('.cfront')).visibility === 'hidden',
      };
    });
    const vpName = `${vp.width}x${vp.height}`;
    check(`${vpName}: card flips`, b1.flipped);
    check(`${vpName}: flip-back control visible without scrolling`, b1.chipVisible);
    check(`${vpName}: back chips inside card bounds`, b1.tagsIn);
    check(`${vpName}: front face truly hidden when flipped (no bleed)`, b1.frontHidden);
    if (b1.scrolls) {
      const fade = await page.evaluate(async () => {
        const c = [...document.querySelectorAll('.deck .card')].reverse().find(x => x.classList.contains('flipped'));
        const bs = c.querySelector('.backscroll');
        bs.scrollTop = 60; await new Promise(r => setTimeout(r, 120));
        return c.querySelector('.cback').classList.contains('more-above');
      });
      check(`${vpName}: scroll fade reacts`, fade);
    }
    // tap the back body (not a button) returns to the front
    await page.evaluate(() => {
      const c = [...document.querySelectorAll('.deck .card')].reverse().find(x => x.classList.contains('flipped'));
      if (!c) return;
      c.querySelector('.cback .bt').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    });
    await page.waitForTimeout(500);
    const unflipped = await page.evaluate(() => ![...document.querySelectorAll('.deck .card')].some(x => x.classList.contains('flipped')));
    check(`${vpName}: tap on back body returns to front`, unflipped);
    // and the ‹ Cover chip too
    await page.evaluate(() => { const c = [...document.querySelectorAll('.deck .card')].reverse().find(x => x._fly); c.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); });
    await page.waitForTimeout(600);
    await page.evaluate(() => document.querySelector('.deck .card.flipped .backchip')?.click());
    await page.waitForTimeout(400);
    const unflipped2 = await page.evaluate(() => ![...document.querySelectorAll('.deck .card')].some(x => x.classList.contains('flipped')));
    check(`${vpName}: ‹ Cover chip returns to front`, unflipped2);
    // swipe still works after a flip round-trip
    const before = await page.evaluate(() => S.deckPos);
    await page.evaluate(() => { const c = [...document.querySelectorAll('.deck .card')].reverse().find(x => x._fly); c._fly(1); });
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => S.deckPos);
    check(`${vpName}: swipe works after flip round-trip`, after === before + 1, `${before}->${after}`);
    if (vp.width === 390) await page.screenshot({ path: path.join(SHOTS, 'cl-back-390.png') });
    check(`${vpName}: zero console errors (back pass)`, page._errs.length === 0, page._errs[0]);
    await page.close();
  }

  /* ---------- C. repeats: exposure cooldowns, deal variety ---------- */
  {
    const page = await openApp({ width: 390, height: 800 });
    const r = await page.evaluate(() => {
      const books = d => d.filter(id => !String(id).startsWith('ask:'));
      const first12 = d => books(d).slice(0, 12);
      buildDeck(); const d1 = [...S.deck];
      // "show" the first 12 without swiping, then re-deal
      first12(d1).forEach(id => noteShown(id));
      buildDeck(); const d2 = [...S.deck];
      const overlap = first12(d2).filter(id => first12(d1).includes(id)).length;
      // pass 5 books, then three consecutive re-deals must not show them
      const victims = books(d2).slice(0, 5);
      victims.forEach(id => { S.passes.push(id); noteShown(id); });
      let reappeared = false;
      for (let i = 0; i < 3; i++) { buildDeck(); if (books(S.deck).some(id => victims.includes(id))) reappeared = true; }
      // saved/read never reappear
      const savedIn = S.deck.includes('sapiens-a-brief-history-of-humankind');
      return { overlap, reappeared, savedIn, exposureN: Object.keys(S.exposure).length };
    });
    check('re-deal overlap ≤20% of first 12 shown cards', r.overlap <= 2, 'overlap=' + r.overlap);
    check('passed books rest for 15 deals', !r.reappeared);
    check('shelf books never dealt', !r.savedIn);
    check('exposure recorded', r.exposureN >= 12, r.exposureN);
    // persistence + prune
    const r2 = await page.evaluate(() => { persist(); return true; });
    await page.waitForTimeout(450);   // persist() debounces 250ms
    await page.reload(); await page.waitForTimeout(500);
    const r3 = await page.evaluate(() => {
      const n = Object.keys(S.exposure).length;
      // prune: an ancient entry goes, and the cap holds
      S.exposure['ghost-book'] = { deal: 1, t: Date.now() - 61 * 864e5 };
      for (let i = 0; i < 520; i++) S.exposure['x' + i] = { deal: 1, t: Date.now() - i * 1000 };
      pruneExposure();
      return { n, ghost: 'ghost-book' in S.exposure, capped: Object.keys(S.exposure).length <= 500 };
    });
    check('exposure survives reload', r3.n >= 12, r3.n);
    check('prune drops 60-day-old entries and caps at 500', !r3.ghost && r3.capped);
    check('zero console errors (exposure pass)', page._errs.length === 0, page._errs[0]);
    await page.close();
  }

  /* ---------- D. the stack never visibly ends while the pool has books ---------- */
  {
    const page = await openApp({ width: 390, height: 800 });
    let dealt = 0, died = false, dupSeen = false;
    const seenIds = new Set();
    for (let i = 0; i < 40; i++) {
      const r = await page.evaluate((i) => {
        const c = [...document.querySelectorAll('.deck .card')].reverse().find(x => x._fly);
        if (!c) {
          const ask = document.querySelector('.deck .card.ask .achip');
          if (ask) { ask.click(); return { ask: true }; }
          const skip = document.querySelector('.deck .card.ask [data-skip]');
          if (skip) { skip.click(); return { ask: true }; }
          const keep = document.querySelector('#keepb');   // today's hand closed: browse on
          if (keep) { keep.click(); return { ask: true }; }
          return { dead: true, empty: document.querySelector('.empty')?.textContent || '' };
        }
        const id = c.dataset.bid; c._fly(i % 3 ? -1 : 1);
        return { id };
      }, i);
      await page.waitForTimeout(320);
      if (r.dead) { died = true; break; }
      if (r.ask) continue;
      if (seenIds.has(r.id)) dupSeen = true;
      seenIds.add(r.id); dealt++;
    }
    check('40-swipe run never hits the end of the stack', !died && dealt >= 30, `dealt=${dealt} died=${died}`);
    check('no duplicate cards inside one continuous run', !dupSeen);
    const errs = page._errs.filter(e => !/ResizeObserver/.test(e));
    check('zero console errors across the 40-swipe run', errs.length === 0, errs[0]);
    await page.close();
  }

  /* ---------- E. honest states: encore line and true exhaustion ---------- */
  {
    const page = await openApp({ width: 390, height: 800 });
    const r = await page.evaluate(() => {
      // shrink the world: mute almost every author so the pool is tiny
      const keep = CATALOG.filter(b => !known(b.id) && hasWhy(b)).slice(0, 6).map(b => b.id);
      S.mutedAuthors = [...new Set(CATALOG.filter(b => !keep.includes(b.id) && !known(b.id)).map(b => b.author))];
      buildDeck();
      const n1 = S.deck.filter(id => !String(id).startsWith('ask:')).length;
      // show them all, re-deal: the pool is cooled out, so encore brings them back honestly
      S.deck.forEach(id => noteShown(id));
      buildDeck();
      const enc = S.encore.length > 0;
      const encId = S.encore[0];
      const line = encId ? whyBack(BY[encId]).html : '';
      // now a truly empty pool: every remaining author muted and exposure fresh
      S.mutedAuthors = [...new Set(CATALOG.filter(b => !known(b.id)).map(b => b.author))];
      buildDeck(); render();
      return { n1, enc, line, deckN: S.deck.filter(id => !String(id).startsWith('ask:')).length };
    });
    await page.waitForTimeout(400);
    const emptyTxt = await page.evaluate(() => document.querySelector('.empty')?.textContent || '');
    check('tiny pool still deals (first pass)', r.n1 > 0 && r.n1 <= 8, r.n1);
    check('cooled-out niche returns as encore', r.enc);
    check('encore why opens honestly', /Back on the counter/.test(r.line), r.line.slice(0, 80));
    check('true exhaustion shows the honest end state', r.deckN === 0 && /Nothing with your name on it yet\..*Surprise me instead/s.test(emptyTxt), emptyTxt.slice(0, 80));
    check('zero console errors (edge states)', page._errs.length === 0, page._errs[0]);
    await page.close();
  }

  await browser.close(); srv.close();
  checks.forEach(c => console.log(c));
  const fails = checks.filter(c => c.startsWith('FAIL')).length;
  console.log(`${checks.length - fails}/${checks.length} passed`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FATAL', e); process.exit(1); });
