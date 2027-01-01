/* rank-smoke: the Library as one all-time ranking, its piles, changing a verdict, Settle it,
   and the outline quill. */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const { REPO, serve, mockOL } = require('./shelf-lib.js');
const PORT = 4597, sleep = ms => new Promise(r => setTimeout(r, ms));
const BAD = /\u2014|\btonight|\bevenings?\b|\bmorning|\bbedtime|sharpen|undefined|NaN|\[object/i;
const CHECKS = [];
(async () => {
  const srv = await serve(PORT), browser = await chromium.launch(), errors = [], copy = new Set();
  const check = (n, ok, x) => CHECKS.push(`${ok ? 'PASS' : 'FAIL'} ${n}${x !== undefined && x !== '' ? '  [' + (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 420) + ']' : ''}`);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if(m.type() === 'error' && !/Failed to load/.test(m.text())) errors.push(m.text()); });
  await mockOL(page, { docs: [] });
  const ready = () => page.waitForFunction(() => { try { return SHELVED_ALL; } catch(e){ return false; } });
  await page.goto(`http://localhost:${PORT}/`); await ready();
  const LOVED = ['the-remains-of-the-day', 'stoner', 'never-let-me-go', 'circe', 'piranesi', 'the-martian', 'project-hail-mary'];
  const FINE = ['sapiens-a-brief-history-of-humankind', 'dune', 'educated', 'hyperion', 'thinking-fast-and-slow', 'becoming'];
  const ALLB = [...LOVED, ...FINE], NOPE = ['the-shining', 'atomic-habits'], DNF = ['wolf-hall'];
  const NOTES = { circe: { text: 'I loved how lonely it was.', d: 1, raw: 'um i loved how lonely it was' } };
  const put = (s = {}) => page.evaluate(s => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove());
    S = Object.assign(freshState(), { view: 'main', tab: 'you', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), noteTaught: true }, s); resetWhyState(); rebuildProfile(); buildDeck(); render(); }, s);
  const base = (x = {}) => ({ tiers: { loved: LOVED, fine: FINE, nope: NOPE }, dnf: DNF, notes: NOTES, ...x });
  const see = async () => { const v = await page.evaluate(() => { const ids = q => [...document.querySelectorAll(q + ' .rowb')].map(r => r.dataset.id); return { rows: ids('#rank'), nope: ids('#noperows'), dnf: document.querySelectorAll('#dnfrows .rowb').length,
    rn: [...document.querySelectorAll('#rank .rn')].map(e => +e.textContent), nopeRn: document.querySelectorAll('#noperows .rn').length, kick: [...document.querySelectorAll('.view .kicker')].map(e => e.textContent),
    piles: [...document.querySelectorAll('[data-pile]')].map(b => b.firstChild.textContent), n: [...document.querySelectorAll('[data-pile]')].map(b => +(b.querySelector('small')?.textContent || 0)), dots: [...document.querySelectorAll('[data-pile]')].map(b => !!b.querySelector('.bydot')), on: document.querySelector('[data-pile][aria-pressed="true"]')?.firstChild.textContent,
    line: document.querySelector('.pileline')?.innerText || '', toast: document.querySelector('.toast')?.innerText || '', empty: document.querySelector('.pileempty')?.textContent || '', sheet: document.querySelector('.sheet')?.innerText || '', view: S.view, body: document.querySelector('#app').innerText }; });
    [v.line, v.toast, v.empty, v.sheet, v.body].forEach(t => t && copy.add(t)); return v; };
  const tiers = () => page.evaluate(() => JSON.parse(JSON.stringify(S.tiers)));
  const open = id => page.evaluate(id => openSheet(BY[id]), id);
  const verdict = async (id, t) => { await open(id); await page.click(`#v-${t}`); };
  const pick = async w => { await page.click(`.view.place .card2[data-pick="${w}"]`); await sleep(650); };
  const up = a => a.every((x, i) => !i || x > a[i - 1]);

  /* ---------- 1. one continuous ranking ---------- */
  await put(base()); let v = await see();
  check('all time: every ranked book, 1 to N, straight across the old seam', v.rows.join() === ALLB.join() && v.rn.join() === ALLB.map((_, i) => i + 1).join(), v.rn);
  check('all time: no tier headers, in the list or anywhere', !await page.$('.tierhead') && await page.evaluate(() => [...document.querySelector('#rank').children].every(e => e.matches('.rowb'))) && !v.kick.some(k => /^(loved|fine)\b/i.test(k)), v.kick);
  check('not for me and couldn\'t finish keep their own sections, unnumbered', v.nope.join() === NOPE.join() && !v.nopeRn && v.dnf === 1 && v.kick.includes('Not for me · 2') && v.kick.includes("Couldn't finish · 1"), v.kick);
  const under = await page.evaluate(() => ['#rank', '#noperows', '#dnfrows'].map(q => document.querySelector(q).getBoundingClientRect().top)); check('…below the ranking, in that order', up(under), under);
  check('the tiers are still there underneath', JSON.stringify(await tiers()) === JSON.stringify({ loved: LOVED, fine: FINE, nope: NOPE }));
  await put({ tiers: { loved: [], fine: [], nope: NOPE } }); v = await see(); check('only disliked books: nothing ranked, and it says so', !v.rows.length && /Nothing ranked yet/.test(v.empty) && v.nope.length === 2, v.empty);

  /* ---------- 2. piles ---------- */
  await put(base()); v = await see();
  const auto = await page.evaluate(() => LSORT.piles.map(p => ({ id: p.id, name: p.name, ids: libIds(p.id) })));
  check('strip: All time first, then ours with the dot, then + New pile', v.piles[0] === 'All time' && v.on === 'All time' && v.n[0] === 13 && !v.dots[0] && auto.length >= 2 && v.dots.slice(1).every(Boolean) && await page.evaluate(() => document.querySelector('.piles').lastElementChild.textContent === '+ New pile'), v.piles);
  check('auto-piles: five at most, three books at least, names from the table', auto.filter(p => p.id !== 'rest').length <= 5 && auto.every(p => p.id === 'rest' || p.ids.length >= 3) && await page.evaluate(() => LSORT.piles.every(p => p.id === 'rest' || THEMES.some(t => t[1] === p.name))), auto.map(p => [p.name, p.ids.length]));
  const flat = auto.flatMap(p => p.ids); check('each ranked book is in exactly one pile; not-for-me and unfinished books in none', flat.length === 13 && new Set(flat).size === 13 && ![...NOPE, ...DNF].some(x => flat.includes(x)), flat);
  for(const p of auto){ await page.click(`[data-pile="${p.id}"]`); v = await see();
    check(`pile "${p.name}": rank order, all-time numbers, no drag, no reasons, no unranked sections`, v.rows.join() === ALLB.filter(x => p.ids.includes(x)).join() && up(v.rn) && v.rn.every((n, i) => n === ALLB.indexOf(v.rows[i]) + 1) && !await page.$('.nshandle, .pilewhy, .pinmark, #noperows, #dnfrows, #unpinall') && /Sorted by Handed\./.test(v.line) && /Make it yours/.test(v.line), [v.rn, v.line]); }
  await page.evaluate(() => { const a = libIds(S.lib.at); const t = tierNow(a[0]), arr = S.tiers[t], i = arr.indexOf(a[0]); arr.splice(i, 1); arr.push(a[0]); render(); }); v = await see(); check('a pile follows the ranking when it moves', up(v.rn), v.rn);
  await put(base({ tiers: { loved: LOVED, fine: [], nope: NOPE } })); v = await see(); check('seven ranked books (not-for-me doesn\'t count): no piles of ours yet', v.piles.join() === 'All time', v.piles);
  await put(base({ tiers: { loved: LOVED, fine: FINE.slice(0, 1), nope: [] } })); v = await see(); check('eight: there are', v.piles.length > 1, v.piles);

  await put(base()); const first = auto[0]; await page.click(`[data-pile="${first.id}"]`); await page.click('#editpile'); v = await see();
  check('"Make it yours" opens the same sheet as on Saved', /Make it yours/.test(v.sheet) && /Handed sorted this one\./.test(v.sheet) && await page.inputValue('[data-pilename]') === first.name);
  await page.fill('[data-pilename]', 'Keepers'); await page.click('[data-keeppile]'); v = await see();
  check('claimed: named, same books, still in rank order, no dot', v.on === 'Keepers' && v.rows.join() === first.ids.join() && !v.dots[v.piles.indexOf('Keepers')] && /Keepers is yours now\./.test(v.toast) && /In your all-time order\./.test(v.line) && /Edit pile/.test(v.line), v);
  check('claimed on the Library only: Saved knows nothing of it', await page.evaluate(() => !S.piles.length && !Object.keys(S.pileOf).length));
  await page.evaluate(() => { rebuildProfile(); S.tiers.fine.push('hamnet'); render(); }); check('and a new book never joins it uninvited', (await see()).rows.join() === first.ids.join());
  await page.click('#editpile'); await page.fill('[data-pilename]', 'all TIME'); check('a taken name is refused', await page.isDisabled('[data-keeppile]')); await page.fill('[data-pilename]', 'Best kept'); await page.click('[data-keeppile]'); check('rename', (await see()).on === 'Best kept');
  const out = (await see()).rows[0]; await open(out); await page.click('#pileb'); v = await see(); check('the move sheet lists piles, not All time', /Move /.test(v.sheet) && /Best kept/.test(v.sheet) && !/All time/.test(v.sheet) && /\+ New pile/.test(v.sheet), v.sheet);
  await page.click('[data-to=""]'); await page.fill('[data-pilename]', 'Lend out'); await page.click('[data-keeppile]'); v = await see(); check('moved into a pile made on the spot', /Moved to Lend out\./.test(v.toast) && !v.rows.includes(out), v.toast);
  await page.click('.toast .undob'); check('undo brings it back', (await see()).rows.includes(out));
  await open(out); await page.click('#pileb'); const other = await page.evaluate(() => LSORT.piles.find(p => p.id !== 'rest').id); await page.click(`[data-to="${other}"]`);
  await page.evaluate(() => { for(let i = 0; i < 4; i++){ S.tiers.loved.reverse(); rebuildProfile(); sortLib(); } S.tiers.loved.reverse(); }); check('a book moved into one of our piles stays put through re-sorting', await page.evaluate(([b, p]) => libHome(b) === p && libIds(p).includes(b), [out, other]));
  await open(out); await page.click('#pileb'); await page.click('[data-ussort]'); check('"Let Handed sort it" hands it back', await page.evaluate(b => !(b in S.lib.of), out) && /Sorted into /.test((await see()).toast));
  await sleep(300); await page.reload(); await ready(); await sleep(60); v = await see(); check('piles and the one on screen survive a reload', v.on === 'Best kept' && v.piles.includes('Lend out'), v.piles);
  await page.click('#editpile'); await page.click('[data-delpile]'); v = await see(); check('delete asks first', /Delete Best kept\?/.test(v.sheet) && /stays? ranked, and Handed sorts/.test(v.sheet), v.sheet);
  await page.click('[data-yes]'); v = await see(); check('deleted: back on All time, nothing lost', v.on === 'All time' && !v.piles.includes('Best kept') && v.rows.length === 14, v.piles);
  await page.locator('[data-pile]', { hasText: 'Lend out' }).click(); v = await see(); check('an empty pile has a warm line', /tap Move to a pile/.test(v.empty));
  await put(base({ tiers: { loved: LOVED.slice(0, 3), fine: [], nope: [] }, lib: { piles: [{ id: 'k', name: 'Kept' }], of: { stoner: 'k' }, themes: [], at: 'k' } })); await open('stoner'); await page.click('#pileb'); await page.click('[data-to="all"]'); v = await see(); check('a short shelf: a book can leave its pile for none', /Still in All time/.test(v.toast) && !v.rows.length); 
  await page.click('.toast .undob'); await page.click('#editpile'); await page.click('[data-delpile]'); v = await see(); check('a short shelf: deleting says where its book goes', /Its book stays in All time\./.test(v.sheet), v.sheet); await page.click('[data-yes]'); await see();
  await put(base()); await page.evaluate(() => { document.querySelector('.libscroll').scrollTop = 500; }); await page.click(`[data-pile="${first.id}"]`);
  check('the strip stays in reach, and a new pile starts at its top', await page.evaluate(() => { const s = document.querySelector('.libscroll').getBoundingClientRect(), b = document.querySelector('.pilebar').getBoundingClientRect(), r = document.querySelector('#rank .rowb').getBoundingClientRect(); return b.top >= s.top - 1 && b.top < s.bottom - 100 && r.top >= b.bottom - 1; }));

  /* ---------- 3. a new verdict ---------- */
  await put(base({ tab: 'you' }));
  for(const [id, t] of [['circe', 'loved'], ['dune', 'fine'], ['the-shining', 'nope']]){ await open(id); check(`the sheet shows the verdict as it stands: ${t}`, await page.evaluate(() => [...document.querySelectorAll('.verdict button')].map(b => [b.textContent, b.getAttribute('aria-pressed')].join()).join('|')) === ['Loved it', 'It was fine', 'Not for me'].map((x, i) => `${x},${['loved', 'fine', 'nope'][i] === t}`).join('|')); }
  await see(); await open('wolf-hall'); check('a set-down book has no verdict control', !await page.$('.verdict')); await open('hamnet'); check('nor does one not read', !await page.$('.verdict'));
  await open('circe'); await page.click('#v-loved'); check('the same verdict again does nothing', !!await page.$('.verdict') && JSON.stringify(await tiers()) === JSON.stringify({ loved: LOVED, fine: FINE, nope: NOPE }));
  const ax0 = await page.evaluate(() => JSON.stringify([S.tagW, S.ax]));
  await put(base({ seeded: { dune: true }, placeQueue: [{ id: 'dune', tier: 'fine' }], lib: { piles: [{ id: 'k', name: 'Kept' }], of: { circe: 'k' }, themes: [], at: 'all' } }));
  await page.evaluate(() => { window.RB = 0; const f = rebuildProfile; rebuildProfile = () => { RB++; return f(); }; window.RS = 0; const g = resortDeck; resortDeck = () => { RS++; return g(); }; });
  await verdict('circe', 'fine'); v = await see(); check('loved to fine: a duel, against a book from the new band', v.view === 'place' && /1 of about 2/.test(v.body) && await page.evaluate(() => S.pending.tier === 'fine' && S.pending.re === 1 && !rankAll().includes('circe')), v.view);
  await pick('A'); check('a second, and no more', (await see()).view === 'place'); await pick('A'); v = await see(); let t = await tiers();
  check('…then it lands where the duels put it, and the toast says where', v.view === 'main' && t.fine.indexOf('circe') === 0 && !t.loved.includes('circe') && /Circe lands at #7 of 13\./.test(v.toast), [t, v.toast]);
  check('two wins are on the record', await page.evaluate(() => S.compLog.length === 2 && S.compLog.every(c => c[0] === 'circe')));
  check('its note, quill and raw words came along', await page.evaluate(() => JSON.stringify(S.notes.circe)) === JSON.stringify(NOTES.circe) && await page.evaluate(() => { const r = document.querySelector('#rank [data-id="circe"]'); return !!r.querySelector('.inked') && /lonely/.test(r.querySelector('.rownote').textContent); }));
  check('its pile did too', await page.evaluate(() => libHome('circe') === 'k'));
  check('the profile was rebuilt and the deck re-argued at once', await page.evaluate(() => RB > 0 && RS > 0) && await page.evaluate(() => JSON.stringify([S.tagW, S.ax])) !== ax0);
  check('no note card interrupts', !await page.$('.notecard'));
  await put(base({ tiers: { loved: LOVED, fine: ['dune', ...FINE.slice(2), 'sapiens-a-brief-history-of-humankind', 'hamnet', 'babel', 'range'], nope: [] } }));
  const big = await page.evaluate(() => S.tiers.fine.length); await verdict('circe', 'fine'); await pick('B'); await pick('A'); v = await see(); t = await tiers();
  check('a long band: two duels, then the middle of what they left open, and it says it can be settled', v.view === 'main' && big === 9 && t.fine.indexOf('circe') === 6 && /Settle it to fine-tune\./.test(v.toast) && await page.evaluate(() => S.seeded.circe === 2 && /still settling/.test(document.querySelector('#rank [data-id="circe"]').textContent)), [t.fine, v.toast]);
  const held = await page.evaluate(() => { const won = S.compLog.at(-1)[1], lost = S.compLog.at(-2)[0], f = S.tiers.fine, i = f.indexOf('circe'); return f.indexOf(lost) < i && i < f.indexOf(won); }); check('…and never against what the reader just said', held);
  await verdict('circe', 'loved'); await page.click('#skip'); t = await tiers(); check('"Too close to call" puts it beside the book it was up against', t.loved.indexOf('circe') === 4 && (await see()).view === 'main', t.loved);
  await put(base({ tiers: { loved: LOVED, fine: [], nope: [] } })); await verdict('stoner', 'fine'); v = await see(); check('an empty band: straight in, and the toast says why', v.view === 'main' && (await tiers()).fine.join() === 'stoner' && /goes straight in at #7 of 7\. It's the only one you've called fine, so no duel\./.test(v.toast) && await page.evaluate(() => !S.compLog.length), v.toast);
  await put(base({ tiers: { loved: LOVED, fine: ['dune'], nope: [] } })); await verdict('stoner', 'fine'); await pick('B'); v = await see(); check('a band of one: one duel settles it', v.view === 'main' && (await tiers()).fine.join() === 'dune,stoner' && !/Settle it/.test(v.toast), v.toast);
  await put(base()); await verdict('dune', 'loved'); await pick('B'); await sleep(350); await page.reload(); await ready(); await sleep(60); v = await see();
  check('a reload halfway picks up at the same duel', v.view === 'place' && /2 of about 2/.test(v.body) && await page.evaluate(() => S.pending.id === 'dune'), v.view); await pick('B'); t = await tiers(); check('…and the book is never lost', t.loved.includes('dune') && !t.fine.includes('dune') && await page.evaluate(() => rankAll().length === 15));

  await put(base({ faves: ['circe'] })); const w0 = await page.evaluate(() => JSON.stringify(S.tagW)); await verdict('circe', 'nope'); v = await see();
  check('to Not for me: asks first, and nothing has moved', await page.isHidden('#rerank') && /Move it out of your ranked shelf\?/.test(v.sheet) && (await tiers()).loved.includes('circe') && await page.evaluate(() => document.querySelectorAll('.leaving p').length === 1));
  await page.click('[data-stay]'); check('"Keep it ranked" keeps it', (await tiers()).loved.includes('circe') && !await page.isVisible('.leaving') && await page.isVisible('#rerank'));
  await page.click('#v-nope'); await page.click('[data-go]'); v = await see(); t = await tiers();
  check('yes moves it, once asked, with no duel', v.view === 'main' && t.nope[0] === 'circe' && !t.loved.includes('circe') && v.nope[0] === 'circe' && v.rows.length === 12 && v.rn.at(-1) === 12 && /out of your ranking/.test(v.toast) && await page.evaluate(() => !S.faves.length && S.notes.circe.text && !libIds('all').includes('circe')), v.toast);
  check('the profile moved with it', await page.evaluate(() => JSON.stringify(S.tagW)) !== w0);
  await page.click('.toast .undob'); check('undo restores the rank and the bookplate pick', (await tiers()).loved.join() === LOVED.join() && await page.evaluate(() => S.faves.join() === 'circe'));
  await verdict('the-shining', 'loved'); v = await see(); check('out of Not for me: no question, straight to the duels', v.view === 'place' && !v.sheet); await pick('A'); await pick('B'); t = await tiers(); check('…and it joins the ranking', t.loved.includes('the-shining') && !t.nope.includes('the-shining') && (await see()).rows.includes('the-shining'));
  await put(base()); await open('circe'); await page.click('#rerank'); await page.click('[data-t="nope"]'); v = await see(); check('Re-rank it, then Not for me: the same question', /Move it out of your ranked shelf\?/.test(v.sheet) && (await tiers()).loved.includes('circe'));
  await put(base()); await open('circe'); await page.click('#rerank'); await page.click('[data-t="dnf"]'); check('Couldn\'t finish still goes where it went', await page.evaluate(() => S.dnf.includes('circe') && !rankAll().includes('circe')));

  /* ---------- 4. Settle it ---------- */
  await put(base()); check('the button says Settle it', await page.textContent('#settle') === 'Settle it' && !await page.$('#sharpen')); await page.click('#settle'); check('and opens a duel', await page.locator('.sheet .card2').count() === 2);
  for(const s of [{ tab: 'you' }, { tab: 'saved', saved: ['hamnet', 'babel'] }, { tab: 'reading' }, { tab: 'discover' }, { view: 'rankintro', seeded: { dune: true, hyperion: true }, placeQueue: [{ id: 'dune', tier: 'fine' }] }, { tab: 'you', grImported: true }]){ await put(base(s)); await see(); }
  await put(base()); await page.click('#fileb'); await sleep(200); await see(); await put(base()); await page.click('#settingsb'); await sleep(200); await see(); await put(base()); await page.evaluate(() => noteSheet(BY.stoner)); await page.fill('[data-notetext]', 'So plain and so sad.'); await page.click('[data-keepnote]'); await see();
  const srcs = ['app.js', 'index.html', 'styles.css', 'editorial.json', 'README.md'].filter(f => /sharpen/i.test(fs.readFileSync(path.join(REPO, f), 'utf8'))); check('"sharpen" is nowhere in the app', !srcs.length, srcs);

  /* ---------- 5. the outline quill ---------- */
  for(const [w, h] of [[390, 844], [320, 568]]) for(const th of ['dark', 'light']){ await page.setViewportSize({ width: w, height: h }); await page.evaluate(t => setTheme(t), th); await put(base()); await sleep(60);
    const q = await page.evaluate(() => { const px = c => { const d = document.createElement('i'); d.style.color = c; document.body.append(d); const v = getComputedStyle(d).color; d.remove(); return v; };
      const qs = [...document.querySelectorAll('#rank .quill')], box = document.querySelector('#app').getBoundingClientRect(), rows = [...document.querySelectorAll('#rank .rowb')];
      return { n: qs.length, words: qs.map(x => x.textContent.trim()).join(''), hit: qs.every(x => x.offsetWidth >= 44 && x.offsetHeight >= 44), border: qs.some(x => getComputedStyle(x).borderTopWidth !== '0px'), hollow: qs.every(x => getComputedStyle(x.querySelector('svg')).fill === 'none'), brass: qs.some(x => getComputedStyle(x).color === px('var(--brass)')), end: qs.every(x => { const r = x.getBoundingClientRect(); return r.right <= box.right && r.right > box.right - 40; }), h: Math.max(...rows.filter(r => !r.querySelector('.rownote')).map(r => r.offsetHeight)),
        named: qs.every(x => /^Add a note on /.test(x.getAttribute('aria-label'))), ink: document.querySelectorAll('#rank .inked').length, both: rows.some(r => r.querySelector('.inked') && r.querySelector('.quill')), pill: [...document.querySelectorAll('button')].filter(b => /^\s*say why\s*$/i.test(b.textContent)).length, line: [...document.querySelectorAll('.saywhy')].map(e => e.textContent), wide: document.documentElement.scrollWidth <= innerWidth && rows.every(r => r.scrollWidth <= r.clientWidth + 1) }; });
    check(`${w} ${th}: outline quill on every row without a note, 44px, wordless, muted, at the row's end`, q.n === 12 && q.words === '' && q.hit && !q.border && q.hollow && !q.brass && q.end && q.named && q.ink === 1 && !q.both && q.h < (w === 320 ? 96 : 76) && q.wide, q);
    check(`${w} ${th}: no "Say why" pill; the line is there once`, !q.pill && q.line.join() === 'Say why, in a line or two. It becomes your next picks.', q.line);
    await open('circe'); await sleep(350); const s = await page.evaluate(() => { const r = [...document.querySelectorAll('.verdict button')].map(b => ({ w: b.scrollWidth <= b.clientWidth, h: b.offsetHeight, t: b.getBoundingClientRect() })), box = document.querySelector('.sheet .inner').getBoundingClientRect(); return { ok: r.every(x => x.w && x.h >= 44 && x.t.left >= box.left && x.t.right <= box.right), one: new Set(r.map(x => x.t.top)).size === 1, seen: r[0].t.bottom < box.bottom }; }); check(`${w} ${th}: the verdict control fits on one line, in view, 44px each`, s.ok && s.one && s.seen, s);
    await page.click('#v-nope'); check(`${w} ${th}: the question fits too`, await page.evaluate(() => { const box = document.querySelector('.sheet .inner').getBoundingClientRect(); return [...document.querySelectorAll('.leaving .btn')].every(b => { const r = b.getBoundingClientRect(); return r.right <= box.right && r.bottom <= box.bottom && b.scrollWidth <= b.clientWidth + 1 && b.offsetHeight < 64; }); })); }
  await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => setTheme('dark')); await put(base());
  const bx = await page.locator('#rank [data-id="stoner"] .quill').boundingBox(); await page.mouse.move(bx.x + 3, bx.y + 3); await page.mouse.down(); await sleep(200);
  check('pressed, it turns brass', await page.evaluate(() => { const d = document.createElement('i'); d.style.color = 'var(--brass)'; document.body.append(d); const b = getComputedStyle(d).color; d.remove(); return getComputedStyle(document.querySelector('#rank [data-id="stoner"] .quill')).color === b; })); await page.mouse.up(); await sleep(100);
  v = await see(); check('a tap at its corner opens the note, mic and all', /A NOTE ON STONER/i.test(v.sheet) && !!await page.$('[data-notetext]')); await page.fill('[data-notetext]', 'So plain and so sad.'); await page.click('[data-keepnote]'); await sleep(60);
  check('kept: the quill fills in and the outline goes', await page.evaluate(() => { const r = document.querySelector('#rank [data-id="stoner"]'); return !!r.querySelector('.inked') && !r.querySelector('.quill') && /So plain/.test(r.textContent); }));

  /* ---------- 6. backups and odd saves ---------- */
  const B = await page.evaluate(() => { const pack = (v, o) => { const b = btoa(unescape(encodeURIComponent(JSON.stringify({ v, state: o })))); return `HANDED-BACKUP/${v}\n${fnv(b)}\n${b}\n`; };
    S.lib = { piles: [{ id: 'k', name: 'Kept' }], of: { circe: 'k', dune: 'our:worlds' }, themes: ['quiet'], at: 'k' }; const now = readBackup(packBackup()), { lib, ...old } = packState(); const old3 = readBackup(pack(3, old));
    return { now: now.lib, notes: now.notes.circe, old: old3.lib, oldT: old3.tiers.loved.length, bad: readBackup(pack(4, { ...old, lib: { piles: [{ id: 'k', name: 'Kept' }, { id: 'k', name: 'Twin' }, null], of: { circe: 'gone', dune: 'k' }, themes: ['nope', 'quiet'], at: 'gone' } })).lib, worse: readBackup(pack(4, { ...old, lib: 'x' })).lib }; });
  check('backup: the Library\'s piles come back whole', B.now.piles[0].name === 'Kept' && B.now.of.circe === 'k' && B.now.of.dune === 'our:worlds' && B.now.at === 'k' && B.now.themes.join() === 'quiet' && !!B.notes, B.now);
  check('backup: a version 3 file restores, with no piles yet', !B.old.piles.length && !Object.keys(B.old.of).length && B.old.at === 'all' && B.oldT === 7, B.old);
  check('backup: damaged piles keep what makes sense', B.bad.piles.length === 1 && B.bad.of.dune === 'k' && !B.bad.of.circe && B.bad.at === 'all' && B.bad.themes.join() === 'quiet' && B.worse.at === 'all', B.bad);
  await page.evaluate(t => { SAVE_HALT = true; localStorage.setItem('folio-v1', JSON.stringify({ view: 'main', tab: 'you', lastVisit: todayKey(), tiers: t, saved: [] })); }, { loved: LOVED, fine: FINE, nope: NOPE }); await page.reload(); await ready(); await sleep(60); v = await see(); check('an older install opens on All time, sorted', v.on === 'All time' && v.rows.length === 13 && v.piles.length > 1, v.piles);

  const bad = [...copy].flatMap(t => t.split('\n')).filter(l => BAD.test(l)); check('copy: no em-dashes, no time of day, no "sharpen", nothing unfilled', copy.size > 60 && !bad.length, [...new Set(bad)].join(' | '));
  const sw = fs.readFileSync(path.join(REPO, 'sw.js'), 'utf8').match(/handed-shell-v(\d+)/)[1]; check('the version on the page moves with the shell cache', await page.evaluate(() => VERSION) === +sw && +sw >= 22, sw);
  check('no console errors', !errors.length, errors.join(' | '));
  console.log(CHECKS.join('\n')); const bads = CHECKS.filter(c => c.startsWith('FAIL')).length;
  console.log(bads ? `RANK-SMOKE FAIL (${bads})` : `RANK-SMOKE PASS (${CHECKS.length})`);
  await browser.close(); srv.close(); process.exit(bads ? 1 : 0);
})().catch(e => { console.log(CHECKS.join('\n')); console.error('FATAL', e); process.exit(1); });
