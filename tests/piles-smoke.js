/* piles-smoke: the Saved tab as piles. Migration, old backups, making and clearing piles,
   moving books, our order against a dragged one, and the line on the top book. */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const { REPO, serve, mockOL } = require('./shelf-lib.js');
const PORT = 4577, URL0 = `http://localhost:${PORT}/`, sleep = ms => new Promise(r => setTimeout(r, ms));
const BAD = /\u2014|\btonight|\bevenings?\b|\bmorning|\bbedtime|undefined|NaN|\[object/i;
const CHECKS = [];
(async () => {
  const srv = await serve(PORT), browser = await chromium.launch(), checks = CHECKS, errors = [], copy = new Set();
  const check = (n, ok, x) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${n}${x !== undefined && x !== '' ? '  [' + (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 420) + ']' : ''}`);
  const page = await browser.newPage({ viewport: { width: 390, height: 1000 } });
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if(m.type() === 'error' && !/Failed to load/.test(m.text())) errors.push(m.text()); });
  await mockOL(page, { docs: [] });
  const ready = () => page.waitForFunction(() => { try { return SHELVED_ALL; } catch(e){ return false; } });
  await page.goto(URL0); await ready();
  const LOVED = ['the-remains-of-the-day', 'never-let-me-go', 'the-martian'], SAVED = ['circe', 'piranesi', 'stoner', 'the-night-circus', 'the-road', 'the-shining'];
  const put = (s = {}) => page.evaluate(s => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove());
    S = Object.assign(freshState(), { view: 'main', tab: 'saved', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey() }, s); resetWhyState(); rebuildProfile(); render(); }, s);
  const base = (x = {}) => ({ tiers: { loved: LOVED, fine: [], nope: [] }, saved: SAVED, ...x });
  const see = async () => { const v = await page.evaluate(() => ({ rows: [...document.querySelectorAll('.nsrows .rowb')].map(r => r.dataset.id), pins: [...document.querySelectorAll('.nsrows .rowb')].filter(r => r.querySelector('.pinmark')).map(r => r.dataset.id),
    piles: [...document.querySelectorAll('[data-pile]')].map(b => [b.firstChild.textContent, b.querySelector('small')?.textContent].filter(Boolean).join(' ')), on: document.querySelector('[data-pile][aria-pressed="true"]')?.firstChild.textContent, why: [...document.querySelectorAll('.pilewhy')].map(e => e.textContent), first: !!document.querySelector('.nsrows .rowb:first-child .pilewhy'),
    line: document.querySelector('.pileline')?.innerText || '', h1: document.querySelector('.view h1')?.textContent, badge: document.querySelector('.tabbar')?.textContent.match(/\d+/)?.[0], toast: document.querySelector('.toast')?.innerText || '', empty: document.querySelector('.pileempty')?.textContent || '', sheet: document.querySelector('.sheet')?.innerText || '' }));
    [...v.why, v.line, v.toast, v.empty, v.sheet, ...v.piles].forEach(t => t && copy.add(t)); return v; };
  const st = () => page.evaluate(() => JSON.parse(JSON.stringify({ saved: S.saved, pileOf: S.pileOf, pins: S.pins, piles: S.piles })));
  const reload = async () => { await sleep(350); await page.reload(); await ready(); await sleep(60); };
  const raw = async s => { await page.evaluate(s => { SAVE_HALT = true; localStorage.setItem('folio-v1', JSON.stringify(s)); }, s); await page.reload(); await ready(); await sleep(60); return st(); };
  const drag = async (id, onto) => { const g = await page.locator(`.rowb[data-id="${id}"] .nshandle`).boundingBox(), t = await page.locator(`.rowb[data-id="${onto}"]`).boundingBox(), up = t.y < g.y;
    await page.mouse.move(g.x + 8, g.y + g.height / 2); await page.mouse.down(); await page.mouse.move(g.x + 8, up ? t.y + 6 : t.y + t.height - 6, { steps: 8 }); await page.mouse.up(); await sleep(60); };
  const act = async (id, a) => { await page.click(`.nsrows .rowb[data-id="${id}"] .t`); await page.click({ move: '#pileb', now: '#nowb', read: '#readb', buy: '#copyb' }[a]); };   // the row opens the book; the sheet has the verbs
  const nojump = (a, b, skip) => a.filter(x => !skip.includes(x)).join() === b.filter(x => !skip.includes(x)).join();

  /* ---------- 1. what an older install brings ---------- */
  const TODAY = await page.evaluate(() => todayKey());   // or the new day's welcome stands in front of the tab
  const D = Date.UTC(2026, 11, 30, 12), old = (ids, meta, x = {}) => { const o = { view: 'main', tab: 'saved', nsOrdered: true, tiers: { loved: LOVED, fine: [], nope: [] }, saved: ids, savedMeta: meta, lastVisit: TODAY, askSeen: ['offhours', 'tool', 'when'], ...x }; return o; };
  const m = (h, how = 'For you') => ({ d: D + h * 36e5, m: how });
  // swipes and the shop go on top, newest first; an import goes underneath
  const plain = { circe: m(5), piranesi: m(4, 'the shop'), stoner: m(3, 'Mystery'), 'the-road': m(2, 'your list'), 'the-shining': m(6, 'your shelf photo') };
  let s = await raw(old(Object.keys(plain), plain));
  check('migration: everything saved is in Up next', s.saved.length === 5 && !s.piles.length && !Object.keys(s.pileOf).length && (await see()).rows.length === 5, s);
  check('migration: an order nobody touched is ours to make', !Object.keys(s.pins).length && await page.evaluate(() => { const v = S.saved.map(pileScore); return v.every((x, i) => !i || x <= v[i - 1]); }));
  for(const [how, ids] of [['a drag up', ['stoner', 'circe', 'piranesi', 'the-road', 'the-shining']], ['an import lifted to the top', ['the-road', 'circe', 'piranesi', 'stoner', 'the-shining']], ['two imports swapped', ['circe', 'piranesi', 'stoner', 'the-shining', 'the-road']]]){
    s = await raw(old(ids, plain)); check(`migration: ${how} shows, and that whole order is kept as pins`, s.saved.join() === ids.join() && ids.every((id, i) => s.pins[id] === i), s); }
  await reload(); check('migration: once, and it holds', (await st()).saved.join() === 'circe,piranesi,stoner,the-shining,the-road');
  s = await raw(old(['circe', 'piranesi'], { circe: { d: Date.UTC(2026, 11, 28), m: 'For you' }, piranesi: { d: Date.UTC(2026, 11, 28, 5), m: 'For you' } }));
  check('migration: saves from before the draggable list prove nothing', !Object.keys(s.pins).length, s);
  s = await raw(old(['circe', 'piranesi'], {})); check('migration: nor do saves with no date', !Object.keys(s.pins).length && s.saved.length === 2);
  s = await raw({ ...old(['circe', 'piranesi'], {}), piles: [{ id: 'b', name: 'Beach' }, { id: 'b', name: 'Twin' }, null, { id: 'x' }], pileOf: { circe: 'b', piranesi: 'gone' }, pins: { circe: -3, piranesi: 'x' }, pileAt: 'gone' });
  check('a damaged save opens with what still makes sense', s.piles.length === 1 && s.pileOf.circe === 'b' && !s.pileOf.piranesi && !Object.keys(s.pins).length && (await see()).on === 'Up next', s);

  /* ---------- 2. backups ---------- */
  const B = await page.evaluate(({ LOVED }) => { S = Object.assign(freshState(), { tiers: { loved: LOVED, fine: [], nope: [] }, saved: ['circe', 'piranesi', 'stoner'], piles: [{ id: 'b', name: 'Beach' }], pileOf: { circe: 'b' }, pins: { stoner: 1 } });
    const pack = (v, o) => { const b = btoa(JSON.stringify({ v, state: o })); return `HANDED-BACKUP/${v}\n${fnv(b)}\n${b}\n`; }, pick = o => ({ saved: o.saved, piles: o.piles, pileOf: o.pileOf, pins: o.pins });
    const head = packBackup().split('\n')[0], now = pick(readBackup(packBackup()));
    const { piles, pileOf, pins, pileAt, ...v1 } = packState(), t = Date.UTC(2026, 11, 30, 12);
    const older = pick(readBackup(pack(1, v1)));
    v1.savedMeta = { circe: { d: t, m: 'For you' }, piranesi: { d: t + 9e6, m: 'For you' }, stoner: { d: t - 9e6, m: 'For you' } };
    let newer = ''; try { readBackup(pack(5, v1)); } catch(e){ newer = e.message; }
    return { head, now, older, dragged: pick(readBackup(pack(1, v1))), bad: pick(readBackup(pack(2, { ...v1, piles: 'x', pileOf: [], pins: { circe: 'a' } }))), newer, file: pack(1, v1) }; }, { LOVED });
  check('backup: version 4, piles and pins inside', B.head === 'HANDED-BACKUP/4' && B.now.piles[0].name === 'Beach' && B.now.pileOf.circe === 'b' && B.now.pins.stoner === 1, B.now);
  check('backup: a version 1 file reads, all of it in Up next', B.older.saved.length === 3 && !B.older.piles.length && !Object.keys(B.older.pileOf).length && !Object.keys(B.older.pins).length, B.older);
  check('backup: and its dragged order comes back as pins', B.dragged.pins.circe === 0 && B.dragged.pins.stoner === 2, B.dragged);
  check('backup: wrong shapes are dropped, a later version is refused', !B.bad.piles.length && !Object.keys(B.bad.pins).length && B.newer === 'newer', B.bad);
  await put(base({ piles: [{ id: 'b', name: 'Beach' }], pileOf: { circe: 'b' } })); await page.click('#settingsb'); await page.click('[data-door="data"]');
  await page.setInputFiles('[data-restore]', { name: 'x.handed', mimeType: 'application/octet-stream', buffer: Buffer.from(B.file) }); await page.click('[data-ryes], [data-rgo], [data-bkmsg] .btn').catch(() => {});
  await page.waitForFunction(() => { try { return SHELVED_ALL && S.saved.length === 3; } catch(e){ return false; } }); s = await st();
  check('backup: an old file restored for real leaves one pile, Up next', !s.piles.length && !Object.keys(s.pileOf).length && s.saved.join() === 'circe,piranesi,stoner', s);

  /* ---------- 3. make, rename, delete ---------- */
  await put(base()); let v = await see();
  check('one pile to begin with, and a way to start another', v.piles.join() === 'Up next 6' && await page.textContent('#newpile') === '+ New pile' && v.h1 === '6 books saved', v.piles);
  await page.click('#newpile'); v = await see();
  const f = await page.evaluate(() => { const i = document.querySelector('[data-pilename]'), d = document.createElement('i'); d.style.color = 'var(--brass)'; document.body.append(d); const brass = getComputedStyle(d).color; d.remove(); return { on: document.activeElement === i, ring: getComputedStyle(i).borderColor === brass, ph: i.placeholder, v: i.value, off: document.querySelector('[data-keeppile]').disabled }; });
  check('naming: focused, brass ring, only a placeholder, nothing to keep yet', f.on && f.ring && f.ph === 'Name the pile' && f.v === '' && f.off, f);
  await page.fill('[data-pilename]', '   '); const blank = await page.isDisabled('[data-keeppile]'); await page.fill('[data-pilename]', 'up NEXT'); v = await see();
  check('naming: blanks and a name already taken are refused', blank && await page.isDisabled('[data-keeppile]') && /already a pile called Up next/.test(v.sheet), v.sheet);
  await page.fill('[data-pilename]', '  <b>Beach</b> '); await page.press('[data-pilename]', 'Enter'); await sleep(60); v = await see();
  check('a new pile opens empty, with one warm line, its name shown as typed', v.on === '<b>Beach</b>' && v.piles.length === 2 && !v.rows.length && /Room here for something good/.test(v.empty) && v.h1 === '6 books saved', v);
  await page.click('#editpile'); await page.fill('[data-pilename]', 'Beach'); await page.click('[data-keeppile]'); v = await see();
  check('rename', v.on === 'Beach' && (await st()).piles[0].name === 'Beach');
  await page.click('[data-pile="next"]'); check('Up next can\'t be renamed or deleted', !await page.$('#editpile'));

  /* ---------- 4. move ---------- */
  await act('circe', 'move'); v = await see(); check('the move sheet: every pile, a new one, and where it is now', /Move Circe/.test(v.sheet) && /Up next\s+It's here now/.test(v.sheet) && /Beach/.test(v.sheet) && /\+ New pile/.test(v.sheet) && await page.isDisabled('[data-to="next"]'), v.sheet);
  const beach = (await st()).piles[0].id; await page.click(`[data-to="${beach}"]`); v = await see();
  check('a moved book leaves this pile, says where it went, and the count holds', !v.rows.includes('circe') && v.rows.length === 5 && /Moved to Beach\./.test(v.toast) && v.piles.join() === 'Up next 5,Beach 1' && !v.badge && v.h1 === '6 books saved', v);
  await page.click('.toast .undob'); check('undo puts it back', (await see()).rows.length === 6 && !Object.keys((await st()).pileOf).length);
  for(const id of ['circe', 'the-shining']){ await act(id, 'move'); await page.click(`[data-to="${beach}"]`); }
  await act('stoner', 'move'); await page.click('[data-to=""]'); await page.fill('[data-pilename]', 'For work'); await page.click('[data-keeppile]'); v = await see(); s = await st();
  check('move into a pile made on the spot', v.piles.join() === 'Up next 3,Beach 2,For work 1' && v.on === 'Up next' && /Moved to For work\./.test(v.toast), v.piles);
  check('a book is in exactly one pile', s.saved.length === 6 && new Set(s.saved).size === 6 && await page.evaluate(() => piles().reduce((n, p) => n + pileIds(p.id).length, 0) === 6));
  await page.click(`[data-pile="${beach}"]`); await reload(); v = await see(); check('piles, and the one on screen, survive a reload', v.on === 'Beach' && v.rows.slice().sort().join() === 'circe,the-shining', v);

  /* ---------- 5. everything Saved did, inside a pile ---------- */
  const row = await page.locator('.rowb[data-id="circe"]').boundingBox(), swipe = async d => { await page.mouse.move(row.x + 300, row.y + 12); await page.mouse.down(); await page.mouse.move(row.x + 300 - d, row.y + 12, { steps: 8 }); await page.mouse.up(); await sleep(350); };
  await swipe(100); check('swipe shows Remove', await page.$('.rowb.open[data-id="circe"]')); await page.click('.rowb.open .rowrm'); await sleep(60); v = await see();
  check('Remove works, with undo', v.rows.join() === 'the-shining' && /Off your saved list/.test(v.toast)); await page.click('.toast .undob'); await sleep(60);
  check('undo returns it to its own pile', (await see()).rows.length === 2 && (await st()).pileOf.circe === beach);
  await act('circe', 'buy'); check('Get a copy is on its sheet', !!await page.$('.sheet #buy')); await page.click('.sheetx');
  await act('circe', 'read'); await page.click('[data-t="loved"]'); await sleep(60); s = await st();
  check('"I read it" shelves it and forgets its pile', await page.evaluate(() => S.tiers.loved.includes('circe')) && !s.saved.includes('circe') && !('circe' in s.pileOf) && (await see()).on === 'Beach', s);
  await page.click('#editpile'); await page.click('[data-delpile]'); v = await see();
  check('delete asks first and says where the book goes', /Delete Beach\?/.test(v.sheet) && /Its book goes back to Up next\./.test(v.sheet) && (await st()).piles.length === 2, v.sheet);
  await page.click('[data-no]'); check('no means no', (await st()).piles.length === 2);
  await page.click('#editpile'); await page.click('[data-delpile]'); await page.click('[data-yes]'); v = await see();
  check('deleting sends its books back to Up next', v.piles.join() === 'Up next 4,For work 1' && v.on === 'Up next' && v.rows.includes('the-shining') && (await st()).saved.length === 5, v);
  await put({ piles: [{ id: 'b', name: 'Beach' }] }); v = await see(); check('nothing saved but a pile standing: the strip stays, Up next has its own line', v.piles.join() === 'Up next,Beach' && /All clear/.test(v.empty), v);
  await put(); check('nothing at all: the old welcome', /It lands here/.test(await page.textContent('#rows')) && !await page.$('.piles'));

  /* ---------- 6. our order ---------- */
  const lean = async loved => { await put(base({ tiers: { loved, fine: [], nope: [] } })); return (await see()).rows; };
  const scary = await page.evaluate(() => CATALOG.filter(b => (b.tags || []).includes('horror') && !heldOff(b) && b.id !== 'the-shining').slice(0, 5).map(b => b.id));
  const o1 = await lean(['the-remains-of-the-day', 'never-let-me-go']), o2 = await lean(scary);
  check('the order follows the profile: horror readers get The Shining first', o2[0] === 'the-shining' && o1.indexOf('the-shining') > 2, [o1, o2]);
  await put(base({ tiers: { loved: ['the-remains-of-the-day', 'never-let-me-go'], fine: [], nope: [] } })); const live0 = (await see()).rows;
  await page.evaluate(ids => { S.tiers.loved = ids; rebuildProfile(); repaintHere(); }, scary); check('and re-ranks live when the profile moves', live0.join() === o1.join() && (await see()).rows.join() === o2.join());
  const idem = await page.evaluate(() => { const a = S.saved.join(); for(let i = 0; i < 5; i++) rebuildProfile(); S.saved.reverse(); rebuildProfile(); return a === S.saved.join(); }); check('the order settles: re-ranking twice changes nothing', idem);
  await put(base()); const nud = await page.evaluate(() => { const [a, b] = S.saved, sc = pileScore(b); S.owned[b] = 1; const up = pileScore(b) - sc; let last = S.saved[5]; rebuildProfile(); render(); return { up, a, b, gap: pileScore(a) - sc, last, order: [...S.saved] }; });
  check('a book at home gets a nudge up, and only a nudge', Math.abs(nud.up - .15) < 1e-9 && nud.gap < .15 && nud.order[0] === nud.b && nud.order[1] === nud.a, nud);
  await page.evaluate(() => { S.owned = { [S.saved[5]]: 1 }; rebuildProfile(); render(); }); check('…never past a much better match', (await see()).rows[0] !== nud.last);

  /* ---------- 7. your order ---------- */
  await put(base()); const r0 = (await see()).rows; await drag(r0[3], r0[1]); v = await see(); s = await st();
  check('a drag lands where it was dropped, wears the pin, and moves nothing else', v.rows[1] === r0[3] && v.pins.join() === r0[3] && nojump(r0, v.rows, [r0[3]]) && s.pins[r0[3]] === 1, [r0, v.rows, s.pins]);
  check('it says so, and offers the way back', /Pinned there/.test(v.toast) && /Let Handed order it/.test(v.line));
  check('the pin is named for a screen reader', await page.getAttribute('.pinmark', 'aria-label') === 'Your call');
  await page.evaluate(ids => { S.tiers.loved = ids; rebuildProfile(); repaintHere(); }, scary.concat()); let v2 = await see();
  check('the pin survives a re-rank while the rest move', v2.rows[1] === r0[3] && !nojump(v.rows, v2.rows, [r0[3]]), v2.rows);
  await reload(); check('and a reload', (await see()).rows.join() === v2.rows.join() && (await see()).pins.join() === r0[3]);
  await drag(v2.rows[4], v2.rows[0]); v = await see(); check('a second drag above the first: both stay as seen', v.rows[0] === v2.rows[4] && v.rows[2] === r0[3] && v.pins.length === 2 && /up next/.test(v.toast), [v2.rows, v.rows]);
  const gone = v.rows[1]; await act(gone, 'move'); await page.click('[data-to=""]'); await page.fill('[data-pilename]', 'Later'); await page.click('[data-keeppile]'); v2 = await see();
  check('a book leaving closes the gap and nothing jumps the pin', nojump(v.rows, v2.rows, [gone]) && v2.pins.length === 2, [v.rows, v2.rows]);
  await page.evaluate(() => { S.saved.push(CATALOG.find(b => b.title === 'Emma').id); rebuildProfile(); repaintHere(); }); v = await see(); check('a new save doesn\'t move a pin', v.rows[0] === v2.rows[0] && v.rows[1] === v2.rows[1] && v.rows.length === 6, v.rows);
  await act(v.rows[0], 'move'); const lp = (await st()).piles[0].id; await page.click(`[data-to="${lp}"]`); check('a moved book leaves its pin behind', Object.keys((await st()).pins).length === 1);
  await page.click('#unpinall'); v = await see(); check('"Let Handed order it" unpins the pile, no questions', !v.pins.length && !Object.keys((await st()).pins).length && !v.sheet && /In our order/.test(v.line) && await page.evaluate(() => { const x = pileIds('next').map(pileScore); return x.every((n, i) => !i || n <= x[i - 1]); }), v);
  await page.click('.toast .undob'); check('…and undo takes that back', (await see()).pins.length === 1);
  await put(base({ piles: [{ id: 'b', name: 'Beach' }], pileOf: { circe: 'b', stoner: 'b' }, pins: { circe: 0, piranesi: 0 } })); await page.click('#unpinall'); s = await st(); check('only that pile\'s', s.pins.circe === 0 && !('piranesi' in s.pins), s.pins);
  await page.evaluate(() => { const ids = CATALOG.filter(b => !heldOff(b)).slice(20, 50).map(b => b.id); S.saved = ids; S.pins = {}; S.piles = [{ id: 'long', name: 'Long' }]; S.pileAt = 'long'; S.pileOf = Object.fromEntries(ids.map(id => [id, 'long'])); S.tiers.loved = []; rebuildProfile(); render(); }); v = await see();
  { const h = page.locator('.nshandle').nth(1), g = await h.boundingBox(); await page.mouse.move(g.x + 8, g.y + 20); await page.mouse.down(); const edge = await page.evaluate(() => document.querySelector('.view .scroll').getBoundingClientRect().bottom - 10); await page.mouse.move(g.x + 8, edge, { steps: 6 }); await sleep(900); await page.mouse.up(); await sleep(60); const w = await see(); check('held at the edge, a long pile scrolls under the drag', w.rows.indexOf(v.rows[1]) > 6 && w.pins.join() === v.rows[1], w.rows.indexOf(v.rows[1])); }

  /* ---------- 8. why it's on top ---------- */
  await put(base()); v = await see(); check('the top book, and only it, says why, naming a loved book', v.why.length === 1 && v.first && /^(Closest to what you loved in|You loved|By the author of) /.test(v.why[0]) && await page.evaluate(t => S.tiers.loved.some(id => t.includes(fullT(BY[id].title))), v.why[0]), v.why);
  await put(base()); await page.evaluate(() => { S.owned[S.saved[1]] = 1; render(); }); v = await see(); check('at home, and that\'s what put it first: the line says so, once', v.why.join() === 'On your shelf at home, ready when you are.' && !await page.$('.nsrows .rowb:first-child .owntag'), v.why);
  await put(base({ tiers: { loved: LOVED, fine: [], nope: [] } })); await page.evaluate(() => { S.owned[S.saved[0]] = 1; render(); }); v = await see(); check('at home but first on taste: the line gives the taste reason and the tag stays', !/at home/.test(v.why[0] || '') && await page.$('.nsrows .rowb:first-child .owntag'), v.why);
  await put({ saved: SAVED }); check('nothing read yet: no line', !(await see()).why.length);
  await put(base({ tiers: { loved: [], fine: [], nope: LOVED } })); check('nothing loved: no line', !(await see()).why.length);
  await put(base({ saved: ['stoner'] })); check('a pile of one is first at nothing: no line', !(await see()).why.length);
  await put(base()); const t0 = (await see()).rows[0]; await page.evaluate(id => { S.pins[id] = 0; rebuildProfile(); render(); }, t0); check('you put it there: we don\'t explain it', !(await see()).why.length);
  const by = await page.evaluate(() => { const a = CATALOG.filter(b => !heldOff(b) && !isGrave(b)), l = BY['circe'], n = a.find(b => b.id !== l.id && leanKey(b) === leanKey(l)); return n && n.id; });
  await put({ tiers: { loved: ['circe'], fine: [], nope: [] }, saved: [by, 'the-martian', 'the-road'] }); v = await see(); check('a loved author is named by the book you loved', v.why.join() === 'By the author of Circe, which you loved.', [by, v.rows, v.why]);
  const honest = await page.evaluate(() => { const pool = CATALOG.filter(b => !heldOff(b)), bad = []; let n = 0; const seen = new Set();
    for(let i = 0; i < 60; i++){ S = Object.assign(freshState(), { salt: 'x' }); const at = k => pool[(i * 97 + k * 389) % 2500].id; S.tiers.loved = [...new Set([0, 1, 2, 3, 4].map(at))]; S.saved = [...new Set([5, 6, 7, 8, 9, 10, 11].map(at))].filter(x => !S.tiers.loved.includes(x)); rebuildProfile();
      const w = pileWhy(S.saved); if(!w) continue; n++; seen.add(w.say); const b = BY[S.saved[0]], on = S.tiers.loved.map(x => BY[x]).filter(x => w.say.includes(esc(fullT(x.title)))); if(!on.length || !on.every(x => kinship(b, x) > 0 || leanKey(b) === leanKey(x))) bad.push(w.say); }
    return { n, bad, seen: [...seen] }; });
  honest.seen.forEach(t => copy.add(t)); check('sixty made-up readers: every line names a loved book that really is kin, and some get none', honest.n > 8 && honest.n < 60 && !honest.bad.length, honest);

  /* ---------- 9. ways in ---------- */
  await put(base({ piles: [{ id: 'b', name: 'Beach' }], pileAt: 'b', pileOf: { circe: 'b' }, view: 'build', addFrom: 'saved' }));
  await page.evaluate(() => { const t = triageSheet({ kicker: 'Your list', title: 'x', from: 'your list' }); ['emma', 'circe'].map(k => BY[k] ? k : CATALOG.find(b => b.title === 'Emma').id).forEach(id => t.add({ id })); t.ready(); }); await page.click('#applyb'); await sleep(60); s = await st();
  check('"Save it" lands in Up next; a book already in a pile stays in it', s.saved.length === 7 && s.pileOf.circe === 'b' && Object.keys(s.pileOf).length === 1, s);
  const CSV = 'Book Id,Title,Author,ISBN13,My Rating,Average Rating,Exclusive Shelf\n1,Emma,Jane Austen,,0,4,to-read\n2,Dracula,Bram Stoker,,0,4,currently-reading\n';
  await put({ tiers: { loved: LOVED, fine: [], nope: [] }, piles: [{ id: 'b', name: 'Beach' }], pileAt: 'b' }); await page.evaluate(c => goodreadsFlow(c, () => {}), CSV); await page.click('#applyb'); await page.evaluate(() => { S.pileAt = 'next'; render(); }); v = await see();
  check('Goodreads lands there too; what they\'re reading now has a tab of its own, not a pile', v.rows.join() === await page.evaluate(() => CATALOG.find(b => b.title === 'Emma').id) && await page.evaluate(() => Object.keys(S.reading).length === 1 && BY[Object.keys(S.reading)[0]].title === 'Dracula' && !S.saved.includes(Object.keys(S.reading)[0]) && !document.querySelector('.nowrow') && (S.tab = 'reading', render(), document.querySelector('.nowrow .t').textContent === 'Dracula')), v);
  await put(base({ tab: 'discover', piles: [{ id: 'b', name: 'Beach' }], pileAt: 'b' })); await page.evaluate(() => openSheet(BY['emma'] || CATALOG.find(b => b.title === 'Emma'))); await page.click('#saveb'); s = await st(); check('and so does "Save it"', s.saved.length === 7 && !Object.keys(s.pileOf).length);

  /* ---------- 10. it fits, and reads right ---------- */
  const five = [{ id: 'a', name: 'Beach' }, { id: 'c', name: 'For work' }, { id: 'd', name: 'WWWWWWWWWWWWWWWWWWWWWWWW' }, { id: 'e', name: 'Winter' }];
  for(const [w, h] of [[320, 568], [375, 667], [390, 660]]) for(const th of ['dark', 'light']){ await page.setViewportSize({ width: w, height: h }); await page.evaluate(t => setTheme(t), th);
    await put(base({ piles: five, pileOf: { circe: 'e', stoner: 'e' }, pins: { circe: 0 }, pileAt: 'e' })); await sleep(50);
    const fit = () => page.evaluate(() => { const box = document.querySelector('#app').getBoundingClientRect(), strip = document.querySelector('.piles'), on = strip.querySelector('[aria-pressed="true"]').getBoundingClientRect();
      const out = [...document.querySelectorAll('.pileline *, .rowb .ri *, .sheet *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > box.right + 1 || r.left < box.left - 1); }).length;
      const lone = [...document.querySelectorAll('.piles button, .pilelist button')].every(b => b.offsetHeight >= 44), one = [...document.querySelectorAll('.nsrows .rowb')].every(r => !r.querySelector('.rowslide button, .chip') && r.querySelector('.nshandle'));
      return { out, seen: on.left >= box.left && on.right <= box.right, lone, one, doc: document.documentElement.scrollWidth <= innerWidth }; });
    const a = await fit(); await act('circe', 'move'); const b = await fit(); await see(); await page.click('.sheetx'); await page.click('#editpile'); const c = await fit(); await see(); await page.click('.sheetx');
    await put(base({ piles: [...Array(14)].map((_, i) => ({ id: 'q' + i, name: 'Pile ' + i })) })); await page.locator('.nsrows .rowb .t').first().click(); await page.click('#pileb'); await sleep(350); await page.locator('[data-to=""]').scrollIntoViewIfNeeded();
    const many = await page.evaluate(() => { const s = document.querySelector('.sheet').getBoundingClientRect(), n = document.querySelector('[data-to=""]').getBoundingClientRect(); return s.top > 20 && n.bottom <= innerHeight; }); check(`${w} ${th}: fourteen piles still fit the move sheet`, many);
    check(`${w} ${th}: nothing spills, the open pile is in view, 44px to tap, rows bare`, [a, b, c].every(x => !x.out && x.seen && x.lone && x.one && x.doc), [a, b, c]); }
  const sw = fs.readFileSync(path.join(REPO, 'sw.js'), 'utf8').match(/handed-shell-v(\d+)/)[1]; check('the version on the page moves with the shell cache', await page.evaluate(() => VERSION) === +sw && +sw >= 18, sw);
  const src = fs.readFileSync(path.join(REPO, 'app.js'), 'utf8'), from = src.indexOf('/* ---------- piles:'), part = src.slice(from, src.indexOf('function goodreadsFlow'));
  const bad = [...copy, ...part.split('\n').filter(l => /[`"]/.test(l)).map(l => l.replace(/undefined/g, ''))].flatMap(t => t.split('\n')).filter(l => BAD.test(l));
  check('copy: no em-dashes, no time of day, nothing unfilled', from > 0 && copy.size > 25 && !bad.length, bad.join(' | '));
  check('no console errors', !errors.length, errors.join(' | '));
  console.log(checks.join('\n')); const bads = checks.filter(c => c.startsWith('FAIL')).length;
  console.log(bads ? `PILES-SMOKE FAIL (${bads})` : `PILES-SMOKE PASS (${checks.length})`);
  await browser.close(); srv.close(); process.exit(bads ? 1 : 0);
})().catch(e => { console.log(CHECKS.join('\n')); console.error('FATAL', e); process.exit(1); });
