/* steady-smoke: the shelf photo never leaves anyone hanging. A dead or slow Open Library, adding
   while it still looks, closing halfway, what we saw against what we matched, and a phone that
   runs out of canvas. */
const { chromium } = require('playwright');
const { serve, mockOL } = require('./shelf-lib.js');
const PORT = 4581, sleep = ms => new Promise(r => setTimeout(r, ms));
const BAD = /\u2014|\b[Tt]onight|\b[Ee]venings?\b|\b[Mm]orning|undefined|\bNaN|\[object/;
const DOC = (n, title, author) => ({ key: `/works/OL${n}W`, title, author_name: [author], first_publish_year: 2020, ratings_count: 5, ratings_average: 4.1, isbn: [], subject: ['Fiction'] });
// nobody's books: made up, so that none of them is on our own shelves
const MADE = [['Quarterly Lanterns', 'Odile Brannock'], ['Copper Umbrellas', 'Jasper Tindwell'], ['Seventeen Orchards', 'Maren Holloway'], ['Borrowed Lighthouses', 'Corin Ashdale']];
(async () => {
  const srv = await serve(PORT), browser = await chromium.launch(), checks = [], errors = [], copy = new Set();
  const check = (n, ok, x) => { checks.push(`${ok ? 'PASS' : 'FAIL'} ${n}${x !== undefined && x !== '' ? '  [' + String(x).slice(0, 420) + ']' : ''}`); console.log(checks[checks.length - 1]); };
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if(m.type() === 'error' && !/Failed to load/.test(m.text())) errors.push(m.text()); });
  const net = { docs: MADE.map(([t, a], i) => DOC(i + 1, t, a)) }; await mockOL(page, net);
  // how Open Library behaves: NET.mode(url) gives ms to wait, or Infinity for a request that never ends and ignores its abort
  await page.addInitScript(() => { const F = window.fetch; window.NET = { mode: () => 0, now: 0, max: 0, urls: [] };
    window.fetch = function(u, o){ if(!/openlibrary\.org\/search/.test(String(u))) return F.apply(this, arguments);
      const N = window.NET, ms = N.mode(String(u)); N.urls.push(new URL(u).searchParams.get('q')); N.now++; N.max = Math.max(N.max, N.now); let gone = false; const out = () => { if(!gone){ gone = true; N.now--; } };
      o?.signal?.addEventListener('abort', out);
      return new Promise(r => { if(ms !== Infinity) setTimeout(r, ms); }).then(() => F.call(window, u, o)).finally(out); }; });
  await page.goto(`http://localhost:${PORT}/`); await page.waitForFunction(() => { try { return SHELVED_ALL; } catch(e){ return false; } });
  await page.evaluate(() => {
    let line = 0; const W = (t, x0 = 0) => { line++; return t.split(' ').map((raw, i) => ({ raw, n: plain(raw), c: 95, line, strip: 5000 + window.__s, x0: x0 + i * 60, x1: x0 + i * 60 + 50, y: window.__s * 120, h: 24 })); };
    window.__s = 0;
    window.shelfOf = (books, seen) => { const words = books.flatMap(([t, a]) => { window.__s++; return [...W(t), ...W(a, 700)]; }); return Object.assign(words.length ? [{ deg: 270, words }] : [], { seen, ran: { tiles: books.length, px: 2576, small: 0, lost: 0 } }); };
    window.go = (ways, after = () => {}) => { window.__t0 = Date.now(); window.__end = 0; matchPhoto(ways, after, [NO_SPINES, CLOSER]).then(() => { window.__end = Date.now() - window.__t0; }); };
  });
  const put = (mode = '() => 0') => page.evaluate(mode => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove());
    S = Object.assign(freshState(), { view: 'build', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey() }); resetWhyState(); rebuildProfile(); render(); Object.assign(NET, { mode: eval(mode), now: 0, max: 0, urls: [] }); }, mode);
  const go = (books, seen) => page.evaluate(([b, s]) => go(shelfOf(b, s)), [books, seen]);
  const look = async () => { const r = await page.evaluate(() => { const q = x => document.querySelector(x), v = x => !!q(x)?.offsetParent; return { h: q('.triage h2')?.textContent, rows: [...document.querySelectorAll('.trow .t')].map(x => x.textContent), foot: v('#applyb'), add: q('#applyb')?.textContent, hint: q('#applyhint')?.textContent, bar: v('.lookbar'), wide: q('.lookbar i')?.getBoundingClientRect().width,
    seen: q('#seenline')?.textContent, miss: q('#missline')?.textContent, ran: q('#ranline')?.textContent, more: q('#morephoto label')?.textContent, toast: q('.toast')?.textContent || '', saved: S.saved.map(i => BY[i].title), extra: Object.keys(S.extra).length, end: window.__end }; }); copy.add(await page.evaluate(() => [...document.querySelectorAll('.sheet,.toast')].map(e => e.innerText).join('\n'))); return r; };
  const ended = (ms = 45000) => page.waitForFunction(() => window.__end, null, { timeout: ms });
  const CIRCE = ['CIRCE', 'MADELINE MILLER'], caps = MADE.map(l => l.map(x => x.toUpperCase()));
  let r;

  /* ---------- 1. Open Library never answers ---------- */
  await put('() => Infinity'); await go([CIRCE, ...caps], 5); await sleep(700); r = await look();
  check('the button is there from the first match, and says more may come', r.foot && r.add === 'Add 1 book' && /Still looking/.test(r.hint), JSON.stringify(r));
  check('progress is in plain sight', r.h === 'Matched 1 so far\u2026' && r.bar); const w0 = r.wide; await sleep(1500);
  check('and it moves', (await look()).wide > w0 + 5); await ended(); r = await look();
  check('requests that never end: finished within the deadline, with what was found', r.end <= 21800 && r.h === 'We found 1 book.' && r.foot && !r.bar && r.rows.length === 1, r.end + ' ' + r.h);
  check('and the rest is said honestly, with a way on', /No luck/.test(r.miss) && /isn't answering/.test(r.miss) && r.more === 'Add another photo' && !/Still/.test(r.hint), r.miss);
  await put('() => Infinity'); await go(caps, 4); await sleep(600); r = await look();
  check('nothing found yet: still never an empty sheet', r.bar && /^Matching/.test(r.h) && !r.foot, JSON.stringify(r)); await ended(); r = await look();
  check('nothing found at all: an ending, and another photo one tap away', r.end <= 21800 && r.h === "We couldn't place any of these." && r.more === 'Try another photo' && !r.bar && !r.foot, r.end + ' ' + r.h);
  // it does answer, but slowly and with nothing: only the deadline can end this one
  await put('() => 5500'); net.docs = []; await go([CIRCE, ...Array.from({ length: 24 }, (_, i) => [`PEBBLED ${'ABCDEFGHIJKLMNOPQRSTUVWX'[i]}WENDLE THISTLE${'ABCDEFGHIJKLMNOPQRSTUVWX'[i]}`, `ORLA ${'BCDFGHJKLMNPQRSTVWXZBCDF'[i]}ANDERSOOT`])], 25); await sleep(8000); const most = await page.evaluate(() => NET.max); await ended(); r = await look();
  check('a slow line: the deadline ends it', r.end >= 18000 && r.end <= 21800 && r.h === 'We found 1 book.' && /slow/.test(r.miss), r.end + ' ' + r.miss);
  check('never more than four searches at once', most === 4 && await page.evaluate(() => NET.max) === 4, most); await sleep(400);
  const asked = await page.evaluate(() => NET.urls.length); await sleep(1500); check('and when it ends, the asking ends', await page.evaluate(() => NET.urls.length) === asked);
  const alone = await page.evaluate(async () => { NET.mode = () => Infinity; const t = Date.now(); let e1; try { await olAsk('https://openlibrary.org/search.json?q=x', 700); } catch(e){ e1 = Date.now() - t; } const run = olRun(), t2 = Date.now(); run.arm(); let e2; try { await run.get('https://openlibrary.org/search.json?q=y'); } catch(e){ e2 = Date.now() - t2; } return [e1, e2, OL_WAIT, NET.urls.filter(q => q === 'y').length]; });
  check('each request has its own limit, and one more try', alone[0] >= 690 && alone[0] < 1400 && alone[1] >= 11800 && alone[1] < 13500 && alone[2] === 6000 && alone[3] === 2, alone.join());
  net.docs = MADE.map(([t, a], i) => DOC(i + 1, t, a));

  /* ---------- 2. the same question once ---------- */
  await put('() => 60'); await page.evaluate(b => { const a = shelfOf(b, 0), c = shelfOf(b, 0); go(Object.assign([a[0], { deg: 90, words: c[0].words }], { seen: 0 })); }, caps); await ended(); r = await look();
  const q = await page.evaluate(() => NET.urls); check('the same words twice in a photo are asked for once', q.length >= 4 && new Set(q).size === q.length && r.rows.length === 4, q.join(' ; '));
  const same = await page.evaluate(async () => { const run = olRun(), n = NET.urls.length; await Promise.all([1, 2, 3].map(() => run.get('https://openlibrary.org/search.json?q=once'))); return NET.urls.length - n; }); check('three askers, one request', same === 1, same);

  /* ---------- 3. adding before it's done ---------- */
  const LATE = `u => /quarterly/i.test(u) ? 2500 : /copper/i.test(u) ? 4200 : 9`;
  await put(LATE); await go([CIRCE, caps[0], caps[1]], 3); await page.waitForSelector('#applyb', { state: 'visible' }); await page.click('#applyb'); await sleep(150); r = await look();
  check('added halfway: exactly what was on the list', r.saved.join() === 'Circe' && /1 saved/.test(r.toast), JSON.stringify(r.saved) + r.toast);
  check('and the list stays up, still looking', r.rows.length === 1 && /so far/.test(r.h) && r.add === 'Done' && /Still looking/.test(r.hint), JSON.stringify(r));
  await page.waitForFunction(() => document.querySelectorAll('.trow').length === 2); r = await look();
  check('a later find joins it, and the button follows', r.add === 'Add 1 more' && /^1 more found\./.test(r.hint) && r.saved.length === 1, r.add + ' / ' + r.hint);
  await ended(); r = await look(); check('both late ones are counted at the end', r.add === 'Add 2 more' && r.hint === '2 more found.' && r.h === 'We found 3 books.', r.add + ' / ' + r.hint);
  await page.click('#applyb'); await sleep(150); r = await look(); check('and go in on top of the first', [...r.saved].sort().join() === 'Circe,Copper Umbrellas,Quarterly Lanterns' && !r.h && /2 saved/.test(r.toast), r.saved.join() + r.toast);
  await put(LATE); await go([CIRCE, caps[0]], 2); await page.waitForSelector('#applyb', { state: 'visible' }); await page.click('#applyb'); await page.click('#applyb'); await sleep(3200); r = await look();
  check('added, then closed: it stops quietly', !r.h && r.saved.join() === 'Circe' && r.extra === 0 && !/Nothing/.test(r.toast), JSON.stringify(r));
  await put(LATE); await go([CIRCE, caps[0]], 2); await page.waitForSelector('#applyb', { state: 'visible' }); await page.click('#applyb'); await page.waitForFunction(() => document.querySelectorAll('.trow').length === 2); await page.click('.sheetx'); await sleep(100); r = await look();
  check('closing with a late one unsaved says which went in', r.toast === 'Only the first one was added.' && r.saved.join() === 'Circe', r.toast);

  /* ---------- 4. closing ---------- */
  await put(LATE); await go([CIRCE, caps[0]], 2); await page.waitForSelector('#applyb', { state: 'visible' }); await page.click('.sheetx'); await sleep(100); r = await look();
  check('closed halfway: nothing added, and it says so', r.toast === 'Nothing added.' && !r.saved.length && !r.h, r.toast); await sleep(3000); r = await look();
  check('and nothing turns up afterwards', !r.h && !r.saved.length && r.extra === 0 && await page.evaluate(() => Object.keys(S.owned).length === 0));

  /* ---------- 5. seen and matched ---------- */
  await put(); await go([CIRCE, caps[0]], 12); await ended(); r = await look();
  check('what we saw against what we matched', r.seen === 'We can see about 12 spines. We matched 2. A closer photo finds more: one shelf at a time, straight on.' && r.miss === 'No luck with the others this time.', r.seen + ' ' + r.miss);
  await put(); await go([CIRCE, caps[0]], 2); await ended(); r = await look(); check('no count we can stand behind: only the matches', r.seen === '' && r.h === 'We found 2 books.', r.seen);
  await put(); await go([CIRCE, ...caps], 5); await ended(); r = await look(); check('all of them: no advice needed', r.seen === 'We can see about 5 spines. We matched 5.' && !r.miss, r.seen + r.miss);
  check('the count is a round one, and never rounds up', await page.evaluate(() => [3, 9, 13, 19, 23, 58].map(about).join()) === '3,9,12,18,20,55');
  check('one line on what the phone did', /^Read 5 tiles at up to 2576px\. \d+ searches\.$/.test(r.ran), r.ran);
  await page.evaluate(() => { document.querySelectorAll('.sheet,.sheetveil').forEach(e => e.remove()); SET_PAGES.about(); }); const ab = await page.evaluate(() => document.querySelector('.pagesheet').innerText); copy.add(ab); check('and About keeps it', /Last photo: Read 5 tiles at up to 2576px/.test(ab), ab.slice(-120));
  const took = await page.evaluate(() => { const t = triageSheet({ kicker: 'x', title: 'x', own: true, from: 'x' }); t.look(true); t.add({ id: 'circe' }); t.add({ id: 'stoner' }); document.querySelector('[data-id="stoner"] [data-d="read"]').click(); return [t.take('circe'), t.take('stoner'), t.count(), document.querySelector('#applyb').textContent].join(); });
  check('a find that gives way to a better one leaves, unless the reader has sorted it', took === 'true,false,1,Add 1 book', took);

  /* ---------- 6. a phone short of canvas ---------- */
  const BOOKS = [['The Midnight Library', 'Matt Haig', '#14304a', '#ffe9a8'], ['Klara and the Sun', 'Kazuo Ishiguro', '#b8322a', '#fff'], ['Circe', 'Madeline Miller', '#111', '#e8a13a'], ['Quarterly Lanterns', 'Odile Brannock', '#f2ead6', '#222'], ['Project Hail Mary', 'Andy Weir', '#fafafa', '#15346b']];
  const g = await browser.newPage({ viewport: { width: 470, height: 560 }, deviceScaleFactor: 6 });
  await g.setContent(`<body style="margin:0;background:#8a6a48;font-family:Arial;display:flex;gap:4px;padding:16px;height:560px;box-sizing:border-box">${BOOKS.map(([t, a, bg, fg]) => `<div style="writing-mode:vertical-rl;background:${bg};color:${fg};width:78px;height:520px;display:flex;align-items:center;justify-content:space-between;padding:18px 0;box-sizing:border-box"><b style="font-size:29px">${t}</b><span style="font-size:19px">${a}</span></div>`).join('')}</body>`);
  const img = { name: 'p.png', mimeType: 'image/png', buffer: await g.screenshot() }; await g.close();
  const shoot = async () => { await page.evaluate(() => { PX.peak = 0; }); await page.click('#shelfb'); await page.setInputFiles('#shelffile', img); await page.waitForFunction(() => /We found|couldn't|didn't start/.test(document.querySelector('.sheet h2')?.textContent || ''), null, { timeout: 200000 }); await sleep(100); return look(); };
  const px = () => page.evaluate(() => [PX.peak, PX.now, PX.live.size]);
  await put(); r = await shoot(); let p = await px();
  check('a big photo stays well under the canvas limit, and hands it all back', r.rows.length >= 4 && p[0] > 1e6 && p[0] <= 13e6 && p[1] === 0 && p[2] === 0, p.join() + ' ' + r.ran);
  check('the spines it counted are spines', /about [45] spines/.test(r.seen), r.seen); const whole = +r.ran.match(/up to (\d+)px/)[1];
  // large canvases come back blank without a word, as they do on a phone
  await put(); await page.evaluate(() => { const P = CanvasRenderingContext2D.prototype, real = window.__real = P.getImageData; P.getImageData = function(x, y, w, h, ...o){ return this.canvas.width * this.canvas.height > 3e6 ? new ImageData(w, h) : real.call(this, x, y, w, h, ...o); }; });
  r = await shoot(); await page.evaluate(() => { CanvasRenderingContext2D.prototype.getImageData = window.__real; }); p = await px();
  check('a photo too big for the phone is read smaller, not dropped', r.rows.length >= 3 && +r.ran.match(/up to (\d+)px/)[1] < whole && /made smaller/.test(r.ran) && p[1] === 0, r.ran + ' ' + r.rows.join('|'));
  // a piece that can't be handed to the reader is tried again at a smaller size
  await put(); await page.evaluate(() => { const P = HTMLCanvasElement.prototype, real = window.__real = P.toBlob; let n = 0; P.toBlob = function(cb, ...o){ if(this.height <= 160 && this.height > 90 && this.width > this.height * 4 && n++ < 2){ setTimeout(() => cb(null)); return; } return real.call(this, cb, ...o); }; window.__n = () => n; });
  r = await shoot(); const n = await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = window.__real; return window.__n(); });
  check('a spine that fails is read smaller, and the count says so', n > 0 && r.rows.length >= 4 && /\d+ made smaller/.test(r.ran), n + ' ' + r.ran + ' ' + r.rows.join('|'));
  await put(); await page.evaluate(() => { const P = HTMLCanvasElement.prototype; window.__real = P.toBlob; P.toBlob = function(cb){ setTimeout(() => cb(null)); }; });
  r = await shoot(); await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = window.__real; }); const none = await page.evaluate(() => document.querySelector('.sheet').innerText); copy.add(none);
  check('nothing could be read: it says so, with the numbers', /couldn't read any spines/.test(none) && /Try another photo/.test(none) && /Read 0 tiles.*lost/.test(none), none.replace(/\s+/g, ' '));
  // the reader itself never arrives
  await page.evaluate(() => { tessP = null; delete window.Tesseract; }); await page.route('**/vendor/tesseract.min.js', x => x.abort()); await put(); await shoot(); const dead = await page.evaluate(() => document.querySelector('.sheet').innerText); copy.add(dead);
  check('no reader: an honest ending too', /The reader didn't start/.test(dead) && /Try another photo/.test(dead), dead.replace(/\s+/g, ' '));

  const bad = [...copy].join('\n').split('\n').filter(l => BAD.test(l)); check('the new words: no long dashes, no time of day', !bad.length && copy.size > 15, bad.join(' | '));
  check('no errors', !errors.length, errors.join(' | '));
  const fail = checks.filter(c => c.startsWith('FAIL')).length; console.log(fail ? `STEADY-SMOKE FAIL (${fail})` : `STEADY-SMOKE PASS (${checks.length})`);
  await browser.close(); srv.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
