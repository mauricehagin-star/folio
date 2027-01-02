/* keep-smoke: the copies kept on the phone (the ring, the guard, the way back), the one line about a
   copy off it, pooled readers' notes, and where the crowd's stars are allowed. */
const { serve, mockOL } = require('./shelf-lib.js');
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const PORT = 4432, U = `http://localhost:${PORT}/`;
const checks = [], errors = [];
const check = (n, ok, x = '') => checks.push(`${ok ? 'PASS' : 'FAIL'} ${n}${x !== '' && !ok ? `  [${typeof x === 'string' ? x : JSON.stringify(x)}]` : ''}`);
(async () => {
  const srv = await serve(PORT), br = await chromium.launch(); let ctx, p, pool = null, poolAsks = 0;
  const W = ms => p.waitForTimeout(ms), st = (f, a) => p.evaluate(f, a), up = () => p.waitForFunction(() => { try { return SHELVED_ALL && !!document.querySelector('.view'); } catch(e){ return false; } });
  const open = async () => { await ctx?.close(); ctx = await br.newContext({ viewport: { width: 390, height: 760 }, acceptDownloads: true }); p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); await mockOL(p, { docs: [] });
    await p.route('**/pooled-notes.json', r => { poolAsks++; pool === null ? r.continue() : pool === 'down' ? r.abort() : r.fulfill({ contentType: 'application/json', body: typeof pool === 'string' ? pool : JSON.stringify(pool) }); }); await p.goto(U); await up(); };
  const put = (x = {}) => st(x => { const c = CATALOG.filter(b => !CURATED.has(b.id)).slice(100, 120).map(b => b.id); document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove()); S = Object.assign(freshState(), { view: 'main', tab: 'discover', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), lossChecked: 26, noteTaught: true, hintOver: true, tiers: { loved: c.slice(0, 6), fine: c.slice(6, 10), nope: [] }, saved: ['piranesi', 'circe'], notes: { [c[0]]: { text: 'Kept me up. I loved it.', d: 5 } } }, x); rebuildProfile(); buildDeck(); render(); saveNow(); }, x);
  const copies = () => st(async () => { await copyLine; return (await listCopies()).map(c => ({ id: c.id, kind: c.kind, day: c.day, n: c.n, why: c.why })); }), wipe = () => st(async () => { await copyLine; await copyStore('readwrite', s => s.clear()); localStorage.removeItem('handed-copies-v1'); });
  const settle = async () => { await p.waitForFunction(() => { try { return SHELVED_ALL && RAW_AT_OPEN === null; } catch(e){ return false; } }); await st(() => copyLine); };
  /* The app's own clock, moved on by whole days and opened again. */
  const later = async days => { await ctx.clock.setFixedTime(new Date(Date.now() + days * 864e5)).catch(() => {}); };

  /* ---------- the first visit of a day ---------- */
  await open(); await settle(); check('an empty shop makes no copy', !(await copies()).length);
  await put(); await wipe(); await p.reload(); await up(); await settle(); let c = await copies();
  check('the first visit of a day makes one', c.length === 1 && c[0].kind === 'day' && c[0].n === 12, c);
  await p.reload(); await up(); await settle(); check('the second visit that day does not', (await copies()).length === 1);
  check('it opens like any .handed file, with everything in it', await st(async () => { const s = readBackup((await listCopies())[0].text); return s.tiers.loved.join() === S.tiers.loved.join() && s.saved.join() === S.saved.join() && Object.values(s.notes)[0].text === 'Kept me up. I loved it.'; }));
  for(let i = 1; i <= 9; i++){ await later(i); await p.reload(); await up(); await settle(); } c = await copies();
  check('seven days are kept, the newest seven', c.length === 7 && new Set(c.map(x => x.day)).size === 7 && c[0].day === await st(() => todayKey()), c);
  // what this visit's own logic did is not in the day's copy
  await wipe(); await st(() => { const r = JSON.parse(localStorage.getItem('folio-v1')); r.saved.push('no-such-book-anywhere'); localStorage.setItem('folio-v1', JSON.stringify(r)); SAVE_HALT = true; }); await p.reload(); await up(); await settle();
  check("the day's copy is the shelf as it was before this visit touched it", await st(async () => !S.saved.includes('no-such-book-anywhere') && readBackup((await listCopies())[0].text).saved.includes('no-such-book-anywhere')));

  /* ---------- before an import ---------- */
  await put(); await wipe(); await st(() => copyToday()); const imp = (ids, from = 'your list') => st(([ids, from]) => { const t = triageSheet({ kicker: 'x', title: 'x', from }); ids.forEach(id => t.add({ id, dest: 'read' })); t.ready(); document.querySelector('#applyb').click(); }, [ids, from]);
  const was = await st(() => JSON.stringify([S.tiers, S.saved])); await imp(['the-martian', 'dune'], 'your shelf photo'); c = await copies();
  check('an import leaves a copy of what was there before it', c.length === 2 && c.some(x => x.kind === 'before' && x.n === 12 && x.why === 'your shelf photo') && await st(async was => { const b = (await listCopies()).find(x => x.kind === 'before'), s = readBackup(b.text); return JSON.stringify([s.tiers, s.saved]) === was; }, was), c);
  check("…and the day's copy is made over with the new books in it", c.find(x => x.kind === 'day').n === 14);
  await p.click('.toast .undob'); c = await copies(); check('undone: the day goes back too, and nothing is taken for a loss', c.find(x => x.kind === 'day').n === 12 && !await st(() => copyFlags().halt), c);
  for(const id of ['the-martian', 'dune', 'educated', 'stoner', '1984']) await imp([id]); c = await copies(); check('three of those are kept, the newest three', c.filter(x => x.kind === 'before').map(x => x.n).join() === '16,15,14', c);
  await st(() => { const t = triageSheet({ kicker: 'x', title: 'x', from: 'your list' }); t.add({ id: 'hamnet', dest: 'skip' }); t.ready(); document.querySelector('.sheetx').click(); }); check('an import that came to nothing leaves no copy', (await copies()).length === c.length);
  check('a store that fails leaves the old copies whole', await st(async () => { const n = (await listCopies()).length, b4 = JSON.stringify(await listCopies()); await copyStore('readwrite', s => { s.clear(); s.put({ nothing: 1 }); }).catch(() => {}); return n > 0 && JSON.stringify(await listCopies()) === b4; }));

  /* ---------- lost books put back ---------- */
  await put(); await wipe(); await st(() => copyToday()); await st(async () => { S.lost = { dueled: ['dune'], saved: ['hamnet'], maybe: [] }; putBack(['dune', 'hamnet']); }); check('putting lost books back makes the copy over', (await copies())[0].n === 14, await copies());

  /* ---------- the guard ---------- */
  await put(); await wipe(); await st(() => copyToday()); await st(() => { S.tiers.loved = S.tiers.loved.slice(0, 3); saveNow(); }); await st(() => copyToday()); c = await copies();
  check('a fifth of the ranked books gone: no new copy, the old one stands', c.length === 1 && c[0].n === 12 && await st(() => copyFlags().halt?.gone === 3), c);
  await imp(['the-martian']); check('and nothing is copied at all until someone says', (await copies()).length === 1);
  await later(12); await p.reload(); await up(); await settle(); check('nor on the next day', (await copies()).length === 1 && await st(() => !!copyFlags().halt));
  await st(() => SET_PAGES.data()); await p.waitForSelector('[data-copyhalt]'); check('Your data says so, in plain words', /3 ranked books are gone since the last copy/.test(await p.innerText('[data-copyhalt]')));
  await p.click('[data-copyok]'); await W(300); c = await copies(); check('"It was me": copying starts again', c.length === 2 && !await st(() => copyFlags().halt), c);
  await put(); await wipe(); await st(() => copyToday()); await st(() => { S.tiers.fine = S.tiers.fine.slice(0, 2); saveNow(); }); await st(() => copyToday()); check('a fifth exactly is not more than a fifth', (await copies())[0].n === 10 && !await st(() => copyFlags().halt));
  await put(); await wipe(); await st(() => copyToday()); await st(() => { S.tiers = { loved: [], fine: [], nope: [...S.tiers.loved, ...S.tiers.fine] }; saveNow(); }); await st(() => copyToday()); check('books that only moved are not gone', !await st(() => copyFlags().halt));
  await put(); await wipe(); await st(() => copyToday()); const shielded = await st(async () => { const ok = shelfSafe('a test', () => { S.tiers.loved = []; }); S.saved.push('hamnet'); saveNow(); await copyToday(); return [ok, S.tiers.loved.length, COPY_TRIPPED, (await listCopies())[0].n]; }); check('a clean-up refused by the shelf guard stops copying for that visit', shielded.join() === 'false,6,true,12', shielded);
  await later(14); await p.reload(); await up(); await settle(); check('and a whole shelf the next day is copied again', (await copies()).length === 2, await copies());
  // an import that turned out to be a catalog book
  await st(() => { const b = CATALOG.find(b => !CURATED.has(b.id) && !rankAll().includes(b.id)); S.extra.gr77 = { id: 'gr77', title: b.title, author: b.author, tags: [], axes: [.5,.5,.5,.5] }; BY.gr77 = S.extra.gr77; S.tiers = { loved: ['gr77'], fine: [], nope: [] }; window.__cat = b.id; saveNow(); }); await wipe(); await st(() => copyToday()); await st(() => { S.tiers.loved = [__cat]; delete S.extra.gr77; delete BY.gr77; saveNow(); }); await st(() => copyToday()); check('a book that changed its number is the same book', !await st(() => copyFlags().halt));

  /* ---------- the way back ---------- */
  await put(); await wipe(); await st(() => copyToday()); const full = await st(() => JSON.stringify([S.tiers, S.saved, S.notes])); await st(() => { S.tiers.loved = S.tiers.loved.slice(0, 2); S.saved = []; saveNow(); SET_PAGES.data(); }); await p.waitForSelector('[data-copies] .setrow');
  const say = await p.innerText('[data-copies]'); check('listed by day, with a count, in house words', /A copy from today/.test(say) && /12 books/.test(say) && /same place as your shelf/.test(say) && /save a backup file somewhere else/.test(say) && !/\u2014|IndexedDB|storage|snapshot store|tonight|evening/i.test(say), say);
  await p.click('[data-copy="0"]'); check('it says what goes and what comes before it does anything', /This copy has 10 read, 2 saved/.test(await p.innerText('.copyask:not(:empty)')) && /here now: 6 read/.test(await p.innerText('.copyask:not(:empty)'))); await p.click('[data-rno]'); check('and can be left', await st(() => S.tiers.loved.length === 2));
  await p.click('[data-copy="0"]'); await Promise.all([p.waitForNavigation(), p.click('[data-rgo]')]); await up(); await settle(); check('restored, every rank, save and note', await st(() => JSON.stringify([S.tiers, S.saved, S.notes])) === full); check('the restored shelf is the one copied from here on', !await st(() => copyFlags().halt || copyFlags().trust) && (await copies()).find(x => x.kind === 'day').n === 12, await copies());
  await put({ tiers: { loved: ['circe'], fine: [], nope: [] } }); await wipe(); await st(() => copyToday()); await st(() => { S.tiers.loved.push('dune'); saveNow(); SET_PAGES.data(); }); await p.waitForSelector('[data-copy]'); await p.click('[data-copy="0"]'); await Promise.all([p.waitForNavigation(), p.click('[data-rgo]')]); await up(); await settle(); c = await copies(); check('a restore can itself be taken back', c.some(x => x.kind === 'before' && x.why === 'you restored a copy' && x.n === 3), c);
  await st(async () => { await copyStore('readwrite', s => s.put({ id: 'day:2020-01-01', kind: 'day', day: '2020-01-01', at: 9e15, n: 9, text: 'HANDED-BACKUP/4\nffffffff\nnope' })); SET_PAGES.data(); }); await p.waitForSelector('[data-copy]'); const live = await st(() => JSON.stringify([S.tiers, S.saved, S.notes])); await p.click('[data-copy="0"]'); check('a damaged copy is refused and the shelf left alone', /damaged/.test(await p.innerText('.copyask:not(:empty)')) && await st(() => JSON.stringify([S.tiers, S.saved, S.notes])) === live, await p.innerText('[data-copies]'));
  check('names', (await st(() => { const d = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); }; return [0, 1, 3].map(n => copyName({ kind: 'day', day: d(n) })).concat(copyName({ kind: 'day', day: '2026-03-02' }), copyName({ kind: 'before', day: d(1), why: 'your Goodreads list' })).join('|'); })).replace(/from \w+day\|A copy from March/, 'from Xday|A copy from March') === 'A copy from today|A copy from yesterday|A copy from Xday|A copy from March 2|Before your Goodreads list, yesterday');

  /* ---------- a copy off the phone ---------- */
  const line = async (days, moves) => { await put(); await st(([d, n]) => { const m = shelfMarks(); localStorage.setItem('handed-safe-v1', JSON.stringify({ t: Date.now() - d * 864e5, m })); S.saved.push(...CATALOG.slice(40, 40 + n).map(b => b.id)); saveNow(); render(); settingsSheet(); }, [days, moves]); return st(() => document.querySelectorAll('[data-saveoff]').length); };
  check('three weeks and a handful of changes: one line in Settings', await line(22, 6) === 1 && /Save a copy off this phone/.test(await p.innerText('.setsheet'))); check('and nowhere else', await st(() => !/Save a copy off/.test(document.querySelector('.view.main').textContent) && !document.querySelector('.toast')));
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-saveoff]')]); check('it saves a .handed file and goes quiet', /\.handed$/.test(dl.suggestedFilename()) && !await p.$('[data-saveoff]') && await st(() => !copyOwed()));
  check('not before three weeks', await line(20, 9) === 0); check('not for a shelf that has hardly moved', await line(60, 2) === 0);

  /* ---------- what readers tell us ---------- */
  const shipped = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'pooled-notes.json'))); check('the file ships empty', shipped.v === 1 && !Object.keys(shipped.books).length);
  check('so a sheet says nothing about readers', await st(() => { openSheet(BY.circe); return !/What readers tell us/.test(document.querySelector('.sheet').textContent); }));
  const key = await st(() => fpOf(BY.circe)), key2 = await st(() => fpOf(BY.dune)), key3 = await st(() => fpOf(BY.stoner)), good = 'I loved every page of it.';
  pool = { v: 1, books: { [key]: { n: 12, who: 'Jane', q: ['My mother died the week I read this and I loved it.', 'It got me through chemo, and it is beautiful.', 'Gorgeous, but it drags in the middle.', 'Loved it. Write to me at jane@example.com', 'A wonderful book. - Jane Roe', 'My husband and I loved it.', '<img src=x onerror=alert(1)> lovely', good, good, 'A gorgeous, generous book \u2014 read it slowly.', 'The best island in fiction.', 'A perfect summer of a book.'] }, [key2]: { n: 4, q: [good] }, [key3]: { n: 40, q: ['It was fine.', 7] }, junk: 3 } };
  await st(() => localStorage.removeItem('handed-pooled-v1')); await p.reload(); await up(); await W(200); const block = id => st(id => { openSheet(BY[id]); return document.querySelector('.readersay')?.innerText || ''; }, id), b1 = await block('circe');
  check('five or more: the count and a few quotes, none of them about loss, harm, a complaint or a person', /^12 readers/.test(b1) && b1.split('\n').filter(x => x.startsWith('\u201c')).length === 3 && b1.includes(good) && !/mother|chemo|drags|jane|husband|<|\u2014/i.test(b1), b1);
  check('fewer than five: nothing', !await block('dune')); check('no quote worth printing: nothing', !await block('stoner')); check('nothing else from the file is kept', await st(() => !/Jane|mother|chemo/.test(localStorage.getItem('handed-pooled-v1'))));
  const n1 = poolAsks; await p.reload(); await up(); await W(150); check('asked for now and then, not every time', poolAsks === n1 && /^12 readers/.test(await block('circe')));
  for(const bad of ['down', '{nope', { v: 9, books: {} }]){ pool = bad; await st(() => { const c = JSON.parse(localStorage.getItem('handed-pooled-v1')); c.t = 0; localStorage.setItem('handed-pooled-v1', JSON.stringify(c)); }); await p.reload(); await up(); await W(200); check(`a file that is ${bad === 'down' ? 'out of reach' : typeof bad === 'string' ? 'broken' : 'from the future'}: the last good one stands`, /^12 readers/.test(await block('circe'))); }
  check('the service worker never answers for it', /pooled-notes\.json/.test(fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8')));

  /* ---------- the crowd's stars ---------- */
  const B = 'gone-girl', stars = () => st(() => { const q = s => [...document.querySelectorAll('.sheet ' + s)], vis = x => x && x.checkVisibility(); return { head: q('[data-shrate] .stars').some(vis), bars: q('.dist').some(vis), details: q('.shmore summary').some(vis) }; });
  for(const [name, x] of [['a stranger', {}], ['saved', { saved: [B] }]]){ await put({ notes: {}, ...x }); await st(id => openSheet(BY[id]), B); const r = await stars(); check(`${name}: stars and bars in plain sight`, r.head && r.bars && !r.details, r); }
  for(const [name, x] of [['loved', { tiers: { loved: [B], fine: [], nope: [] } }], ['fine', { tiers: { loved: [], fine: [B], nope: [] } }], ['not for me', { tiers: { loved: [], fine: [], nope: [B] } }], ['being read', { reading: { [B]: { d: 1 } } }], ['set down', { dnf: [B] }]]){ await put({ notes: {}, ...x }); await st(id => openSheet(BY[id]), B); const r = await stars(); await p.click('.shmore summary'); await W(50); const o = await stars(); check(`${name}: put away in Details, and there when asked`, !r.head && !r.bars && r.details && o.head && o.bars, [r, o]); }
  await put({ tiers: { loved: [B], fine: [], nope: [] } }); await st(() => { S.addFrom = 'you'; setView('build'); }); await p.fill('#q', 'gone girl'); await p.waitForSelector('#res .rowb'); check('a read book in the search results carries no stars either', await st(() => { const r = [...document.querySelectorAll('#res .rowb')]; return r.some(x => /^Gone Girl$/.test(x.querySelector('.t').textContent) && !x.querySelector('[data-crowd]').checkVisibility()); }));

  console.log(checks.join('\n')); console.log('ERRORS', errors);
  await br.close(); srv.close(); process.exit(errors.length || checks.some(c => c.startsWith('FAIL')) ? 1 : 0);
})().catch(e => { console.log(checks.join('\n')); console.error('FATAL', e, errors); process.exit(2); });
