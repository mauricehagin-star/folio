/* now-smoke: the piles Handed sorts, Up next as a view across them, and Reading now. */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const { REPO, serve, mockOL } = require('./shelf-lib.js');
const PORT = 4585, URL0 = `http://localhost:${PORT}/`, sleep = ms => new Promise(r => setTimeout(r, ms));
const BAD = /\u2014|\btonight|\bevenings?\b|\bmorning|\bnight\b|\bbedtime|undefined|NaN|\[object/i;
const CHECKS = [];
(async () => {
  const srv = await serve(PORT), browser = await chromium.launch(), checks = CHECKS, errors = [], copy = new Set();
  const check = (n, ok, x) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${n}${x !== undefined && x !== '' ? '  [' + (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 600) + ']' : ''}`);
  const page = await browser.newPage({ viewport: { width: 390, height: 1000 } }); page.setDefaultTimeout(8000);
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if(m.type() === 'error' && !/Failed to load/.test(m.text())) errors.push(m.text()); });
  await mockOL(page, { docs: [] });
  const ready = () => page.waitForFunction(() => { try { return SHELVED_ALL; } catch(e){ return false; } });
  await page.goto(URL0); await ready();
  const LOVED = ['the-remains-of-the-day', 'the-martian', 'educated'];
  const Q = ['stoner', 'small-things-like-these', 'hamnet', 'the-dutch-house', 'wolf-hall', 'circe', 'piranesi', 'project-hail-mary', 'babel', 'hyperion', 'atomic-habits', 'sapiens-a-brief-history-of-humankind',
    'range', 'entangled-life', 'thinking-fast-and-slow', 'crying-in-h-mart', 'just-kids', 'becoming', 'the-thursday-murder-club', 'the-shining'];
  const put = (s = {}) => page.evaluate(s => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove()); LAST_SWIPE = null;
    S = Object.assign(freshState(), { view: 'main', tab: 'saved', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey() }, s); resetWhyState(); rebuildProfile(); render(); }, s);
  const base = (x = {}) => ({ tiers: { loved: LOVED, fine: [], nope: [] }, saved: Q, ...x });
  const see = async () => { const v = await page.evaluate(() => ({ rows: [...document.querySelectorAll('.nsrows .rowb')].map(r => r.dataset.id), strip: [...document.querySelectorAll('[data-pile]')].map(b => b.firstChild.textContent), pile: shownPile().id, name: shownPile().name,
    pins: [...document.querySelectorAll('.nsrows .rowb')].filter(r => r.querySelector('.pinmark')).map(r => r.dataset.id), dots: [...document.querySelectorAll('[data-pile]')].filter(b => b.querySelector('.bydot')).map(b => b.dataset.pile), labels: [...document.querySelectorAll('[data-pile]')].map(b => b.getAttribute('aria-label')),
    line: document.querySelector('.pileline')?.innerText || '', why: [...document.querySelectorAll('.pilewhy')].map(e => e.textContent), now: [...document.querySelectorAll('.nowrow')].map(e => e.innerText), toast: document.querySelector('.toast')?.innerText || '', sheet: document.querySelector('.sheet')?.innerText || '', h1: document.querySelector('.view h1')?.textContent, badge: document.querySelector('.tabbar')?.textContent.match(/\d+/)?.[0] }));
    [v.line, v.toast, v.sheet, ...v.why, ...v.now, ...v.strip, ...v.labels].forEach(t => t && copy.add(t)); return v; };
  const shape = () => page.evaluate(() => ({ all: [...S.saved], up: pileIds('next'), piles: piles().slice(1).map(p => ({ id: p.id, name: p.name, ours: !!p.ours, ids: [...pileIds(p.id)] })) }));
  const st = () => page.evaluate(() => JSON.parse(JSON.stringify({ saved: S.saved, pileOf: S.pileOf, pins: S.pins, up: S.up, piles: S.piles, reading: S.reading, tiers: S.tiers, dnf: S.dnf, notes: S.notes, noteAsked: S.noteAsked, compLog: S.compLog })));
  const act = async (id, a) => { await page.click(`.nsrows .rowb[data-id="${id}"] .t`); await page.click({ move: '#pileb', now: '#nowb', read: '#readb', buy: '#copyb' }[a]); };   // the row opens the book; the sheet has the verbs
  const open = id => page.click(`[data-pile="${id}"]`);
  const tab = t => page.click(`[data-tab="${t}"]`);
  // the open books live on their own tab: read them there, then come back
  const reading = async () => { const t = await page.evaluate(() => S.tab), toast = await page.evaluate(() => document.querySelector('.toast')?.innerText || ''); await tab('reading'); const v = await see(); await tab(t); return { ...v, toast }; };
  const nowact = async (id, a) => { await page.evaluate(() => { if(S.tab !== 'reading'){ S.tab = 'reading'; render(); } }); await page.click(`[data-now="${id}"] [data-n="${a}"] >> nth=0`); };
  const reload = async () => { await sleep(350); await page.reload(); await ready(); await sleep(60); };
  const drag = async (id, onto) => { const g = await page.locator(`.rowb[data-id="${id}"] .nshandle`).boundingBox(), t = await page.locator(`.rowb[data-id="${onto}"]`).boundingBox(), up = t.y < g.y;
    await page.mouse.move(g.x + 8, g.y + g.height / 2); await page.mouse.down(); await page.mouse.move(g.x + 8, up ? t.y + 6 : t.y + t.height - 6, { steps: 8 }); await page.mouse.up(); await sleep(60); };
  const ours = s => s.piles.filter(p => p.ours && p.id !== 'rest');

  /* ---------- 1. our sorting ---------- */
  const names = await page.evaluate(() => THEMES.map(t => t[1])); names.forEach(n => copy.add(n));
  check('the table: every name once, short enough for the strip, and for the name field', new Set(names.map(n => n.toLowerCase())).size === names.length && names.length > 30 && names.every(n => n.length <= 24), names.length);
  await put(base()); let s = await shape(), v = await see();
  check('twenty mixed books: three to five piles of ours, named from the table', ours(s).length >= 3 && ours(s).length <= 5 && ours(s).every(p => names.includes(p.name)), ours(s).map(p => p.name + ' ' + p.ids.length));
  check('…three books at least in each', ours(s).every(p => p.ids.length >= 3));
  check('…and every book in exactly one pile', s.all.length === 20 && s.piles.flatMap(p => p.ids).sort().join() === [...Q].sort().join());
  const inn = n => s.piles.find(p => p.name === n)?.ids || [];
  check('the right books under the right names', ['stoner', 'small-things-like-these', 'hamnet'].every(x => inn('Fiction, the quiet kind').includes(x)) && ['hyperion', 'project-hail-mary', 'circe'].every(x => inn('Other worlds').includes(x)) && ['becoming', 'just-kids', 'crying-in-h-mart'].every(x => inn('Lives retold').includes(x)) && ['entangled-life', 'sapiens-a-brief-history-of-humankind'].every(x => inn('Big ideas').includes(x)), s.piles);
  check('what fits nowhere is odds and ends, last', s.piles[s.piles.length - 1].name === 'Odds and ends' && inn('Odds and ends').includes('the-shining') && inn('Odds and ends').length < 5, inn('Odds and ends'));
  check('the strip: Up next, our piles with the dot, and it is said aloud', v.strip[0] === 'Up next' && v.dots.length === s.piles.length && !v.dots.includes('next') && v.labels.slice(1).every(l => /sorted by Handed$/.test(l)), v.labels);
  for(const n of [7, 8]){ await put(base({ saved: Q.slice(0, n) })); s = await shape(); v = await see();
    check(n < 8 ? 'seven saved: no sorting, the strip is as calm as before' : 'eight: the sorting starts', n < 8 ? !s.piles.length && v.strip.join() === 'Up next' && v.rows.length === 7 && /In our order/.test(v.line) : ours(s).length > 0 && v.rows.length === 5, v.strip); }
  // many made-up readers: the rules hold for all of them, and every name is true of its books
  const many = await page.evaluate(() => { const pool = [...CATALOG].sort((a, z) => (z.ratings_count || 0) - (a.ratings_count || 0)).slice(0, 2500), bad = [], seen = {}; let odd = 0, n = 0;
    const is = { 'Lives retold': b => has(b, 'memoir', 'biography') && kindOf(b) === 'fact', 'Other worlds': b => has(b, 'fantasy', 'sci-fi') && kindOf(b) === 'fiction', 'For the heart': b => has(b, 'romance', 'heartwarming', 'charming') && !isGrave(b), 'The practical shelf': b => kindOf(b) === 'fact', 'Big ideas': b => kindOf(b) === 'fact', 'Fiction, the quiet kind': b => has(b, 'literary', 'quiet') && !has(b, 'thriller', 'horror') };
    for(let i = 0; i < 150; i++){ S = Object.assign(freshState(), { salt: 'x' }); S.saved = [...new Set([...Array(8 + i % 40)].map((_, k) => pool[hash32(i + ':' + k) % pool.length].id))]; rebuildProfile();
      const l = piles(), on = l.filter(p => p.ours && p.id !== REST), a = S.saved.join(), th = S.themes.join(); if(S.saved.length < 8) continue; n += S.saved.length; odd += pileIds(REST).length;
      if(on.length > 5 || on.some(p => pileIds(p.id).length < 3) || new Set(l.map(p => p.name)).size !== l.length || l.slice(1).reduce((t, p) => t + pileIds(p.id).length, 0) !== S.saved.length) bad.push(l.map(p => p.name + pileIds(p.id).length).join());
      on.forEach(p => { seen[p.name] = (seen[p.name] || 0) + 1; pileIds(p.id).forEach(id => { if(is[p.name] && !is[p.name](BY[id])) bad.push(p.name + ': ' + BY[id].title); }); });
      rebuildProfile(); if(S.saved.join() !== a) bad.push('unsettled ' + i); S.saved.reverse(); rebuildProfile(); if(S.themes.join() !== th) bad.push('order-bound ' + i); }
    return { bad, seen, odd: odd / n }; });
  check('150 made-up lists: at most five piles, three books or more, no name twice, every name true, and it settles', !many.bad.length, many.bad.slice(0, 5));
  check('…with most books placed and a good spread of names', many.odd < .2 && Object.keys(many.seen).length >= 15, [many.odd.toFixed(3), many.seen]);
  const plain = await page.evaluate(() => { const at = f => CATALOG.filter(b => !heldOff(b) && f(b)).slice(0, 4).map(b => b.id), run = ids => { S = Object.assign(freshState(), {}); S.saved = ids; rebuildProfile(); return SORT.piles.map(p => p.name); };
    return run([...at(b => FOOD_RE.test(b.title) && has(b, 'nonfiction') && !has(b, 'memoir', 'biography', 'political', 'economics', 'graphic-novel')), ...at(b => b.tags[1] === 'history' && b.tags[0] === 'nonfiction' && !has(b, 'memoir', 'biography', 'big-ideas', 'true-crime', 'science', 'economics', 'psychology', 'philosophical'))]); });
  check('a cluster with no clever name gets a plain one', plain.includes('Food and cooking') && plain.includes('History'), plain);
  // live
  const scary = await page.evaluate(() => CATALOG.filter(b => b.tags[0] === 'horror' && !heldOff(b) && !has(b, 'literary', 'fantasy', 'sci-fi') && kindOf(b) === 'fiction').slice(0, 4).map(b => b.id));
  await put(base({ saved: Q.slice(0, 16) })); const before = (await shape()).piles.map(p => p.name); await page.evaluate(ids => { S.saved.push(...ids); rebuildProfile(); repaintHere(); }, scary); s = await shape();
  check('new saves bring their own pile, and the others keep their names', s.piles.some(p => p.name === 'Things that go bump') && before.filter(n => n !== 'Odds and ends').every(n => s.piles.some(p => p.name === n)), [before, s.piles.map(p => p.name)]);
  await page.evaluate(ids => { ids.slice(0, 2).forEach(removeBook); repaintHere(); }, scary); s = await shape(); check('and it goes again when they do', !s.piles.some(p => p.name === 'Things that go bump') && s.all.length === 18, s.piles.map(p => p.name));
  // inside one
  await put(base()); s = await shape(); const quiet = s.piles.find(p => p.name === 'Fiction, the quiet kind').id; await open(quiet); v = await see();
  check('a pile of ours says who sorted it, in our order, with the why-line on top', /Sorted by Handed\./.test(v.line) && /Make it yours/.test(v.line) && v.why.length === 1 && /loved/.test(v.why[0]) && await page.evaluate(p => { const x = pileIds(p).map(pileScore); return x.every((n, i) => !i || n <= x[i - 1]); }, quiet), [v.line, v.why]);
  await page.evaluate(p => { const id = pileIds(p)[2]; S.owned[id] = 1; }, quiet); check('the nudge for a book at home works there too', await page.evaluate(p => { const id = pileIds(p)[2], a = pileScore(id); delete S.owned[id]; return Math.abs(a - pileScore(id) - .15) < 1e-9; }, quiet));

  /* ---------- 2. the reader's hand ---------- */
  const big = s.piles.find(p => p.name === 'Big ideas').id, lives = s.piles.find(p => p.name === 'Lives retold').id;
  await put(base({ pileAt: quiet })); await act('hamnet', 'move'); v = await see();
  check('the move sheet lists ours and says whose they are; odds and ends is not a place to send a book', /Fiction, the quiet kind\s+It's here now/.test(v.sheet) && /Big ideas\s+Sorted by Handed/.test(v.sheet) && !/Odds and ends/.test(v.sheet) && !/Let Handed sort it/.test(v.sheet), v.sheet);
  await page.click(`[data-to="${big}"]`); v = await see(); let q = await st();
  check('a book moved by hand goes where it was put', q.pileOf.hamnet === big && /Moved to Big ideas\./.test(v.toast) && !v.rows.includes('hamnet'), v.toast);
  await page.evaluate(ids => { S.saved.push(...ids); S.tiers.loved = [...ids.slice(0, 1)]; rebuildProfile(); S.saved = S.saved.filter(x => x !== 'stoner'); rebuildProfile(); repaintHere(); }, scary); await reload();
  check('and stays through new saves, a new profile and a reload', await page.evaluate(b => pileIds(b).includes('hamnet'), big));
  await page.evaluate(() => { for(const id of ['entangled-life', 'sapiens-a-brief-history-of-humankind', 'range', 'thinking-fast-and-slow', 'atomic-habits']) removeBook(id); rebuildProfile(); repaintHere(); });
  check('even when the rest of that pile is gone, the pile stands for it', await page.evaluate(b => pileIds(b).join() === 'hamnet' && piles().some(p => p.id === b), big), await shape());
  await open(big); await act('hamnet', 'move'); await page.click('[data-ussort]'); v = await see(); check('"Let Handed sort it" gives it back', !(await st()).pileOf.hamnet && /Sorted into /.test(v.toast) && !await page.evaluate(b => piles().some(p => p.id === b), big), v.toast);
  await page.click('.toast .undob'); check('with undo', (await st()).pileOf.hamnet === big);
  await put(base({ pileAt: quiet })); let r0 = (await see()).rows; await drag(r0[3], r0[0]); v = await see(); q = await st();
  check('a drag inside one of ours pins the book there', v.rows[0] === r0[3] && v.pins.join() === r0[3] && q.pileOf[r0[3]] === quiet && q.pins[r0[3]] === 0 && /is on top/.test(v.toast) && !v.why.length, [r0, v.rows, q.pins]);
  await reload(); check('…through a reload', (await see()).rows.join() === v.rows.join());
  await page.click('#unpinall'); v = await see(); q = await st(); check('"Let Handed order it" hands it back whole', !v.pins.length && v.rows.join() === r0.join() && !Object.keys(q.pileOf).length, [v.rows, q.pileOf]);

  /* ---------- 3. made yours ---------- */
  await put(base({ pileAt: quiet })); await page.evaluate(() => { const ids = pileIds(shownPile().id); pinAt(ids[2], ids[1], shownPile().id); repaintHere(); }); r0 = (await see()).rows;
  await page.click('#editpile'); v = await see(); check('naming one of ours says what changes', /Make it yours/.test(v.sheet) && /We stop adding and taking away/.test(v.sheet) && !await page.$('[data-delpile]') && await page.inputValue('[data-pilename]') === 'Fiction, the quiet kind', v.sheet);
  await page.fill('[data-pilename]', 'Sunday books'); await page.click('[data-keeppile]'); v = await see(); q = await st();
  check('a renamed pile is the reader\'s: same books, same order, no dot', v.name === 'Sunday books' && v.rows.join() === r0.join() && v.pins.length === 1 && !v.dots.includes(v.pile) && q.piles.length === 1 && r0.every(id => q.pileOf[id] === q.piles[0].id) && /Edit pile/.test(v.line) && !/Sorted by/.test(v.line), [v.rows, r0]);
  const mine = v.pile; await page.evaluate(() => { S.saved.push('the-covenant-of-water', 'never-let-me-go', 'the-old-man-and-the-sea', 'on-earth-were-briefly-gorgeous'); removeBook('circe'); rebuildProfile(); repaintHere(); }); s = await shape();
  check('frozen: new quiet books start a pile of their own, and nothing leaves', s.piles.find(p => p.id === mine).ids.slice().sort().join() === r0.slice().sort().join() && s.piles.some(p => p.ours && p.ids.includes('never-let-me-go') && p.ids.length >= 3), s.piles.map(p => p.name + ' ' + p.ids.length));
  await put(base({ pileAt: quiet })); await page.click('#editpile'); await page.click('[data-keeppile]'); await page.evaluate(() => { S.saved.push('the-covenant-of-water', 'never-let-me-go', 'the-old-man-and-the-sea', 'on-earth-were-briefly-gorgeous', 'norwegian-wood'); rebuildProfile(); repaintHere(); }); v = await see();
  check('kept under our name it is still theirs, and the name is never used twice', v.strip.filter(n => n === 'Fiction, the quiet kind').length === 1 && !v.dots.includes(v.pile) && v.rows.length === 5, v.strip);
  await page.click('#editpile'); await page.click('[data-delpile]'); v = await see(); check('deleting a pile in a sorted list tells the truth about where its books go', /stay saved, and Handed sorts them\./.test(v.sheet), v.sheet); await page.click('[data-yes]'); v = await see(); s = await shape();
  check('and they are sorted again', /Handed sorted its books/.test(v.toast) && s.all.length === 25 && s.piles.some(p => p.ours && p.name === 'Fiction, the quiet kind'), v.toast);
  await put(base()); await page.click('#newpile'); await page.fill('[data-pilename]', 'big IDEAS'); check('a new pile can\'t take a standing name of ours', await page.isDisabled('[data-keeppile]')); await page.click('.sheetx');

  /* ---------- 4. Up next, a view ---------- */
  await put(base({ piles: [{ id: 'b', name: 'Beach' }], pileOf: { 'project-hail-mary': 'b' } })); s = await shape(); v = await see();
  const best = await page.evaluate(() => [...S.saved].sort((a, z) => pileScore(z) - pileScore(a)).slice(0, 5));
  check('Up next is our five best of everything saved, whatever pile they are in', v.pile === 'next' && v.rows.length === 5 && v.rows.join() === best.join() && v.rows.includes('project-hail-mary'), [v.rows, best]);
  check('…each still in its own pile, which the row names', s.up.every(id => s.piles.some(p => p.ids.includes(id))) && /Beach/.test(await page.textContent('.nsrows .rowb[data-id="project-hail-mary"] .sub')) && v.h1 === '20 books saved');
  check('…and it says what it is', /Where we'd start, out of all 20\./.test(v.line), v.line);
  check('the saved list starts with it, so the top of the list means the same everywhere', s.all.slice(0, 5).join() === s.up.join());
  await open(big); await act('range', 'move'); await page.click('[data-to="next"]'); v = await see(); q = await st();
  check('moved to Up next: at the front, and still in its pile', /At the front of Up next, and still in Big ideas\./.test(v.toast) && v.rows.includes('range') && await page.evaluate(() => pileIds('next')[0] === 'range' && pileIds('next').length === 5), v.toast);
  await open('next'); v = await see(); check('it wears the pin there', v.rows[0] === 'range' && v.pins.join() === 'range' && /Let Handed order it/.test(v.line));
  await drag('project-hail-mary', v.rows[1]).catch(() => {}); r0 = (await see()).rows; await drag(r0[4], r0[1]); v = await see(); q = await st(); check('a drag in Up next moves it in Up next only', v.rows[1] === r0[4] && v.pins.includes(r0[4]) && await page.evaluate(id => pinOf(id, homeOf(id)) === undefined, r0[4]), [r0, v.rows]);
  await act('range', 'move'); await page.click(`[data-to="b"]`); v = await see(); check('moved to another pile, it keeps its place in Up next', v.rows[0] === 'range' && (await st()).pileOf.range === 'b' && v.pins.includes('range'), v.rows);
  await reload(); check('all of it survives a reload', (await see()).rows.join() === v.rows.join() && (await see()).pins.join() === v.pins.join());
  await page.click('#unpinall'); v = await see(); q = await st(); check('"Let Handed order it" clears Up next alone', !v.pins.length && !Object.keys(q.up).length && q.pileOf.range === 'b' && v.rows.join() === (await page.evaluate(() => [...S.saved].sort((a, z) => pileScore(z) - pileScore(a)).slice(0, 5))).join(), v.rows);
  await put(base({ pins: Object.fromEntries(Q.map((id, i) => [id, i])) })); v = await see(); check('a whole order dragged before today: its first five are Up next, the rest are sorted', v.rows.join() === Q.slice(0, 5).join() && v.pins.length === 5 && ours(await shape()).length >= 3, v.rows);
  await page.evaluate(id => { removeBook(id); repaintHere(); }, Q[0]); check('one leaves and the next in that order steps up', (await see()).rows.join() === Q.slice(1, 6).join());

  /* ---------- 5. Reading now: in ---------- */
  await put(base({ pileAt: quiet })); await act('stoner', 'now'); const sv = await see(); v = await reading(); q = await st(); const day = await page.evaluate(() => 'Since ' + new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
  check('"I\'m reading this" from Saved: off the saved list, on its own tab, with its date', q.reading.stoner && !q.saved.includes('stoner') && v.now.length === 1 && v.now[0].includes('Stoner') && v.now[0].includes(day) && /A note while it's fresh/.test(v.now[0]) && v.h1 === 'One book underway' && sv.h1 === '19 books saved' && !sv.now.length && /It's in your Reading tab\./.test(sv.toast), v.now);
  check('Saved is the count, the strip and the piles, and nothing else', await page.evaluate(() => { const y = q => document.querySelector(q).getBoundingClientRect().top; return !document.querySelector('.nowread, .nowrow') && !/reading now|underway/i.test(document.querySelector('.view.main .scroll').innerText) && y('.savedhead') < y('.piles'); }));
  await put(base({ pileAt: quiet })); await act('stoner', 'now');
  await page.click('.toast .undob'); check('undo', (await st()).saved.includes('stoner') && !(await reading()).now.length);
  await act('stoner', 'now'); await page.click('.nsrows .rowb[data-id="wolf-hall"] .t'); v = await see(); check('a book\'s sheet offers it', /I'm reading this/.test(v.sheet)); await page.click('#nowb'); v = await reading(); check('two at once, newest first', v.now.length === 2 && v.now[0].includes('Wolf Hall'), v.now);
  await reload(); check('and both are there after a reload', (await reading()).now.length === 2);
  await nowact('stoner', 'open'); v = await see(); check('the sheet shows the reading state', /Reading now · since /i.test(v.sheet) && /Finished it/.test(v.sheet) && /Set it down/.test(v.sheet) && /Back to the pile/.test(v.sheet) && /A note while it's fresh/i.test(v.sheet) && await page.$$eval('.sheet .slimbar [aria-pressed="true"]', x => x.map(e => e.id).join()) === 'nowb', v.sheet.slice(0, 400)); await page.click('.sheetx');
  await put({ tiers: { loved: LOVED, fine: ['dune'], nope: [] }, tab: 'discover' }); await page.evaluate(() => openSheet(BY.dune)); await page.click('#nowb'); check('a ranked book asks before it goes back to Reading', /takes it out of your ranking until you finish/.test(await page.innerText('.leaving')) && (await st()).tiers.fine.includes('dune') && !(await st()).reading.dune); await page.click('[data-stay]'); check('…and can stay', !await page.isVisible('.leaving') && (await st()).tiers.fine.includes('dune')); await page.evaluate(() => { markDnf('circe'); openSheet(BY.circe); }); check('one set down does: people go back', !!await page.$('#nowb')); await page.click('#nowb'); q = await st(); check('…and it stops being a set-down book', !q.dnf.length && q.reading.circe);
  // the deck
  await put({ tiers: { loved: LOVED, fine: [], nope: [] }, tab: 'discover' }); const face = await page.evaluate(() => S.deck[S.deckPos]); await page.evaluate(id => openSheet(BY[id]), face); await page.click('#nowb'); v = await see();
  const dk = await page.evaluate(id => ({ held: !S.deck.slice(S.deckPos).includes(id), pool: !poolForMode().some(b => b.id === id), n: handState().n, facing: document.querySelector('.deck .card:last-child')?.dataset.bid, toast: document.querySelector('.toast')?.innerText }), face);
  check('started off the facing card: the hand moves on, and that book is held from the deck', dk.held && dk.pool && dk.n === 1 && dk.facing && dk.facing !== face && /in your Reading tab/.test(dk.toast), dk);
  check('…in every deck', await page.evaluate(id => { const out = []; for(const [m, g] of [['foryou'], ['surprise'], ['genre', 'literary'], ['genre', 'sci-fi']]){ S.mode = m; S.genre = g || null; buildDeck(); out.push(S.deck.includes(id)); } S.mode = 'foryou'; return !out.includes(true) && !moodRead(BY[id].title + ' ' + BY[id].tags.join(' ')).picks.some(p => p.b.id === id); }, face));

  /* ---------- 6. Reading now: notes ---------- */
  const MID = 'The sentences are gorgeous and I keep slowing down.';
  await put(base({ reading: { 'never-let-me-go': { d: Date.now() } } })); await nowact('never-let-me-go', 'note'); v = await see(); check('the note opens the same field and the same microphone', await page.$('.notesheet [data-notetext]') && /Halfway thoughts count/.test(v.sheet) && !!await page.$('[data-mic]') === await page.evaluate(() => !!speechCtor()), v.sheet);
  const pr0 = await page.evaluate(() => S.tagW.literary); await page.fill('[data-notetext]', MID); await page.click('[data-keepnote]'); v = await reading(); q = await st();
  check('kept halfway: it stays with the book, shows on the row and already counts', q.notes['never-let-me-go'].text === MID && !q.noteAsked['never-let-me-go'] && /The sentences are gorgeous/.test(v.now[0]) && !/A note while/.test(v.now[0]) && await page.evaluate(() => S.tagW.literary) > pr0, v.now);
  await reload(); await nowact('never-let-me-go', 'note'); check('and opens again to add to', await page.inputValue('[data-notetext]') === MID); await page.click('.sheetx');

  /* ---------- 7. Reading now: out ---------- */
  await nowact('never-let-me-go', 'done'); v = await see(); check('"Finished it" asks how it was', /How was it\?/.test(v.sheet)); await page.click('[data-t="loved"]'); await sleep(80);
  check('then the real placement: head-to-heads', await page.evaluate(() => S.view === 'place' && S.pending.id === 'never-let-me-go') && !(await st()).reading['never-let-me-go']);
  for(let i = 0; i < 4 && await page.evaluate(() => S.view === 'place'); i++){ await page.click('.card2[data-pick="A"]'); await sleep(700); }
  const nv = await page.evaluate(() => ({ view: S.view, text: document.querySelector('.view').innerText, field: document.querySelector('[data-notetext]')?.value, on: S.tiers.loved[0] })); copy.add(nv.text);
  check('then the note, with what they said halfway waiting in it', nv.view === 'note' && nv.field === MID && nv.on === 'never-let-me-go' && /Anything to add, now it.s finished\?/.test(nv.text) && /Leave it as it was/.test(nv.text), nv);
  await page.click('#skipnote'); q = await st(); check('left alone, the halfway note survives placement', q.notes['never-let-me-go'].text === MID && q.noteAsked['never-let-me-go'] && q.tiers.loved[0] === 'never-let-me-go' && q.compLog.length > 0 && !q.saved.includes('never-let-me-go'));
  await put({ tiers: { loved: [], fine: [], nope: [] }, reading: { stoner: { d: 0 } }, notes: { stoner: { text: MID, d: 1, mid: 1 } }, saved: [] }); await nowact('stoner', 'done'); await page.click('[data-t="fine"]'); await sleep(60); await page.fill('[data-notetext]', MID + ' It lost me at the end.'); await page.click('#keepnote'); q = await st();
  check('added to, it becomes the book\'s note', q.notes.stoner.text.endsWith('lost me at the end.') && !q.notes.stoner.mid && q.tiers.fine.join() === 'stoner', q.notes);
  await put(base({ reading: { 'never-let-me-go': { d: Date.now() } }, notes: { 'never-let-me-go': { text: MID, d: 1, mid: 1 } } })); await nowact('never-let-me-go', 'down'); v = await see(); q = await st();
  check('"Set it down" is the couldn\'t-finish we already have', q.dnf.join() === 'never-let-me-go' && !q.reading['never-let-me-go'] && /We won't deal it again/.test(v.toast) && q.notes['never-let-me-go'].text === MID); await page.click('.toast .undob'); q = await st(); check('with undo', !q.dnf.length && !!q.reading['never-let-me-go']);
  await nowact('never-let-me-go', 'done'); await page.click('[data-t="dnf"]'); check('and it is there under "Finished it" too', (await st()).dnf.join() === 'never-let-me-go');
  await put(base({ piles: [{ id: 'b', name: 'Beach' }], pileOf: { circe: 'b' }, savedMeta: { circe: { d: 5, m: 'For you' } } })); await page.evaluate(() => { readNow(BY.circe); openSheet(BY.circe); }); await page.click('#backb'); v = await see(); q = await st();
  check('"Back to the pile": the pile it came off, no verdict', q.pileOf.circe === 'b' && q.saved.includes('circe') && !q.reading.circe && !q.dnf.length && !q.tiers.loved.includes('circe') && /Back in Beach\./.test(v.toast) && await page.evaluate(() => S.savedMeta.circe.m === 'For you'), v.toast);
  await page.evaluate(() => { startReading('circe'); S.piles = []; rebuildProfile(); backToPile('circe'); }); q = await st(); check('…or ours, if that one is gone', q.saved.includes('circe') && !q.pileOf.circe);
  await put(base({ savedMeta: { circe: { d: 5, m: 'For you' } } })); await page.evaluate(() => { startReading('circe'); beginPlace('circe', 'loved', 'main'); }); check('a card we dealt is still a card we dealt after the reading', await page.evaluate(() => S.handed.circe === 1));
  await put(base({ reading: { circe: { d: 1 } } })); await page.evaluate(() => removeBook('circe')); check('removing a book removes it from here too', !Object.keys((await st()).reading).length);

  /* ---------- 8. what it weighs ---------- */
  const w = await page.evaluate(() => { const of = s => { S = Object.assign(freshState(), s); rebuildProfile(); return { t: S.tagW.surreal || 0, a: AUTHOR.lean.get('haruki murakami')?.w || 0, ax: [...S.ax] }; }, id = 'kafka-on-the-shore', T = k => ({ tiers: { loved: [], fine: [], nope: [], [k]: [id] } });
    return { none: of({}), saved: of({ saved: [id] }), now: of({ reading: { [id]: { d: 1 } } }), fine: of(T('fine')), loved: of(T('loved')), dnf: of({ dnf: [id] }), shelf: (() => { const a = of({ tiers: { loved: ['stoner', 'circe'], fine: [], nope: [] } }), b = of({ tiers: { loved: ['stoner', 'circe'], fine: [], nope: [] }, reading: { [id]: { d: 1 } } }); return b.t - a.t; })() }; });
  check('0.45 in the profile, between saved and fine', w.now.t === .45 && Math.abs(w.shelf - .45) < 1e-9 && w.saved.t > 0 && w.saved.t < .45 && w.fine.t > .45 && w.none.t === 0 && w.now.ax[1] > .5, w);
  check('its author gets the whisper a fine book gives', w.now.a === .25 && w.now.a === w.fine.a && w.loved.a === 1 && w.saved.a === 0);
  await put({ reading: { 'kafka-on-the-shore': { d: 1 } }, saved: [] }); await page.evaluate(() => { beginPlace('kafka-on-the-shore', 'loved', 'main'); }); check('finished, the read weight takes its place', await page.evaluate(() => S.tagW.surreal === 1.7)); await put({ reading: { 'kafka-on-the-shore': { d: 1 } } }); await page.evaluate(() => markDnf('kafka-on-the-shore')); check('set down, the hard negative does', await page.evaluate(() => S.tagW.surreal === -1.2));

  /* ---------- 9. arrival ---------- */
  const greet = async reading => { await put({ tiers: { loved: LOVED, fine: [], nope: [] }, reading, lastVisit: '2026-01-01' }); await page.evaluate(() => { arriveIfNewDay(); render(); }); const t = await page.evaluate(() => { const e = document.querySelector('.arriveline'), c = e.cloneNode(true); c.querySelector('small').remove(); return c.textContent; }); copy.add(t); return t; };
  check('a new day, nothing open: the line as it was', await greet({}) === "Today's hand is ready."); check('a new day with a book open', await greet({ stoner: { d: 5 }, circe: { d: 9 } }) === "Still in Circe? Today's hand is ready.");
  for(const [pw, ph] of [[320, 568], [390, 660]]){ await page.setViewportSize({ width: pw, height: ph }); await greet({ 'the-curious-incident-of-the-dog-in-the-night-tim': { d: 9 } }); check(`${pw}: a long title still leaves room`, await page.evaluate(() => { const a = document.querySelector('.arriveline').getBoundingClientRect(), h = document.querySelector('.handmark').getBoundingClientRect(), c = document.querySelector('.deck .card:last-child').getBoundingClientRect(); return a.right <= h.left + 1 && h.right <= innerWidth && a.bottom <= c.top + 2; })); }
  await page.setViewportSize({ width: 390, height: 1000 });

  /* ---------- 10. Goodreads, older saves, backups ---------- */
  const CSV = 'Book Id,Title,Author,ISBN13,My Rating,Average Rating,Exclusive Shelf\n1,Emma,Jane Austen,,0,4,to-read\n2,Dracula,Bram Stoker,,0,4,currently-reading\n3,Circe,Madeline Miller,,0,4,currently-reading\n4,Dune,Frank Herbert,,5,4,read\n';
  await put({ tiers: { loved: [], fine: [], nope: [] }, saved: ['circe'] }); await page.evaluate(c => goodreadsFlow(c, x => window.R = x), CSV); v = await see(); check('the sorting sheet says so on those rows', await page.$$eval('.sheet .seg [data-d="want"]', x => x.map(e => e.textContent).join()) === 'Want to,Want to,Want to,Want to' && await page.$$eval('.sheet .seg [data-d="now"]', x => x.map(e => e.textContent + e.getAttribute('aria-pressed')).sort().join()) === 'Readingfalse,Readingfalse,Readingtrue,Readingtrue'); await page.click('#applyb'); await page.evaluate(() => render()); v = await reading(); q = await st();
  check('Goodreads currently-reading lands in Reading, one already saved included', Object.keys(q.reading).map(k => k.split('-')[0]).sort().join() === 'circe,dracula' && q.saved.length === 1 && q.tiers.loved.join() === 'dune' && v.now.length === 2, q.reading);
  check('we never claim to know when they started', v.now.every(t => /Already underway/.test(t) && !/Since/.test(t)), v.now); const rr = await page.evaluate(() => window.R); check('the count tells them apart', rr.now === 2 && rr.want === 1 && rr.read === 1, rr);
  await page.evaluate(c => goodreadsFlow(c, () => {}), CSV); check('the same file again has nothing new', /Nothing new/.test((await see()).toast));
  const raw = async s => { await page.evaluate(s => { SAVE_HALT = true; localStorage.setItem('folio-v1', JSON.stringify(s)); }, s); await page.reload(); await ready(); await sleep(60); return st(); }, TODAY = await page.evaluate(() => todayKey());
  const v19 = { view: 'main', tab: 'saved', nsOrdered: true, tiers: { loved: LOVED, fine: [], nope: [] }, saved: ['circe', 'stoner', 'piranesi'], savedMeta: { circe: { d: 1, m: 'your Goodreads list', now: 1 }, stoner: { d: 1, m: 'For you' } }, piles: [{ id: 'b', name: 'Beach' }], pileOf: { stoner: 'b' }, pins: { piranesi: 0 }, pileAt: 'next', lastVisit: TODAY, askSeen: ['offhours', 'tool', 'when'] };
  q = await raw(v19); check('last version\'s save: the half-read import moves up, piles and pins stay', q.reading.circe && !q.saved.includes('circe') && q.pileOf.stoner === 'b' && q.pins.piranesi === 0 && (await reading()).now.length === 1, q);
  q = await raw({ ...v19, reading: { stoner: null, [LOVED[0]]: { d: 1 }, piranesi: { d: 'x', p: 3 }, nobody: { d: 1 } }, up: [], themes: 'x' }); check('a damaged one opens with what makes sense', Object.keys(q.reading).sort().join() === 'circe,piranesi' && q.reading.piranesi.d === 0 && !q.saved.includes('piranesi') && !q.tiers.fine.length, q.reading);
  const B = await page.evaluate(({ v19, Q }) => { const pack = (v, o) => { const b = btoa(JSON.stringify({ v, state: o })); return `HANDED-BACKUP/${v}\n${fnv(b)}\n${b}\n`; };
    S = Object.assign(freshState(), { tiers: { loved: ['dune'], fine: [], nope: [] }, saved: Q, reading: { 'never-let-me-go': { d: 1234567, p: 'our:quiet' } }, notes: { 'never-let-me-go': { text: 'hm', d: 1, mid: 1 } }, pileOf: { circe: 'our:ideas', stoner: 'gone' }, up: { circe: 0 }, pins: {} }); rebuildProfile();
    const out = readBackup(packBackup()), { reading, up, themes, ...old } = v19, two = readBackup(pack(2, old)), one = readBackup(pack(1, { tiers: old.tiers, saved: ['stoner'], nsOrdered: true })); return { out: { r: out.reading, up: out.up, p: out.pileOf, n: out.notes }, two: { r: two.reading, s: two.saved, p: two.pileOf }, one: { r: one.reading, s: one.saved, up: one.up } }; }, { v19, Q });
  check('backup: reading, its note, Up next and a hand-placed book in our pile all come back', B.out.r['never-let-me-go'].d === 1234567 && B.out.r['never-let-me-go'].p === 'our:quiet' && B.out.n['never-let-me-go'].mid === 1 && B.out.up.circe === 0 && B.out.p.circe === 'our:ideas' && !B.out.p.stoner, B.out);
  check('backup: version 2 and version 1 files restore clean', B.two.r.circe && B.two.s.join() === 'stoner,piranesi' && B.two.p.stoner === 'b' && !Object.keys(B.one.r).length && B.one.s.join() === 'stoner' && !Object.keys(B.one.up).length, [B.two, B.one]);
  await put(base({ reading: { 'never-let-me-go': { d: 86400000 * 20000 } } })); const file = await page.evaluate(() => packBackup()); await put({ reading: { dune: { d: 1 } } }); await page.click('#settingsb'); await page.click('[data-door="data"]'); await page.setInputFiles('[data-restore]', { name: 'x.handed', mimeType: 'application/octet-stream', buffer: Buffer.from(file) }); await sleep(120);
  check('restoring over a book in progress asks first', !!await page.$('[data-ryes], [data-rgo], [data-bkmsg] .btn') && (await st()).reading.dune); await page.click('[data-ryes], [data-rgo], [data-bkmsg] .btn'); await page.waitForFunction(() => { try { return SHELVED_ALL && S.saved.length === 20; } catch(e){ return false; } }); q = await st(); check('and restores for real', Object.keys(q.reading).join() === 'never-let-me-go');

  /* ---------- 11. it fits, and reads right ---------- */
  for(const [pw, ph] of [[320, 568], [360, 640], [375, 667], [390, 660], [430, 860]]) for(const th of ['dark', 'light']){ await page.setViewportSize({ width: pw, height: ph }); await page.evaluate(t => setTheme(t), th);
    const fit = () => page.evaluate(() => { const box = document.querySelector('#app').getBoundingClientRect(); const wide = [...document.querySelectorAll('.nowread *, .pileline *, .rowb .ri *, .sheet *')].filter(e => !e.parentElement.closest('.nw')).filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > box.right + 1 || r.left < box.left - 1); }).length;
      const rows = [...document.querySelectorAll('.nsrows .rowb')].every(r => !r.querySelector('.rowslide button, .chip') && r.querySelector('.ri').getBoundingClientRect().right <= r.querySelector('.nshandle').getBoundingClientRect().left + 1);
      const taps = [...document.querySelectorAll('.standing button')].every(e => { const a = getComputedStyle(e, '::after'); return e.offsetHeight - parseFloat(a.top) - parseFloat(a.bottom) >= 43.5 && e.scrollWidth <= e.clientWidth + 1 - Math.min(0, parseFloat(a.right)); });
      const acts = [...document.querySelectorAll('.nowacts')].every(r => r.offsetHeight < 34); return { wide, rows, taps, acts, doc: document.documentElement.scrollWidth <= innerWidth }; });
    await put(base({ reading: { 'never-let-me-go': { d: Date.now() }, 'the-curious-incident-of-the-dog-in-the-night-tim': { d: 0 } }, notes: { 'never-let-me-go': { text: MID, d: 1, mid: 1 } }, owned: { stoner: 1 } })); const a = await fit(); await open(quiet); const b = await fit(); await page.click('#editpile'); const c = await fit(); await page.click('.sheetx'); await nowact('never-let-me-go', 'open'); const d = await fit(); await page.click('.sheetx');
    check(`${pw} ${th}: nothing spills, and saved rows are bare and clear of the handle`, [a, b, c, d].every(x => !x.wide && x.rows && x.taps && x.acts && x.doc), [a, b, c, d]); }
  await page.setViewportSize({ width: 390, height: 660 }); await put(base({ reading: { 'never-let-me-go': { d: 1 }, dune: { d: 1 } } })); await page.evaluate(() => { document.querySelector('.savedscroll').scrollTop = 900; }); await sleep(60); const y = () => page.evaluate(() => Math.round(document.querySelector('.pilebar').getBoundingClientRect().top - document.querySelector('.savedscroll').getBoundingClientRect().top));
  const y0 = await y(); await open(quiet); await sleep(60); check('the strip stays in reach, and under the thumb when the pile changes', y0 === 0 && await y() === 0 && await page.evaluate(() => { const a = document.querySelector('.nsrows .rowb').getBoundingClientRect().top, b = document.querySelector('.pilebar').getBoundingClientRect().bottom; return a >= b - 1; }), [y0, await y()]);
  await put(base({ tab: 'reading', reading: { 'never-let-me-go': { d: 1 }, 'the-wager': { d: 0 } } })); check('a lettered cover keeps its title and author apart', await page.$$eval('.nowrow .covt', c => c.length === 2 && c.every(x => x.querySelector('i').getBoundingClientRect().top >= x.querySelector('b').getBoundingClientRect().bottom - 1 && x.querySelector('i').offsetHeight >= 7)));
  await put(); check('nothing anywhere: the old welcome, no empty section', !await page.$('.nowread') && /It lands here/.test(await page.textContent('#rows')) && await page.$$eval('.tabbar [role=tab]', x => x.map(e => e.textContent).join()) === 'Discover,Saved,Reading,Library');
  const sw = +fs.readFileSync(path.join(REPO, 'sw.js'), 'utf8').match(/handed-shell-v(\d+)/)[1]; check('the version on the page moves with the shell cache', await page.evaluate(() => VERSION) === sw && sw >= 20, sw);
  const src = fs.readFileSync(path.join(REPO, 'app.js'), 'utf8'), from = src.indexOf('/* ---------- piles:'), part = src.slice(from, src.indexOf('function goodreadsFlow'));
  const bad = [...copy, ...part.split('\n').filter(l => /[`"]/.test(l)).map(l => l.replace(/undefined/g, ''))].flatMap(t => t.split('\n')).filter(l => BAD.test(l));
  check('copy: no em-dashes, no time of day, nothing unfilled', from > 0 && part.includes('const THEMES') && part.includes('nowHtml') && copy.size > 80 && !bad.length, bad.join(' | '));
  check('no console errors', !errors.length, errors.join(' | '));
  console.log(checks.join('\n')); const bads = checks.filter(c => c.startsWith('FAIL')).length;
  console.log(bads ? `NOW-SMOKE FAIL (${bads})` : `NOW-SMOKE PASS (${checks.length})`);
  await browser.close(); srv.close(); process.exit(bads ? 1 : 0);
})().catch(e => { console.log(CHECKS.join('\n')); console.error('FATAL', e); process.exit(1); });
