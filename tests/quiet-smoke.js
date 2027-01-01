/* quiet-smoke: the book's status said quietly. The slim bar on every sheet, bare Saved rows, the fan
   that opens out of Add, type that grows into an empty card, the kicker, and a quill that leaves the
   middle of its row alone. */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const { REPO, serve, mockOL } = require('./shelf-lib.js');
const PORT = 4617, W = ms => new Promise(r => setTimeout(r, ms)), CHECKS = [], copy = new Set();
const BAD = /\u2014|\btonight|\bevenings?\b|\bmorning|\bbedtime|undefined|NaN|\[object/i;
const SIZES = [[320, 568], [375, 550], [375, 600], [375, 667], [390, 660], [390, 720], [390, 763], [390, 844], [430, 850]];
(async () => {
  const srv = await serve(PORT), br = await chromium.launch(), errors = [];
  const check = (n, ok, x) => CHECKS.push(`${ok ? 'PASS' : 'FAIL'} ${n}${!ok && x !== undefined ? '  [' + JSON.stringify(x).slice(0, 900) + ']' : ''}`);
  const page = await br.newPage({ viewport: { width: 390, height: 844 } }); page.setDefaultTimeout(8000);
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if(m.type() === 'error' && !/Failed to load/.test(m.text())) errors.push(m.text()); });
  await mockOL(page, { docs: [] }); await page.goto(`http://localhost:${PORT}/`); await page.waitForFunction(() => { try { return SHELVED_ALL; } catch(e){ return false; } });
  const size = (width, height) => page.setViewportSize({ width, height });
  const put = (x = {}) => page.evaluate(x => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove()); LAST_SWIPE = null; FACED = null; QUOTED.clear(); QUOTE_STEP.clear();
    S = Object.assign(freshState(), { view: 'main', tab: 'discover', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), hintOver: true, noteTaught: true,
      tiers: { loved: ['the-remains-of-the-day', 'stoner', 'never-let-me-go', 'the-martian'], fine: ['dune', 'educated'], nope: ['atomic-habits'] }, saved: ['wolf-hall', 'piranesi', 'hamnet'] }, x); FRESH = []; resetWhyState(); rebuildProfile(); buildDeck(); render(); }, x);
  const open = id => page.evaluate(id => openSheet(BY[id]), id), theme = t => page.evaluate(t => setTheme(t), t);
  const st = () => page.evaluate(() => JSON.parse(JSON.stringify({ tiers: S.tiers, saved: S.saved, reading: S.reading, notes: S.notes, log: S.compLog, owned: S.owned })));
  const words = async q => { for(const t of await page.$$eval(q, e => e.map(x => x.innerText))) copy.add(t); };

  /* ---------- 1. one slim bar ---------- */
  const seen = () => page.evaluate(() => { const col = v => { const d = document.createElement('i'); d.style.color = `var(${v})`; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; }, box = document.querySelector('.sheet .inner').getBoundingClientRect();
    return [...document.querySelectorAll('.standing .slimbar')].map(s => { const b = [...s.querySelectorAll('button')]; return { h: s.offsetHeight, in: s.getBoundingClientRect().left >= box.left && s.getBoundingClientRect().right <= box.right, border: getComputedStyle(s).borderTopWidth, ids: b.map(x => x.id).join(), on: b.filter(x => x.getAttribute('aria-pressed') === 'true').map(x => x.id).join(),
      brass: b.filter(x => getComputedStyle(x).color === col('--brass')).map(x => x.id).join(), muted: b.filter(x => getComputedStyle(x).color === col('--ink2')).length, boxed: b.some(x => getComputedStyle(x).borderTopWidth !== '0px' || getComputedStyle(x).boxShadow !== 'none'),
      whole: b.every(x => x.scrollWidth <= x.clientWidth + 1 && x.getClientRects().length === 1), row: new Set(b.map(x => x.getBoundingClientRect().top)).size === 1, icons: b.filter(x => x.querySelector('svg')).length,
      tap: b.every(x => { const r = x.getBoundingClientRect(), cx = r.left + r.width / 2, on = y => document.elementFromPoint(cx, y)?.closest('button') === x; let t = r.top, z = r.bottom; while(on(t - 1)) t--; while(on(z)) z++; return z - t >= 43.5; }) }; }); });
  for(const [w, h] of [[320, 568], [390, 844]]) for(const th of ['dark', 'light']){ await size(w, h); await theme(th);
    for(const [id, on] of [['stoner', 'readb'], ['babel', 'nowb'], ['wolf-hall', 'saveb'], ['norwegian-wood', '']]){ await put({ reading: { babel: { d: Date.now() } } }); await open(id); await W(380); const b = await seen(), a = b[0]; await words('.standing');
      check(`${w} ${th}: ${on || 'nothing'} is the part in brass, the rest muted, in one row half the old height`, b.length === (on === 'readb' ? 2 : 1) && a.ids === 'readb,nowb,saveb' && a.on === on && a.brass === on && a.muted === (on ? 2 : 3) && a.h <= 34 && a.in && a.border === '1px' && !a.boxed && a.whole && a.row && a.icons === 3 && a.tap, b);
      if(on === 'readb') check(`${w} ${th}: the verdict is its sibling: same height, same mark, its own three words`, b[1].ids === 'v-loved,v-fine,v-nope' && b[1].on === 'v-loved' && b[1].brass === 'v-loved' && b[1].h === a.h && !b[1].boxed && b[1].whole && b[1].tap && !b[1].icons, b[1]); } }
  await theme('dark'); await size(390, 844);
  const still = async (id, q) => { const a = JSON.stringify(await st()); await open(id); await page.click(q); await W(60); return a === JSON.stringify(await st()) && await page.locator('.sheet').count() === 1 && await page.locator('.standing').count() === 1 && !await page.$('.toast'); };
  await put({ reading: { babel: { d: 5 } } }); check('tapping what is already true changes nothing', await still('stoner', '#readb') && await still('babel', '#nowb') && await still('wolf-hall', '#saveb'));
  await open('babel'); await page.click('#readb'); check('reading, then I read it: asks how it was', /How was it\?/.test(await page.innerText('.sheet')));
  await put({ reading: { babel: { d: 5 } } }); await open('babel'); await page.click('#saveb'); let s = await st(); check('reading, then Save it: back on the saved list', s.saved.includes('babel') && !s.reading.babel);
  // a ranked book read again or wanted again
  const RANKED = { notes: { stoner: { text: 'So plain and so sad.', d: 1 } }, compLog: [['stoner', 'never-let-me-go']], owned: { stoner: 1 } };
  for(const [q, where] of [['#nowb', 'reading'], ['#saveb', 'saved']]){ await put(RANKED); const was = JSON.stringify(await st()); await open('stoner'); await page.click(q); await words('.standing');
    check(`ranked, then ${where}: it asks, and nothing has moved`, await page.isVisible('.leaving') && /out of your ranking/.test(await page.innerText('.leaving')) && !await page.isVisible('#standacts') && JSON.stringify(await st()) === was);
    await page.click('[data-stay]'); check(`…Keep it ranked puts the sheet back`, !await page.isVisible('.leaving') && await page.isVisible('#rerank') && JSON.stringify(await st()) === was);
    await page.click(q); await page.click('[data-go]'); await W(60); s = await st(); await words('.toast');
    check(`…said yes: it's in ${where} alone, with its note, and still owned`, !s.tiers.loved.includes('stoner') && (where === 'reading' ? s.reading.stoner && !s.saved.includes('stoner') : s.saved.includes('stoner') && !s.reading.stoner) && !!s.notes.stoner && !!s.owned.stoner, s);
    await page.click('.toast .undob'); await W(60); s = await st(); check('…and Undo restores rank and duels', s.tiers.loved.indexOf('stoner') === 1 && s.log.length === 1 && !s.reading.stoner && !s.saved.includes('stoner'), s); }

  /* ---------- 2. bare Saved rows ---------- */
  const PILES = { tab: 'saved', tiers: { loved: ['the-remains-of-the-day', 'stoner', 'never-let-me-go', 'circe', 'the-martian'], fine: ['sapiens-a-brief-history-of-humankind', 'dune', 'educated', 'hyperion'], nope: [] }, saved: ['wolf-hall', 'piranesi', 'hamnet', 'babel', 'the-secret-history'], piles: [{ id: 'b', name: 'Beach' }], owned: { piranesi: true } };
  for(const w of [320, 390]) for(const th of ['dark', 'light']){ await size(w, 844); await theme(th); await put(PILES); const r = await page.evaluate(() => [...document.querySelectorAll('.nsrows .rowb')].map(r => ({ verbs: r.querySelector('.rowslide').querySelectorAll('button, a, .chip, .actions2').length, text: r.querySelector('.rowslide').innerText, parts: !!r.querySelector('.covw') && !!r.querySelector('.t') && !!r.querySelector('.sub') && !!r.querySelector('.nshandle'), a: [...r.querySelectorAll('[data-a]')].map(x => x.dataset.a).join() })));
    check(`${w} ${th}: saved rows carry no bin, bag, read, reading or move`, r.length === 5 && r.every(x => !x.verbs && !/I read it|Reading|Move/.test(x.text) && x.parts && x.a === 'rm,drag'), r);
    check(`${w} ${th}: and keep the why line and the owned tag`, await page.locator('.nsrows .pilewhy').count() === 1 && await page.locator('.nsrows .owntag').count() + await page.locator('.nsrows .pilewhy svg').count() === 1); }
  await size(390, 844); await theme('dark'); await put(PILES);
  const swipe = async (id, d) => { const b = await page.locator(`.nsrows .rowb[data-id="${id}"]`).boundingBox(); await page.mouse.move(b.x + 290, b.y + 30); await page.mouse.down(); await page.mouse.move(b.x + 290 - d, b.y + 30, { steps: 8 }); await page.mouse.up(); await W(400); };
  await swipe('hamnet', 100); const rm = await page.evaluate(() => { const r = document.querySelector('.nsrows .rowb.open .rowrm'), q = r?.getBoundingClientRect(); return r && r.textContent === 'Remove' && document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2) === r; });
  check('a left swipe uncovers Remove', rm); await page.click('.rowb.open .rowrm'); await W(80); check('…which removes', !(await st()).saved.includes('hamnet')); await page.click('.toast .undob'); await W(60); check('…with Undo', (await st()).saved.includes('hamnet'));
  await swipe('hamnet', 320); check('a long swipe removes outright', !(await st()).saved.includes('hamnet') && !await page.$('.sheet'));
  await put(PILES); await page.click('.nsrows .rowb[data-id="wolf-hall"] .t'); check('a tap opens the book', /Wolf Hall/.test(await page.innerText('.sheet .head'))); await page.click('#pileb'); await words('.movesheet'); await page.click('[data-to="b"]');
  check('and its sheet moves it to a pile', await page.evaluate(() => S.pileOf['wolf-hall'] === 'b')); await put(PILES); await page.focus('.nsrows .rowb[data-id="wolf-hall"] .t'); await page.keyboard.press('Enter'); check('from a keyboard too', /Wolf Hall/.test(await page.innerText('.sheet .head')));
  await put({ ...PILES, pileAt: 'b' }); const empty = await page.innerText('.pileempty'); copy.add(empty); check('an empty pile says how to fill it, by a road that exists', /Open any saved book and tap Move to a pile\./.test(empty), empty);
  await put({ tab: 'you' }); check('Library rows carry no strip either', await page.evaluate(() => [...document.querySelectorAll('#rank .rowslide, #noperows .rowslide')].every(r => !r.querySelector('button:not(.quill), .chip'))));
  await put({ tab: 'reading', reading: { babel: { d: 5 } } }); check('Reading keeps its actions', await page.$$eval('.nowacts button', b => b.map(x => x.textContent).join()) === 'Finished it,Set it down,Back to the pile');

  /* ---------- 3. the fan ---------- */
  const build = async q => { await put({ view: 'build', addFrom: 'saved' }); await page.fill('#q', q); await page.waitForSelector('#res .addone'); await W(500); };
  const fan = () => page.evaluate(() => { const f = document.querySelector('.fan.open'); if(!f) return null; const a = f.parentNode.querySelector('.addone').getBoundingClientRect(), box = f.closest('.scroll').getBoundingClientRect(), b = [...f.querySelectorAll('button')], r = b.map(x => x.getBoundingClientRect());
    return { t: b.map(x => x.innerText.trim()).join(), in: r.every(q => q.left >= 0 && q.right <= innerWidth && q.top >= box.top - .5 && q.bottom <= box.bottom + .5), left: r[1].right <= a.left, arc: r[1].right < r[0].right - 6 && r[1].right < r[2].right - 6 && r[0].right - r[1].right < 40, clear: r.every(q => q.right <= a.left || q.bottom <= a.top || q.top >= a.bottom), stack: r[1].top - r[0].bottom >= 4 && r[2].top - r[1].bottom >= 4,
      hit: b.every((x, i) => document.elementFromPoint(r[i].left + r[i].width / 2, r[i].top + r[i].height / 2)?.closest('button') === x), solid: b.every(x => !/rgba|\/ 0/.test(getComputedStyle(x).backgroundColor)), tall: r.every(q => q.height >= 39.5), exp: f.parentNode.querySelector('.addone').getAttribute('aria-expanded'), focus: b[0] === document.activeElement, role: f.getAttribute('role') + f.getAttribute('aria-label').length }; });
  for(const [w, h] of [[320, 568], [390, 844]]) for(const th of ['dark', 'light']){ await size(w, h); await theme(th); await build('kafka'); const n = await page.locator('#res .addone').count(); const bad = [];
    for(let i = 0; i < n; i++){ await page.locator('#res .addone').nth(i).click(); await W(330); const f = await fan(); if(!(f && f.t === 'I read it,Reading,Save it' && f.in && f.left && f.arc && f.clear && f.stack && f.hit && f.solid && f.tall && f.exp === 'true' && f.focus && await page.locator('.fan').count() === 1)) bad.push([i, f]); }
    check(`${w} ${th}: every row's fan opens leftward in an arc, all of it on screen, one at a time`, n >= 4 && !bad.length, bad); await words('.fan'); }
  await size(390, 844); await theme('dark'); await build('kafka'); const add = page.locator('#res .addone');
  await add.nth(1).click(); const pace = await page.evaluate(() => [...document.querySelectorAll('.fan button')].map(b => { const c = getComputedStyle(b); return [parseFloat(c.transitionDuration), parseFloat(c.transitionDelay), c.transitionTimingFunction.split('),')[0]]; }));
  check('staggered by 40ms, over in about 250, with a little overshoot', pace.every((p, i) => Math.abs(p[1] - i * .04) < .001) && pace[2][0] + pace[2][1] <= .28 && /1\.\d+/.test(pace[0][2]), pace);
  await W(300); const before = await page.evaluate(() => document.querySelectorAll('.sheet').length); await page.locator('#res .rowb .t').last().click(); const going = await page.evaluate(() => ({ adding: document.querySelectorAll('.adding').length, left: document.querySelectorAll('.fan').length, exp: document.querySelectorAll('[aria-expanded="true"]').length, d: [...document.querySelectorAll('.fan button')].map(b => parseFloat(getComputedStyle(b).transitionDelay)) })); await W(380);
  check('a tap elsewhere folds it, last one first, and opens nothing', !before && !going.adding && going.left === 1 && !going.exp && going.d[0] > going.d[1] && going.d[1] > going.d[2] && !await page.$('.fan') && !await page.$('.sheet'), going);
  await page.locator('#res .rowb .t').last().click(); check('the next tap is an ordinary one', !!await page.$('.sheet')); await page.click('.sheetx');
  await add.nth(0).click(); await W(300); await add.nth(0).click(); await W(380); check('Add again folds it', !await page.$('.fan')); await add.nth(0).click(); await page.keyboard.press('Escape'); await W(380); check('Escape folds it and hands focus back to Add', !await page.$('.fan') && await page.evaluate(() => document.activeElement.matches('.addone')));
  await page.emulateMedia({ reducedMotion: 'reduce' }); await add.nth(0).click(); const now = await fan(); await page.keyboard.press('Escape'); check('reduced motion: there at once, gone at once', now && now.arc && now.in && !await page.$('.fan'), now); await page.emulateMedia({ reducedMotion: 'no-preference' });
  await add.nth(0).click(); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await W(60); check('it works from the keyboard', (await st()).saved.length === 4);

  /* ---------- 4, 6. Read it, and the kicker ---------- */
  for(const [w, h] of [[320, 568], [390, 844]]) for(const th of ['dark', 'light']){ await size(w, h); await theme(th); await put();
    const f = await page.evaluate(() => { const c = document.querySelector('.deck .card:last-child'), k = c.querySelector('.whykick'), s = c.querySelector('.whyfirst'), r = [...c.querySelectorAll('.acts button')].map(b => b.getBoundingClientRect()); const ref = document.createElement('span'); ref.className = 'kicker'; document.body.append(ref); const a = getComputedStyle(ref), b = getComputedStyle(k), same = a.color === b.color && a.textTransform === b.textTransform && a.letterSpacing.slice(0, 2) === b.letterSpacing.slice(0, 2) && a.fontWeight === b.fontWeight; ref.remove();
      return { t: [...c.querySelectorAll('.acts button')].map(b => b.textContent.trim()).join(), kick: k.textContent, same, over: k.getBoundingClientRect().bottom <= s.getBoundingClientRect().top + 3 && k.nextElementSibling === s, row: r[0].right < r[1].left && r[1].right < r[2].left, reading: /I'm reading|Reading/.test(c.querySelector('.cfront').innerText) }; });
    check(`${w} ${th}: Pass, Read it, Save, and no Reading`, f.t === '← Pass,Read it,Save →' && f.row && !f.reading, f); check(`${w} ${th}: "Why it's for you" sits over the reason, as on the sheet`, f.kick === "Why it's for you" && f.same && f.over, f); }
  await put(); const top = await page.evaluate(() => S.deck[S.deckPos]); await page.click('.deck .card:last-child [data-read]'); await page.click('[data-t="loved"]'); await W(100); check('Read it does what I\'ve read this did', (await st()).tiers.loved.includes(top) && await page.evaluate(i => S.deck[S.deckPos] !== i, top));
  const stamps = await page.evaluate(() => { const o = {}; const go = (k, m, g) => { S.mode = m; S.genre = g || null; S.likeId = m === 'like' ? 'stoner' : null; if(m === 'fresh') FRESH = CATALOG.slice(0, 12); buildDeck(); let n = 0, kick = 0; for(const id of S.deck.filter(i => BY[i]).slice(0, 14)){ S.deck = [id]; S.deckPos = 0; PLAN.key = null; FACED = id; drawDeck(document.querySelector('#deckarea')); const f = document.querySelector('.deck .card:last-child .cfront'); if(!f) continue; n++; kick += /why it's for you/i.test(f.textContent); } o[k] = [n, kick]; };
    S.hand = { d: todayKey(), n: 0, free: true }; go('foryou', 'foryou'); go('surprise', 'surprise'); go('genre', 'genre', GENRES[0][0]); go('like', 'like'); go('fresh', 'fresh'); return o; });
  check('the kicker is on every For you front and on no other', stamps.foryou[0] >= 10 && stamps.foryou[0] === stamps.foryou[1] && ['surprise', 'genre', 'like', 'fresh'].every(k => stamps[k][0] >= 5 && !stamps[k][1]), stamps);

  /* ---------- 5. few words, set larger ---------- */
  for(const [w, h] of SIZES){ await size(w, h); await put(); const r = await page.evaluate(() => { const o = { n: 0, steps: [0, 0, 0, 0], over: [], slack: [], cut: [], big: [], drift: [] };
      const face = (id, mode) => { S.mode = mode; S.deck = [id]; S.deckPos = 0; S.hunches = []; S.hand = { d: todayKey(), n: 0, free: true }; PLAN.key = null; FACED = id; drawDeck(document.querySelector('#deckarea')); const c = document.querySelector('.deck .card:last-child'); return c?.dataset.bid === id ? c : null; };
      const ids = [...poolForMode().filter(hasWhy).filter((b, i, l) => i % Math.ceil(l.length / 90) === 0).map(b => [b.id, 'foryou']), ...CATALOG.filter(b => b.sell).sort((a, z) => a.sell.length - z.sell.length).filter((b, i) => i < 25 || i % 8 === 0).map(b => [b.id, 'surprise'])];
      for(const [id, mode] of ids){ const c = face(id, mode); if(!c) continue; o.n++; const f = c.querySelector('.cfront'), a = f.querySelector('.acts'), t = [...f.querySelectorAll('.whykick,.sell,.jsub,.tease')], head = f.querySelector('.top'), up = +f.dataset.up || 0, s = f.querySelector('.sell');
        const from = head.offsetTop + head.offsetHeight, last = t.at(-1), end = last.offsetTop + last.offsetHeight, fill = (end - t[0].offsetTop) / (a.offsetTop - from); o.steps[up]++;
        if(f.scrollHeight > f.clientHeight || f.scrollWidth > f.clientWidth || end > a.offsetTop) o.over.push(id);
        if(parseFloat(getComputedStyle(s).fontSize) > 31) o.big.push(id);
        if(t.some(e => /\u2026$/.test(e.textContent.trim()))) o.cut.push(id);
        if(fill < .55 && up < 3){   // could one more step have fixed it? try it by hand, and only the words
          const was = t.map(e => e.style.fontSize), k = [1.13, 1.27, 1.42], m = k[up] / (up ? k[up - 1] : 1); t.filter(e => e.matches('.sell')).forEach(e => { e.style.fontSize = parseFloat(getComputedStyle(e).fontSize) * m + 'px'; }); if(f.scrollHeight <= f.clientHeight && a.offsetTop - last.offsetTop - last.offsetHeight >= 24) o.slack.push([id, +fill.toFixed(2), up]); t.forEach((e, i) => { e.style.fontSize = was[i]; }); }
        if(o.n % 12 === 0){ const A = f.innerHTML; c._fit(); c._fit(); if(f.innerHTML !== A) o.drift.push(id); } }   // set again, it comes out the same
      return o; });
    check(`${w}x${h}: nothing overflows, nothing is cut, and no card is left half empty that a size up would fill`, r.n >= 110 && !r.over.length && !r.slack.length && !r.cut.length && !r.big.length && !r.drift.length, r);
    check(`${w}x${h}: the larger sizes are really used, and full cards left alone`, r.steps[1] + r.steps[2] + r.steps[3] >= 20 && (r.steps[0] > 0 || h < 844), r.steps); }
  await size(390, 844); await put(); const pair = await page.evaluate(() => { const c = document.querySelector('.deck .card:last-child'), b = BY[c.dataset.bid], real = frontHtml, at = html => { frontHtml = () => html; c._fit(); const f = c.querySelector('.cfront'), s = f.querySelector('.sell'); return [+f.dataset.up || 0, parseFloat(getComputedStyle(s).fontSize), s.textContent.length]; };
    const K = '<div class="kicker whykick">Why it\'s for you</div>', out = { short: at(K + '<div class="sell t2lead whyfirst">More Kazuo Ishiguro.</div>'), long: at(K + `<div class="sell t2lead whyfirst">${'You said the last one stayed with you for weeks. '.repeat(5)}</div>`) }; frontHtml = real; c._fit(); return out; });
  check('a one-line reason takes the top size, a long one stays as it was', pair.short[0] === 3 && pair.short[1] > 28 && pair.short[1] < 31 && pair.short[2] === 20 && pair.long[0] === 0 && pair.long[1] === 21, pair);

  /* ---------- 7. the quill and the middle of its row ---------- */
  const shorts = await page.evaluate(() => { const seen = new Set(); return CATALOG.filter(b => b.title.length <= 24).sort((a, z) => a.title.length - z.title.length).filter((b, i) => i % 9 === 0 && !seen.has(b.title) && seen.add(b.title)).slice(0, 60).map(b => b.id); });
  for(const w of [320, 375, 390, 430]){ await size(w, 844); await put({ tab: 'you', tiers: { loved: shorts, fine: [], nope: [] } });
    const r = await page.evaluate(() => { const o = { n: 0, near: 0, mid: [], glyph: [], small: [] }; for(const row of document.querySelectorAll('#rank .rowb')){ row.scrollIntoView({ block: 'center' }); const b = row.getBoundingClientRect(), x = row.querySelector('.quill'), g = x.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2, on = (a, c) => document.elementFromPoint(a, c)?.closest('.quill') === x; o.n++;
        const lies = (a, c) => a > g.left - 7 && a < g.right + 7 && c > g.top - 9 && c < g.bottom + 3;   // the glyph and a finger's edge around it
        if(Math.abs((g.left + g.right) / 2 - cx) < 46) o.near++;
        for(const dx of [-14, 0, 14]) for(const dy of [-6, 0, 6]) if(!lies(cx + dx, cy + dy) && on(cx + dx, cy + dy)) o.mid.push(row.dataset.id);
        if(row.querySelector('.t').offsetHeight < 24 && on(cx, cy)) o.mid.push(row.dataset.id + ' dead center');
        if(![[.5, .5], [.2, .8], [.8, .2]].every(([u, v]) => on(g.left + 16 * u, g.top + 16 * v))) o.glyph.push(row.dataset.id);
        let L = g.left + 8, R = L, T = g.top + 2, B = T; while(on(L - 1, T)) L--; while(on(R, T)) R++; const ex = R - L; if(ex < 44) o.small.push([row.dataset.id, ex]); if(g.left - L > 7) o.small.push([row.dataset.id, 'left', g.left - L]); } return o; });
    check(`${w}: the middle of the row is never the quill's, the glyph always is, and it's 44px across`, r.n >= 50 && r.near >= 5 && !r.mid.length && !r.glyph.length && !r.small.length, r);
    const at = await page.evaluate(() => { const l = [...document.querySelectorAll('#rank .rowb')].map(r => [r, Math.abs(r.querySelector('.quill').getBoundingClientRect().left + 8 - r.getBoundingClientRect().left - r.offsetWidth / 2)]).sort((a, z) => a[1] - z[1]).slice(0, 4).map(x => x[0].dataset.id); return l; }); let book = 0, note = 0;
    for(const id of at){ const row = page.locator(`#rank .rowb[data-id="${id}"]`); await row.evaluate(e => e.scrollIntoView({ block: 'center' })); let b = await row.boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); book += !!await page.$('.sheet .standing'); await page.evaluate(() => document.querySelectorAll('.sheet,.sheetveil').forEach(e => e.remove()));
      b = await row.locator('.quill').boundingBox(); await page.mouse.click(b.x + 8, b.y + 8); note += !!await page.$('.notesheet'); await page.evaluate(() => document.querySelectorAll('.sheet,.sheetveil').forEach(e => e.remove())); }
    check(`${w}: real taps: dead center opens the book, the quill opens the note`, book === 4 && note === 4, [at, book, note]); }

  /* ---------- copy, and what was taken out ---------- */
  const src = fs.readFileSync(path.join(REPO, 'app.js'), 'utf8'), css = fs.readFileSync(path.join(REPO, 'styles.css'), 'utf8');
  check('the strip, the bloom and the boxes are gone from the source', !/buychip|actions2|data-a="(?:read|now|move|buy)"|bloom|addbtn|I've read this/.test(src) && !/buychip|actions2|bloom|addbtn/.test(css));
  const bad = [...copy].flatMap(t => t.split('\n')).filter(t => BAD.test(t)); check('copy: no em-dash, no time of day, nothing unfilled', copy.size > 12 && !bad.length, bad);
  const sw = +fs.readFileSync(path.join(REPO, 'sw.js'), 'utf8').match(/handed-shell-v(\d+)/)[1]; check('the page and the shell cache carry the same version', sw >= 24 && await page.evaluate(() => VERSION) === sw, sw);
  check('no console errors', !errors.length, errors);
  await br.close(); srv.close(); console.log(CHECKS.join('\n')); const f = CHECKS.filter(c => c.startsWith('FAIL')).length; console.log(`QUIET-SMOKE ${f ? `FAIL (${f})` : 'OK'}`); process.exit(f ? 1 : 0);
})().catch(e => { console.log(CHECKS.join('\n')); console.error(e); process.exit(1); });
