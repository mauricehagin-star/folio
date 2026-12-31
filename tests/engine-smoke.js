/* engine-smoke: Round E. Author affinity (boost, decay, whisper, negative lean, dealer guard,
   why-lines, prose praise, reader file), the rebuilt ISBN column, the editorial backfill. */
const { chromium, srv, wire, fs } = require('./deck-lib.js');
const PORT = 4396, APP = '/home/user/folio/';
const checks = [], errors = [];
const check = (n, ok, x = '') => checks.push(`${ok ? 'PASS' : 'FAIL'} ${n}${x !== '' && x !== undefined ? `  [${x}]` : ''}`);
const BAD = /\u2014|\btonight|\bevenings?\b|undefined|NaN|\[object|\ba <b>[aeiou]/i;
(async () => {
  /* ---------- the data, no browser needed ---------- */
  const ean = c => c + (10 - [...c].reduce((a, x, i) => a + +x * (i % 2 ? 3 : 1), 0) % 10) % 10;
  const ok13 = s => /^97[89]\d{10}$/.test(s || '') && ean(s.slice(0, 12)) === s;
  const ok10 = s => /^\d{9}[\dX]$/.test(s || '') && [...s].reduce((a, c, i) => a + (c === 'X' ? 10 : +c) * (10 - i), 0) % 11 === 0;
  const J = f => JSON.parse(fs.readFileSync(APP + f, 'utf8')), all = {};
  for(const f of ['books.json', 'catalog2.json']){
    const B = all[f] = J(f), ten = B.filter(b => ok10(b.isbn10));
    const off = ten.filter(b => b.isbn13 !== ean('978' + b.isbn10.slice(0, 9)));
    check(`${f}: every row with a valid isbn10 carries the isbn13 that goes with it`, !off.length && ten.length > 100, `${ten.length} of ${B.length} rows, ${off.length} off`);
    check(`${f}: every isbn13 passes EAN-13`, B.every(b => !b.isbn13 || ok13(b.isbn13)), `${B.filter(b => b.isbn13).length} numbers, ${B.length - ten.length} rows with no valid isbn10`);
    const n = B.map(b => b.isbn13).filter(Boolean);
    check(`${f}: no number is shared by two books`, new Set(n).size === n.length);
  }
  const by = Object.fromEntries(Object.values(all).flat().map(b => [b.id, b]));
  check('known fixes: Dracula, Dune, Never Let Me Go, Divergent', by.dracula.isbn13 === '9780393970128' && by.dune.isbn13 === '9780340839935' && by['never-let-me-go'].isbn13 === '9781400078776' && by['divergent-roth'].isbn13 === '9780062024039',
    [by.dracula.isbn13, by.dune.isbn13].join());
  const ed = J('editorial.json');
  check('editorial: 15 picks, 14 with their Open Library work, valid numbers throughout', ed.length === 15 && ed.filter(b => /^OL\d+W$/.test(b.olid || '')).length === 14 && ed.every(b => b.isbn13 ? ok13(b.isbn13) && ok10(b.isbn10) && ean('978' + b.isbn10.slice(0, 9)) === b.isbn13 : !b.isbn10));
  check('editorial: Jared Diamond wrote Profits, Prophets, Coaches, and Kings', ed.some(b => b.title === 'Profits, Prophets, Coaches, and Kings' && b.author === 'Jared Diamond'));

  await new Promise(r => srv.listen(PORT, r));
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 390, height: 660 } });
  const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message)); await wire(page);
  await page.addInitScript(() => { if(!localStorage.getItem('seen')){ localStorage.setItem('seen', 1); localStorage.setItem('old-desc-v2', '{"i9780000000000":"x"}'); localStorage.setItem('handed-isbn-ok-v1', '["9780000000000"]'); } });
  const load = async () => { await page.goto(`http://localhost:${PORT}/`); await page.waitForFunction(() => { try { return CATALOG.length > 9000; } catch(e){ return false; } }); };
  await load();
  check('caches keyed by the old numbers are gone', await page.evaluate(() => !localStorage.getItem('old-desc-v2') && !localStorage.getItem('handed-isbn-ok-v1') && !ISBN_OK.size));
  await page.evaluate(() => { window.put = x => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove());
      S = Object.assign(freshState(), { view: 'main', tab: 'discover', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey() }, x);
      QUOTED.clear(); FACED = null; LAST_SWIPE = null; resetWhyState(); rebuildProfile(); refreshTasteTitle(); };
    window.kin = id => CATALOG.filter(b => leanKey(b) === leanKey(BY[id]) && b.id !== id && !heldOff(b)).sort((a, z) => tasteScore(z) - tasteScore(a));
    window.T = (l = [], f = [], n = []) => ({ loved: l, fine: f, nope: n }); });

  /* ---------- the lean ---------- */
  const a = await page.evaluate(() => {
    const id = 'never-let-me-go', k = leanKey(BY[id]), out = {}, B = b => authorBoost(b, false);
    put({ tiers: T([id]) }); let s = kin(id); out.n = s.length; out.loved = s.slice(0, 4).map(B); out.whole = score(s[0]) - tasteScore(s[0]); out.wild = authorBoost(s[0], true);
    out.other = authorBoost(CATALOG.find(b => leanKey(b) !== k), false);
    put({ tiers: T([], [id]) }); s = kin(id); out.fine = s.slice(0, 2).map(B);
    put({ tiers: T([], [], [id]) }); s = kin(id); out.nope = s.slice(0, 3).map(B); out.nopeWild = authorBoost(s[0], true);
    put({ dnf: [id] }); s = kin(id); out.dnf = s.slice(0, 3).map(B);
    put({ tiers: T([id]) }); s = kin(id); const first = s[0].id, second = s[1].id;
    S.saved = [first]; rebuildProfile(); out.saved = B(BY[second]);
    S.saved = []; S.passes = [first]; rebuildProfile(); out.passed = B(BY[second]);
    S.passes = []; S.tiers.fine = [first]; rebuildProfile(); out.read = [B(BY[second]), AUTHOR.lean.get(k).w];
    put({ tiers: T([id]), dnf: [first] }); out.mixed = AUTHOR.lean.get(k).w;
    put({ tiers: T(CATALOG.filter(b => b.author === 'Stephen King').slice(0, 12).map(b => b.id)) }); out.cap = Math.max(...[...AUTHOR.lean.values()].map(x => x.w));
    put({ tiers: T([CATALOG.find(b => b.author === 'Anonymous').id]) }); out.anon = AUTHOR.lean.size;
    return out;
  });
  const near = (x, y) => Math.abs(x - y) < 1e-9;
  check('a loved author lifts an unread sibling, and score() carries it', a.loved[0] > .2 && near(a.whole, a.loved[0]), a.loved.join());
  check('the lift halves for the second book and again for the third', near(a.loved[1], a.loved[0] / 2) && near(a.loved[2], a.loved[0] / 4));
  check('nobody else is lifted', a.other === 0);
  check('Fine is a whisper: some, but under a third of Loved', a.fine[0] > 0 && a.fine[0] < a.loved[0] / 3 && near(a.fine[1], a.fine[0] / 2), a.fine.join());
  check('Not for me leans the other way, on every sibling alike', a.nope.every(x => x < 0 && near(x, a.nope[0])) && a.nopeWild < 0, a.nope.join());
  check('setting a book down leans harder than Not for me', a.dnf.every(x => x < a.nope[0]), a.dnf.join());
  check('a surprise is never more of a loved author', a.wild === 0);
  check('a saved or passed sibling keeps its place in line; a read one gives it up', near(a.saved, a.loved[1]) && near(a.passed, a.loved[1]) && a.read[0] > a.loved[0], [a.saved, a.passed, a.read[0]].join());
  check('one loved, one abandoned: the lean is gone', a.mixed < 0, a.mixed);
  check('twelve loved books still stay modest', a.cap <= 1.5, a.cap);
  check('"Anonymous" is not an author to follow', a.anon === 0);

  /* ---------- prose praise ---------- */
  const pr = await page.evaluate(() => {
    const id = 'never-let-me-go', k = leanKey(BY[id]), w = (t, tiers = T([id])) => { put({ tiers, notes: t ? { [id]: { text: t, d: 1 } } : {} }); return AUTHOR.lean.get(k).w; };
    const yes = ["The sentences.", "I loved the writing", "The plot dragged but the sentences are gorgeous.", "Couldn't get over the prose", "so beautifully written", "Her writing just glows"];
    const no = ["Loved the ending", "The writing was clumsy.", "I didn't love the prose", "Great story, hated the writing", "The writing was fine", "It was written in 1920", "A book about writing a book", "couldn't put it down"];
    const base = w('');
    return { base, yes: yes.filter(t => w(t) <= base), no: no.filter(t => w(t) !== base), nope: w("the sentences were lovely", T([], [], [id])) === w('', T([], [], [id])),
      boost: (() => { w("The sentences."); const x = authorBoost(kin(id)[0]); w(''); return x > authorBoost(kin(id)[0]); })(), works: (w("I loved the writing"), noteWorks(id, "I loved the writing")) };
  });
  check('praise for the prose strengthens its author', !pr.yes.length && pr.boost, pr.yes.join(' | '));
  check('a knock on the prose, or no word of it, does not', !pr.no.length && pr.nope, pr.no.join(' | '));
  check('the reader file knows such a note is at work', pr.works === true);

  /* ---------- the dealer still has the last word ---------- */
  const g = await page.evaluate(() => {
    const kings = CATALOG.filter(b => b.author === 'Stephen King' && !heldOff(b)).slice(0, 4).map(b => b.id), out = [];
    for(const t of [T(kings), T(['never-let-me-go', ...kings, 'norwegian-wood'].filter(id => BY[id])), T(['circe', 'dune', 'the-martian', 'never-let-me-go'])]) for(const m of ['foryou', 'genre']){
      put({ tiers: t, mode: m, genre: m === 'genre' ? 'horror' : null }); buildDeck();
      const au = S.deck.map(id => authorKey(BY[id])); let worst = 0;
      for(let i = 0; i < au.length; i++){ const w = au.slice(i, i + 5); worst = Math.max(worst, ...w.map(x => w.filter(y => y === x).length)); }
      out.push({ m, worst, sib: S.deck.filter(id => BY[id] && authorKin(BY[id]).length).length, n: au.length });
    }
    return out;
  });
  check('five Stephen Kings on the shelf: still one card per author in any five', g.every(x => x.worst === 1), JSON.stringify(g));
  check('and the loved author does turn up, without taking over', g[0].sib >= 1 && g[0].sib <= 5, g[0].sib);

  // the same rule over hands actually played, where wordless cards get swapped out as they come up
  const live = await page.evaluate(async () => { const bad = [];
    for(const [s, l] of [[2, ['into-thin-air', 'sapiens-a-brief-history-of-humankind']], [3, ['the-shining', 'circe']]]){
      put({ tiers: T(l), salt: 'p' + s }); buildDeck(); S.hand = { d: todayKey(), n: 0, free: true }; render(); const au = [];
      for(let i = 0; i < 24; i++){ const c = document.querySelector('.deck .card:last-child'), a = authorKey(BY[c.dataset.bid]); if(au.slice(-4).includes(a)) bad.push(i + ' ' + a); au.push(a); c._fly(i % 3 ? -1 : 1); await new Promise(r => setTimeout(r, 270)); } }
    return bad; });
  check('played for real, still no author twice in five', !live.length, live.join('; '));

  /* ---------- why-lines ---------- */
  const y = await page.evaluate(() => {
    const id = 'never-let-me-go', out = { lines: [], back: [], alone: [] };
    put({ tiers: T([id]) });
    const s = kin(id)[0], ev = b => evidenceOptions(b, { hunch: false }).find(o => o.kind === 'author');
    out.ev = ev(s)?.say[1]; out.A = s.author;
    const bk = tieCandidates(s, new Set()).find(o => o.kind === 'author'); out.bk = !!bk;
    for(let i = 0; i < 40; i++){ S.salt = 'r' + i; const e = phrase(s, ev(s)); out.lines.push(e.line); out.back.push(tieCandidates(s, new Set()).find(o => o.kind === 'author').html); }
    S.salt = 'abc';
    const bare = { id: 'bare', title: 'Untold', author: s.author, tags: [], axes: [.5,.5,.5,.5], desc: null, year: 2001, rating: 4.9, ratings_count: 9e5 };
    out.alone = [ev(bare), tieCandidates(bare, new Set()).find(o => o.kind === 'author')].filter(Boolean).length;
    out.tagged = !!ev({ ...bare, id: 'bare2', tags: ['literary'] }); out.copied = !!ev({ ...bare, id: 'bare3', desc: 'A long enough line of real jacket copy about the book.' });
    out.next = ev({ ...bare, id: 'b4', tags: ['fantasy'], series: 'Some Saga, #3' }).say[1].some(l => /different key|Same hands/.test(l));
    out.nf = ev({ ...bare, id: 'b5', tags: ['nonfiction'] }).say[1].join(' ');
    S.mutedAuthors = [s.author]; out.muted = !!ev(s); S.mutedAuthors = [];
    put({ tiers: T([], [id]) }); out.fine = !!ev(s); put({ tiers: T([id]), dnf: [s.id] }); out.soured = !!ev(kin(id)[1]);
    // every dealt card that names its author also says what the book is
    out.dealt = 0; out.thin = [];
    for(const t of [T([id]), T(['the-shining', 'circe']), T(['sapiens-a-brief-history-of-humankind', 'dune'])]) for(const m of ['foryou', 'genre']){
      put({ tiers: t, mode: m, genre: 'literary' }); buildDeck(); ensurePlan();
      S.deck.forEach(d => { const b = BY[d], e = PLAN.ev.get(d); if(e?.kind !== 'author') return; out.dealt++; if(!(hasCopy(b) || b.hook || b.tags.length)) out.thin.push(d);
        const w = whyHtml(b, { noBook: false }); if((w.match(new RegExp(b.author, 'g')) || []).length > 1) out.thin.push('twice:' + d); });
    }
    return out;
  });
  const flat = [...y.lines, ...y.back].join('\n');
  check('the approved lines are in play', (y.ev || []).includes(`This is <b>${y.A}</b> again, in a different key.`) && (y.ev || []).some(l => /^You loved <b>Never Let Me Go<\/b>\. Same hands, new story\.$/.test(l)));
  check('readers get different phrasings, front and back', new Set(y.lines).size >= 4 && new Set(y.back).size >= 3, `${new Set(y.lines).size}/${new Set(y.back).size}`);
  check('clean grammar: no dash, no stray article, no hour of the day', !BAD.test(flat) && y.lines.concat(y.back).every(l => /\.$/.test(l) && !/\.\.|  | ,/.test(l)));
  check('the author is never a card\'s only evidence', y.alone === 0 && y.tagged && y.copied && !y.thin.length && y.dealt > 0, `${y.dealt} dealt; ${y.thin.join()}`);
  check('the next book in a series is not "a different key"', y.next === false);
  check('nonfiction gets a new subject, not a new story', /new subject/.test(y.nf) && !/new story/.test(y.nf));
  check('no author line for a muted, merely fine or soured author', !y.muted && !y.fine && !y.soured);
  const card = await page.evaluate(() => { put({ tiers: T(['never-let-me-go']) }); buildDeck(); const s = kin('never-let-me-go')[0]; S.deck = [s.id, ...S.deck.filter(x => x !== s.id)]; S.deckPos = 0; PLAN.key = null; render();
    const c = [...document.querySelectorAll('.deck .card')].pop(); return { t: c.querySelector('.tease, .t2wrap')?.innerText, all: c.innerText }; });
  check('on the card itself the line sits beside the pitch', /Ishiguro|Never Let Me Go/.test(card.t) && card.all.length > 150, card.t);

  /* ---------- the reader file ---------- */
  const rf = await page.evaluate(() => { const K = kin('the-shining').slice(0, 2).map(b => b.id), out = {};
    const go = x => { put(x); readerFile(); const d = document.querySelector('.filesheet'); return { t: d.innerText.replace(/\s*\n+\s*/g, ' / '), h: [...d.querySelectorAll('h3')].map(e => e.textContent) }; };
    out.one = go({ tiers: T(['the-shining', 'circe']) }); out.two = go({ tiers: T(['the-shining', K[0], 'circe'], [K[1]]) }); out.names = K.map(i => shortT(BY[i].title));
    out.prose = go({ tiers: T(['circe']), notes: { circe: { text: 'The sentences are gorgeous.', d: 1 } } });
    out.muted = go({ tiers: T(['the-shining', K[0]]), mutedAuthors: ['Stephen King'] }); out.neg = go({ tiers: T(['circe'], [], ['the-shining']), dnf: ['piranesi'] }); return out; });
  const H = 'Authors you trust';
  check('one loved book is not yet trust', !rf.one.h.includes(H));
  check('two loved books are, with the books as the receipt', rf.two.h.includes(H) && rf.two.t.includes('Stephen King') && rf.two.t.includes(`You loved The Shining and ${rf.names[0]}${/…$/.test(rf.names[0]) ? '' : '.'} ${rf.names[1]} was fine by you.`), rf.two.t.slice(0, 500));
  check('or one, and praise for the writing', rf.prose.h.includes(H) && rf.prose.t.includes('Madeline Miller') && rf.prose.t.includes('You loved Circe and praised the writing.'));
  check('a muted author is not on the list', !rf.muted.h.includes(H));
  check('a negative lean is admitted, not hidden', /more like it, author included\./.test(rf.neg.t) && /the other way, author included\./.test(rf.neg.t));
  check('house style holds in the file', !Object.values(rf).some(x => x.t && BAD.test(x.t)));

  /* ---------- editorial cards, Open Library unreachable ---------- */
  const asked = []; await page.unroute('**/openlibrary.org/**'); await page.route('**/openlibrary.org/**', r => { asked.push(r.request().url()); r.abort(); });
  await page.evaluate(() => { dropFreshCache(); put({ mode: 'fresh' }); }); await page.evaluate(() => ensureFresh().then(() => { buildDeck(); render(); }));
  await page.waitForTimeout(500);
  const e = await page.evaluate(() => { const E = FRESH.filter(b => b.src === 'editorial'); return { n: E.length, thin: E.filter(b => { const v = evidenceFor(b); return !(aboutLine(b) && b.year && showsTie(b, v)); }).map(b => b.title), dealt: S.deck.filter(i => BY[i]?.src === 'editorial').length,
    third: heldOff(E.find(b => b.title === 'Cool Machine')) && !S.deck.some(i => BY[i]?.title === 'Cool Machine'), ids: E.every(b => !b.live || b.id === 'lv' + hash32(normKey(b.title, b.author))), direct: E.filter(b => /\/dp\//.test(amazonLink(b, 'paper'))).length }; });
  for(let i = 0; i < 15; i++) if(await page.evaluate(() => { const c = [...document.querySelectorAll('.deck .card')].pop(); if(!c?._fly) return false; c._fly(-1); return true; })) await page.waitForTimeout(330);
  check('every editorial card is full with Open Library down', e.n === 15 && !e.thin.length && e.dealt === 14 && e.third, JSON.stringify(e));
  const named = asked.filter(u => /search\.json/.test(u)).map(u => new URL(u).searchParams.get('title'));
  check('the 14 with a work on file never need a title search', !named.some(t => t !== 'the traveler' && ed.some(b => b.title.toLowerCase().replace(/[^a-z ]/g, '').replace(/ +/g, ' ') === t)), named.join('|'));
  check('an editorial pick keeps the id it had before it had a number', e.ids);
  check('the trust gate is unmoved: unvouched numbers still open a search', e.direct === 0);

  checks.forEach(c => console.log(c)); const f = checks.filter(c => c.startsWith('FAIL')).length;
  console.log(`${checks.length - f}/${checks.length} passed`, errors.length ? 'PAGEERROR ' + errors.join(' | ') : 'no page errors');
  await br.close(); srv.close(); process.exit(f || errors.length ? 1 : 0);
})().catch(e => { checks.forEach(c => console.log(c)); console.log('FATAL', e); process.exit(1); });
