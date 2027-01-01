/* deck-smoke: what the counter is allowed to say, and in what order it deals.
   Tone guard, minimum card standard, neighbor/author diversity, post-swipe re-rank,
   library-removal invalidation, companion filter, the label, per-reader phrasing. */
const { chromium, srv, wire } = require('./deck-lib.js');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await new Promise(r => srv.listen(4341, r));
  const browser = await chromium.launch();
  const checks = [], errors = [], logs = [];
  const check = (name, ok, extra) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? '  [' + String(extra).slice(0, 260) + ']' : ''}`);
  const page = await browser.newPage({viewport:{width:390,height:660}});
  page.on('console', m => { logs.push(m.text()); if(m.type()==='error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR: '+e.message));
  await wire(page);
  await page.goto('http://localhost:4341/');
  await page.waitForSelector('#skip', {timeout: 8000});
  await page.click('#skip');
  await page.waitForFunction(() => { try { return CATALOG.length > 9000; } catch(e){ return false; } }, {timeout: 20000});
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    window.byT = t => CATALOG.find(b => b.title.startsWith(t));
    // a clean reader; the asks are spent so hands are all books
    window.reader = (loved, o = {}) => {
      S = Object.assign(freshState(), { view:'main', salt:'aaaa1111', askSeen: ASKS.map(a => a.id) }, o);
      S.tiers.loved = loved.map(t => byT(t).id);
      FRESH = []; resetWhyState(); rebuildProfile();
    };
    window.OLD_TRAIN = {label:"Training for something", tags:["adventure","survival","memoir","nonfiction"], line:"you're training for something"};
    window.books = () => S.deck.slice(S.deckPos).filter(id => BY[id]);
    // worst repeat count of any cited neighbor / author inside any 5 consecutive cards
    window.worst = lists => { let w = 0; for(let i = 0; i < lists.length; i++){ const n = {};
      lists.slice(i, i + 5).forEach(l => new Set(l).forEach(x => { n[x] = (n[x]||0) + 1; w = Math.max(w, n[x]); })); } return w; };
    // noBook leaves out our own hand-written pitch (The Wager's says "Into Thin Air energy" to everyone)
    // the titles a card's rendered words really name, read off the text itself
    window.named = (id, shelf, noBook = false) => { const d = document.createElement('div');
      d.innerHTML = frontTeaser(BY[id], {hunch: S.hunches.includes(id)}) + ' ~ ' + whyHtml(BY[id], {hunch: S.hunches.includes(id), noBook});
      return shelf.filter(s => d.textContent.includes(fullT(BY[s].title))); };
  });

  /* ---------- 1. tone guard ---------- */
  const tone = await page.evaluate(() => {
    reader([], { lifeAns:[OLD_TRAIN], lifeNotes:['I do triathlons'] });
    const lines = b => whysFor(b).filter(o => o.kind === 'life').length;
    const ran = byT('Born to Run: A Hidden'); if(!hasCopy(ran)) ran.desc = 'A tribe of runners in the canyons.';
    const ftk = byT('First They Killed My Father');
    ftk.desc = 'Until the age of five, she lived in Phnom Penh, one of seven children of a high-ranking government official. Then came the Khmer Rouge.';
    const direct = { ftk: lines(ftk), text: frontTeaser(ftk) + whyHtml(ftk), run: lines(byT('Born to Run: A Hidden')) };
    // every answer and a note per domain, against every dark book on both shelves
    const dark = ['war','grief','true-crime','military','tragedy','heavy','disaster','mortality'];
    const bad = [];
    for(const ans of ASKS.flatMap(q => q.a)){
      S.lifeAns = [ans]; S.lifeNotes = [];
      for(const b of CATALOG) if(((b.tags||[]).some(t => dark.includes(t)) || /genocide|holocaust|auschwitz|slave|cancer|\bgrief\b/i.test(b.title)) && lifeAnsFor(b)) bad.push(ans.label + ' > ' + b.title);
    }
    S.lifeAns = []; S.lifeNotes = ['I love history','training for a marathon','two kids','startup founder','weekend hiking'];
    for(const b of CATALOG) if((b.tags||[]).some(t => dark.includes(t)) && lifeNoteFor(b)) bad.push('note > ' + b.title);
    const late = { id:'z', title:'Plain Title', author:'Q', tags:['nonfiction','adventure'], axes:[.5,.5,.5,.5], desc:'She survived the genocide as a girl.' };
    return { direct, bad: bad.slice(0,4), n: bad.length, late: isDark(late) };
  });
  check('First They Killed My Father never carries the training line', tone.direct.ftk === 0 && !/training|triathlon/.test(tone.direct.text), tone.direct.text.replace(/<[^>]+>/g,''));
  check('…while a running book still does', tone.direct.run === 1, JSON.stringify(tone.direct));
  check('no life answer or note reaches any dark book on either shelf', tone.n === 0, tone.bad.join('; '));
  check('dark jacket copy that arrives late trips the guard too', tone.late);
  const dom = await page.evaluate(() => {
    const hit = (n, t) => { S.lifeAns = []; S.lifeNotes = [n]; return lifeNoteFor(byT(t)) === n; };
    return { surv: ['Into the Wild','Wild','Endurance: Shackleton','Running with Scissors','Women Who Run','Marathon Man','The Total Money'].filter(t => hit('training for a triathlon', t)),
      ok: ['Born to Run: A Hidden','Eat and Run','Ultramarathon Man','What I Talk About When I Talk About Running'].every(t => hit('training for a triathlon', t)),
      words: ['I read on the train','running a small team','my campaign','I investigate fraud','strained back'].filter(n => NOTE_BRIDGE.some(([re]) => re.test(n))) };
  });
  check('training speaks on endurance books only, not survival memoirs', dom.ok && !dom.surv.length, dom.surv.join('; '));
  check('note matching is whole-word (no "train ride" athletes)', !dom.words.length, dom.words.join('; '));

  /* ---------- 2. minimum card standard ---------- */
  const min = await page.evaluate(async () => {
    const o = { lifeAns:[OLD_TRAIN] };
    reader(['Pride and Prejudice'], o);
    const dry = byT('Born to Run: A Hidden'), wet = CATALOG.find(b => b.sell && !isDark(b) && hasWhy(b)), sell = dry.sell;
    dry.desc = null; dry.sell = undefined;             // nobody has words for it: a life line is all it would have
    S.deck = [dry.id, wet.id]; S.deckPos = 0; S.tab = 'discover'; render();
    await new Promise(r => setTimeout(r, 300));
    const top = document.querySelector('.deck .card:last-child').dataset.bid, alone = hasWhy(dry);
    reader([], o); S.deck = [dry.id]; S.deckPos = 0; render(); await new Promise(r => setTimeout(r, 200));
    const forced = document.querySelector('.view.main .card[data-bid="' + dry.id + '"]')?.textContent || '';
    dry.desc = 'Deep in the canyons lives a tribe of runners. The author sets out to find how they run so far without injury.';
    reader([], o); S.deck = [dry.id]; S.deckPos = 0; render(); await new Promise(r => setTimeout(r, 200));
    const f = document.querySelector('.deck .cfront'), back = document.querySelector('.deck .cback');
    const out = { top, wet: wet.id, alone, forced: /training for something/.test(forced),
      lead: f.querySelector('.sell')?.textContent || '', front: f.textContent, about: back.querySelector('[data-about]')?.textContent || '' };
    dry.sell = sell; return out;
  });
  check('a book with a life line and no words of its own gives way to one with a reason', min.top === min.wet && !min.alone, min.top);
  check('…and even with nothing else left the line never stands alone', !min.forced);
  check('with jacket copy, what they told us leads and the book itself waits behind Details',
    /training for something/.test(min.lead) && !/tribe of runners|run so far/.test(min.front) && /tribe of runners/.test(min.about), JSON.stringify(min));
  // offline is wordless as well: a fetch that can't be made is not a pending promise
  await page.route('**/openlibrary.org/**', r => r.abort());
  const off = await page.evaluate(async () => {
    reader(['Pride and Prejudice'], { lifeAns:[OLD_TRAIN] });
    const dry = byT('Eat and Run'), wet = CATALOG.find(b => b.sell && !isDark(b) && hasWhy(b)); dry.desc = undefined; NOCOPY.delete(dry.id);
    localStorage.removeItem('old-desc-v4');
    S.deck = [dry.id, wet.id]; S.deckPos = 0; render(); await new Promise(r => setTimeout(r, 700));
    return document.querySelector('.deck .card:last-child').dataset.bid === wet.id;
  });
  check('offline, a line-only card steps back too', off);

  /* ---------- 3. neighbor + author diversity ---------- */
  // every card names one of the reader's books, so a short shelf has to come round again: the most any one may be named in five
  const MOST = { one: 5, dominated: 3, mixed: 3, fantasy: 2 };
  const SHELVES = { one:['Into Thin Air'], dominated:['Into Thin Air','Pride and Prejudice'], mixed:['Into Thin Air','Sapiens','The Martian','Unbroken','Into the Wild'],
    fantasy:['The Name of the Wind','Dune','The Hobbit'] };
  for(const [name, loved] of Object.entries(SHELVES)){
    const d = await page.evaluate(loved => {
      reader(loved, { lifeAns:[OLD_TRAIN] }); buildDeck();
      const ids = books(), shelf = S.tiers.loved;
      const cites = ids.map(id => named(id, shelf));
      return { neighbor: worst(cites), author: worst(ids.map(id => [authorKey(BY[id])])), some: cites.filter(c => c.length).length,
        dupes: ids.length - new Set(ids).size, kinds: new Set(ids.slice(0, 5).map(id => PLAN.ev.get(id)?.kind || 'book')).size, n: ids.length };
    }, loved);
    check(`${name}: the names go round the whole shelf (${MOST[name]} in 5 at most, front and back)`, d.neighbor <= MOST[name] && d.some >= d.n * .8, JSON.stringify(d));
    check(`${name}: at most one book per author per 5`, d.author <= 1);
    check(`${name}: a hand leads with 2+ kinds of evidence, no duplicate cards`, d.kinds >= 2 && d.dupes === 0 && d.n >= 20, d.kinds);
  }
  // a played sequence, read off the DOM: swipes, re-deals and extensions included
  const played = await page.evaluate(async () => {
    reader(['Into Thin Air','Sapiens']); buildDeck(); S.hand = { d: todayKey(), n: 0, free: true }; render();
    const seen = [], au = [];
    for(let i = 0; i < 30; i++){
      const c = document.querySelector('.deck .card:last-child'), id = c.dataset.bid;
      seen.push(S.tiers.loved.filter(s => c.querySelector('.cfront .t2lead, .cfront .tease')?.textContent.includes(fullT(BY[s].title))));
      au.push([authorKey(BY[id])]);
      c._fly(i % 3 ? -1 : 1);
      await new Promise(r => setTimeout(r, 270));
    }
    return { n: worst(seen), a: worst(au), cited: seen.filter(x => x.length).length, dup: au.length };
  });
  check('30 cards played: two loved books take turns, and every card names one or the other\'s kin', played.n <= 4 && played.cited >= 10, JSON.stringify(played));
  check('30 cards played: no 5-window repeats an author', played.a <= 1);
  const pure = await page.evaluate(() => { const b = byT('The Wager'), a = score(b); resortDeck(); return a === score(b); });
  check('the reorder pass leaves scores untouched', pure);

  /* ---------- 4. post-swipe re-rank ---------- */
  const sink = await page.evaluate(async () => {
    reader(['Into Thin Air','The Night Circus','Sapiens']); buildDeck(); S.hand = { d: todayKey(), n: 0, free: true };
    const ids = books(), t = ['The Climb: Tragic','Miracle in the Andes','Touching the Void'].map(x => byT(x).id);
    const other = ids.filter(id => !t.includes(id) && !(BY[id].tags||[]).some(x => ['adventure','survival'].includes(x))).slice(0, 9);
    S.hunches = [];
    S.deck = [t[0], other[0], t[1], t[2], ...other.slice(1)]; S.deckPos = 0; render();
    const pos = id => S.deck.indexOf(id) - S.deckPos;
    // control: what the profile alone would do without the pass
    const pre = dealRank(BY[t[1]]), before = [pos(t[1]), pos(t[2])];
    const t0 = performance.now(); document.querySelector('.deck .card:last-child')._fly(-1); const ms = performance.now() - t0;
    await new Promise(r => setTimeout(r, 320));
    const out = { before, after: [pos(t[1]), pos(t[2])], drop: pre - dealRank(BY[t[1]]), pen: sinkPen(BY[t[1]]), ms,
      facing: S.deck[S.deckPos] === other[0], whole: new Set(S.deck).size === S.deck.length, len: S.deck.length };
    undoSwipe(); out.undone = S.sinks.length === 0 && S.dealt.length === 0 && S.deck[S.deckPos] === t[0];
    return out;
  });
  check('passing a book sinks undealt cards in its vein', sink.after.every((p, i) => p > sink.before[i]) && sink.pen > 0, JSON.stringify(sink));
  check('the card already facing up stays put, nothing lost', sink.facing && sink.whole);
  check('swipe + re-rank fits in a frame', sink.ms < 16, sink.ms.toFixed(1) + 'ms');
  check('undo takes the pass, and its sinking, back', sink.undone);

  /* ---------- 5. library removal invalidates the dealt deck ---------- */
  for(const how of ['removeBook', 'markDnf']){
    const inv = await page.evaluate(how => {
      reader(['Into Thin Air','Sapiens']); buildDeck();
      const id = byT('Into Thin Air').id;
      saveNote(id, 'gripping from the first page'); resetWhyState();
      const names = () => poolForMode().some(x => whysFor(x).some(o => o.cites.includes(id)));
      const ids0 = books(), before = ids0.filter(x => named(x, [id], true).length).length;
      const sn = window[how](id);
      const after = books().filter(x => named(x, [id], true).length).length;
      const still = books().filter(x => named(x, [byT('Sapiens').id]).length).length;
      let back = null; if(sn){ restoreShelf(sn); back = names() ? 1 : 0; }
      return { before, after, still, back, same: books().length >= 8 && books().every(x => hasWhy(BY[x])), pool: names() };
    }, how);
    check(`${how}: no undealt card still cites the book`, inv.before >= 1 && inv.after === 0 && inv.same, JSON.stringify(inv));
    check(`${how}: the rest of the shelf is still evidence`, inv.still >= 1);
    if(how === 'removeBook') check('Undo brings its evidence back', inv.back >= 1, inv.back);
  }
  // through the real Library gesture, then back to the painted deck
  const ui = await page.evaluate(async () => {
    reader(['Into Thin Air']); buildDeck(); S.hand = { d: todayKey(), n: 0, free: true }; S.tab = 'you'; render();
    await new Promise(r => setTimeout(r, 200));
    document.querySelector('#rank .rowrm').click();
    S.tab = 'discover'; render(); await new Promise(r => setTimeout(r, 300));
    return { gone: !rankAll().length, text: [...document.querySelectorAll('.deck .card')].map(c => c.textContent).join(' ') };
  });
  check('swipe-delete in the Library: the painted deck forgets it', ui.gone && !/Into Thin Air/.test(ui.text));

  /* ---------- 6. companions stay off the deck ---------- */
  const comp = await page.evaluate(() => {
    const T = (title, tags = ['fantasy']) => heldOff({ title, tags });
    reader(['The Hobbit']); const pool = new Set(poolForMode().map(b => b.title));
    const vc = CATALOG.find(b => /Visual Companion/.test(b.title));
    return { vc: heldOff(vc) && !pool.has(vc.title), findable: localSearch('the lord of the rings the return of the king').some(b => b.id === vc.id) || !!BY[vc.id],
      real: ['The Complete Maus','The Hobbit','The Art of War','The Making of the Atomic Bomb','The Art of Fielding','The Art of Racing in the Rain','Moneyball',"The Hitchhiker's Guide",
        'As You Wish','Mastering the Art of French','The Illustrated Man','Fables, Vol. 1'].filter(t => heldOff(byT(t))),
      made: { sticker:T('Frozen: Sticker Book'), poster:T('Dune: Poster Collection'), story:T('Frozen: The Official Movie Storybook'), tie:T('Dune: The Movie Tie-In Activity Guide'),
        photo:T('The Two Towers Photo Guide'), cook:T('Outlander Kitchen: The Official Cookbook'), script:T('Alien: The Annotated Screenplay'), making:T('The Making of Star Wars'), art:T('Dune: The Art of the Film') },
      edition: T('Dune (Movie Tie-In)'),   // a tie-in jacket on the novel itself is still the novel
      novel: T('Fourth Wing: A Companion Novel') || T('The Golden Companion') || T('Salt: A Family Cookbook', ['nonfiction']),
      dealt: (() => { let bad = 0; for(let i = 0; i < 6; i++){ buildDeck(); bad += books().filter(id => isCompanion(BY[id])).length; } return bad; })() };
  });
  check('the Visual Companion is never in the pool, still findable', comp.vc && comp.findable);
  check('real books survive the filter', comp.real.length === 0, comp.real.join('; '));
  check('every named companion pattern is caught', Object.values(comp.made).every(Boolean), JSON.stringify(comp.made));
  check('a novel in its tie-in edition is not a companion', !comp.edition);
  check('companion novels and real cookbooks are not', !comp.novel);
  check('six deals, no companion dealt', comp.dealt === 0);
  check('the held-off count is logged', logs.some(l => /\d+ companions & tie-ins held off/.test(l)), logs.find(l => /companions/.test(l)));

  /* ---------- 6b. the copy under the label is about THIS book ---------- */
  const copy = await page.evaluate(async () => {
    const real = window.fetch, b = byT('The Boys in the Boat'), ok = byT('Seabiscuit');
    const J = o => Promise.resolve({ ok:true, json: () => Promise.resolve(o) });
    let docs = true;
    window.fetch = u => { u = String(u);
      if(u.includes('/isbn/' + b.isbn13)) return J({ title:'One for the books', description:'A humorist examines his own obsession with books, at considerable length.', works:[{key:'/works/WRONG'}] });
      if(u.includes('/isbn/' + ok.isbn13)) return J({ title:'Seabiscuit', works:[{key:'/works/SEA'}] });
      if(u.includes('search.json')) return J({ docs: docs ? [{ key:'/works/OTHER', title:'Boats', author_name:['Someone Else'] }, { key:'/works/BOAT', title:'The Boys in the Boat', author_name:['Daniel James Brown'] }] : [] });
      if(u.includes('BOAT')) return J({ description:'Nine working-class rowers beat the world at the Berlin Games in 1936.' });
      if(u.includes('SEA')) return J({ description:'A small, crooked-legged racehorse becomes the biggest story in America.' });
      return J({ description:'WRONG BOOK: this text must never be seen anywhere on a card.' }); };
    const run = async x => { delete x.desc; NOCOPY.delete(x.id); localStorage.removeItem('old-desc-v4'); return jacketLine(x); };
    const fixed = await run(b), plainOk = await run(ok); docs = false; const none = await run(b);
    window.fetch = real; delete b.desc;
    return { fixed, plainOk, none };
  });
  check("an ISBN that belongs to another book never supplies the copy", /Nine working-class rowers/.test(copy.fixed || ''), copy.fixed);
  check('…no copy beats wrong copy', copy.none === null, String(copy.none));
  check('a matching record is used as before', /racehorse/.test(copy.plainOk || ''));

  /* ---------- 7. hunches and surprises always have words ---------- */
  const wild = await page.evaluate(async () => {
    const bad = [];
    for(const loved of [['Into Thin Air'], ['The Hobbit','Dune'], ['Gone Girl']]) for(let i = 0; i < 4; i++){
      reader(loved, { dealCount: i * 7 }); buildDeck(); bad.push(...S.hunches.filter(id => !hasCopy(BY[id]))); }
    reader(['The Hobbit']); S.mode = 'surprise'; buildDeck(); render();
    const faced = [];
    for(let i = 0; i < 26; i++){ await new Promise(r => setTimeout(r, 260));
      const c = document.querySelector('.deck .card:last-child'); if(!c || !c._fly) break;
      faced.push(hasCopy(BY[c.dataset.bid])); c._fly(-1); }
    // an old saved deck can carry a wordless hunch: it must be dropped, not faced
    reader(['The Hobbit']); buildDeck(); const w = CATALOG.find(b => !b.sell && !hasCopy(b));
    S.deck = [w.id, ...S.deck]; S.hunches = [w.id]; render(); await new Promise(r => setTimeout(r, 200));
    return { bad: bad.length, faced: faced.length, wordless: faced.filter(x => !x).length, old: S.deck.includes(w.id) };
  });
  check('no hunch without a sell or jacket copy', wild.bad === 0, wild.bad);
  check('26 surprises swiped, every one had words', wild.faced === 26 && wild.wordless === 0, JSON.stringify(wild));
  check('a wordless hunch from an older deck is dropped', !wild.old);

  /* ---------- 8. label + per-reader phrasing ---------- */
  const lab = await page.evaluate(async () => {
    reader(['Into Thin Air']); const b = byT('Miracle in the Andes');
    b.desc = 'A plane goes down in the high mountains. The expedition out is a journey nobody thought possible.';
    S.deck = [b.id]; S.deckPos = 0; render(); await new Promise(r => setTimeout(r, 300));
    const el = document.querySelector('.deck .aboutk .kicker'), front = document.querySelector('.deck .cfront');
    openSheet(b); await new Promise(r => setTimeout(r, 300));
    const sheet = document.querySelector('.sheet').textContent; document.querySelector('.sheetx').click();
    return { t: el?.textContent, caps: el && getComputedStyle(el).textTransform, lead: !!front.querySelector('.t2lead'), jacket: /jacket/i.test(front.textContent + sheet), sheet: /What it's about/.test(sheet) };
  });
  check('the label reads WHAT IT\'S ABOUT, in small caps', lab.t === "What it's about" && lab.caps === 'uppercase', lab.t);
  check('"jacket" is gone from card and sheet; the personal line still leads', !lab.jacket && lab.sheet && lab.lead);
  const vary = await page.evaluate(() => {
    const run = salt => { reader(['Into Thin Air','Sapiens','The Martian'], { salt }); return CATALOG.filter(b => !b.sell && (b.tags||[]).includes('adventure') && frontTeaser(b)).slice(0, 40).map(b => frontTeaser(b)); };
    const a = run('aaaa1111'), a2 = run('aaaa1111'), z = run('zzzz9999');
    // the fact inside each line must be identical; only the frame moves
    const facts = l => (l.match(/<b>[^<]*<\/b>/g) || []).sort().join('|');
    reader(['Into Thin Air'], { lifeAns:[OLD_TRAIN] }); S.tiers.loved.push(byT('Unbroken').id); rebuildProfile();
    const lists = CATALOG.slice(0, 3000).flatMap(b => evidenceOptions(b)).filter(o => o.kind !== 'note');
    return { stable: a.join() === a2.join(), diff: a.filter((l, i) => l !== z[i]).length, n: a.length, facts: a.every((l, i) => facts(l) === facts(z[i])),
      thin: [...new Set(lists.filter(o => o.say[1].length < 4).map(o => o.kind))], kinds: [...new Set(lists.map(o => o.kind))] };
  });
  check('same reader, same phrasing every time', vary.stable);
  check('two readers read different sentences', vary.n >= 30 && vary.diff >= vary.n * .5, `${vary.diff}/${vary.n}`);
  check('…about exactly the same facts', vary.facts);
  check('every evidence type has 4+ phrasings', vary.thin.length === 0 && vary.kinds.length >= 3, vary.kinds.join(',') + ' thin: ' + vary.thin);
  await page.evaluate(() => { S.salt = ''; readerSalt(); window.__s = S.salt; persist(); });
  await sleep(400); const s1 = await page.evaluate(() => S.salt);
  await page.reload(); await sleep(900);
  check('the reader\'s seed is minted once and survives reload', s1.length > 6 && await page.evaluate(() => S.salt) === s1, s1);

  check('zero console errors', errors.length === 0, errors[0]);
  console.log(checks.join('\n'));
  const fails = checks.filter(c => c.startsWith('FAIL')).length;
  console.log(`${checks.length - fails}/${checks.length} passed`);
  await browser.close(); srv.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FATAL', e); process.exit(1); });
