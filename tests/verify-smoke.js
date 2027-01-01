/* verify-smoke: one regression per finding of the round F report (WRONG 1-15), plus the decided copy and the toasts. */
const { chromium, srv, wire, path, fs } = require('./deck-lib.js');
const APP = process.env.APPDIR || '/home/user/folio';
let fails = 0; const check = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${x !== '' ? '  [' + String(x).slice(0, 420) + ']' : ''}`); if(!ok) fails++; };
const SR = () => { window.__SR = []; window.SpeechRecognition = class { constructor(){ __SR.push(this); } start(){} stop(){ this.onend && this.onend(); } }; };
(async () => {
  await new Promise(r => srv.listen(4396, r));
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 390, height: 660 }, hasTouch: true });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(SR); await wire(p);
  const W = ms => p.waitForTimeout(ms);
  await p.goto('http://localhost:4396/');
  await p.waitForFunction(() => { try { return CATALOG.length > 9000; } catch(e){ return false; } });
  await p.evaluate(() => {
    window.put = (x = {}, loved = []) => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove());
      S = Object.assign(freshState(), { view: 'main', tab: 'discover', askSeen: ASKS.map(a => a.id) }, x); loved.forEach(id => { if(!BY[id]) throw Error('no ' + id); S.tiers.loved.push(id); });
      S.hand = { d: todayKey(), n: 0, free: true }; LAST_SWIPE = null; FACED = null; resetWhyState?.(); rebuildProfile(); refreshTasteTitle(); buildDeck(); render(); };
    window.T = t => CATALOG.find(b => b.title === t) || CATALOG.find(b => b.title.startsWith(t));
    window.LIT = ['the-remains-of-the-day', 'never-let-me-go', 'east-of-eden', 'rebecca', 'beloved'];
    // an independent reading of the series field, not the app's own
    window.VOL = b => { const m = /#\s*(\d+(?:\.\d+)?)(?!\s*[-\u2013]\s*\d)/.exec(String(b.series || '')); return m ? +m[1] : null; };
    window.HISTORY = [Object.values(ASKS).flatMap(a => a.a).find(o => o.label === 'Teach me some history')];
  });

  /* 1. later volumes, on every surface that deals */
  const ser = await p.evaluate(async () => {
    const out = {}, late = ids => ids.map(i => BY[i]).filter(b => b && VOL(b) !== null && VOL(b) > 1 && !/omnibus/i.test(b.series)).map(b => b.title + ' / ' + b.series);
    const deck = (k, x, L) => { put(x, L); out[k] = [S.deck.length, late(S.deck)]; };
    put({}); out.stranger = [1, S.deck.map(i => 'dealt ' + i)];   // For you has no reason to give someone it doesn't know
    deck('foryou', {}, LIT);
    for(const g of ['fantasy', 'mystery', 'sci-fi', 'romance', 'historical', 'nonfiction', 'horror']){ deck(g, { mode: 'genre', genre: g }); deck(g + '+', { mode: 'genre', genre: g }, LIT); }
    deck('surprise', { mode: 'surprise' }, LIT); deck('like', { mode: 'like', likeId: T('The Name of the Wind').id }, LIT); deck('just show me', { mode: 'surprise', blind: true });
    out.mood = [1, ['a world to disappear into', 'something like The Name of the Wind', 'magic', 'a murder mystery'].flatMap(q => late((moodPicks(q) || []).map(x => x.b.id)))];
    return out;
  });
  check('1 no volume #2+ on any deck or in a mood answer', Object.values(ser).every(([n, l]) => n > 0 && !l.length), JSON.stringify(Object.entries(ser).filter(([, [n, l]]) => !n || l.length)));
  const s1 = await p.evaluate(() => {
    const later = CATALOG.filter(b => VOL(b) > 1), first = CATALOG.filter(b => VOL(b) === 1);
    return { later: later.length, held: later.filter(heldOff).length, first: first.length, open: first.filter(b => !heldOff(b)).length, odd: ['11/22/63', 'The Hobbit', 'Mistborn: The Final Empire', 'The Name of the Wind', 'Foundation'].filter(t => heldOff(T(t))),
      sell: CATALOG.filter(b => b.sell && !b.src && !b.live && heldOff(b)).map(b => b.title), find: !!localMatch('Harry Potter and the Deathly Hallows') };
  });
  check('1 volumes #2+ are held, #1 and unnumbered are not', s1.later > 2000 && s1.held / s1.later > .97 && s1.open / s1.first > .8 && !s1.odd.length, JSON.stringify(s1));
  check('1 no hand-sold book is held, and later volumes can still be found', !s1.sell.length && s1.find, s1.sell.join('; '));
  await p.evaluate(() => { put({ addFrom: 'saved' }); setView('build'); }); await p.fill('#q', 'Deathly Hallows'); await W(700);
  check('1 a later volume is searchable and addable', await p.evaluate(() => [...document.querySelectorAll('#res .rowb')].some(r => /Deathly Hallows/.test(r.innerText) && /^Add$/.test(r.querySelector('button').textContent))));

  /* 2. compilations and tie-ins */
  const comp = await p.evaluate(() => { const hit = [/^The Complete Calvin and Hobbes/, /^William Shakespeare: The Complete Works|^The Complete Works/, /^100 Selected Poems/, /^A Christmas Carol and Other/, /^Disney's The Lion King/, /: The Play$/, /Pop-Up Book/, /Page to Screen/, /and Philosophy/];
    return { bad: hit.flatMap(r => CATALOG.filter(b => r.test(b.title) && !heldOff(b)).map(b => b.title)), n: hit.filter(r => CATALOG.some(b => r.test(b.title))).length,
      ok: ['The Complete Maus', 'Interpreter of Maladies', 'Nine Stories', 'The Hobbit', 'Calvin and Hobbes', 'Moneyball'].filter(t => T(t) && heldOff(T(t))) }; });
  check('2 every compilation and tie-in named in the report is held', !comp.bad.length && comp.n >= 7, JSON.stringify(comp));
  check('2 single books and one-author story collections are not', !comp.ok.length, comp.ok.join('; '));

  /* 3. the reader's words stay with their own kind of book */
  const nq = await p.evaluate(() => {
    put({ notes: { 'project-hail-mary': { text: 'The sentences are gorgeous and it is so funny', d: Date.now() }, 'the-glass-castle': { text: 'Raw and honest, and somehow it is funny too', d: Date.now() } } }, ['project-hail-mary', 'the-glass-castle']);
    const kind = b => has(b, 'graphic-novel', 'manga') ? 'comic' : has(b, 'poetry') ? 'verse' : has(b, 'nonfiction', 'memoir', 'biography') ? 'fact' : 'fiction', got = [], cross = [];
    for(const b of CATALOG){ if(readSet().has(b.id)) continue; const q = noteQuoteFor(b); if(!q) continue; const src = BY[q.cites[0]]; got.push(b.title);
      if(kind(src) !== kind(b)) cross.push(b.title); }
    const calvin = CATALOG.filter(b => /Calvin and Hobbes|Watterson/.test(b.title + b.author)).filter(b => /gorgeous|Raw and honest/.test(whyHtml(b) + (frontTeaser(b) || '')));
    return { n: got.length, cross: cross.slice(0, 5), calvin: calvin.map(b => b.title), martian: (put({ notes: { 'project-hail-mary': { text: 'I laughed out loud and could not stop reading', d: Date.now() } } }, ['project-hail-mary']), !!noteQuoteFor(T('The Martian'))) };
  });
  check('3 a note is never quoted across fiction, fact, verse and comics', !nq.cross.length && !nq.calvin.length, JSON.stringify(nq));
  check('3 …but a real sibling still earns the quote, and few books do', nq.n > 0 && nq.n < 400 && nq.martian, nq.n);

  /* 4. the nonfiction tab */
  const nf = await p.evaluate(() => { const NOT = [/^Emily Dickinson|^e\.e\. cummings|^Dante|^Pablo Neruda/i], bad = [];
    for(const L of [[], LIT, ['sapiens-a-brief-history-of-humankind']]){ put({ mode: 'genre', genre: 'nonfiction' }, L); S.deck.slice(0, 40).map(i => BY[i]).forEach(b => { if(has(b, 'poetry', 'graphic-novel', 'manga', 'fantasy', 'sci-fi') || NOT.some(r => r.test(b.author)) || isDevotional(b) || !has(b, 'nonfiction', 'memoir', 'biography', 'history', 'science', 'essays')) bad.push(b.title + ' ' + b.tags); }); }
    const novels = ['The House of God', 'Half Broke Horses', 'Sex and the City', 'The Autobiography of Henry VIII', 'A Coney Island of the Mind'].filter(t => T(t) && has(T(t), 'nonfiction', 'memoir', 'biography'));
    return { bad, novels, n: S.deck.length }; });
  check('4 the nonfiction tab deals nonfiction', nf.n > 20 && !nf.bad.length, nf.bad.join('; '));
  check('4 the novels and poems the catalog called nonfiction are retagged', !nf.novels.length, nf.novels.join('; '));

  /* 5. one life answer */
  const life = await p.evaluate(() => { const A = HISTORY[0]; if(!A) throw Error('no history answer');
    const run = lifeAns => { put({ lifeAns }, LIT); const d = S.deck.slice(0, 40).map(i => BY[i]); return { dark: d.filter(b => isGrave(b) || has(b, 'war')).length, cite: d.map(b => (frontTeaser(b) || '').includes(A.line)) }; };
    const w = run([]), h = run([A]), five = h.cite.some((_, i) => h.cite.slice(i, i + 5).filter(Boolean).length > 1), tw = S.tagW.history || 0;
    put({ lifeAns: [] }, LIT); const top = Math.max(...Object.values(S.tagW)), base = S.tagW.history || 0;
    return { w: w.dark, h: h.dark, five, add: tw - base, top }; });
  check('5 the history answer no longer swamps a literary shelf', life.h - life.w <= 8 && !life.five, JSON.stringify(life));
  check('5 its weight stays under what the shelf itself says', life.add <= life.top * .5, JSON.stringify(life));
  const gr = await p.evaluate(() => { const BREEZY = /is history too|same .{0,24}(?:vein|streak|cloth|shelf)|keeps the|asked to be taught|you're training|More of the|get along|surprise|far shelves|one spine over/i, bad = []; let n = 0;
    const books = CATALOG.filter(b => isGrave(b)), named = ['Night', "Man's Search for Meaning", 'We Wish to Inform You', 'The Rape of Nanking', 'Hiroshima', 'Left to Tell'].filter(t => T(t) && !isGrave(T(t)));
    for(const x of [{ lifeAns: HISTORY }, { lifeAns: HISTORY, saved: ['sapiens-a-brief-history-of-humankind', 'the-martian'] }]) for(const L of [['circe'], LIT]){ put(x, L); for(const b of books){ if(readSet().has(b.id)) continue; n++; const t = [frontTeaser(b), whyHtml(b)].join(' '); if(BREEZY.test(t.replace(/<[^>]+>/g, ''))) bad.push(b.title + ': ' + t); } }
    return { n, books: books.length, bad: bad.slice(0, 4), nb: bad.length, named, src: /This is history too/.test([frontTeaser, whyHtml, evidenceOptions].join('')) }; });
  check('5 books about atrocity never get a breezy bridge', gr.books > 40 && !gr.nb && !gr.named.length, JSON.stringify(gr));
  check('5 "This is history too" is gone from the app', !/is history too/.test(fs.readFileSync(path.join(APP, 'app.js'), 'utf8')));

  /* 6. the matched list */
  const DOCS = { 'whale fall': ['Study Guide -- The Other Wes Moore', 'SuperSummary'], 'the light pirate': ['American Film', 'American Film Institute'], 'book lovers': ['Happy Place', 'Emily Henry'], 'the bright sword': ['The Bright Sword: A Novel of King Arthur', 'Lev Grossman'] };
  await p.route('**/openlibrary.org/search.json**', r => { const u = decodeURIComponent(r.request().url()).replace(/\+/g, ' ').toLowerCase(), k = Object.keys(DOCS).find(k => u.includes(k));
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ docs: k ? [{ key: '/works/OL' + k.length + 'W', title: DOCS[k][0], author_name: [DOCS[k][1]], first_publish_year: 2023 }] : [] }) }); });
  const ml = await p.evaluate(async () => { put(); const have = ['Book Lovers', 'Whale Fall', 'The Light Pirate', 'The Bright Sword'].map(t => !!localMatch(t));
    await confirmList([{ title: 'Book Lovers', author: 'Emily Henry' }, { title: 'Whale Fall', author: 'Elizabeth O\u2019Connor' }, { title: 'The Light Pirate', author: '' }, { title: 'The Bright Sword', author: 'Lev Grossman' }, { title: 'Dune', author: '' }]);
    return { have, rows: [...document.querySelectorAll('#found .t')].map(x => x.textContent), miss: document.querySelector('#missline').textContent, h: document.querySelector('.sheet h2').textContent }; });
  check('6 the wrong books never make the list', !/Happy Place|Study Guide|American Film/.test(ml.rows.join('|')), JSON.stringify(ml));
  check('6 …they are reported as not found', ['Book Lovers', 'Whale Fall', 'The Light Pirate'].every((t, i) => ml.have[i] || ml.miss.includes(t)), ml.miss);
  check('6 a right answer with a subtitle still matches, and so does our own copy', ml.rows.some(t => /Bright Sword/.test(t)) && ml.rows.includes('Dune'), ml.rows.join('|'));

  /* 7, 8. the note card */
  const note = async () => { await p.evaluate(() => { put({}, ['circe']); S.pending = null; NOTE_CTX = S.noteCtx = { id: 'circe', ret: 'main' }; setView('note'); }); await W(200); };
  const say = async t => { await p.click('[data-mic]'); await p.evaluate(t => __SR.at(-1).onresult({ results: [Object.assign([{ transcript: t }], { isFinal: true })] }), t); await p.click('[data-mic]'); await W(100); };
  const tid = () => p.evaluate(() => { const l = document.querySelector('[data-tidied]'), a = document.querySelector('.asheard'); return { line: !!l && !l.hidden && l.offsetHeight > 0, heard: !!a && !a.hidden && a.offsetHeight > 0 }; });
  await note(); const txt = await p.evaluate(() => document.querySelector('.view').innerText);
  check('8 the note card promises only what we do', /We quote you back\./.test(txt) && !/word for word/i.test(txt + fs.readFileSync(path.join(APP, 'app.js'), 'utf8') + fs.readFileSync(path.join(APP, 'index.html'), 'utf8')));
  await say('um i really loved the the island and how lonely she was'); const t0 = await tid(), rv = await p.isVisible('[data-review]');
  const fld = '.view textarea'; const v0 = await p.inputValue(fld); await p.fill(fld, v0.replace('really ', '')); const t1 = await tid();
  await p.fill(fld, 'Completely different thoughts typed by hand about gods'); const t2 = await tid();
  check('7 a tidied note says so, and a small edit keeps it (the read-it-over line goes first)', rv && !t0.line && t0.heard && t1.line && t1.heard, JSON.stringify([t0, t1, v0]));
  check('7 retyping it clears the line and the transcript', !t2.line && !t2.heard, JSON.stringify(t2));

  /* 9. receipts when the jacket copy lands late */
  const rc = await p.evaluate(async () => {
    put({ lifeAns: HISTORY }, []); const real = jacketLine; const out = [];
    const c = CATALOG.filter(b => !b.sell && !b.desc && !heldOff(b) && has(b, 'history') && !isGrave(b)).slice(0, 12);
    S.mode = 'genre'; S.genre = 'nonfiction';
    for(const b of c){ S.wordUse = { notes: {}, life: {} }; const d = b.desc; delete b.desc; S.deck = [b.id]; S.deckPos = 0; S.hunches = [];
      let go; const gate = new Promise(r => go = r); window.jacketLine = async x => { await gate; x.desc = 'The history of a city that kept changing hands. A careful account of its people, its walls and its past, told from the archives.'; };
      S.wordUse = { notes: {}, life: {} }; render(); S.wordUse = { notes: {}, life: {} }; go(); await new Promise(r => setTimeout(r, 60));
      const front = document.querySelector('.deck .card:last-child .cfront'); const cites = front && front.innerHTML.includes(HISTORY[0].line);
      out.push([!!cites, (S.wordUse.life[HISTORY[0].label] || []).includes(b.id)]); b.desc = d; if(d === undefined) delete b.desc; }
    window.jacketLine = real; return out; });
  check('9 a line that arrives with the late copy is counted', rc.some(x => x[0]) && rc.every(x => !x[0] || x[1]), JSON.stringify(rc));

  /* 10. a removed book's note */
  const rm = await p.evaluate(async () => {
    const N = { rebecca: { text: 'Gorgeous prose, literary and slow, I loved the dread', d: 1 } };
    put({ tab: 'you', notes: JSON.parse(JSON.stringify(N)) }, ['rebecca', 'circe']); const on = { ...S.tagW };
    removeBook('rebecca'); rebuildProfile(); render(); const off = { ...S.tagW }; const m = document.querySelector('#margcard')?.innerText || '';
    const kept = S.notes.rebecca?.text; put({ notes: {} }, ['circe']); const never = { ...S.tagW };
    return { same: JSON.stringify(off) === JSON.stringify(never), moved: JSON.stringify(on) !== JSON.stringify(off), m, kept }; });
  check('10 the note of a removed book no longer weighs', rm.same && rm.moved);
  check('10 it stays, whole, under "No longer on your shelf"', /No longer on your shelf[\s\S]*Rebecca[\s\S]*Gorgeous prose, literary and slow/i.test(rm.m) && !!rm.kept, rm.m);

  /* 11. mood */
  const mood = await p.evaluate(() => { put(); const f = q => { const r = moodRead(q); return { t: r.picks.map(x => x.b.title), by: r.picks.map(x => x.b.author), why: r.picks.map(x => x.why).join(' '), note: r.note || '', ax: r.picks.map(x => x.b.tags) }; };
    return { sd: f('short and devastating'), circe: f('something like Circe'), no: f('asdfgh'), jp: f('history of japan'), kids: f('a book about grief for my kids'), kid8: f('books for my 8 year old'), zor: f('something like Zorbleflax') }; });
  const LONG = /A Little Life|East of Eden|Count of Monte Cristo|Les Mis|Anna Karenina|Brothers Karamazov|Infinite Jest|Priory of the Orange|Way of Kings|Pachinko|War and Peace/;
  check('11 "short" never returns a doorstop, and does not promise a length', mood.sd.t.length === 5 && !LONG.test(mood.sd.t.join('|')) && /page counts/.test(mood.sd.note), JSON.stringify(mood.sd.t) + mood.sd.note);
  check('11 "like Circe" works from Circe, without handing back Circe', mood.circe.t.length === 5 && !mood.circe.t.includes('Circe') && /Circe/.test(mood.circe.why) && mood.circe.ax.filter(t => t.includes('mythology')).length >= 3, mood.circe.t.join('; '));
  check('11 nonsense is told nothing matched', !mood.no.t.length && /Nothing on our shelves matched/.test(mood.no.note), mood.no.note);
  check('11 a book we do not have is named, not guessed at', !mood.zor.t.length && /Zorbleflax/i.test(mood.zor.note), mood.zor.note);
  check('11 "history of japan" is about Japan', mood.jp.t.length >= 3 && mood.jp.t.every(t => /Japan|Geisha|Samurai|Tokyo|Shogun|Sh.gun|Hiroshima|Musashi|Pachinko/i.test(t)), mood.jp.t.join('; '));
  check('11 asked for kids, only books that sit with kids', mood.kids.t.length && mood.kid8.t.length === 5 && ![...mood.kids.t, ...mood.kid8.t].some(t => /Little Life|Kite Runner|Lovely Bones|Power of One|Uprooted|Tress/.test(t)) && ![...mood.kids.ax, ...mood.kid8.ax].flat().some(t => ['horror', 'true-crime', 'dark', 'war', 'thriller'].includes(t)) && /younger readers/.test(mood.kids.note), JSON.stringify([mood.kids.t, mood.kid8.t]));
  await p.evaluate(() => put()); await p.click('[data-m="mood"]'); await W(300); await p.fill('#mi', 'asdfgh'); await p.click('#mgo'); await W(400);
  check('11 the sheet says it, and shows no rows', await p.evaluate(() => /Nothing on our shelves matched/.test(document.querySelector('.moodsheet').innerText) && !document.querySelector('#mres .rowb')));

  /* 12. editorial, offline */
  await p.unroute('**/openlibrary.org/search.json**'); await p.route('**/openlibrary.org/**', r => r.abort());
  const ed = JSON.parse(fs.readFileSync(path.join(APP, 'editorial.json'), 'utf8')), EB = Array.isArray(ed) ? ed : ed.books || Object.values(ed).find(Array.isArray);
  check('12 all fifteen have a pitch of their own, in the house style', EB.length === 15 && EB.every(b => b.sell && b.sell.length > 90 && !/\u2014|--|tonight|evening|!/.test(b.sell)) && new Set(EB.map(b => b.sell)).size === 15);
  await p.evaluate(() => { dropFreshCache(); put({ mode: 'fresh' }); }); await p.evaluate(() => ensureFresh().catch(() => {}).then(() => { buildDeck(); render(); })); await W(300);
  const ec = await p.evaluate(() => FRESH.filter(b => b.src === 'editorial').map(b => ({ t: b.title, front: b.sell, tie: (editorialTie(b)?.say[1].join(' ') || '').replace(/<[^>]+>/g, '') })));
  check('12 offline, every one has its pitch and a whole-sentence tie', ec.length === 15 && ec.every(e => e.front && /^(?:It(?:'s| is| came| was)|We spotted)\b.*\.$/.test(e.tie) && !/this way:/.test(e.tie)), JSON.stringify(ec.find(e => !e.front || !/^It(?:'s| is| came| was)\b.*\.$/.test(e.tie)) || ''));
  check('12 the card shows it', await p.evaluate(() => { const b = BY[S.deck[S.deckPos]], f = document.querySelector('.deck .card:last-child .cfront').innerText.replace(/\s+/g, ' '); return b.src === 'editorial' && f.includes(b.sell.replace(/\*\*/g, '').slice(0, 60)); }));

  /* 13, 14. jacket copy and dashes */
  const jk = await p.evaluate(() => { put({}, LIT); const b = Object.assign({}, CATALOG.find(x => !x.sell && has(x, 'literary')), { id: 'zz-j' }), j = d => (b.desc = d, String(pickJacket(b) || '').replace(/<[^>]+>/g, ''));
    return { mid: j("Michael is fifteen when an older woman helps him home. Soon he is privy to the secret source of her shame, and it changes the course of his life and the literary world around him."), meta: j("It was published in Canada with title: The book of negroes. Abducted from West Africa as a child, Aminata Diallo is sold to an indigo plantation and spends her life writing her way home."),
      dash: j("Celie writes letters to her sister--Nettie--across thirty years of silence and distance, and each one makes her braver."), only: j("Includes bibliographical references and index."),
      u: ['Pick--the unique', 'sister--Nettie', 'a \u2013 b', '1914\u20131918', 'x \u2014 y'].map(undash), titles: CATALOG.filter(b => /--|\u2014/.test(b.title)).map(b => b.title), raw: olToBook({ key: '/works/OL1W', title: 'Study Guide -- The Other Wes Moore', author_name: ['A'] })?.title }; });
  check('13 an excerpt never opens mid-thought', jk.mid.length > 20 && !/^Soon he/.test(jk.mid.replace(/^\W+/, '')), jk.mid);
  check('13 publishing notes are not an excerpt', /Aminata/.test(jk.meta) && !/published in Canada|bibliographical/.test(jk.meta + jk.only), JSON.stringify([jk.meta, jk.only]));
  check('14 typed dashes are set as commas, ranges kept', !jk.u.some(t => /--|\u2014| \u2013 /.test(t)) && jk.u[3] === '1914\u20131918' && !/--/.test(jk.dash), JSON.stringify(jk.u));
  check('14 …in titles too, ours and Open Library\'s', !jk.titles.length && !/--|\u2014/.test(jk.raw), JSON.stringify([jk.titles, jk.raw]));

  /* 15. reasons that are true */
  const sr = await p.evaluate(() => { const FAR = /nowhere near|far shelves|don't usually browse|Off your usual/i; put({ mode: 'surprise' }, LIT);
    const near = CATALOG.filter(b => !readSet().has(b.id) && has(b, 'literary') && b.sell), claims = b => FAR.test([whyHtml(b, { surprise: true }), frontTeaser(b, { surprise: true }), whyHtml(b, { hunch: true })].join(' '));
    const bad = near.filter(claims).map(b => b.title), far = S.deck.map(i => BY[i]).filter(b => !has(b, 'literary')).filter(claims).length;
    S.tiers.loved = ['the-martian']; rebuildProfile(); const cold = CATALOG.filter(b => b.sell && b.id !== 'the-martian').filter(claims).length;
    put({}, ['bad-moon-rising'].filter(i => BY[i])); return { near: near.length, bad: bad.slice(0, 5), far, cold }; });
  check('15 "nowhere near your usual section" is never said of a book in it', sr.near > 20 && !sr.bad.length, JSON.stringify(sr));
  check('15 …is said of ones that are far, and never on one book\'s evidence', sr.far > 0 && sr.cold === 0, JSON.stringify(sr));
  const br2 = await p.evaluate(() => { const novel = CATALOG.find(b => has(b, 'adventure') && has(b, 'fantasy') && !has(b, 'nonfiction', 'memoir') && !heldOff(b)); put({}, [novel.id]); const u = T('Ultramarathon Man'); return [u && (frontTeaser(u) || '') + whyHtml(u), novel.title]; });
  check('15 a novel is not the reason for a running memoir', typeof br2[0] === 'string' && !br2[0].includes(br2[1]), br2.join(' / '));
  const du = await p.evaluate(() => { put({ tab: 'you' }, LIT); return document.querySelector('.view').innerText; });
  check('15 the profile says what moves it', /Your Loved shelf moves this most\. Duels fine-tune it\./.test(du) && !/Duels move this most/.test(du));

  /* decided copy + toasts */
  const src = fs.readFileSync(path.join(APP, 'app.js'), 'utf8') + fs.readFileSync(path.join(APP, 'README.md'), 'utf8');
  check('D "may earn", nowhere "earn us" flat; no "everything lives on this device"', /Some links may earn us a small commission/.test(src) && !/links earn us/.test(src) && !/Everything lives on this device/.test(src));
  const LV = 'the-martian,circe,dune'.split(',');
  await p.evaluate(LV => { put({ tab: 'saved', saved: LV }); }, LV); await W(150); await p.evaluate(() => document.querySelector('[data-a="rm"]').click()); await W(300);
  const to = await p.evaluate(() => { const t = document.querySelector('.toast'), a = t.getBoundingClientRect(); return { t: t.innerText, w: a.width, over: [...document.querySelectorAll('.rowb button, .tabbar button')].filter(b => { const r = b.getBoundingClientRect(); return r.width && r.left < a.right && r.right > a.left && r.top < a.bottom && r.bottom > a.top; }).length }; });
  check('R the toast covers no row or tab, and is only as wide as its words', to.over === 0 && to.w < 300, JSON.stringify(to));
  await p.evaluate(() => [...document.querySelectorAll('.tabbar button')].pop().click()); await W(150);
  check('R changing tab lets it go', !(await p.$('.toast')));
  await p.setViewportSize({ width: 320, height: 568 }); const nar = await p.evaluate(LIT => { put({ tab: 'you', dnf: ['infinite-jest'].filter(i => BY[i]) }, LIT); bookplate(plateFour()); return { page: document.documentElement.scrollWidth, cut: [...document.querySelectorAll('.sheet .btn')].filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent) }; }, ['the-remains-of-the-day', 'never-let-me-go', 'east-of-eden', 'rebecca']);
  check('R at 320 nothing spills and the bookplate buttons are whole', nar.page <= 320 && !nar.cut.length, JSON.stringify(nar));
  const yr = await p.evaluate(() => [byLine(T('The Odyssey')), byLine(BY['the-martian'])]);
  check('R a year before the calendar reads as one', / BC$/.test(yr[0]) && /\d{4}$/.test(yr[1]), yr.join(' | '));
  check('no page errors', !errs.length, errs.slice(0, 3).join(' | '));
  await br.close(); srv.close(); console.log(fails ? `${fails} failed` : 'all green'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL crashed ' + e.stack); process.exit(1); });
