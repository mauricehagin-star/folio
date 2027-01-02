/* The joins between screens: sheets that scroll inside themselves and answer to Back and Escape,
   lists of any length, accents, undo wherever a book changes place, and a first card that stays put. */
const { chromium, srv } = require('./deck-lib.js');
const PORT = 4633, U = `http://localhost:${PORT}/`;
const checks = [], errors = [];
const check = (n, ok, more) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${n}${ok || more === undefined ? '' : ' :: ' + JSON.stringify(more)}`);
const cors = { 'access-control-allow-origin':'*' };
(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const br = await chromium.launch(), ctx = await br.newContext({ viewport:{ width: 390, height: 844 } });
  let ol = q => ({ docs: [] }), hang = false;
  await ctx.route(u => !u.href.startsWith(U), r => { const u = new URL(r.request().url()); if(hang && /openlibrary/.test(u.hostname)) return; return /search\.json/.test(u.pathname) ? r.fulfill({ contentType:'application/json', headers: cors, body: JSON.stringify(ol(u.searchParams.get('q') || u.searchParams.get('title') || '')) }) : r.abort(); });
  const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message));
  const W = ms => p.waitForTimeout(ms), up = () => p.waitForFunction(() => { try { return SHELVED_ALL && !!document.querySelector('.view'); } catch(e){ return false; } });
  const T = { loved:['circe', 'stoner', 'hamnet', 'the-martian'], fine:['dune', 'hyperion'], nope:['sapiens-a-brief-history-of-humankind'] };
  const seed = x => p.evaluate(x => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(n => n.remove()); S = Object.assign(freshState(), { view:'main', tab:'discover', salt:'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), noteTaught: true, hintOver: true, lossChecked: 28, invited: 'x' }, x); rebuildProfile(); buildDeck(); render(); saveNow(); }, x);
  const toast = () => p.evaluate(() => document.querySelector('.toast')?.textContent || ''), st = f => p.evaluate(f);
  await p.goto(U); await up();

  // ---------- sheets ----------
  await p.setViewportSize({ width: 390, height: 600 }); await seed({ tiers: T, tab:'you', saved:['piranesi'] });
  const spot = () => st(() => [document.querySelector('.sheet')?.getBoundingClientRect().top, document.querySelector('.phone').scrollTop, document.querySelector('#app').scrollTop, document.querySelector('.view').scrollTop].map(Math.round).join());
  await st(() => openSheet(BY.circe)); await W(400); const at = await spot(); await p.click('#againb'); await W(300); check('opening the shop keeps the sheet where it is', await spot() === at, [at, await spot()]);
  await p.click('[data-v="nope"]'); await W(300); check('so does a question at the top', await spot() === at && await p.isVisible('.leaving')); await p.keyboard.press('Escape'); check('Escape closes a sheet', !await p.$('.sheet'));
  await st(() => openSheet(BY.piranesi)); await W(350); await p.click('#copyb'); await W(700); check('Get a copy scrolls the sheet and nothing else', await spot() === at && await st(() => { const r = document.querySelector('#buy').getBoundingClientRect(); return r.top > 0 && r.top < innerHeight; }), await spot());
  await p.click('.sheetx'); await W(200); await p.setViewportSize({ width: 390, height: 844 });
  const url = p.url(); await st(() => openSheet(BY.circe)); await W(100); check('a sheet is a dialog, named, with the focus in it', await st(() => { const d = document.querySelector('.sheet'); return d.getAttribute('role') === 'dialog' && d.getAttribute('aria-modal') === 'true' && /Circe/.test(d.getAttribute('aria-label')) && d.contains(document.activeElement) && document.querySelector('.view').inert; }));
  await p.goBack(); await W(150); check('Back closes the sheet and stays in the app', p.url() === url && !await p.$('.sheet') && await st(() => !document.querySelector('.view').inert && S.tiers.loved.length === 4));
  await st(() => openSheet(BY.circe)); await p.click('#noteb'); await W(100); await p.fill('[data-notetext]', 'Half a line'); await p.goBack(); await W(200); check('Back from a note leads to its book', await p.$('.sheet[data-book="circe"]') !== null); await p.goBack(); await W(200); check('and Back again closes that', !await p.$('.sheet') && p.url() === url); await st(() => localStorage.removeItem('handed-drafts'));
  const len = await st(() => history.length); for(let i = 0; i < 4; i++){ await st(() => openSheet(BY.circe)); await W(60); await p.click('.sheetx'); await W(120); } check('sheets closed by hand leave no trail behind', await st(() => history.length) <= len + 1 && await st(() => !history.state?.sheet), [len, await st(() => history.length)]);
  for(const [n, go] of [['How was it', () => tierSheet(BY.piranesi, () => {})], ['Settle it', () => document.querySelector('#settle').click()]]){ await st(go); check(`${n}: has a way to close`, !!await p.$('.sheet .sheetx')); await p.click('.sheet .grab'); check(`${n}: and the handle works`, !await p.$('.sheet')); }

  // ---------- accents, short titles ----------
  const find = q => st(new Function(`return localSearch(${JSON.stringify(q)}).map(b => b.author + ': ' + b.title)`));
  check('Bronte finds Bront\u00eb', (await find('bronte')).some(x => /Bront\u00eb/.test(x))); check('Garcia Marquez finds his books', (await find('garcia marquez')).length > 0); check('a two-letter title is found whole', (await find('it')).some(x => /: It$/.test(x)) && (await find('th')).length === 0, await find('it'));
  check('an accented copy joins the one we carry', await st(() => { const c = CATALOG.find(b => /Bront\u00eb/.test(b.author)); S.extra.zz = BY.zz = { id:'zz', title: c.title, author: c.author.normalize('NFD').replace(/[\u0300-\u036f]/g, ''), tags: [] }; S.tiers.loved.push('zz'); migrateDupes(); return S.tiers.loved.includes(c.id) && !S.tiers.loved.includes('zz'); }));

  // ---------- one hand-moved book doesn't collapse the piles ----------
  const piles = await st(() => { const c = CATALOG.filter(b => b.sell).map(b => b.id).slice(40, 90); S.saved = c; rebuildProfile(); const before = SORT.piles.map(x => x.id), to = 'our:fiction'; S.pileOf[c[0]] = to; rebuildProfile(); return { before, after: SORT.piles.map(x => x.id), big: pileIds(to).length }; });
  check('moving one book to More fiction leaves the other piles standing', piles.before.filter(x => !/fiction|fact|rest/.test(x)).every(x => piles.after.includes(x)) && piles.big < 30, piles);

  // ---------- after a sheet, the screen behind is right ----------
  await seed({ tiers: T, view:'build', addFrom:'you' }); await p.fill('#q', 'piranesi'); await p.waitForSelector('[data-bid="piranesi"]'); await p.click('[data-bid="piranesi"] .ri'); await p.click('#saveb'); check('Save on a sheet can be undone', /Saved\./.test(await toast()) && !!await p.$('.undob'));
  await p.click('.sheetx'); await W(120); check('and the search row behind it says so', await p.textContent('[data-bid="piranesi"] .addone') === 'Saved \u2713'); check('the count covers everything they told us', /^8 with us/.test(await p.textContent('#cnt')), await p.textContent('#cnt'));
  await seed({ tiers: T, tab:'you', dnf:['piranesi'] }); await st(() => openSheet(BY.piranesi)); check('a set-down book asks for a word, quietly', /Say why you set it down/.test(await p.textContent('#noteb'))); await p.click('#undnfb'); await W(100); check('Forget leaves the list at once', !await p.$('#dnfrows')); await p.click('.undob'); await W(100); check('and can be undone', !!await p.$('#dnfrows') && await st(() => S.dnf.join() === 'piranesi'));

  // ---------- undo, everywhere a book changes place ----------
  await seed({ tiers: T, tab:'discover' }); const face = await st(() => S.deck[S.deckPos]); await st(() => openSheet(BY[S.deck[S.deckPos]])); await p.click('#readb'); await p.click('[data-t="dnf"]'); await W(200); check('Couldn\u2019t finish from the deck offers a way back', /deal it again/.test(await toast()) && await st(() => S.dnf.length === 1)); await p.click('.undob'); await W(150); check('and the card faces again', await st(() => S.deck[S.deckPos]) === face && await st(() => S.dnf.length === 0 && handState().n === 0));
  await seed({ tiers: T, tab:'you', seeded:{ circe: true }, placeQueue:[{ id:'circe', tier:'loved' }, { id:'stoner', tier:'loved' }] }); await p.click('#settle'); const was = await st(() => JSON.stringify([S.tiers, S.seeded, S.compLog, S.placeQueue])), two = await st(() => [...document.querySelectorAll('.card2')].map(x => x.dataset.p)); await p.click('.card2 >> nth=1'); await W(150);
  check('Settle it takes its two out of the line', await st(new Function(`return !S.placeQueue.some(e => ${JSON.stringify(two)}.includes(e.id))`)), two); await p.click('.undob'); check('and can be undone', await st(() => JSON.stringify([S.tiers, S.seeded, S.compLog, S.placeQueue])) === was);
  await seed({ tiers: T, seeded:{ dune: true, hyperion: true }, placeQueue:[{ id:'hyperion', tier:'fine' }, { id:'dune', tier:'fine' }], tab:'you' }); await p.click('#runq'); await p.click('#bail'); await W(150); check('Finish the rest later gives no verdict on the one in hand', await st(() => queueCount() === 2 && S.placeQueue[0].id === 'hyperion' && S.seeded.hyperion === true && S.tiers.fine.includes('hyperion')), await st(() => S.placeQueue));
  await seed({ tiers: T, saved:['piranesi', 'never-let-me-go'], tab:'saved' }); await st(() => moveSheet(BY.piranesi)); await p.click('.newpile[data-to=""]'); await p.fill('[data-pilename]', 'Beach'); await p.click('[data-keeppile]'); await W(100); check('a new pile is made and named in the toast', /Moved to Beach/.test(await toast())); await p.click('.undob'); check('Undo takes the pile back too', await st(() => S.piles.length === 0 && !S.pileOf.piranesi));
  await seed({ tiers: T, piles:[{ id:'p1', name:'Beach' }], saved:['piranesi'], pileOf:{ piranesi:'p1' }, tab:'saved' }); await st(() => pileSheet(S.piles[0])); await p.click('[data-delpile]'); await p.click('[data-yes]'); await W(100); await p.click('.undob'); check('a deleted pile comes back with its books', await st(() => S.piles.length === 1 && S.pileOf.piranesi === 'p1'));
  await seed({ tiers: T }); await st(() => muteAuthor(BY.piranesi)); await p.click('.undob'); check('so does a muted author', await st(() => !S.mutedAuthors.length));

  // ---------- long lists ----------
  await seed({ tiers: T, tab:'you' }); const list = await st(() => CATALOG.filter(b => !known(b.id) && !isCompilation(b) && !/[:(]/.test(b.title)).slice(0, 70).map(b => `${b.title} by ${b.author}`));
  await st(new Function(`const l = parseTitleLines(${JSON.stringify([...list, 'Zzq the Unknown', 'Another Nobody Has'].join('\n'))}); window.__n = l.length; confirmList(l, repaintHere)`)); await p.waitForFunction(() => /We matched/.test(document.querySelector('.triage h2')?.textContent), null, { timeout: 20000 });
  check('a list of 72 is read whole', await st(() => __n) === 72 && await p.locator('.triage .trow').count() >= 66, [await p.textContent('.triage h2'), await p.locator('.triage .trow').count()]); check('what it missed is named in full sentences', /No luck with: .+\.$/.test(await p.textContent('#missline')) && !/\u2026/.test(await p.textContent('#missline')), await p.textContent('#missline'));
  await p.click('#applyb'); await W(300); check('a bulk add can be undone', /saved/.test(await toast())); await p.click('.undob'); check('all of it', await st(() => S.saved.length === 0));
  hang = true; await st(() => { const real = Date.now; window.__real = real; confirmList([{ title:'Zzq the Unknown', author:'' }, { title:'Dune Messiah', author:'' }], repaintHere); }); await W(600); check('while it looks, what we hold is there to add', await p.locator('.triage .trow').count() === 1 && await p.isVisible('#applyb'));
  await st(() => { const r = Date.now; Date.now = () => r() + 200000; }); await p.waitForFunction(() => /We matched 1 of 2/.test(document.querySelector('.triage h2')?.textContent), null, { timeout: 8000 }).then(() => check('and the clock always ends it', true), () => check('and the clock always ends it', false)); hang = false; await p.reload(); await up();

  // ---------- restore tells the whole of it ----------
  await seed({ tiers: T, saved:['piranesi'], notes:{ circe:{ text:'Mine.', d: 1 } } }); const file = await st(() => packBackup()); await st(() => SET_PAGES.data()); await p.setInputFiles('[data-restore]', { name:'a.handed', mimeType:'application/octet-stream', buffer: Buffer.from(file) }); await p.waitForSelector('[data-rgo]');
  check('a restore counts everything it would replace', /replaces what's here now: 7 read, 1 saved and 1 note\./.test(await p.textContent('[data-bkmsg]')), await p.textContent('[data-bkmsg]')); await p.click('[data-rno]');

  // ---------- a new day's first card ----------
  await seed({ tiers: T, lastVisit:'2026-01-01' }); let let_go; const gate = new Promise(r => let_go = r); await p.route('**/catalog2.json', async r => { await gate; r.continue(); });
  await st(() => { S.lastVisit = '2026-01-01'; saveNow(); }); await p.reload(); const early = await p.waitForFunction(() => { const c = document.querySelector('.deck .card'); return c ? c.dataset.bid : document.querySelector('.deck .empty') ? 'wait' : null; }).then(h => h.jsonValue()); await W(500); const e2 = await st(() => S.deck[S.deckPos] && document.querySelector('.deck .card') ? S.deck[S.deckPos] : 'wait'); let_go(); await up(); await W(600);
  const late = await st(() => S.deck[S.deckPos]); check('the first card of a day is never swapped under the reader', e2 === 'wait' || e2 === late, [early, e2, late]); await p.unroute('**/catalog2.json');

  // ---------- small things that had gone wrong ----------
  await seed({ tiers: T, view:'build', addFrom:'you' }); check('no clear button on an empty search', !await p.isVisible('.qx')); await p.fill('#q', 'bronte'); await p.waitForSelector('#res .rowb');
  check('the field is full width with its own clear inside', await st(() => { const q = document.querySelector('#q').getBoundingClientRect(), x = document.querySelector('.qx').getBoundingClientRect(); return q.width > 340 && x.right <= q.right && x.width >= 44; })); await p.click('.qx'); check('clear empties it and keeps the focus', await st(() => document.activeElement.id === 'q' && !document.querySelector('#q').value && !document.querySelector('#res').children.length));
  await p.setViewportSize({ width: 320, height: 568 }); await seed({ tiers: { ...T, loved:['the-martian'] }, tab:'you', notes:{ 'the-martian':{ text:'I kept this by the bed for a month and every single page of it felt like company I did not want to leave.', d: 1 } } });
  check('a ranked cover keeps its shape', await st(() => [...document.querySelectorAll('.rowb.rank .covw')].every(c => c.offsetWidth === 38 && c.offsetHeight === 57)));
  await st(() => { const id = 'the-martian'; S.pending = { id, tier:'loved', was: rankMemo(id) }; afterPlace(id, 'main', 'alone'); }); check('a toast says all of it at 320', await st(() => { const s = document.querySelector('.toast span'); return s.scrollHeight <= s.clientHeight + 1 && /\.$/.test(s.textContent) && document.querySelector('#aloud').textContent === s.textContent; }), await toast());
  await p.setViewportSize({ width: 390, height: 844 }); await seed({ tiers: T }); check('the hidden side of a card is out of reach', await st(() => { const c = [...document.querySelectorAll('.deck .card')], top = c.pop(); return top.querySelector('.cback').inert && !top.inert && !top.querySelector('.cfront').inert && c.every(x => x.inert); }));

  check('no page errors', !errors.length, errors);
  await br.close(); srv.close();
  const f = checks.filter(c => c.startsWith('FAIL')).length; console.log(checks.join('\n')); console.log(`${checks.length - f}/${checks.length} passed`); process.exit(f ? 1 : 0);
})().catch(e => { console.log(checks.join('\n')); console.error('FATAL', e, errors); process.exit(2); });
