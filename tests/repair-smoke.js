/* repair-smoke: Round A regressions (fix list A1-A10, B11-B19), one block per item.
   Open Library is mocked: UP answers title searches with real-shaped works, DOWN aborts. */
const { chromium, srv, wire, path, fs } = require('./deck-lib.js');
const vm = require('vm');
const checks = [], errors = [];
const check = (n, ok, x = '') => checks.push(`${ok ? 'PASS' : 'FAIL'} ${n}${x !== '' && x !== undefined ? `  [${x}]` : ''}`);
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const cors = { 'access-control-allow-origin': '*' };
const LONG = 'A keeper of small secrets returns to the coast. What she finds there will not stay buried for long, and neither will she.';
let OL = 'up', olHits = 0;
async function ol(page){   // answers every title/author search with that very book
  await page.route('**/openlibrary.org/**', r => {
    if(/[?&]q=/.test(r.request().url())) olHits++;
    if(OL === 'down') return r.abort();
    const u = new URL(r.request().url()), J = o => r.fulfill({ contentType: 'application/json', headers: cors, body: JSON.stringify(o) });
    if(u.pathname === '/search.json' && u.searchParams.get('title')) return J({ docs: [{ key: '/works/OLT1W', title: u.searchParams.get('title'), author_name: [u.searchParams.get('author')], cover_i: 77, first_publish_year: 2026, ratings_average: 4.21, ratings_count: 90 }] });
    if(u.pathname === '/search.json') return J({ docs: [] });
    if(/ratings/.test(u.pathname)) return J({ summary: { average: 4.1, count: 900 }, counts: { 1: 10, 2: 20, 3: 70, 4: 300, 5: 500 } });
    if(/trending/.test(u.pathname)) return J({ works: [{ key: '/works/OL9W', title: 'Glass Harbor', author_name: ['Ines Vale'], first_publish_year: new Date().getFullYear(), cover_i: 5 }] });
    if(/^\/works\//.test(u.pathname)) return J({ description: LONG, subjects: ['Literary fiction'] });
    return r.fulfill({ status: 404, contentType: 'application/json', headers: cors, body: '{}' });
  });
}
(async () => {
  await new Promise(r => srv.listen(4377, r));
  const browser = await chromium.launch();
  const open = async (opts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ...opts });
    const page = await ctx.newPage();
    page.on('console', m => { if(m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
    await wire(page); await ol(page);
    await page.goto('http://localhost:4377/');
    await page.waitForFunction(() => { try { return CATALOG.length > 9000; } catch(e){ return false; } }, { timeout: 20000 });
    return page;
  };
  const page = await open();
  const W = ms => page.waitForTimeout(ms);
  // a reader with a small real shelf, on the deck
  const reset = (extra = {}) => page.evaluate(x => {
    NOCOPY.clear(); QUOTED.clear(); localStorage.removeItem('old-desc-v4'); CATALOG.forEach(b => { if(!b.sell) delete b.desc; }); FRESH.forEach(b => { delete b.desc; });
    document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove());
    S = Object.assign(freshState(), { view: 'main', tab: 'discover', askSeen: ASKS.map(a => a.id) }, x);
    ['the-night-circus', 'never-let-me-go', 'the-martian'].filter(i => BY[i]).forEach(i => { if(!x.bare) S.tiers.loved.push(i); });
    LAST_SWIPE = null; FACED = null; rebuildProfile(); buildDeck(); render();
  }, extra);
  const reload = async () => { await W(350); await page.reload();
    await page.waitForFunction(() => { try { return CATALOG.length > 9000; } catch(e){ return false; } }, { timeout: 20000 }); await W(350); };
  const facing = () => page.evaluate(() => S.deck[S.deckPos]);
  const top = () => page.evaluate(() => document.querySelector('.deck .card:last-child')?.dataset.bid);

  /* ---------- A1 mood ---------- */
  await reset();
  await page.setViewportSize({ width: 390, height: 660 }); await W(200);
  for(const w of [390, 375, 320]){
    await page.setViewportSize({ width: w, height: 660 });
    const r = await page.evaluate(() => { const b = document.querySelector('[data-m="mood"]').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth - 26; });
    check(`A1 the Mood tab is fully on screen at ${w}`, r);
  }
  await page.setViewportSize({ width: 390, height: 660 });
  await page.click('[data-m="mood"]'); await W(450);
  await page.screenshot({ path: path.join(SHOTS, 'p-mood-1-open.png') });
  const m0 = await page.evaluate(() => { const i = document.querySelector('#mi'), c = document.createElement('canvas').getContext('2d'), cs = getComputedStyle(i);
    c.font = `${cs.fontSize} ${cs.fontFamily}`;
    const x = document.querySelector('.moodsheet .sheetx').getBoundingClientRect(), s = document.querySelector('.moodsheet').getBoundingClientRect();
    return { off: document.querySelector('#mgo').disabled, fits: c.measureText(i.placeholder).width < i.clientWidth - 30 && i.placeholder,
      x: x.right <= s.right && x.left > s.right - 70 && x.top >= s.top && x.width >= 30, txt: document.querySelector('.moodsheet').innerText + i.placeholder }; });
  check('A1 nothing said yet: the button waits', m0.off);
  check('A1 the placeholder fits whole', !!m0.fits, m0.fits);
  check('A1 a × sits inside the sheet, top right', m0.x);
  check('A1 no em-dash, no time of day in the sheet', !/—|tonight|evening/i.test(m0.txt));
  await page.click('.moodsheet [data-s]:nth-child(4)'); await W(120);
  const m1 = await page.evaluate(() => ({ on: [...document.querySelectorAll('.moodsheet [aria-pressed="true"]')].map(x => x.textContent), ready: !document.querySelector('#mgo').disabled, v: document.querySelector('#mi').value,
    looks: getComputedStyle(document.querySelector('.moodsheet [aria-pressed="true"]')).backgroundColor !== getComputedStyle(document.querySelector('.moodsheet [aria-pressed="false"]')).backgroundColor }));
  check('A1 a tapped chip looks selected and readies the button', m1.on.length === 1 && m1.on[0] === m1.v && m1.ready && m1.looks, JSON.stringify(m1));
  await page.screenshot({ path: path.join(SHOTS, 'p-mood-2-chip.png') });
  await page.fill('#mi', 'something else'); check('A1 typing over a chip lets it go', !(await page.$('.moodsheet [aria-pressed="true"]')));
  await page.click('.moodsheet [data-s]:nth-child(4)');
  await page.click('#mgo'); await W(500);
  await page.screenshot({ path: path.join(SHOTS, 'p-mood-3-results.png') });
  const m2 = await page.evaluate(() => [...document.querySelectorAll('#mres .rowb')].map(r => ({ t: r.querySelector('.t').textContent, about: r.querySelector('.moodabout').textContent, why: r.querySelector('.moodwhy').textContent, all: r.innerText })));
  check('A1 the × never sits on an answer', await page.evaluate(() => document.querySelector('.moodsheet .sheetx').getBoundingClientRect().bottom <= document.querySelector('.moodsheet .inner').getBoundingClientRect().top + 1));
  check('A1 submitting gives five answers', m2.length === 5, m2.map(x => x.t).join('; '));
  check('A1 every answer says what it is and why', m2.every(r => r.about.length > 8 && r.why.length > 12 && !/—|tonight|NaN|0\.00/i.test(r.why)), m2.map(x => x.why).join(' / '));
  check('A1 the first answers really carry the mood', await page.evaluate(t => has(CATALOG.find(b => b.title === t), 'fantasy', 'epic', 'sci-fi', 'magical-realism'), m2[0].t));
  await page.click('#mres .rowb'); await W(300);
  check('A1 an answer opens its sheet', await page.evaluate(t => document.querySelector('.sheet .head .t')?.textContent === t, m2[0].t));
  await page.click('.sheet .grab');
  for(const how of ['.sheetx', '.grab']){ await page.click('[data-m="mood"]'); await W(400); await page.click('.moodsheet ' + how); check(`A1 ${how} closes it`, !(await page.$('.moodsheet'))); }
  const mp = await page.evaluate(() => { const T = s => moodPicks(s), all = ['rainy Sunday comfort', 'smart but not homework', 'short and devastating', 'strange but gentle, far away', 'something funny, nothing dark'].map(T);
    return { n: all.every(p => p.length === 5), held: all.flat().some(p => heldOff(p.b) || known(p.b.id)), auth: all.every(p => new Set(p.map(x => x.b.author)).size === 5),
      soft: T('zzqx blorp').length === 0 && /matched those words/.test(moodRead('zzqx blorp').note), dark: T('something funny, nothing dark').some(p => has(p.b, 'dark', 'bleak', 'horror')), dash: all.flat().some(p => /—|tonight/i.test(p.why)) }; });
  check('A1 every phrase finds five, none held off, five authors', mp.n && !mp.held && mp.auth);
  check('A1 words we can\'t match are admitted; "nothing dark" is heard', mp.soft && !mp.dark && !mp.dash, JSON.stringify(mp));
  await page.setViewportSize({ width: 390, height: 844 });

  /* ---------- A2 focus ---------- */
  await page.click('[data-m="mood"]'); await W(450); await page.focus('#mi');
  const brass = await page.evaluate(() => { const p = document.createElement('i'); p.style.color = 'var(--brass)'; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; });
  const bc = sel => page.evaluate(s => getComputedStyle(document.querySelector(s)).borderTopColor, sel);
  check('A2 mood input: brass border on focus', await bc('#mi') === brass);
  await page.keyboard.press('Escape'); await page.keyboard.press('Tab');
  check('A2 keyboard focus outline is brass, not bottle', await page.evaluate(b => getComputedStyle(document.activeElement).outlineColor === b, brass));
  await page.click('.moodsheet .grab');
  await page.evaluate(() => { S.tab = 'you'; render(); }); await page.focus('#lnote input'); check('A2 counter\'s notes input: brass on focus', await bc('#lnote input') === brass);
  await page.evaluate(() => setView('build')); await W(400); await page.focus('#q'); check('A2 add-books search: brass on focus', await bc('#q') === brass);

  /* ---------- A3 + A5 passed / saved / set down can be marked read ---------- */
  await reset();
  await page.evaluate(() => { S.passes = ['1984']; const id = t => CATALOG.find(b => b.title === t).id; window.__p = id('1984'); window.__s = id('Dune'); window.__d = id('Piranesi');
    S.passes = [__p]; S.saved = [__s]; S.savedMeta[__s] = { d: 1, m: 'x' }; S.dnf = [__d]; S.addFrom = 'discover'; setView('build'); });
  const add = async (q, id) => { await page.fill('#q', q); await W(700);
    const row = page.locator(`#res .rowb[data-bid="${id}"]`), before = await (await row.locator('.addone').click(), row.locator('[data-add="read"]')).textContent();
    await row.locator('[data-add="read"]').click(); await W(200); await page.click('.sheet [data-t="loved"]'); await W(200);
    return { before, after: await row.locator('.addrow').textContent(), q: await page.inputValue('#q'), toast: await page.textContent('.toast').catch(() => '') }; };
  const ids = await page.evaluate(() => ({ p: __p, s: __s, d: __d }));
  const a1 = await add('1984', ids.p), a2 = await add('Dune', ids.s), a3 = await add('Piranesi', ids.d);
  const st = await page.evaluate(() => ({ on: [__p, __s, __d].every(i => S.tiers.loved.includes(i)), off: !S.passes.length && !S.saved.length && !S.dnf.length }));
  check('A3 passed, saved and set-down books can all be marked read from add-books', st.on && st.off && /I read it/.test(a1.before) && /I read it/.test(a2.before), JSON.stringify([a1, a2, a3].map(x => x.before)));
  check('A3 the row then says so', [a1, a2, a3].every(x => /Shelved/.test(x.after)));
  await page.fill('#q', 'Circe'); await W(700); await page.locator('#res .rowb .ri').first().click(); await W(250);
  await page.click('#readb'); await W(200); await page.click('.sheet [data-t="loved"]'); await W(300);
  const a5 = await page.evaluate(() => ({ q: document.querySelector('#q').value, rows: document.querySelectorAll('#res .rowb').length, btn: document.querySelector('#res .rowb .addrow').textContent, toast: document.querySelector('.toast')?.textContent || '' }));
  check('A5 from add-books: the search survives, the row updates, the toast shows', a5.q === 'Circe' && a5.rows > 0 && /Shelved/.test(a5.btn) && /shelf/.test(a5.toast) && !/—/.test(a5.toast), JSON.stringify(a5));

  const CSV = 'Book Id,Title,Author,My Rating,Average Rating,ISBN13,Exclusive Shelf\n1,1984,George Orwell,5,4.1,,read\n2,Dune,Frank Herbert,4,4.2,,read\n3,Circe,Madeline Miller,0,4.2,,currently-reading\n4,Emma,Jane Austen,0,4.0,,to-read\n5,Beloved,Toni Morrison,3,3.8,,read\n6,"Beloved (Everyman)",Toni Morrison,3,3.8,,read\n7,Piranesi,Susanna Clarke,5,4.2,,read\n';
  const im = await page.evaluate(csv => { const id = t => CATALOG.find(b => b.title === t).id;
    S = Object.assign(freshState(), { view: 'main', tab: 'you' }); S.passes = [id('1984')]; S.saved = [id('Dune')]; S.dnf = [id('Piranesi')]; S.faves = [];
    let r; goodreadsFlow(csv, x => r = x); document.querySelector('#applyb').click(); render();
    return { r, loved: ['1984', 'Dune', 'Piranesi'].every(t => S.tiers.loved.includes(id(t))), clean: !S.passes.length && !S.dnf.length && !S.saved.includes(id('Dune')), cur: !!S.reading[id('Circe')] && !S.saved.includes(id('Circe')) && !readSet().has(id('Circe')), order: S.saved.includes(id('Emma')), once: rankAll().filter(x => x === id('Beloved')).length }; }, CSV);
  check('A3 import shelves passed, saved and set-down books, and clears them off those lists', im.loved && im.clean && im.r.read === 4, JSON.stringify(im));
  check('B13 currently-reading lands in Reading now, to-read in Saved, neither on the shelf', im.cur && im.order && im.r.want === 1 && im.r.now === 1);
  check('B13 two editions of one book import once', im.once === 1);
  const bad = [];
  for(const [name, body] of [['notes.csv', 'just some words\nand more of them'], ['empty.csv', ''], ['bin.csv', '\u0000\u0001,\u0002']]){
    await page.evaluate(() => { setView('build'); });
    await page.setInputFiles('#grfile', { name, mimeType: 'text/csv', buffer: Buffer.from(body) }); await W(250); bad.push(await page.textContent('#grmsg')); }
  check('B13 a file that isn\'t the export says so, everywhere', bad.every(t => /didn't parse/.test(t) && !/0 |—/.test(t)), bad.join(' | '));
  await page.evaluate(() => { S.view = 'main'; S.tab = 'you'; render(); });
  await page.setInputFiles('#grfile2', { name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('nope') }); await W(250);
  check('B13 …in the Library too', /didn't parse/.test(await page.textContent('.toast')));

  /* ---------- drop any list: A3 + B12 ---------- */
  await reset();
  await page.evaluate(() => { const id = t => CATALOG.find(b => b.title === t).id; S.passes = [id('Dune')]; S.saved = [id('1984')]; S.tab = 'you'; render(); });
  olHits = 0;
  await page.setInputFiles('#dropfile2', { name: 'l.txt', mimeType: 'text/plain', buffer: Buffer.from('Title, Author\n1984\n2. Dune by Frank Herbert\n- 11/22/63\n1Q84\n') });
  await page.waitForSelector('#applyb', { state: 'visible' });
  const dl = await page.evaluate(() => ({ t: [...document.querySelectorAll('#found .t')].map(x => x.textContent), off: document.querySelectorAll('#found .off').length, miss: document.querySelector('#missline').textContent }));
  check('B12 the local catalog answers a list, no misses, no Open Library', dl.t.join('|') === '1984|Dune|11/22/63|1Q84' && !dl.miss && olHits === 0, JSON.stringify(dl) + olHits);
  await page.click('#readall'); await page.click('#applyb'); await W(300);
  check('A3 dropped-list books that were passed or saved get shelved', dl.off === 0 && await page.evaluate(() => ['1984', 'Dune'].every(t => readSet().has(CATALOG.find(b => b.title === t).id)) && !S.passes.length && !S.saved.length));
  const pl = await page.evaluate(() => { const P = s => parseTitleLines(s).map(x => x.title + (x.author ? ' | ' + x.author : '')).join(' ## ');
    return Object.fromEntries(['1984', '1Q84', '11/22/63', '2001: A Space Odyssey', '84, Charing Cross Road', 'Stand by Me', 'Book Lovers by Emily Henry', '1. 1984 by George Orwell', '2) Dune', '- Emma by Jane Austen', '• The Odyssey by Homer', '* It Ends with Us by Colleen Hoover', '4:50 from Paddington', 'The House by the Lake', 'Bird by Bird by Anne Lamott', 'Side by Side', 'Good Omens by Neil Gaiman and Terry Pratchett', 'the hobbit by j.r.r. tolkien', 'One Hundred Years of Solitude by Gabriel García Márquez', 'Author Unknown', 'Title', 'Title,Author,My Rating', 'Books', 'title / author'].map(s => [s, P(s)])); });
  const want = { '1984': '1984', '1Q84': '1Q84', '11/22/63': '11/22/63', '2001: A Space Odyssey': '2001: A Space Odyssey', '84, Charing Cross Road': '84, Charing Cross Road', 'Stand by Me': 'Stand by Me', 'Book Lovers by Emily Henry': 'Book Lovers | Emily Henry', '1. 1984 by George Orwell': '1984 | George Orwell', '2) Dune': 'Dune', '- Emma by Jane Austen': 'Emma | Jane Austen', '• The Odyssey by Homer': 'The Odyssey | Homer', '* It Ends with Us by Colleen Hoover': 'It Ends with Us | Colleen Hoover', '4:50 from Paddington': '4:50 from Paddington', 'The House by the Lake': 'The House by the Lake', 'Bird by Bird by Anne Lamott': 'Bird by Bird | Anne Lamott', 'Side by Side': 'Side by Side', 'Good Omens by Neil Gaiman and Terry Pratchett': 'Good Omens | Neil Gaiman', 'the hobbit by j.r.r. tolkien': 'the hobbit | j.r.r. tolkien', 'One Hundred Years of Solitude by Gabriel García Márquez': 'One Hundred Years of Solitude | Gabriel García Márquez', 'Author Unknown': 'Author Unknown', 'Title': '', 'Title,Author,My Rating': '', 'Books': '', 'title / author': '' };
  for(const k in want) check(`B12 "${k}"`, pl[k] === want[k], pl[k]);

  /* ---------- A4 + A5 sheet "I read it" ---------- */
  await reset();
  await W(300);
  const f0 = await facing(), f1 = await page.evaluate(() => S.deck[S.deckPos + 1]);
  await page.evaluate(id => openSheet(BY[id]), f0); await W(200);
  await page.click('#readb'); await W(200); await page.click('.sheet [data-t="loved"]'); await W(400);
  const f2 = await page.evaluate(() => ({ n: S.hand.n, deck: S.deck.includes(S.tiers.loved.at(-1)), mark: document.querySelector('.handline .handmark')?.textContent, toast: document.querySelector('.toast')?.textContent || '' }));
  check('A4 the sheet\'s "I read it" moves the hand on, like the card\'s own', (await facing()) !== f0 && (await top()) !== f0 && f2.n === 1 && !f2.deck && /Hand 2 of 5/.test(f2.mark), JSON.stringify(f2));
  check('A5 …and its toast is there to read', /On your shelf/.test(f2.toast) && !/—/.test(f2.toast), f2.toast);
  const mid = await page.evaluate(() => { const id = S.deck[S.deckPos + 2], n = S.hand.n, face = S.deck[S.deckPos]; S.tab = 'you'; render(); markRead(BY[id], 'fine'); return { gone: !S.deck.includes(id), same: S.deck[S.deckPos] === face, n: S.hand.n === n }; });
  check('A4 a book further down just leaves the deck: no hand card spent', mid.gone && mid.same && mid.n);

  /* ---------- A6 mute ---------- */
  await reset(); await W(200);
  const mu = await page.evaluate(() => { const id = S.deck[S.deckPos], a = BY[id].author; muteAuthor(BY[id]); render(); return { a, face: BY[S.deck[S.deckPos]].author, any: S.deck.slice(S.deckPos).some(i => BY[i]?.author === a), len: S.deck.length - S.deckPos, n: S.hand.n, toast: document.querySelector('.toast')?.textContent }; });
  check('A6 muting the facing author takes their card away too', mu.face !== mu.a && !mu.any && mu.len > 5 && mu.n === 0, JSON.stringify(mu));

  /* ---------- A7 reload mid-hand ---------- */
  await reset(); await W(300);
  for(let i = 0; i < 2; i++){ await page.evaluate(() => document.querySelector('.deck .card:last-child')._fly(-1)); await W(500); }
  // make the facing card one from the lazy second shelf: the hard case
  await page.evaluate(() => { const i = S.deck.findIndex((id, k) => k > S.deckPos && CATALOG.includes(BY[id]) && !CURATED.has(id) && !S.hunches.includes(id)); const id = i > 0 ? S.deck.splice(i, 1)[0] : CATALOG.find(b => !CURATED.has(b.id) && !known(b.id) && !heldOff(b)).id; S.deck.splice(S.deckPos, 0, id); FACED = id; render(); });
  await W(400);
  const h0 = await page.evaluate(() => ({ id: S.deck[S.deckPos], tail: S.deck.slice(S.deckPos).join(), n: S.hand.n, cur: CURATED.has(S.deck[S.deckPos]) }));
  await page.route('**/catalog2.json', async r => { await new Promise(x => setTimeout(x, 900)); r.continue(); });
  await W(350); await page.reload(); await page.waitForSelector('.deck .card');
  const early = await top();
  await page.waitForFunction(() => CATALOG.length > 9000); await W(500);
  const h1 = await page.evaluate(() => ({ id: S.deck[S.deckPos], tail: S.deck.slice(S.deckPos).join(), n: S.hand.n, real: CATALOG.includes(BY[S.deck[S.deckPos]]) }));
  check('A7 same facing card after a reload, before and after the second shelf arrives', !h0.cur && early === h0.id && h1.id === h0.id && (await top()) === h0.id, `${h0.id} ${early} ${h1.id}`);
  check('A7 …the rest of the hand in the same order, the count kept, the real record in place', h1.tail.startsWith(h0.tail) && h1.n === h0.n && h1.real, JSON.stringify([h0.n, h1.n, h1.real, h0.id, h1.tail.startsWith(h0.tail)]));
  await page.unroute('**/catalog2.json');
  await page.evaluate(() => { S.hand.d = '2000-01-01'; window.__dc = S.dealCount; persist(); });
  const dc = await page.evaluate(() => S.dealCount); await reload();
  check('A7 a new day still deals a new hand', await page.evaluate(d => S.dealCount === d + 1 && S.deckPos === 0, dc));

  /* ---------- A8 note card ---------- */
  await reset(); const nb = await page.evaluate(() => { const b = CATALOG.find(x => !CURATED.has(x.id) && !known(x.id)); S.tiers.loved = []; beginPlace(b.id, 'loved', 'main'); return b.id; });
  await W(300); await reload();
  check('A8 a reload on the note card offers it again', await page.evaluate(id => S.view === 'note' && NOTE_CTX.id === id && !!document.querySelector('#skipnote') && !S.noteAsked[id], nb));
  await page.click('#skipnote'); await reload();
  check('A8 once skipped it stays skipped', await page.evaluate(id => S.view === 'main' && S.noteAsked[id] === true && !noteWanted(id), nb));

  /* ---------- A9 pins ---------- */
  await reset();
  const pin = await page.evaluate(() => { const c = CATALOG.filter(b => b.sell && !known(b.id)).slice(0, 6).map(b => b.id); c.forEach(i => seedToTier(i, 'loved')); c.slice(0, 4).forEach(toggleFave);
    const sn = removeBook(c[0]); const a = S.faves.length; const fourth = toggleFave(c[4]); toggleFave(c[4]); restoreShelf(sn); const back = S.faves.join() === c.slice(0, 4).join();
    markDnf(c[1]); const b = S.faves.length; S.faves.push('ghost-book', c[1]); toggleFave(c[5]); return { a, fourth, back, b, clean: S.faves.every(i => readSet().has(i)), end: S.faves.length }; });
  check('A9 a pin goes with its book and comes back with Undo; phantoms never block a slot', pin.a === 3 && pin.fourth && pin.back && pin.b === 3 && pin.clean && pin.end === 4, JSON.stringify(pin));

  /* ---------- A10 reasons strip ---------- */
  const covers = () => page.evaluate(() => { const s = document.querySelector('.reasonstrip'); if(!s) return 'no strip'; const r = s.getBoundingClientRect();
    if(r.bottom > innerHeight + 1 || r.top < 0) return `off screen ${Math.round(r.top)}-${Math.round(r.bottom)}/${innerHeight}`;
    if([...s.querySelectorAll('.chip')].some(c => c.getBoundingClientRect().right > r.right - 6)) return 'chip runs past the strip';
    const hit = [...document.querySelectorAll('.view button, .view h1, .view .rankline, .view .tabbar, .toast')].filter(e => !s.contains(e) && e.offsetParent !== null).filter(e => { const b = e.getBoundingClientRect(), clip = e.closest('.scroll')?.getBoundingClientRect();
      const bot = clip ? Math.min(b.bottom, clip.bottom) : b.bottom; return b.width && bot > b.top && b.left < r.right && b.right > r.left && b.top < r.bottom - 1 && bot > r.top + 1; });
    return hit.length ? 'covers ' + hit.map(e => e.id || e.className || e.tagName).join() : 'clear'; });
  for(const [w, h] of [[390, 844], [390, 660], [375, 667], [320, 568]]){
    await page.setViewportSize({ width: w, height: h });
    await reset();
    await page.evaluate(() => { S.compLog = [['a', 'b'], ['a', 'b'], ['a', 'b']]; CATALOG.filter(b => b.sell && !known(b.id)).slice(0, 9).forEach(b => seedToTier(b.id, 'fine')); setView('main'); runQueue(); });
    await W(300);
    for(let i = 0; i < 5; i++){ if(!(await page.$('.view.place'))) break; await page.click('.card2[data-pick="A"]'); await W(1050); if(await page.$('.view.place .reasonstrip')) break; }
    check(`A10 ${w}x${h}: in a duel the strip covers nothing`, (await covers()) === 'clear', await covers());
    if(h === 660 || h === 568) await page.screenshot({ path: path.join(SHOTS, `p-strip-duel-${w}.png`) });
    await page.evaluate(() => { S.pending = null; S.view = 'main'; S.tab = 'you'; render(); }); await W(200);
    await page.click('#settle'); await W(300); await page.click('.sheet .card2'); await W(950);
    check(`A10 ${w}x${h}: Settle it asks too, and covers nothing`, (await covers()) === 'clear', await covers());
    if(w === 390 && h === 660) await page.screenshot({ path: path.join(SHOTS, 'p-strip-settle-390.png') });
  }
  await page.click('.reasonstrip [data-r="story"]');
  check('A10 one tap lands on the Settle it comparison', await page.evaluate(() => S.compLog.at(-1)[2] === 'story' && !document.querySelector('.reasonstrip')));
  await page.setViewportSize({ width: 390, height: 844 });
  await reset(); await page.evaluate(() => { S.compLog = [['the-martian', 'the-night-circus']]; S.tab = 'you'; render(); }); await page.click('#settle'); await W(300); await page.click('.sheet .card2'); await W(950);
  check('A10 …but not inside the first two comparisons', !(await page.$('.reasonstrip')));
  await reset(); await page.evaluate(() => { S.compLog = [['a', 'b'], ['a', 'b'], ['a', 'b']]; S.tiers.loved = ['the-martian']; const b = CATALOG.find(x => x.sell && !known(x.id)); beginPlace(b.id, 'loved', 'main'); });
  await W(300); await page.click('.card2[data-pick="A"]'); await W(1200);
  check('A10 the note card asks alone: no strip beside it', await page.evaluate(() => S.view === 'note' && !document.querySelector('.reasonstrip')));

  /* ---------- B11 the minimum card, everywhere ---------- */
  const walk = async (label, enter, n) => {
    await reset(); await enter(); await W(900);
    const thin = []; let seen = 0;
    for(let i = 0; i < n; i++){
      const c = await page.evaluate(() => { S.hand.free = true; const c = document.querySelector('.deck .card:last-child'); if(!c || !c.dataset.bid) return null;
        const T = s => (c.querySelector('.cfront ' + s)?.textContent || '').trim(); const jac = T('[data-jacket]');
        const parts = { sell: T('.sell:not(.t2):not(.t2lead)'), jac, lead: T('.t2lead'), tease: T('.tease') }, rate = T('[data-rate]');
        const words = Object.values(parts).filter(x => x.length > 5).length; const own = parts.sell || /What it's about/i.test(jac);
        // For you: a reason on the front, the book itself behind Details. The browsing shelves: two things on the front, and with every lookup down its shelf and its rating are two
        const why = S.mode === 'foryou', about = (c.querySelector('[data-about] .whyhtml')?.textContent || '').trim(), names = [...rankAll(), ...S.saved].some(i => c.querySelector('.whyfirst')?.textContent.includes(fullT(BY[i].title)));
        return { t: c.querySelector('.tcol .t').textContent, ok: why ? names && !jac && (about.length > 20 || !hasCopy(BY[c.dataset.bid])) : words + (own && rate ? 1 : 0) >= 2 || !!c.querySelector('.hookline') && words >= 1 && !!rate, by: T('.a'), rate }; });
      if(!c) break; seen++; if(!c.ok) thin.push(c.t);
      await page.evaluate(() => document.querySelector('.deck .card:last-child')._fly(-1)); await W(330);
    }
    check(`B11 ${label}: every card has two things to say (OL ${OL})`, seen >= Math.min(n, 10) && !thin.length, `${seen} seen; thin: ${thin.join('; ')}`);
  };
  const mode = (m, g) => () => page.evaluate(([m, g]) => document.querySelector(g ? `[data-g="${g}"]` : `[data-m="${m}"]`).click(), [m, g]);
  for(const s of ['up', 'down']){
    OL = s; await page.evaluate(() => dropFreshCache());
    await walk('New & notable', mode('fresh'), 15);
    if(s === 'up'){
      const ed = await page.evaluate(() => { const b = FRESH.find(x => x.title === 'The Traveler'); return { y: b.year, r: b.rating, d: !!b.desc, tr: FRESH.find(x => x.title === 'Glass Harbor')?.olid }; });
      check('B11 a book with no record under its number is looked up by name: copy, year and rating fill in', ed.y === 2026 && ed.r === 4.21 && ed.d && ed.tr === 'OL9W', JSON.stringify(ed));
    }
    await walk('For you', mode('foryou'), 15);
    await walk('Mystery', mode('genre', 'mystery'), 15);
    await walk('More like this', () => page.evaluate(() => { S.likeId = 'the-night-circus'; S.mode = 'like'; buildDeck(); render(); }), 15);
  }
  await reset({ bare: true });
  const again = await page.evaluate(async () => { const b = CATALOG.find(x => !x.sell && x.isbn13 && x.desc === undefined); await jacketLine(b); const a = { asked: mayAskCopy(b), fall: jacketInner(b, true) }; NOCOPY.get(b.id).t -= COPY_RETRY + 1; const later = mayAskCopy(b); await jacketLine(b); NOCOPY.get(b.id).t = 0; const third = mayAskCopy(b); window.__r = b; return { ...a, later, third }; });
  check('B11 a failed lookup falls back to words, tries once more later, then rests', !again.asked && again.later && !again.third && /hookline">\S/.test(again.fall), JSON.stringify(again));
  OL = 'up';

  /* ---------- B14 filter ---------- */
  const cf = await page.evaluate(() => { const H = t => heldOff({ title: t, tags: [] }), byT = t => CATALOG.find(b => b.title.startsWith(t));
    return { miss: ['A Song of Ice and Fire', 'Mark of the Lion Trilogy', 'The Frog and Toad Treasury', 'One Piece, Volume 38', "Dr. Seuss's Green Eggs and Ham: For Soprano, Boy Soprano, and Orchestra", 'The Iliad/The Odyssey', 'Janet Evanovich Three and Four Two-Book Set', 'Saga, Vol. 2', 'ESV Study Bible', 'Jesus the Christ', 'The Book of Mormon', 'Holy Bible'].filter(t => !H(t) || byT(t) && !heldOff(byT(t))),
      over: ['11/22/63', 'The Complete Maus', 'The New York Trilogy', 'Saga, Vol. 1', 'Magic Kingdom For Sale/Sold', 'The Looming Tower: Al-Qaeda and the Road to 9/11', 'The 80/20 Principle', 'Zealot: The Life and Times of Jesus of Nazareth', 'The Gnostic Gospels', 'A History of God', 'The Poisonwood Bible', 'The Cake Bible', 'A Game of Thrones', 'For Whom the Bell Tolls', 'Misquoting Jesus', 'Songbook'].filter(H),
      sell: CATALOG.filter(b => b.sell && heldOff(b)).map(b => b.title), find: localSearch('a song of ice and fire').length > 0 }; });
  check('B14 the QA examples and their kind are held off', !cf.miss.length, cf.miss.join('; '));
  check('B14 real books pass, none of our own picks is held, held books stay findable', !cf.over.length && !cf.sell.length && cf.find, [...cf.over, ...cf.sell].join('; '));

  /* ---------- B15 bookplate ---------- */
  await reset();
  const pt = await page.evaluate(async () => { const first = BY[rankAll()[0]].title, last = rankAll().at(-1); toggleFave(last); bookplate(plateFour()); const sheet = document.querySelector('.plate-trait').textContent;
    const drawn = [], f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function(t, ...a){ drawn.push(t); return f.call(this, t, ...a); };
    await plateBlob(plateFour()); CanvasRenderingContext2D.prototype.fillText = f; return { first, sheet, png: drawn.find(t => /Top of the shelf/.test(t)), pinned: BY[plateFour()[0]].title }; });
  check('B15 the plate and its PNG name the overall #1, whatever is pinned', pt.sheet.endsWith(pt.first) && pt.png.endsWith(pt.first) && pt.pinned !== pt.first, JSON.stringify(pt));

  /* ---------- B16 + B17 numbers ---------- */
  const nm = await page.evaluate(() => { const g = BY['a-gentleman-in-moscow'], dem = CATALOG.find(b => b.title === 'Demon Copperhead'), cer = CATALOG.find(b => b.title === 'The House in the Cerulean Sea');
    const bad = CATALOG.filter(b => b.isbn13 && b.isbn10 && isbn13of(b.isbn10) !== b.isbn13 && !ISBN_OK.has(b.isbn13)).filter(b => coverCandidates(b).some(u => u.includes(b.isbn13))).length;
    const live = CATALOG.filter(b => b.live_ratings), L = buyLinks(cer), q = encodeURIComponent('The House in the Cerulean Sea TJ Klune').replace(/'/g, '%27');
    const stores = b => { const l = buyLinks(b); return [l.paper, l.bookshop, ...l.used.map(u => u.url)].join(' '); };
    return { g: coverCandidates(g).at(-1), bad, liveDirect: live.filter(b => stores(b).includes(b.isbn13)).length, liveCov: live.filter(b => coverCandidates(b).some(u => /isbn/.test(u))).length, n: live.length,
      shop: L.bookshop, abe: L.used[0].url, thrift: L.used[1].url, a: cer.author, direct: stores(g), odd: buyLinks({ id: 'x', title: 'Q&A #1: "Why?"', author: "O'Neil" }), gr: coverCandidates({ id: 'gr1', gr: true, isbn13: '9780000000002' }).length }; });
  check('B16 A Gentleman in Moscow\'s fallback cover uses its own number', nm.g.includes('9780670026197') && !nm.g.includes('9780670026203'), nm.g);
  check('B16 no book anywhere asks for a cover by its rounded number', nm.bad === 0 && nm.liveCov === 0 && nm.gr === 1, nm.bad);
  check('B17 the 90 post-2017 picks never link by their stored number', nm.n === 90 && nm.liveDirect === 0, nm.liveDirect);
  const eq = encodeURIComponent(`The House in the Cerulean Sea ${nm.a}`);
  check('B17 they search each store by title and author', nm.shop === `https://bookshop.org/search?keywords=${eq}` && nm.abe === `https://www.abebooks.com/servlet/SearchResults?kn=${eq}` && nm.thrift === `https://www.thriftbooks.com/browse/?b.search=${eq}`, nm.shop);
  check('B17 a trusted number still goes straight there', (nm.direct.match(/9780670026197/g) || []).length === 3 && /\/dp\/0670026190/.test(nm.direct));
  check('B17 odd titles are encoded', nm.odd.bookshop.endsWith("Q%26A%20%231%3A%20%22Why%3F%22%20O%27Neil"), nm.odd.bookshop);

  /* ---------- B18 quotes ---------- */
  await reset();
  const qt = await page.evaluate(() => { const nb = CATALOG.find(b => b.sell && specific(b.tags).length), t = specific(nb.tags)[0], b = CATALOG.find(x => x.id !== nb.id && !known(x.id) && (x.tags || []).includes(t));
    if(!readSet().has(nb.id)) S.tiers.loved.push(nb.id);
    const Q = s => { S.notes = { [nb.id]: { text: s, d: 1 } }; rebuildProfile(); const q = noteQuoteFor(b); return q ? q.tease.replace(/<[^>]+>/g, '') : null; };
    return { x: Q('x'), good: Q('good'), clause: Q('strange and quietly devastating'), sent: Q('The sentences were gorgeous and I could not put it down'), it: Q('it was devastating and brilliant') }; });
  check('B18 one letter, or one word, is never quoted', qt.x === null && qt.good === null);
  check('B18 a clause sits in the sentence', /You called .+ “strange and quietly devastating\.” /.test(qt.clause), qt.clause);
  check('B18 a sentence gets the colon', /You said of .+: “The sentences were gorgeous and I could not put it down\.” /.test(qt.sent) && /You said of/.test(qt.it), qt.sent);
  check('B18 no em-dash in either', !/—/.test(qt.clause + qt.sent));
  await reset();
  await page.evaluate(() => { S.notes = {}; ['the-night-circus', 'never-let-me-go'].forEach((i, k) => S.notes[i] = { text: ['strange and quietly devastating', 'tender in a way that hurts'][k], d: 1 }); rebuildProfile(); buildDeck(); render(); });
  const lead = {}; 
  for(const t of ['foryou', 'literary', 'fantasy', 'sci-fi', 'romance', 'foryou']){ await page.evaluate(t => document.querySelector(`[data-m="${t}"],[data-g="${t}"]`).click(), t); await W(250);
    const x = await page.evaluate(() => (document.querySelector('.deck .card:last-child .cfront').textContent.match(/“[^”]+”/) || [''])[0]); if(x) lead[x] = (lead[x] || 0) + 1; }
  check('B18 the same quote never opens two tabs in one session', Object.keys(lead).length >= 1 && Object.values(lead).every(n => n === 1), JSON.stringify(lead));

  /* ---------- B19 service worker ---------- */
  const src = fs.readFileSync('/home/user/folio/sw.js', 'utf8');
  const store = new Map(), H = {}; let net = 0, reply;
  const cache = { match: async r => store.get(r.url), put: async (r, v) => { store.delete(r.url); store.set(r.url, v); }, keys: async () => [...store.keys()].map(url => ({ url })), delete: async k => store.delete(k.url) };
  vm.runInNewContext(src, { URL, Promise, Math, location: { origin: 'https://x' }, caches: { open: async () => cache }, fetch: async () => { net++; return reply; }, self: { addEventListener: (k, f) => H[k] = f } });
  const get = async (url, m = 'no-cors') => { let out; const w = []; H.fetch({ request: { url, mode: m }, respondWith: p => out = p, waitUntil: p => w.push(p) }); const r = await out; await Promise.all(w); return r; };
  const R = (type, ok) => ({ type, ok, clone(){ return this; } });
  reply = R('opaque', false); const U = 'https://images.gr-assets.com/a.jpg'; await get(U); await get(U);
  check('B19 an opaque cover is kept and replayed', net === 1 && store.has(U));
  reply = R('cors', true); const cr = await get(U, 'cors');
  check('B19 …but never handed to a CORS request (the bookplate canvas)', cr.type === 'cors' && net === 2 && store.get(U).type === 'cors');
  reply = R('cors', false); await get('https://covers.openlibrary.org/bad.jpg'); check('B19 a readable failure is not kept', !store.has('https://covers.openlibrary.org/bad.jpg'));
  reply = R('opaque', false); for(let i = 0; i < 260; i++) await get(`https://images.gr-assets.com/${i}.jpg`);
  check('B19 the cover cache stays bounded', store.size <= 240, store.size);
  check('shell cache bumped to v8 or later', +(src.match(/handed-shell-v(\d+)/) || [])[1] >= 8);

  /* ---------- New & notable card, for the eye ---------- */
  await page.evaluate(() => dropFreshCache()); await page.setViewportSize({ width: 390, height: 660 }); await reset(); await mode('fresh')(); await W(1200);
  await page.screenshot({ path: path.join(SHOTS, 'p-new-notable-390.png') });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; }); await W(200); await page.screenshot({ path: path.join(SHOTS, 'p-new-notable-light.png') });
  await page.setViewportSize({ width: 375, height: 667 }); await page.click('[data-m="mood"]'); await W(400); await page.click('.moodsheet [data-s]'); await page.click('#mgo'); await W(500); await page.screenshot({ path: path.join(SHOTS, 'p-mood-light-375.png') });
  check('no console errors', !errors.length, errors.slice(0, 4).join(' | '));
  console.log(checks.join('\n')); const f = checks.filter(c => c.startsWith('FAIL')).length;
  console.log(`${checks.length - f}/${checks.length} passed`);
  await browser.close(); srv.close(); process.exit(f ? 1 : 0);
})().catch(e => { console.log(checks.join('\n')); console.error('FATAL', e, errors); process.exit(2); });
