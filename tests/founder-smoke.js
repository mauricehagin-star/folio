/* founder-smoke: Round G, the founder's feedback. Reader portrait, splash and entry, cards that use
   their room without cutting a thought, Details, note quills, the dictation read-over, the mark. */
const { chromium, srv, wire, path, fs } = require('./deck-lib.js');
const PORT = 4417, URL0 = `http://localhost:${PORT}/`, APP = '/home/user/folio';
const checks = [], errors = [];
const check = (n, ok, x = '') => checks.push(`${ok ? 'PASS' : 'FAIL'} ${n}${x !== '' && x !== undefined ? `  [${x}]` : ''}`);
const BAD = /\u2014|\btonight|\bevenings?\b|\bmorning|undefined|NaN|\[object/i;
const SIZES = [[320, 568], [375, 550], [375, 600], [375, 667], [390, 660], [390, 720], [390, 763], [390, 844], [430, 850]];
const RICH = { tiers: { loved: ['the-secret-history', 'circe', 'the-overstory', 'stoner', 'the-martian'], fine: ['educated', 'the-shining', 'dune'], nope: ['sapiens-a-brief-history-of-humankind'] },
  saved: ['the-night-circus', 'never-let-me-go'], dnf: ['piranesi'],
  compLog: [['circe', 'dune'], ['the-secret-history', 'circe'], ['stoner', 'the-martian'], ['the-secret-history', 'the-martian'], ['circe', 'the-martian'], ['stoner', 'dune']] };

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const br = await chromium.launch();
  const ctx = await br.newContext({ viewport: { width: 390, height: 660 } });
  await ctx.addInitScript(() => { window.__SR = []; window.SpeechRecognition = class { constructor(){ __SR.push(this); } start(){} stop(){ this.onend && this.onend(); } };
    // every view the app ever paints, from the first frame
    window.__seen = []; new MutationObserver(() => { const v = document.querySelector('.view'); if(v){ const k = v.classList.contains('splash') ? 'splash' : 'app'; if(__seen.at(-1) !== k) __seen.push(k); } }).observe(document, { childList: true, subtree: true }); });
  const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message)); await wire(page);
  const ready = () => page.waitForFunction(() => { try { return CATALOG.length > 9000 && !!document.querySelector('.view'); } catch(e){ return false; } });
  const W = ms => page.waitForTimeout(ms);
  await page.goto(URL0); await ready();
  const reset = x => page.evaluate(x => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove());
    S = Object.assign(freshState(), { view: 'main', tab: 'discover', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), noteTaught: true, hintOver: true }, x);
    QUOTED.clear(); QUOTE_STEP.clear(); FACED = null; LAST_SWIPE = null; NOTE_CTX = null; resetWhyState(); rebuildProfile(); refreshTasteTitle(); buildDeck(); render(); saveNow(); }, x);

  /* ---------- splash and entry ---------- */
  const sp = await page.evaluate(() => ({ t: document.querySelector('.tagline')?.textContent, mark: document.querySelector('h1.wordmark')?.innerText, spines: document.querySelectorAll('.splash .spines, .splash .sp').length, cls: document.querySelector('.view').className, over: document.querySelector('.view').scrollWidth > document.querySelector('.view').clientWidth }));
  check('splash: the title page, tagline and no bar-spines', sp.t === 'Like a friend would.' && /HANDED/i.test(sp.mark) && !sp.spines && /titlepage/.test(sp.cls) && !sp.over, JSON.stringify(sp));
  await reset(RICH);
  check('header: a small wordmark, and the tagline stays on the splash', await page.evaluate(() => { const b = document.querySelector('.topbar'), w = b.querySelector('.wordmark'); return !/Like a friend/i.test(b.innerText) && parseFloat(getComputedStyle(w).fontSize) < 13; }));
  await page.reload(); await ready();
  check('entry: a returning reader never sees the splash, not for a frame', await page.evaluate(() => __seen.join() === 'app' && S.view === 'main'), await page.evaluate(() => __seen.join()));
  await page.evaluate(() => { S.tab = 'you'; S.lastVisit = '2026-01-01'; S.hand = null; S.arrived = null; saveNow(); }); await page.reload(); await ready();
  check('entry: a new day opens on the hand, greeted, with no splash on the way', await page.evaluate(() => __seen.join() === 'app' && S.tab === 'discover' && !!document.querySelector('.arriveline') && document.querySelectorAll('.deck .card').length > 0));
  // left open overnight: the same thing on coming back
  const woke = await page.evaluate(() => { S.tab = 'you'; S.lastVisit = '2026-01-01'; S.hand = null; S.arrived = null; render(); document.dispatchEvent(new Event('visibilitychange')); return S.tab + !!document.querySelector('.arriveline'); });
  check('entry: an app left open overnight greets too', woke === 'discovertrue', woke);

  /* ---------- the mark ---------- */
  const mf = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.webmanifest'), 'utf8')), svg = fs.readFileSync(path.join(APP, 'icon.svg'), 'utf8');
  const png = f => { const b = fs.readFileSync(path.join(APP, f)); return b.readUInt32BE(16) + 'x' + b.readUInt32BE(20); };
  check('icon: every file is there at its declared size', mf.icons.every(i => fs.existsSync(path.join(APP, i.src)) && (!/png$/.test(i.src) || png(i.src) === i.sizes)) && png('apple-touch-icon.png') === '180x180', JSON.stringify(mf.icons));
  check('icon: letters and a point, no bars', (svg.match(/<rect/g) || []).length <= 1 && (svg.match(/<circle/g) || []).length === 1, svg.length);

  /* ---------- portrait: only what the shelf supports ---------- */
  const draw = x => reset(x).then(() => page.evaluate(() => portrait().map(p => [p.k, p.say])));
  const say = p => p.map(x => x[1]).join(' ');
  const rich = await draw(RICH), text = say(rich);
  check('portrait: a full shelf gets two to four lines, one of them a find', rich.length >= 2 && rich.length <= 4 && rich.some(x => x[0] === 'duels') && !BAD.test(text), text);
  const facts = await page.evaluate(() => { const d = S.compLog.map(([w, l]) => BY[w].axes[2] - BY[l].axes[2]).filter(x => Math.abs(x) >= .1); return [d.length, d.filter(x => x > 0).length]; });
  check('portrait: the head-to-head count is the real one', facts[0] === facts[1] && facts[0] >= 5 && new RegExp(`all (?:${['', '', '', '', '', 'five', 'six'][facts[0]]}|${facts[0]}) times`).test(text), facts.join('/') + ' ' + text);
  const cited = await page.evaluate(() => { const all = CATALOG.filter(b => fullT(b.title).length > 4), own = new Set([...rankAll(), ...S.saved, ...S.dnf]), t = portrait().map(p => p.say.replace(/<[^>]+>/g, '')).join(' '); return all.filter(b => t.includes(fullT(b.title)) && !own.has(b.id) && ![...own].some(i => fullT(BY[i].title).includes(fullT(b.title)))).map(b => b.title).filter(x => /^[A-Z].* /.test(x)); });
  check('portrait: names no book the reader hasn\'t shelved', !cited.length, cited.join('|'));
  // each find goes quiet when its evidence falls under the bar
  const four = await draw({ ...RICH, compLog: RICH.compLog.slice(0, 4) }); check('portrait: four head-to-heads aren\'t enough to claim a lean', !four.some(x => x[0] === 'duels'), say(four));
  const mixed = await page.evaluate(() => { S.compLog = [...S.compLog, ...S.compLog.map(([a, b]) => [b, a])]; return READS.duels(); }); check('portrait: nor are head-to-heads that split evenly', mixed === null);
  const thin = await page.evaluate(R => { const out = {}, base = () => { S = Object.assign(freshState(), { view: 'main', tab: 'discover', lastVisit: todayKey() }); }; const run = k => { rebuildProfile(); return READS[k](); };
    const pick = f => CATALOG.filter(b => b.axes && f(b));
    base(); S.tiers.loved = pick(b => b.axes[3] >= .6 && b.axes[2] >= .6).slice(0, 3).map(b => b.id); out.patience3 = !!run('patience'); S.tiers.loved.pop(); out.patience2 = !!run('patience');
    base(); S.tiers.loved = ['circe']; S.notes = { circe: { text: 'The sentences are gorgeous.', d: 1 } }; out.words1 = !!run('words'); S.tiers.loved = ['circe', 'stoner', 'dune']; for(const i of S.tiers.loved) S.notes[i] = { text: 'The sentences are gorgeous.', d: 1 }; out.words3 = !!run('words');
    base(); S.tiers.loved = ['circe', 'dune', 'stoner', 'educated']; S.compLog = [['circe', 'dune', 'story'], ['stoner', 'dune', 'story'], ['circe', 'educated', 'story']]; out.reasons3 = !!run('reasons'); S.compLog.push(['stoner', 'educated', 'story']); out.reasons4 = !!run('reasons');
    out.finds0 = !!run('finds'); S.handed = {}; S.tiers.loved = CATALOG.slice(0, 5).map(b => b.id); S.tiers.nope = CATALOG.slice(5, 10).map(b => b.id); S.tiers.nope.forEach(i => S.handed[i] = 1); out.finds10 = !!run('finds');
    return out; }, RICH);
  check('portrait: every find speaks at its threshold and not a book sooner', thin.patience3 && !thin.patience2 && thin.words3 && !thin.words1 && thin.reasons4 && !thin.reasons3 && !thin.finds0 && thin.finds10, JSON.stringify(thin));
  const FINDS = await page.evaluate(() => Object.keys(READS));
  for(const [n, x] of [['nobody yet', {}], ['one loved book', { tiers: { loved: ['circe'], fine: [], nope: [] } }], ['one disliked book', { tiers: { loved: [], fine: [], nope: ['dune'] } }], ['only saved books', { saved: ['circe', 'dune'] }], ['two books', { tiers: { loved: ['circe'], fine: ['dune'], nope: [] } }]]){
    const p = await draw(x), t = say(p);
    check(`portrait: ${n} gets a warm, honest thin version`, p.length >= 1 && p.length <= 4 && !p.some(q => FINDS.includes(q[0]) || ['leans', 'thread', 'trust'].includes(q[0])) && !BAD.test(t) && (!t.includes('loved') || !!x.tiers?.loved.length || /what you love/.test(t)), t); }
  for(const x of [RICH, {}]){ await reset(x); const r = await page.evaluate(() => { settingsSheet(); const p = document.querySelector('.portrait'), t = p.innerText; return [p.querySelectorAll('[data-p]').length, !!p.querySelector('[data-file]'), t]; });
    check(`portrait: painted at the top of Settings, with its way to the Reader File (${x === RICH ? 'full' : 'empty'} shelf)`, r[0] === await page.evaluate(() => portrait().length) && r[1], r[2].slice(0, 60)); }
  await reset(RICH); await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => settingsSheet()); await W(300);
  check('settings: portrait and all four doors in one look at 390x844', await page.evaluate(() => [...document.querySelectorAll('[data-door]')].every(d => d.getBoundingClientRect().bottom <= innerHeight)));

  /* ---------- cards ---------- */
  const S1 = 'A quiet clerk finds a letter addressed to a man who died before the war began.', S2 = 'Then the replies start to arrive.', S3 = 'Across four decades and three continents, two families circle a secret that neither will name, until a granddaughter with a stubborn streak and a borrowed typewriter decides to write the whole thing down herself.', S5 = 'Set in a port city that no longer appears on maps, it asks what a promise is worth when everyone who heard it is gone.';
  const DESC = [[S1, S2, S3, S5].join(' '), S3, [S3, S5, S1].join(' '), S1, S1 + ' ' + S5 + ' The last line trails away into'];
  let grow = [];
  for(const [w, h] of SIZES){ await page.setViewportSize({ width: w, height: h });
    const sweep = mode => page.evaluate(([DESC, mode]) => { document.querySelectorAll('.sheet,.sheetveil').forEach(e => e.remove());
      S = Object.assign(freshState(), { view: 'main', tab: 'discover', salt: 'q', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), arrived: todayKey() });
      const find = t => CATALOG.find(b => b.title.startsWith(t)).id, sh = find('A Short History of Nearly');
      S.mode = mode; S.genre = mode === 'genre' ? 'literary' : null;
      S.tiers.loved = [sh, 'circe', 'the-overstory', 'stoner', find('The Curious Incident')];
      S.notes = { circe: { text: 'I loved how lonely it was and I kept rereading whole pages of it out loud because the sentences are gorgeous and they never show off. The sentences are gorgeous.', d: 1 } };
      rebuildProfile(); buildDeck(); render();
      // For you only ever deals a book with a reason: that sweep is over those
      const fy = mode === 'foryou', long = [], pool = fy ? (c => [...c.filter(b => b.sell), ...c.filter((b, i) => !b.sell && (i % 9 === 0 || fullT(b.title).length > 60))].slice(0, 230))(CATALOG.filter(b => !known(b.id) && !heldOff(b) && hasWhy(b)))
        : [...CATALOG.filter(b => b.sell && !known(b.id)).filter((b, i) => i % 4 === 0), ...CATALOG.filter((b, i) => !b.sell && !known(b.id) && !heldOff(b) && (i % 60 === 0 || fullT(b.title).length > 70)).slice(0, 190)];
      const o = { n: 0, quotes: 0, over: [], cut: [], jacket: [], details: [], full: 0, titles: [], chars: 0, j: 0, jl: 0 };
      pool.forEach((b, k) => { if(!b.sell) b.desc = DESC[k % DESC.length];
        S.deck = [b.id]; S.deckPos = 0; S.dealt = []; S.hand = null; whyState.noteCard = undefined; QUOTED.clear(); PLAN.key = null; drawDeck(document.querySelector('#deckarea'));
        const c = document.querySelector('.deck .card:last-child'); if(!c || c.dataset.bid !== b.id) return; o.n++;
        const f = c.querySelector('.cfront'), a = f.querySelector('.acts'), last = [...f.querySelectorAll('.sell,.jsub,.tease')].pop(), end = last.offsetTop + last.offsetHeight, d = f.querySelector('[data-details]'), t = f.innerText, why = [...f.querySelectorAll('.sell,.jsub,.tease,.t2lead')].filter(e => !e.querySelector('.jtxt')).map(e => e.innerText).join(' ');
        if(f.scrollHeight > f.clientHeight || f.scrollWidth > f.clientWidth || end > a.offsetTop + 1) o.over.push(b.title);
        if(!d || !d.offsetHeight || !/Details/.test(d.textContent)) o.details.push(b.title);
        for(const m of t.matchAll(/You (?:said|called)[^\u201c]*\u201c([^\u201d]*)\u201d/g)){ o.quotes++; if(!/[.!?]$/.test(m[1]) || /\u2026/.test(m[1])) o.cut.push(m[1]); }
        const x = f.querySelector('.jtxt'); if(x){ o.j++; if(k % 5 === 0){ o.jl++; o.chars += x.textContent.length; } if(!/[.!?]["\u201d\u2019)]?$/.test(x.textContent.trim()) || /\u2026/.test(x.textContent)) o.jacket.push(x.textContent.slice(-40)); }
        if(why.includes(BY[sh].title)) o.full++; else if(/A Short History[^.]*\u2026/.test(why) && a.offsetTop - end > 40) o.titles.push(b.title); });
      return o; }, [DESC, mode]);
    const r = await sweep('genre'), y = await sweep('foryou');
    check(`cards ${w}x${h}: For you, nothing spills over ${y.n} reasons, quotes whole, no jacket up front, Details on all`, y.n > 150 && !y.over.length && y.quotes > 0 && !y.cut.length && y.j === 0 && !y.details.length && y.full > 0 && !y.titles.length, JSON.stringify([y.n, y.quotes, y.full, y.over.slice(0, 3), y.cut.slice(0, 3), y.titles.slice(0, 3)]));
    grow.push(Math.round(r.chars / Math.max(1, r.jl)));
    check(`cards ${w}x${h}: nothing spills over ${r.n} cards`, r.n > 150 && !r.over.length, r.over.slice(0, 3).join(' | '));
    check(`cards ${w}x${h}: quotes are whole sentences, jackets end on one`, r.quotes > 0 && !r.cut.length && r.j > 50 && !r.jacket.length, `${r.quotes} quotes, ${r.j} jackets ` + [...r.cut, ...r.jacket].slice(0, 3).join(' | '));
    check(`cards ${w}x${h}: Details on every one`, !r.details.length, r.details.slice(0, 3).join(' | '));
    check(`cards ${w}x${h}: a long title is said in full unless there's no room`, r.full > 0 && !r.titles.length, r.full + ' ' + r.titles.slice(0, 3).join(' | ')); }
  // 390x844 sets the words larger instead, so like is compared with like: same type, taller card
  check('cards: a bigger card carries more of the jacket', grow[6] > grow[4] * 1.3 && grow[7] > grow[0] * 1.4, grow.join());

  await page.setViewportSize({ width: 390, height: 660 }); await reset(RICH); await W(200);
  check('details: said once per card, and "Tap for more" is gone after the first hand', await page.evaluate(() => { const c = document.querySelector('.card:last-child .cfront'); return c.querySelectorAll('[data-details]').length === 1 && !c.querySelector('.fliphint') && !/Tap for more/i.test(c.innerText); }));
  await page.click('.card:last-child [data-details]'); await W(500);
  check('details: turns the card over', await page.evaluate(() => document.querySelector('.card:last-child').classList.contains('flipped') || !!document.querySelector('.card:last-child .cback')?.offsetHeight));

  /* ---------- notes: the words themselves ---------- */
  const q = await page.evaluate(() => { const T = ['I loved how lonely it was and I kept going. The sentences are gorgeous.', 'it broke my heart', 'Einstein is just such a fascinating person I really enjoyed learning how his mind worked and it made me want to read everything else about him and also the physics parts were clear', 'Loved it! Would read again?'];
    return T.map(t => [t, noteQuotes(t)]); });
  check('quotes: whole, punctuated, and in the reader\'s own words', q.every(([t, l]) => l.every(x => /[.!?]$/.test(x) && !/\u2026/.test(x) && t.toLowerCase().includes(x.replace(/[.!?]$/, '').toLowerCase()))), JSON.stringify(q));

  /* ---------- Library: hollow and filled quills ---------- */
  const NOTES = { circe: { text: 'I read it in two sittings. The sentences are gorgeous and never show off.', d: 2 }, piranesi: { text: 'I got lost and it never found me.', d: 1 }, 'never-let-me-go': { text: 'Not yet.', d: 1 } };
  for(const [w, h] of [[390, 660], [320, 568]]){ await page.setViewportSize({ width: w, height: h }); await reset({ ...RICH, tab: 'you', notes: NOTES }); await W(150);
    const r = await page.evaluate(() => { const row = e => ({ t: e.querySelector('.t').textContent, ink: e.querySelectorAll('.t .inked').length, ask: e.querySelectorAll('[data-quill]').length, line: e.querySelector('.rownote')?.textContent || '', h: e.offsetHeight, wide: [...e.querySelectorAll('.ri, .quill, .t, .rownote')].some(x => x.getBoundingClientRect().right > e.getBoundingClientRect().right + .5), clip: (x => !!x && x.scrollHeight > x.clientHeight + 1)(e.querySelector('.rownote')) });
      return { rank: [...document.querySelectorAll('#rank .rowb, #noperows .rowb')].map(row), ids: rankAll(), all: [...document.querySelectorAll('.rowb')].filter(e => /Piranesi/.test(e.textContent)).map(row) }; });
    const ok = r.rank.every((x, i) => { const has = r.ids[i] in NOTES, liked = !RICH.tiers.nope.includes(r.ids[i]); return x.ink === +has && x.ask === +(!has && liked) && !!x.line === has; });
    check(`library ${w}: filled quill with a note, hollow without, never both`, ok, JSON.stringify(r.rank.map(x => [x.ink, x.ask])));
    check(`library ${w}: a set-down book with a note shows it too`, r.all.length === 1 && r.all[0].ink === 1 && r.all[0].line.length > 0, JSON.stringify(r.all));
    const lines = [...r.rank, ...r.all].map(x => x.line.trim().replace(/^\u201c|\u201d$/g, '')).filter(Boolean);
    check(`library ${w}: the note's line is a whole sentence from it`, lines.length === 2 && lines.every(l => /[.!?]$/.test(l) && !/\u2026/.test(l) && Object.values(NOTES).some(n => n.text.includes(l.slice(0, -1)))), lines.join(' | '));
    check(`library ${w}: rows stay comfortable`, [...r.rank, ...r.all].every(x => x.h >= 56 && x.h <= 130 && !x.wide && !x.clip), JSON.stringify([...r.rank, ...r.all].map(x => [x.h, x.wide, x.clip]))); }
  await page.evaluate(() => { document.querySelector('[data-tab="saved"]').click(); }); await W(150);
  check('saved rows carry no quills', await page.evaluate(() => !document.querySelector('.rowb .inked, .rowb [data-quill]')));
  // the invitation sits where a thumb swipes: it must still swipe
  await page.setViewportSize({ width: 390, height: 660 }); await reset({ ...RICH, tab: 'you' }); await W(200);
  const b = await page.locator('#rank .rowb').nth(1).locator('[data-quill]').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 - 95, b.y + b.height / 2, { steps: 8 }); await page.mouse.up(); await W(350);
  check('a swipe begun on the quill opens the row, not a sheet', await page.evaluate(() => document.querySelectorAll('#rank .rowb')[1].classList.contains('open') && !document.querySelector('.sheet')));
  await page.locator('#rank .rowb').nth(2).locator('[data-quill]').click(); await W(250);
  check('and a tap on it opens the note', !!(await page.$('.notesheet')));

  /* ---------- the note affordances and their why ---------- */
  const why = await page.evaluate(() => { document.querySelectorAll('.sheet,.sheetveil').forEach(e => e.remove()); const out = { shelf: document.querySelector('.saywhy')?.textContent }; for(const [k, id] of [['loved', 'stoner'], ['fine', 'dune'], ['nope', 'sapiens-a-brief-history-of-humankind']]){ openSheet(BY[id]); out[k] = document.querySelector('#noteb small')?.textContent; document.querySelectorAll('.sheet,.sheetveil').forEach(e => e.remove()); } openNoteCard('dune', 'main'); out.card = !!document.querySelector('.notecard .bigquill svg'); return out; });
  check('add a note: each surface gives its own one-line why', new Set([why.shelf, why.loved, why.fine, why.nope]).size === 4 && !why.shelf && [why.loved, why.fine, why.nope].every(x => x && x.length < 90 && !BAD.test(x)) && why.card, JSON.stringify(why));

  /* ---------- the dictation read-over ---------- */
  const st = () => page.evaluate(() => { const v = q => { const e = document.querySelector(q); return !!e && e.offsetHeight > 0; }, t = document.querySelector('[data-notetext]'); return { rev: v('[data-review]'), tidy: v('[data-tidied]'), heard: v('.asheard'), foc: document.activeElement === t, end: t.selectionStart === t.value.length, val: t.value }; });
  await page.fill('[data-notetext]', 'Typed by hand, every word.'); const typed = await st();
  check('dictation: typing never brings up the read-over line', !typed.rev && !typed.heard);
  await page.fill('[data-notetext]', '');
  const speak = async t => { await page.click('[data-mic]'); await page.evaluate(t => __SR.at(-1).onresult({ results: [Object.assign([{ transcript: t }], { isFinal: true })] }), t); await page.click('[data-mic]'); await W(120); };
  await speak('um i i loved how the trees are the main carrot ears'); const spoke = await st();
  check('dictation: spoken words come back tidied, with one line asking for a read and the cursor waiting', spoke.rev && spoke.heard && spoke.foc && spoke.end && spoke.val === 'I loved how the trees are the main carrot ears.', JSON.stringify(spoke));
  await page.fill('[data-notetext]', spoke.val.replace('carrot ears', 'characters')); const fixed = await st();
  check('dictation: a small fix ends the read-over and keeps what was heard', !fixed.rev && fixed.heard && fixed.tidy, JSON.stringify(fixed));
  await page.fill('[data-notetext]', 'Something else altogether, about gods and islands.'); const over = await st();
  check('dictation: a rewrite lets the recording go', !over.rev && !over.heard && !over.tidy, JSON.stringify(over));
  check('dictation: nothing guesses at the reader\'s grammar', await page.evaluate(() => tidyVoice('me and her was reading it')) === 'Me and her was reading it.');

  check('no page errors', !errors.length, errors.join(' | '));
  console.log(checks.join('\n')); await br.close(); srv.close();
  process.exit(checks.some(c => c.startsWith('FAIL')) ? 1 : 0);
})().catch(e => { console.log(checks.join('\n')); console.log('FATAL', e); process.exit(1); });
