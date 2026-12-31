/* shelf-smoke: getting books in. Spines in a photo, the sorting sheet behind every bulk
   import, books owned at home, the shop on a book's page, and how little a save weighs. */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const { REPO, serve, mockOL } = require('./shelf-lib.js');
const PORT = 4571, sleep = ms => new Promise(r => setTimeout(r, ms));
// a reader's own shelf photo is private and never in the repo: the suite looks for it beside the rig
const FIX = process.env.SHELF_FIXTURES || '/tmp/claude-0/s/781349683690/scratchpad/fixtures';
const BAD = /\u2014|\btonight|\bevenings?\b|\bmorning|undefined|NaN|\[object/i;
const DOC = (n, title, author, x = {}) => ({ key: `/works/OL${n}W`, title, author_name: [author], first_publish_year: 2020, ratings_count: 5, ratings_average: 4.1, isbn: [], subject: ['Fiction'], ...x });
const SPINES = [['The Midnight Library', 'Matt Haig', '#14304a', '#ffe9a8'], ['Klara and the Sun', 'Kazuo Ishiguro', '#b8322a', '#fff'], ['Circe', 'Madeline Miller', '#111', '#e8a13a'],
  ['Quarterly Lanterns', 'Odile Brannock', '#f2ead6', '#222'], ['Project Hail Mary', 'Andy Weir', '#fafafa', '#15346b']];
const DOCS = [DOC(1, 'Quarterly Lanterns', 'Odile Brannock'), DOC(2, 'Summary of Quarterly Lanterns', 'Odile Brannock', { ratings_count: 90 }), DOC(3, 'Lanterns', 'Odile Brannock', { ratings_count: 900 }), DOC(4, 'Quarterly Lanterns', 'Someone Else', { ratings_count: 5000 })];
(async () => {
  const srv = await serve(PORT), browser = await chromium.launch(), checks = [], errors = [], copy = new Set();
  const check = (n, ok, x) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${n}${x !== undefined && x !== '' ? '  [' + String(x).slice(0, 420) + ']' : ''}`);
  const page = await browser.newPage({ viewport: { width: 390, height: 660 } });
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if(m.type() === 'error' && !/Failed to load/.test(m.text())) errors.push(m.text()); });
  const net = { docs: DOCS }, asked = await mockOL(page, net);
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => { try { return SHELVED_ALL; } catch(e){ return false; } });
  const put = (x = {}) => page.evaluate(x => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove());
    window.id = t => CATALOG.find(b => b.title === t).id;
    const L = l => (l || []).map(id);
    S = Object.assign(freshState(), { view: 'main', tab: 'you', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey() }, x.s || {});
    S.tiers = { loved: L(x.loved), fine: L(x.fine), nope: L(x.nope) }; S.saved = L(x.saved); S.dnf = L(x.dnf); L(x.owned).forEach(i => S.owned[i] = 1);
    resetWhyState(); rebuildProfile(); render(); }, x);
  const keep = async () => { const t = await page.evaluate(() => [...document.querySelectorAll('.sheet, .toast')].map(e => e.innerText).join('\n')); copy.add(t); return t; };
  const rows = () => page.$$eval('.trow', r => r.map(x => ({ t: x.querySelector('.t').textContent, d: x.querySelector('[data-d][aria-pressed="true"]')?.dataset.d, own: x.querySelector('.owntog').getAttribute('aria-pressed') === 'true' })));
  const photo = async (file, input = '#shelffile') => { await page.setInputFiles(input, file);
    await page.waitForFunction(() => { const h = document.querySelector('.sheet h2')?.textContent || ''; return h && !/Matching|One sec/.test(h); }, null, { timeout: 180000 }); await sleep(100); };
  const render = async (html, w, h) => { const g = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 }); await g.setContent(html); const b = await g.screenshot(); await g.close(); return { name: 'p.png', mimeType: 'image/png', buffer: b }; };
  const shelf = (turn, extra = '') => `<body style="margin:0;background:#8a6a48;font-family:Arial;display:flex;gap:4px;padding:16px;height:560px;box-sizing:border-box">${SPINES.map(([t, a, bg, fg]) =>
    `<div style="writing-mode:vertical-rl;${turn}background:${bg};color:${fg};width:78px;height:520px;display:flex;align-items:center;justify-content:space-between;padding:18px 0;box-sizing:border-box"><b style="font-size:29px">${t}</b><span style="font-size:19px">${a}</span></div>`).join('')}${extra}</body>`;

  /* ---------- 1. spines ---------- */
  for(const [how, turn] of [['top to bottom', ''], ['bottom to top', 'transform:rotate(180deg);']]){
    await put({ s: { view: 'build' } }); asked.length = 0;
    await photo(await render(shelf(turn), 470, 560));
    const r = await rows(), T = r.map(x => x.t).join('|');
    const carried = await page.evaluate(t => t.filter(x => CATALOG.some(b => b.title.split(':')[0] === x)), SPINES.map(s => s[0]));
    check(`spines ${how}: four of five books or better, and nothing that isn't there`, r.length >= 4 && r.every(x => SPINES.some(p => x.t.startsWith(p[0]))) && /Quarterly Lanterns/.test(T) && !/Summary/.test(T), T + ' of ' + carried.join());
    check(`spines ${how}: books we carry never go to Open Library`, !asked.some(q => /miller|haig|weir/i.test(q)), asked.join(' ; '));
    check(`spines ${how}: a photo lands on Want to, owned`, r.every(x => x.d === 'want' && x.own));
    const who = await page.evaluate(() => BY[[...document.querySelectorAll('.trow')].map(x => x.dataset.id).find(i => /Quarterly/.test(BY[i].title))].author);
    check(`spines ${how}: the author on the spine decides between twins`, who === 'Odile Brannock', who);
    await keep();
  }
  await put({ s: { view: 'build' } });
  await photo(await render(`<body style="margin:0;height:500px;background:repeating-linear-gradient(37deg,#887 0 9px,#a98 9px 21px,#665 21px 26px)"></body>`, 470, 500));
  const none = (await page.evaluate(() => document.querySelector('.sheet .inner').textContent)).replace(/\s+/g, ' ').trim(); await keep();
  check('no spines: says so plainly and offers another go', none.startsWith("We couldn't read any spines in this shot. Straight-on, good light, and close helps.") && /Try another photo/.test(none), none);
  await put({ s: { view: 'build' } });
  await page.evaluate(() => { matchPhoto([{ deg: 270, words: [['WALTER', 0], ['ISAACSON', 60]].map(([raw, x]) => ({ raw, n: plain(raw), c: 95, line: 1, x0: x, x1: x + 50, y: 40, h: 20 })) }], () => {}, [NO_SPINES, 'Straight-on, good light, and close helps.']); });
  await page.waitForFunction(() => /couldn't place/.test(document.querySelector('.triage h2')?.textContent || '')); await keep();
  check('nothing placed: the clean fragment, and another photo is one tap away', /^No luck with: Walter Isaacson\. Straight-on/.test((await page.textContent('#missline')).trim()) && await page.isVisible('.triage label:has-text("Try another photo")') && !await page.isVisible('#applyb'));
  const scr = await page.evaluate(() => { const W = (raws, line, c = 92) => raws.map((raw, i) => ({ raw, n: plain(raw), c, line, x0: i * 50, x1: i * 50 + 44, y: line * 90, h: 20 }));
    return spineScraps([...W(['pS', 'cuDETO', '.O', 't'], 1), ...W(['a', 't', 'PRACTICAL', '&', '\u00a9', 'omar', 'i,'], 2), ...W(['WALTER', 'ISAACSON'], 3), ...W(['Walter', 'Isaacson'], 4, 60), ...W(['PENGUIN', 'BOOKS'], 5), ...W(['xqzt', 'House'], 6)].filter(w => w.n), []); });
  check('the "no luck" line never repeats noise', scr.join('|') === 'Walter Isaacson', scr.join('|'));
  const strict = await page.evaluate(() => { const W = (t, line, o = {}) => t.split(' ').map((raw, i) => ({ raw, n: plain(raw), c: 95, line, x0: i * 60, x1: i * 60 + 50, y: line * 30, h: 24, ...o }));
    const T = ws => spinesHere(ws).map(c => c.b.title + ' / ' + c.b.author);
    return { body: T(W('THE BODY', 1)), wrong: T([...W('THE BODY', 1), ...W('CAL NEWPORT', 2)]), right: T([...W('THE ROSlE PROJECT', 1), ...W('GRAEME SIMSI0N', 2)]), alone: T(W('THE SILENT PATIENT', 1)), part: T(W('READ THE SILENT PATIENT GROUP', 1)), far: T([...W('CIRCE', 1), ...W('MADELINE MILLER', 9)]) }; });
  check('a common title alone, or with another author, is nobody\'s book', !strict.body.length && !strict.wrong.length, JSON.stringify(strict));
  check('a letter lost to the camera still finds the book', /Rosie Project/.test(strict.right.join()));
  check('a title without its author counts only whole and on its own', !strict.part.length && !strict.far.length);

  /* ---------- 2. the real photo ---------- */
  const shots = fs.existsSync(FIX) ? fs.readdirSync(FIX).filter(f => /^shelf-.*\.jpe?g$/i.test(f)) : [];
  if(!shots.length) console.log('SKIPPED: no shelf photo in ' + FIX + ' (it is private and lives outside the repo)');
  for(const f of shots){
    const base = path.join(FIX, f.replace(/\.jpe?g$/i, '')), want = JSON.parse(fs.readFileSync(base + '.expected.json')).named;
    net.docs = JSON.parse(fs.readFileSync(base + '.ol.json')); await put({ s: { view: 'build' } });
    await photo(path.join(FIX, f));
    const got = await page.$$eval('.trow', r => r.map(x => [BY[x.dataset.id].title, BY[x.dataset.id].author]));
    const is = ([t, a], [T, A]) => T.includes(t) && A.includes(a), hit = want.filter(w => got.some(g => is(w, g))), wrong = got.filter(g => !want.some(w => is(w, g)));
    const miss = await page.textContent('#missline'); await keep();
    check('real photo: 6 or more of the 10 named books', hit.length >= 6, `${hit.length}: ${hit.map(x => x[0]).join(', ')}`);
    check('real photo: not one false match', !wrong.length, JSON.stringify(wrong));
    const lex = await page.evaluate(m => m.replace(/^No luck with: |\.$/g, '').split(/,? +/).filter(Boolean).every(w => /^[A-Z]?[a-z]+$/.test(w) && lexicon().has(plain(w))), miss);
    check('real photo: nothing garbled in the message', !miss || lex, miss);
    net.docs = DOCS;
  }

  /* ---------- 3. sorting ---------- */
  const list = (body, input = '#dropfile2') => page.setInputFiles(input, { name: 'l.txt', mimeType: 'text/plain', buffer: Buffer.from(body) });
  await put({ loved: ['Emma'], owned: ['Dune'] });
  await list('Dune\n1984\nBeloved\nEmma\nPiranesi\n'); await page.waitForSelector('#applyb', { state: 'visible' });
  let r = await rows(); await keep();
  check('a list lands on Want to, not owned unless it already was', r.filter(x => x.t !== 'Emma').every(x => x.d === 'want') && r.filter(x => x.own).map(x => x.t).join() === 'Dune', JSON.stringify(r));
  check('a book already read has nothing to sort', r.find(x => x.t === 'Emma').d === undefined);
  const row = t => page.locator('.trow', { has: page.locator(`.t:text-is("${t}")`) });
  await row('1984').locator('[data-d="skip"]').click(); await page.click('#readall');
  r = await rows();
  check('Mark all leaves a skipped row skipped', r.find(x => x.t === '1984').d === 'skip' && ['Dune', 'Beloved', 'Piranesi'].every(t => r.find(x => x.t === t).d === 'read'));
  await row('Beloved').locator('[data-d="want"]').click(); await row('Beloved').locator('.owntog').click(); await keep();
  check('the button counts what will be added', await page.textContent('#applyb') === 'Add 3 books');
  await page.click('#applyb'); await sleep(150); await keep();
  let st = await page.evaluate(() => ({ fine: S.tiers.fine.map(i => BY[i].title).sort().join(), q: queueCount(), saved: S.saved.map(i => BY[i].title).join(), own: Object.keys(S.owned).map(i => BY[i].title).sort().join(), sheet: !!document.querySelector('.sheet') }));
  check('read joins Fine and the duel queue, want goes to Saved, skip goes nowhere', st.fine === 'Dune,Piranesi' && st.q >= 1 && st.saved === 'Beloved' && !st.sheet, JSON.stringify(st));
  check('ownership is kept per book, read or not', st.own === 'Beloved,Dune', st.own);
  await page.reload(); await page.waitForFunction(() => { try { return SHELVED_ALL; } catch(e){ return false; } });
  check('owned survives a reload', await page.evaluate(() => Object.keys(S.owned).length === 2));
  const mig = await page.evaluate(() => { const o = JSON.parse(localStorage.getItem('folio-v1')); delete o.owned; localStorage.setItem('folio-v1', JSON.stringify(o)); restore(); const a = JSON.stringify(S.owned); S.owned = { x: 1 }; const b = readBackup(packBackup()).owned.x; S.owned = {}; return [a, b]; });
  check('an older install gets an empty owned set, and a backup carries it', mig[0] === '{}' && mig[1] === 1);

  // a skipped or abandoned stranger leaves nothing behind
  await put(); await list('Quarterly Lanterns by Odile Brannock\nDune\n'); await page.waitForSelector('#applyb', { state: 'visible' });
  const ex = () => page.evaluate(() => Object.keys(S.extra).length); const before = await ex();
  await row('Quarterly Lanterns').locator('[data-d="skip"]').click(); await page.click('#applyb'); await sleep(100);
  check('a skipped book from outside is forgotten', before === 1 && await ex() === 0);

  // Goodreads
  const CSV = 'Book Id,Title,Author,My Rating,Average Rating,ISBN13,Exclusive Shelf\n1,1984,George Orwell,5,4.1,,read\n2,Dune,Frank Herbert,2,4.2,,read\n3,Circe,Madeline Miller,0,4.2,,currently-reading\n4,Emma,Jane Austen,0,4.0,,to-read\n';
  await put(); await page.setInputFiles('#grfile2', { name: 'g.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) }); await page.waitForSelector('#applyb', { state: 'visible' });
  r = await rows(); await keep();
  check('Goodreads: read is Read it, reading and to-read are Want to, owned off', r.map(x => x.t + ':' + x.d + ':' + x.own).join() === '1984:read:false,Dune:read:false,Circe:want:false,Emma:want:false', JSON.stringify(r));
  await page.click('#applyb'); await sleep(150); await keep();
  st = await page.evaluate(() => ({ l: S.tiers.loved.map(i => BY[i].title).join(), n: S.tiers.nope.map(i => BY[i].title).join(), s: S.saved.map(i => BY[i].title).join(), q: queueCount(), g: S.grImported }));
  check('Goodreads: stars still set the shelf, and reading queues ahead', st.l === '1984' && st.n === 'Dune' && st.s === 'Circe,Emma' && st.q === 0 && st.g, JSON.stringify(st));
  await page.setInputFiles('#grfile2', { name: 'g.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) }); await sleep(200);
  check('Goodreads: the same file twice says there is nothing new', /Nothing new/.test(await page.textContent('.toast')) && !await page.$('.sheet')); await keep();

  /* ---------- 4. where owned shows ---------- */
  await put({ loved: ['Emma'], saved: ['Dune', '1984', 'Beloved'], owned: ['Dune', '1984', 'Beloved'], s: { tab: 'saved' } });
  // once a row: the quiet tag, or the line on the top book when being at home is why it's there
  const homes = () => page.evaluate(() => [...document.querySelectorAll('.nsrows .rowb')].map(r => [BY[r.dataset.id].title, [...r.querySelectorAll('.owntag, .pilewhy')].map(e => e.textContent.trim()).filter(t => /^On your shelf( at home, ready when you are\.)?$/.test(t)).length]));
  let hm = await homes(); check('Saved rows wear a quiet tag', hm.length === 3 && hm.every(x => x[1] === 1) && await page.$$eval('.nsrows .owntag', x => x.length) >= 2, JSON.stringify(hm));
  await page.evaluate(() => { delete S.owned[id('Dune')]; render(); });
  hm = await homes(); check('and only the owned ones do', hm.length === 3 && hm.every(x => x[1] === (x[0] === 'Dune' ? 0 : 1)), JSON.stringify(hm));
  const mood = await page.evaluate(() => { S.owned[id('Dune')] = 1; const w = moodRead('something like Dune Messiah').picks, all = moodRead('a desert planet').picks.concat(moodRead('sand and spice').picks, moodRead('dystopia').picks, moodRead('classic science fiction').picks);
    return { own: all.filter(p => ownedUnread(p.b.id)).map(p => p.b.title + ': ' + p.why), rest: all.filter(p => !ownedUnread(p.b.id)).some(p => /at home/.test(p.why)) }; });
  mood.own.forEach(x => copy.add(x));
  check('Mood reaches for books they own and says so', mood.own.length > 0 && mood.own.every(x => / Already on your shelf at home\.$/.test(x)) && !mood.rest, mood.own.join(' | '));
  await page.evaluate(() => readerFile()); const rf = await keep();
  check('Reader file counts three owned and unread', /You own 3 books you haven't read\./.test(rf));
  await page.evaluate(() => { delete S.owned[id('Dune')]; readerFile(); });
  check('and stays quiet under three', !/You own/.test(await page.evaluate(() => [...document.querySelectorAll('.sheet')].pop().textContent)));
  const undo = await page.evaluate(() => { const i = id('1984'), sn = removeBook(i), gone = !S.owned[i]; restoreShelf(sn); return gone && !!S.owned[i]; });
  check('removing a book forgets it was owned; undo remembers', undo);

  /* ---------- 5. the shop on a book's page ---------- */
  const open = t => page.evaluate(t => { document.querySelectorAll('.sheet,.sheetveil').forEach(x => x.remove()); openSheet(BY[id(t)]); }, t);
  const fm = () => page.$$eval('.sheet .fmts a', a => a.map(x => [x.dataset.fmt, x.getAttribute('href')]));
  const AISLES = { paper: /\/s\?k=.*&i=stripbooks/, ebook: /\/s\?k=.*&i=digital-text/, audio: /\/s\?k=.*&i=audible/ };
  const good = (f, order) => f.map(x => x[0]).join() === order && f.every(([k, h]) => AISLES[k].test(h) || k === 'paper' && /\/dp\/\d{9}[\dX]/.test(h));
  const SECOND = await page.evaluate(() => CATALOG.find(b => !CURATED.has(b.id) && !trustedIsbn(b) && !heldOff(b)).title);
  await put({ loved: ['Dune'], fine: ['Emma'], nope: ['1984'], dnf: ['Beloved'], saved: ['Circe', SECOND], owned: ['Circe'], s: { tab: 'saved' } });
  for(const t of ['Dune', 'Emma', '1984', 'Beloved']){ await open(t);
    const v = await page.evaluate(() => ({ shop: [...document.querySelectorAll('.sheet #buy, .sheet .prices, .sheet .pledge')].some(e => e.offsetParent), link: document.querySelector('.quietacts #againb')?.textContent }));
    await page.click('#againb'); await sleep(60);
    const o = await page.evaluate(() => ({ shop: ['#buy', '.prices', '.pledge'].every(q => document.querySelector('.sheet ' + q).offsetParent), x: document.querySelector('#againb').getAttribute('aria-expanded') })), f = await fm(); await keep();
    await page.click('#againb');
    check(`${t} is shelved: no shop, one quiet link that opens it`, !v.shop && v.link === 'Buy it again, or as a gift' && o.shop && o.x === 'true' && good(f, 'paper,ebook,audio') && !await page.isVisible('.sheet #buy'), JSON.stringify([v, o, f])); }
  await open(SECOND);
  let f = await fm();
  check('a saved book: Paper, Ebook and Audio, each in its own aisle', good(f, 'paper,ebook,audio') && AISLES.paper.test(f[0][1]) && await page.isVisible('.sheet #buy') && !await page.$('#againb'), JSON.stringify(f));
  await page.evaluate(() => document.querySelectorAll('.sheet,.sheetveil').forEach(x => x.remove()));
  await page.locator('.nsrows .rowb:not(:has(.owntag, .pilewhy svg)) .buychip').click(); await sleep(200);
  check('the Saved row\'s bag opens the same three', good(await fm(), 'paper,ebook,audio'));
  await open('Circe'); f = await fm(); const lead = await page.evaluate(() => [document.querySelector('.sheet .prow.hero small').textContent, getComputedStyle(document.querySelector('[data-fmt="paper"]')).color !== getComputedStyle(document.querySelector('[data-fmt="audio"]')).color]); await keep();
  check('owned on paper: Audio leads, Paper steps back', good(f, 'audio,ebook,paper') && lead[0] === 'you have the paper copy' && lead[1], JSON.stringify([f, lead]));
  await open('The Hobbit'); check('an unshelved book keeps the full shop', good(await fm(), 'paper,ebook,audio') && await page.isVisible('.sheet .pledge') && !await page.$('#ownb'));
  for(const w of [320, 375, 390]) for(const th of ['dark', 'light']){ await page.setViewportSize({ width: w, height: 660 }); await page.evaluate(t => setTheme(t), th);
    for(const t of ['Circe', 'The Hobbit']){ await open(t); await page.evaluate(() => document.querySelector('#buy').scrollIntoView()); const fit = await page.evaluate(() => { const box = document.querySelector('.prow.hero').getBoundingClientRect(), a = [...document.querySelectorAll('.sheet .fmts a')].map(x => x.getBoundingClientRect());
        return a.every((r, i) => r.left >= box.left && r.right <= box.right && r.height < 44 && Math.abs(r.top - a[0].top) < 1 && (!i || r.left >= a[i - 1].right)) && document.querySelector('.sheet .inner').scrollWidth <= document.querySelector('.sheet .inner').clientWidth; });
      check(`${w} ${th}: the three chips sit in one row for ${t}`, fit); } }
  await page.setViewportSize({ width: 390, height: 660 }); await page.evaluate(() => setTheme('dark'));

  /* ---------- 6. a save is a whisper ---------- */
  const w = await page.evaluate(() => { const fresh = x => { S = Object.assign(freshState(), { view: 'main', askSeen: ASKS.map(a => a.id), salt: 'abc', lastVisit: todayKey() }, x); FRESH = []; resetWhyState(); rebuildProfile(); };
    const sf = CATALOG.filter(b => has(b, 'sci-fi') && !heldOff(b)).slice(0, 5).map(b => b.id), T = t => S.tagW[t] || 0, out = {};
    fresh({ tiers: { loved: sf.slice(0, 1), fine: [], nope: [] } }); out.loved = T('sci-fi');
    out.saves = [1, 2, 3, 4, 5].map(n => { fresh({ saved: sf.slice(0, n) }); return T('sci-fi'); });
    // ten books read, then thirty unread ones of another kind scanned in at once
    const read = ['1984', 'Dune', 'The Martian', 'Fahrenheit 451', 'Brave New World', 'Neuromancer', 'Foundation', "Ender's Game", 'The Left Hand of Darkness', 'Snow Crash'].map(t => CATALOG.find(b => b.title.startsWith(t) && has(b, 'sci-fi'))?.id).filter(Boolean);
    const rom = CATALOG.filter(b => has(b, 'romance') && !has(b, 'sci-fi', 'fantasy', 'dystopia', 'classic') && !heldOff(b)).slice(0, 30).map(b => b.id);
    const top = () => { buildDeck(); const c = S.deck.filter(i => BY[i]).slice(0, 10).map(i => BY[i]); return { sf: c.filter(b => has(b, 'sci-fi', 'dystopia', 'fantasy')).length, rom: c.filter(b => has(b, 'romance') && !has(b, 'sci-fi', 'dystopia', 'fantasy')).length, n: c.length, t: c.map(b => b.title).join('; ') }; };
    const tiers = () => ({ loved: [...read], fine: [], nope: [] });
    fresh({ tiers: tiers() }); out.before = top(); const ax0 = [...S.ax];
    fresh({ tiers: tiers(), saved: rom, owned: Object.fromEntries(rom.map(i => [i, 1])) }); out.after = top(); out.w = [T('sci-fi'), T('romance'), read.length, rom.length]; out.ax = Math.max(...S.ax.map((v, i) => Math.abs(v - ax0[i])));
    // evidence: a read neighbor and a saved one, equally close
    const twin = { ...BY[read[1]], id: 'twin', title: 'Twin Moons', author: 'Nobody Atall' }; delete twin._fp; delete twin._sn; BY.twin = twin;
    const cites = b => evidenceOptions(b).filter(x => x.kind === 'neighbor');
    fresh({ tiers: { loved: [read[1]], fine: [], nope: [] }, saved: ['twin'] });
    const cand = CATALOG.find(b => !known(b.id) && !heldOff(b) && cites(b).length > 1); out.cand = cand?.title;
    out.lead = cites(cand).map(x => x.cites[0] + ':' + x.say[0]);
    fresh({ saved: ['twin'] }); out.only = cites(cand).map(x => x.say[1].join(' ')).join(' '); delete BY.twin; out.read1 = read[1];
    return out; });
  check('four or five saves weigh what one loved book does', w.saves[2] < w.loved && w.saves[4] >= w.loved * .85 && w.saves[0] < w.loved * .35, JSON.stringify([w.loved, w.saves]));
  check('ten read, thirty saved at once: the deck still follows what was read', w.w[2] >= 8 && w.w[3] === 30 && w.after.n >= 8 && w.after.sf >= 7 && w.after.rom <= 2 && w.w[1] < w.w[0] * .5, JSON.stringify([w.w, w.before, w.after]));
  check('and the axes barely move', w.ax < .12, w.ax);
  check('of two alike, the read book is cited before the saved one', w.lead[0] === w.read1 + ':neighbor' && w.lead.some(x => x === 'twin:queue'), w.lead.join());
  check('a saved book may still be cited alone', /It would sit well beside <b>Twin Moons<\/b> on your saved list/.test(w.only.replace(/<span[^>]*>|<\/span>/g, '')));

  const bad = [...copy].flatMap(t => t.split('\n')).filter(l => BAD.test(l));
  check('copy: no em-dashes, no time of day, nothing unfilled', copy.size > 12 && !bad.length, bad.join(' | '));
  check('no console errors', !errors.length, errors.join(' | '));
  console.log(checks.join('\n')); const bads = checks.filter(c => c.startsWith('FAIL')).length;
  console.log(bads ? `SHELF-SMOKE FAIL (${bads})` : `SHELF-SMOKE PASS (${checks.length})`);
  await browser.close(); srv.close(); process.exit(bads ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
