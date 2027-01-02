/* why-smoke: no card in For you without a reason that is this reader's own; the three ways to add
   a book, side by side everywhere; a line of your own on a card for someone; the Reading tab. */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const { REPO, serve, mockOL } = require('./shelf-lib.js');
const PORT = 4593, URL0 = `http://localhost:${PORT}/`, W = ms => new Promise(r => setTimeout(r, ms)), CHECKS = [];
const BAD = /\u2014|\btonight|\bevenings?\b|\bmorning|\bbedtime|undefined|NaN|\[object/i;
// what a reason may never be: the record read back to the reader
const SHRUG = /first published|published in \d|readers file it|file it under|\brated \d|\d[\d.,]*K? (?:readers|ratings)|five stars|<b>\s*<\/b>/i;
const SIZES = [[320, 568], [375, 550], [375, 600], [375, 667], [390, 660], [390, 720], [390, 763], [390, 844], [430, 850]];
(async () => {
  const srv = await serve(PORT), br = await chromium.launch(), errors = [], copy = new Set();
  const check = (n, ok, x) => CHECKS.push(`${ok ? 'PASS' : 'FAIL'} ${n}${x !== undefined && x !== '' ? '  [' + (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 500) + ']' : ''}`);
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 } });
  // the very first frame that has a tab bar: what do its tabs say?
  await ctx.addInitScript(() => { new MutationObserver(() => { const t = document.querySelector('.tabbar'); if(t && !window.__first) window.__first = ['saved', 'reading'].map(k => t.querySelector(`[data-tab="${k}"]`)?.textContent.trim() || '').join(); }).observe(document, { childList: true, subtree: true }); });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if(m.type() === 'error' && !/Failed to load/.test(m.text())) errors.push(m.text()); });
  const net = await mockOL(page, { docs: [] });
  const DOCS = { now: [] };
  await page.route(/openlibrary\.org\/search\.json/, r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ docs: DOCS.now }) }));
  const ready = () => page.waitForFunction(() => { try { return SHELVED_ALL; } catch(e){ return false; } });
  await page.goto(URL0); await ready();
  const put = (x = {}) => page.evaluate(x => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove()); LAST_SWIPE = null; FACED = null; QUOTED.clear(); QUOTE_STEP.clear();
    S = Object.assign(freshState(), { view: 'main', tab: 'discover', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), hintOver: true, noteTaught: true }, x); FRESH = []; resetWhyState(); rebuildProfile(); buildDeck(); render(); }, x);
  const size = (width, height) => page.setViewportSize({ width, height });
  const RICH = await page.evaluate(() => { const I = l => l.map(t => CATALOG.filter(b => b.title.startsWith(t)).sort((a, z) => (z.ratings_count || 0) - (a.ratings_count || 0))[0]?.id).filter(Boolean);
    return { tiers: { loved: I(['The Remains of the Day', 'A Short History of Nearly', 'The Psychology of Money', 'Sapiens', 'Into Thin Air', 'Siddhartha', 'The Martian', 'Born to Run', 'Atomic Habits', 'Thinking, Fast', 'Steve Jobs', 'The Rosie Project']), fine: I(['Dune', 'The Alchemist', 'Outliers', 'Grit', 'Shoe Dog', 'The Night Circus']), nope: I(['Gone Girl', 'Twilight']) },
      saved: I(['Einstein', 'Cosmos', 'Meditations', 'Never Let Me Go', 'The Innovators', 'Project Hail Mary', 'Endurance', 'Range', 'The Selfish Gene', 'Good to Great', 'Entangled Life', 'Circe']),
      notes: { 'the-remains-of-the-day': { text: 'So restrained, and it wrecked me by the last page.', d: 1 }, 'the-martian': { text: 'Funny in a way that sneaks up on you. I kept reading bits out loud.', d: 1 } } }; });

  /* ---------- 1. no reason, no card ---------- */
  await put(RICH);
  const gate = await page.evaluate(() => { const own = new Set([...rankAll(), ...S.saved]), o = { deals: 0, cards: 0, bad: [], supply: poolForMode().filter(hasWhy).length, pool: poolForMode().length };
    for(let d = 0; d < 12; d++){ buildDeck(); o.deals++; const P = ensurePlan(); for(const id of S.deck){ const b = BY[id]; if(!b) continue; o.cards++; const e = P.ev.get(id); if(!e || !WHY_KINDS.has(e.kind) || !(e.cites.some(c => own.has(c)) || e.kind === 'life')) o.bad.push(b.title); } S.deck.slice(0, 5).forEach(noteShown); }
    return o; });
  check('For you: every card of twelve deals names a book, a note or an author of theirs', gate.cards > 200 && !gate.bad.length, gate);
  check('…and there are plenty to deal', gate.supply > 1000, `${gate.supply} of ${gate.pool}`);
  const none = await page.evaluate(async () => { const out = { shown: [], n: 0 }, l = poolForMode().filter(b => !hasWhy(b) && !isWordless(b)); const ph = CATALOG.find(b => /^The Phoenix Project/.test(b.title));
    for(const b of [ph, ...l.filter((x, i) => i % Math.ceil(l.length / 25) === 0)].filter(Boolean)){ out.n++; buildDeck(); S.deck = [b.id, ...S.deck.filter(x => x !== b.id)]; S.deckPos = 0; render(); if(hasWhy(b) || document.querySelector(`.deck .card[data-bid="${b.id}"]`)) out.shown.push(b.title); }
    return out; });
  check('a book with no reason is never on the counter, even pushed onto the deck (The Phoenix Project among them)', none.n > 15 && !none.shown.length, none);
  await put(RICH); const live = await page.evaluate(() => { const t = { title: 'Nobody Asked', author: 'A. Stranger', tags: ['cooking'], axes: [.5, .5, .5, .5], live: true, src: 'apple', sell: undefined, desc: 'A book about nothing in particular for anyone.' }; FRESH = [1, 2, 3].map(i => BY['fx' + i] = { ...t, id: 'fx' + i, title: t.title + i }); buildDeck(); const r = S.deck.some(i => /^fx/.test(i)); FRESH = []; return r; });
  check('nor does a new release slip in without one', !live);
  await put({}); const cold = await page.evaluate(() => ({ n: S.deck.length, t: document.querySelector('#deckarea').innerText })); copy.add(cold.t);
  check('someone we know nothing about gets an honest word, not a generic card', cold.n === 0 && /We don't know you yet\./.test(cold.t) && /Add a book you loved/.test(cold.t) && /Surprise me instead/.test(cold.t), cold);
  await page.click('#wildb'); await W(100); check('…and wild cards one tap away', await page.evaluate(() => S.mode === 'surprise' && /wild card|picked blind/i.test(document.querySelector('.deck .card:last-child .cfront').innerText)));
  await put({ tiers: { loved: ['sapiens-a-brief-history-of-humankind'], fine: [], nope: [] } }); const worn = await page.evaluate(async () => { let n = 0; S.hand = { d: todayKey(), n: 0, free: true }; render(); for(; n < 30; n++){ const c = [...document.querySelectorAll('.deck .card')].pop(); if(!c?._fly) break; c._fly(-1); await new Promise(r => setTimeout(r, 270)); } return n; });
  check('thirty passes in a row don\'t unsay a loved book: the deck still has reasons', worn === 30, worn);

  /* ---------- 2. what the reasons say ---------- */
  await put(RICH); const said = await page.evaluate(SRC => { const R = new RegExp(SRC, 'i'), bad = [], forms = new Set(); let n = 0;
    for(const b of CATALOG){ if(known(b.id)) continue; for(const o of whysFor(b)) for(const l of [...o.say[1], ...(o.also || [])]){ n++; forms.add(o.kind); if(R.test(l) || !/[.!?\u201d]$/.test(l.replace(/<[^>]+>/g, '')) || !/<b>|\u201c/.test(l)) bad.push(l); } }
    const at = (m, g) => { S.mode = m; S.genre = g || null; S.likeId = m === 'like' ? 'circe' : null; buildDeck(); for(const b of CATALOG.filter((x, i) => !known(x.id) && i % 23 === 0)){ n++; const t = [frontHtml(b, false).replace(/<div[^>]*data-jacket>.*?<\/div>/gs, ''), whyBack(b, { surprise: m === 'surprise' }).html, whyHtml(b), tasteWhy(b, CATALOG[0], [b.id]) || ''].join(' ').replaceAll(b.sell ? sellHtml(b.sell) : '\u0000', ''); if(R.test(t)) bad.push(m + ': ' + t); } };
    at('foryou'); at('surprise'); at('genre', 'literary'); at('genre', 'nonfiction'); at('fresh'); at('like', null); S.mode = 'foryou'; S.likeId = null;
    return { n, bad: bad.slice(0, 5), forms: [...forms] }; }, SHRUG.source);
  check('no reason anywhere is the record read back: no year, no rating count, no list of tags', said.n > 5000 && !said.bad.length, said);
  const src = fs.readFileSync(path.join(REPO, 'app.js'), 'utf8');
  check('and no such line is left in the code', !/first published in|Readers file it under/i.test(src));
  const nowhy = await page.evaluate(() => { const b = CATALOG.find(x => x.sell && !known(x.id) && !hasWhy(x)); openSheet(b); const t = document.querySelector('.sheet').innerText; return { why: !!document.querySelector('.sheet #why') || /why it's for you/i.test(t), about: /what it's about/i.test(t), t: b.title }; });
  check('sheet: with no reason there is no "Why it\'s for you" at all, and the book is still described', !nowhy.why && nowhy.about, nowhy);
  await put(RICH); const same = await page.evaluate(() => { const id = S.deck[S.deckPos], x = e => e ? e.textContent.trim() : 'missing', c = document.querySelector('.card:last-child'), f = x(c.querySelector('.whyfirst')); c.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); openSheet(BY[id]); return [f, x(document.querySelector('.card:last-child .cback .whylead')), x(document.querySelector('.sheet #why .whylead'))]; });
  check('front, back and sheet give the same reason', same.every(x => x === same[0]), same);

  /* ---------- 3. why first, at nine sizes ---------- */
  for(const [w, h] of SIZES){ await size(w, h); await put(RICH); const r = await page.evaluate(() => { const bad = []; let n = 0; const deck = S.deck.filter(i => BY[i]);
      for(const id of deck){ S.deck = [id]; S.deckPos = 0; S.dealt = []; S.hand = null; PLAN.key = null; drawDeck(document.querySelector('#deckarea')); const c = document.querySelector('.deck .card:last-child'), f = c.querySelector('.cfront'), a = f.querySelector('.acts'), L = [...f.querySelectorAll('.sell, .tease')]; n++;
        const last = L.at(-1), [kick, first] = f.querySelector('.t2wrap').children;
        if(!kick.matches('.whykick') || !first.matches('.whyfirst') || /what it's about/i.test(f.innerText) || L.some(e => !/[.!?\u201d]$/.test(e.textContent.trim()) || /\u2026$/.test(e.textContent)) || f.scrollHeight > f.clientHeight || last.offsetTop + last.offsetHeight > a.offsetTop + 1 || !/about/i.test(c.querySelector('.cback').textContent)) bad.push(BY[id].title); }
      return { n, bad }; }); check(`${w}x${h}: the reason leads, in whole sentences, and the book waits behind Details`, r.n >= 20 && !r.bad.length, r); }

  /* ---------- 4. three ways to add, one bar ---------- */
  const bar = q => page.evaluate(q => { const b = [...document.querySelectorAll(q)], r = b.map(x => x.getBoundingClientRect());
    return { n: b.length, t: b.map(x => x.innerText.trim()).join(), on: b.filter(x => x.getAttribute('aria-pressed') === 'true').length, fit: r.every(q => q.height >= 32 && q.left >= 0 && q.right <= innerWidth), row: new Set(r.map(q => q.top)).size, whole: b.every(x => x.scrollWidth <= x.clientWidth - Math.min(0, parseFloat(getComputedStyle(x, '::after').right))), doc: document.documentElement.scrollWidth <= innerWidth }; }, q);   // less the reach drawn past the edge
  for(const th of ['dark', 'light']) for(const [w, h] of [[320, 568], [360, 640], [390, 844]]){ await size(w, h); await put(RICH); await page.evaluate(t => { setTheme(t); openSheet(BY['wolf-hall']); }, th); const t = await bar('.sheet .slimbar button');
    check(`sheet ${w} ${th}: one bar of three, nothing marked yet`, t.n === 3 && t.row === 1 && !t.on && t.fit && t.whole && t.doc && t.t === (w <= 350 ? 'I read it,Reading it,Save it' : 'I read it,I\'m reading this,Save it') && !await page.$('.standacts button'), t); }
  await page.evaluate(() => setTheme('dark')); await page.click('#saveb'); await W(50); check('Save it says so and stays', await page.evaluate(() => S.saved.includes('wolf-hall') && document.querySelector('#saveb').innerText.trim() === 'Saved' && document.querySelector('#saveb').getAttribute('aria-pressed') === 'true' && !!document.querySelector('#pileb') && !/\d/.test(document.querySelector('.tabbar').textContent)));
  await page.click('#nowb'); check('I\'m reading this moves it to Reading, and the bar stays wordless about it', await page.evaluate(() => S.reading['wolf-hall'] && !S.saved.includes('wolf-hall') && !/\d/.test(document.querySelector('.tabbar').textContent) && /in your Reading tab/.test(document.querySelector('.toast').innerText)));
  for(const th of ['dark', 'light']){ await size(320, 568); await put(RICH); const t = await page.evaluate(t => { setTheme(t); const s = triageSheet({ kicker: 'Your list', title: 'Four to sort', from: 'your list' }); ['wolf-hall', 'hamnet', 'stoner', 'piranesi'].forEach((id, i) => s.add({ id, dest: ['read', 'now', 'want', 'skip'][i] })); s.ready();
      const segs = [...document.querySelectorAll('.trow .seg')]; return { t: [...segs[0].children].map(b => b.textContent).join(), fit: segs.every(s => s.getBoundingClientRect().right <= innerWidth - 8 && [...s.children].every(b => b.scrollWidth <= b.clientWidth && b.offsetHeight === s.children[0].offsetHeight && b.getClientRects().length === 1)), doc: document.documentElement.scrollWidth <= innerWidth, all: [document.querySelector('#readall').textContent, document.querySelector('#wantall').textContent].join() }; }, th);
    check(`sorting a list, 320 ${th}: four choices, none cut`, t.t === 'Read it,Reading,Save it,Skip' && t.fit && t.doc && t.all === 'Read it,Save it', t);
    const o = await page.evaluate(() => { const b = document.querySelector('.trow .owntog'), look = () => { const c = getComputedStyle(b), s = getComputedStyle(b.querySelector('svg')); return [getComputedStyle(b.querySelector('span')).textDecorationLine, s.fill, c.opacity, c.color]; }; const off = look(); b.click(); return { off, on: look() }; });
    check(`not at home, 320 ${th}: a dim outline, never struck through`, o.off[0] === 'none' && o.off[1] === 'none' && +o.off[2] < 1 && o.on[0] === 'none' && o.on[1] === o.on[3] && o.on[2] === '1' && o.on[3] !== o.off[3], o); }
  await page.click('#wantall'); const all = await page.evaluate(() => [...document.querySelectorAll('.trow .seg')].map(s => s.querySelector('[aria-pressed="true"]').dataset.d).join()); check('"Mark all" leaves an open book and a skipped one alone', all === 'want,now,want,skip', all);
  await page.click('#applyb'); check('and it lands in Reading, dated today', await page.evaluate(() => Date.now() - S.reading.hamnet?.d < 6e4 && S.saved.includes('wolf-hall') && S.saved.includes('stoner') && !S.saved.includes('piranesi')));

  /* ---------- 5. search: one Add, which opens into the three ---------- */
  DOCS.now = []; await put(RICH); await page.evaluate(() => { S.addFrom = 'saved'; setView('build'); }); await page.fill('#q', 'wolf'); await page.waitForSelector('#res .addone'); await W(500);
  check('search rows carry one quiet Add', await page.evaluate(() => [...document.querySelectorAll('#res .rowb')].filter(r => !r.querySelector('.shelved')).every(r => r.querySelectorAll('button').length === 1 && r.querySelector('.addone').getAttribute('aria-expanded') === 'false')) && await page.locator('#res .addone').first().innerText() === 'Add');
  for(const th of ['dark', 'light']){ await page.evaluate(t => setTheme(t), th); await page.locator('#res .addone').first().click(); await W(350); const t = await bar('#res .rowb.adding [data-add]');
    check(`320 ${th}: a tap fans it into the three`, t.n === 3 && t.row === 3 && t.fit && t.whole && t.doc && t.t === 'I read it,Reading,Save it', t); if(th === 'dark'){ await page.click('h1'); await W(350); } }
  await page.click('h1'); await W(350);
  await page.locator('#res .addone').first().click(); check('one row open at a time', await page.locator('.rowb.adding').count() === 1); await page.click('h1'); check('a tap elsewhere folds it back to Add', await page.locator('.rowb.adding').count() === 0 && await page.locator('#res .addone').first().innerText() === 'Add');
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.locator('#res .addone').first().click(); check('with reduced motion it just swaps', await page.evaluate(() => getComputedStyle(document.querySelector('.fan button')).transitionDuration === '0s')); await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.keyboard.press('Escape'); check('Escape folds it too', await page.locator('.rowb.adding').count() === 0); await page.evaluate(() => setTheme('dark'));
  const first = await page.locator('#res .rowb:has(.addone)').first().getAttribute('data-bid'), row = `#res .rowb[data-bid="${first}"]`, pick = async k => { await page.click(row + ' .addone'); await page.click(`${row} [data-add="${k}"]`); };
  await pick('want'); check('Save it', await page.evaluate(i => S.saved.includes(i), first) && /Saved ✓/.test(await page.innerText(row + ' .addrow'))); await pick('now'); check('Reading: off the saved list', await page.evaluate(i => !!S.reading[i] && !S.saved.includes(i), first) && /Reading ✓/.test(await page.innerText(row + ' .addrow')));
  await pick('read'); await page.click('.sheet [data-t="loved"]'); await W(100); check('I read it: asked how it was, then shelved', await page.evaluate(i => S.tiers.loved.includes(i) && !S.reading[i], first) && /Shelved ✓/.test(await page.innerText(row + ' .addrow')));

  /* ---------- 6. books made out of other people's books ---------- */
  const D = (k, title, author_name, x = {}) => ({ key: '/works/' + k, title, author_name, first_publish_year: 2014, ...x });
  const SIDE = "A sidekick for Graeme Simsion's The Rosie project", CONV = 'Conversations on the Rosie Project by Graeme Simsion';
  DOCS.now = [D('S1', SIDE, ['BookBuddy']), D('S2', CONV, ['Daily Books'], { ratings_count: 9000 }), D('S3', 'Summary of The Rosie Project', ['Ann Other'], { ratings_count: 9000 }), D('S4', 'The Rosie Result', ['Graeme Simsion'], { ratings_count: 3 }), D('S5', 'The Rosie Project', ['Graeme Simsion'])];
  await put({}); await page.evaluate(() => { S.addFrom = 'saved'; setView('build'); }); await page.fill('#q', 'The Rosie project'); await W(900); const got = await page.$$eval('#res .rowb .t', x => x.map(e => e.textContent));
  check('the two from his search are gone, and the real book is first', !got.includes(SIDE) && !got.includes(CONV) && /^The Rosie Project/.test(got[0]), got); check('a doubtful one goes below every real one, still there to find', got.at(-1) === 'Summary of The Rosie Project' && got.includes('The Rosie Result'), got);
  const kn = await page.evaluate(() => { const k = (title, a, o = []) => knockoff({ title, author_name: [].concat(a) }, o), L = [{ title: 'Designing Your Life', author_name: ['Bill Burnett', 'Dave Evans'] }, { title: 'Dune', author: 'Frank Herbert' }, { title: 'Atomic Habits', author: 'James Clear' }, { title: 'Underground', author: 'Haruki Murakami' }];
    return { hide: [['X', 'SparkNotes'], ['X', 'Instaread Summaries'], ['X', 'Blinkist'], ['X', 'Summary Station'], ['X', 'BookRags'], ['SparkNotes: Dune', 'Someone']].map(a => k(...a)), low: [['Summary of Atomic Habits by James Clear', 'Ann Lee'], ['Dune: A Study Guide', 'X Y'], ['Workbook for Atomic Habits', 'X Y'], ['Analysis of Dune', 'X Y'], ['Key Takeaways from Atomic Habits', 'X Y'], ['Lessons from Atomic Habits by James Clear', 'X Y'], ['Study Guide: Dune', 'X Y']].map(a => k(a[0], a[1], L)),
      keep: [['Designing Your Life Workbook', 'Dave Evans'], ['The Designing Your Life Workbook', 'Bill Burnett'], ['Workbook', 'Steven Heighton'], ['Conversations with Friends', 'Sally Rooney'], ['Notes from Underground', 'Fyodor Dostoyevsky'], ['Analysis of Matter', 'Bertrand Russell'], ['Lessons in Chemistry', 'Bonnie Garmus'], ['The Anxiety and Phobia Workbook', 'Edmund J. Bourne'], ['Crucial Conversations', 'Kerry Patterson']].map(a => k(a[0], a[1], L)),
      shelf: CATALOG.filter(b => knockoff(b, localSearch(b.title.split(':')[0]))).map(b => b.title) }; });
  check('mills are hidden, wrappers sink, and a real workbook stays', kn.hide.every(x => x === 2) && kn.low.every(x => x === 1) && kn.keep.every(x => x === 0), kn); check('of our own 9,800 only the one that is a summary goes', kn.shelf.length === 1 && /BookRags/.test(kn.shelf[0]), kn.shelf);
  const quiet = await page.evaluate(async () => (await olDocs('The Rosie Project')).map(d => d.title)); check('the photo of a shelf doesn\'t match them either', quiet.join() === 'The Rosie Result,The Rosie Project', quiet);
  DOCS.now = [];

  /* ---------- 7. a line of your own ---------- */
  await size(390, 844); await put(RICH); await page.evaluate(() => { const o = CanvasRenderingContext2D.prototype.fillText; window.__drawn = []; CanvasRenderingContext2D.prototype.fillText = function(s, x, y){ __drawn.push([String(s), this.measureText(s).width, y, this.font]); return o.apply(this, arguments); }; });
  const send = async id => { await page.evaluate(id => { document.querySelectorAll('.sheet,.sheetveil').forEach(e => e.remove()); __drawn = []; sendSheet(BY[id]); }, id); await settled(); }, settled = () => page.waitForFunction(() => __drawn.length && !document.querySelector('[data-send]').disabled);
  const type = async t => { await page.evaluate(() => { __drawn = []; }); await page.fill('[data-ownline]', t); const held = await page.isDisabled('[data-send]'); await settled(); return held; }, drawn = () => page.evaluate(() => __drawn.map(x => x[0]).join(' '));
  const lines = () => page.$$eval('.linepick button', x => x.map(b => [b.textContent, b.getAttribute('aria-pressed')]));
  await send('the-martian'); let l = await lines(); l.forEach(x => copy.add(x[0]));
  check('read, with a note: their own sentence leads, chosen, on the card before anything is sent', l.length === 4 && l[0][0] === '\u201cFunny in a way that sneaks up on you.\u201d I thought of you.' && l[0][1] === 'true' && (await drawn()).includes('Funny in a way'), l);
  const DE = 'Für Jürgen: „Das hier musst du lesen“, größer als "Öl" & so \u{1F4DA}'; const held = await type(DE); let d = await drawn();
  check('typed words are drawn as typed: umlauts, both kinds of quotes, an emoji', ['Für', 'Jürgen:', '„Das', 'lesen“,', 'größer', 'Öl', '&', '\u{1F4DA}'].every(w => d.includes(w)) && !/&amp;|&quot;|\uFFFD/.test(d), d); check('nothing can be sent until the card shows them', held); check('and no preset is chosen meanwhile', (await lines()).every(x => x[1] === 'false'));
  await page.fill('[data-ownline]', ''); await settled(); check('emptied, the card goes back to the line it had', (await lines())[0][1] === 'true'); await type('Mine'); await page.click('[data-line="2"]'); await settled(); check('choosing a line clears the field', await page.inputValue('[data-ownline]') === '' && (await lines())[2][1] === 'true');
  const cl = await page.evaluate(() => [cleanSay('a\u202Eb\u0000c\n\n  d\u200B'), cleanSay('   '), SAY_MAX, document.querySelector('[data-ownline]').maxLength, document.querySelector('[data-ownline]').placeholder]); check('no control or direction characters get through, and there is a limit', cl[0] === 'a b c d' && cl[1] === '' && cl[2] === cl[3] && cl[2] <= 160 && cl[4] === 'Or say it your way.', cl);
  for(const t of ['W'.repeat(120), 'Donaudampfschifffahrtsgesellschaftskapitänsmütze und noch viel mehr Wörter, die alle auf die Karte müssen, bis wirklich nichts mehr geht.'.slice(0, 120)]){ await type(t); const o = await page.evaluate(() => { const m = __drawn.at(-1)[2], r = __drawn.slice(0, -1); return { wide: Math.max(...r.map(x => x[1])), low: Math.max(...r.map(x => x[2])), m, t: __drawn.map(x => x[0]).join('').replace(/\s/g, '') }; }); check(`120 characters stay inside the frame (${t.slice(0, 8)})`, o.wide <= 860 && o.low < o.m - 40 && o.t.includes(t.replace(/\s/g, '')), o); }
  await send('sapiens-a-brief-history-of-humankind'); check('read, no note: the presets only', (await lines()).length === 3 && !(await lines()).some(x => /\u201c/.test(x[0])) && !!await page.$('[data-ownline]'));
  await page.evaluate(() => { S.notes.circe = { text: 'I keep hearing this one is gorgeous and strange.', d: 1 }; }); await send('circe'); check('a note on a book not read yet is never offered as a quote', !(await lines()).some(x => /\u201c/.test(x[0])), await lines());

  /* ---------- 8. the Reading tab ---------- */
  await put({ ...RICH, tab: 'reading' }); const em = await page.evaluate(() => ({ t: document.querySelector('.readempty').innerText, badge: /\d/.test(document.querySelector('.tabbar').textContent) })); copy.add(em.t);
  check('empty: it says what it is for, warmly, and carries no count', /Nothing underway yet\./.test(em.t) && /I'm reading this/.test(em.t) && /it lives here/.test(em.t) && !em.badge, em);
  await page.click('#addnow'); check('…and lets you add one', await page.evaluate(() => S.view === 'build')); await put({ ...RICH, tab: 'saved', reading: { 'never-let-me-go': { d: Date.now() }, stoner: { d: 0 } }, saved: RICH.saved.filter(x => x !== 'never-let-me-go') });
  check('Saved holds the count and the piles, nothing in progress', await page.evaluate(() => !document.querySelector('.nowrow, .nowread') && /books saved/.test(document.querySelector('.view.main h1').textContent) && !!document.querySelector('.piles')));
  for(const tab of ['saved', 'reading', 'you', 'discover']){ await page.evaluate(t => { S.tab = t; render(); saveNow(); }, tab); await page.reload(); await page.waitForSelector('.tabbar'); const f = await page.evaluate(() => [window.__first, 'Saved,Reading']); check(`first paint on ${tab}: the bar has names and no numbers`, f[0] === f[1], f); await ready(); }
  for(const th of ['dark', 'light']) for(const w of [320, 390]){ await size(w, 568); await page.evaluate(t => { setTheme(t); S.tab = 'reading'; render(); }, th); const t = await page.evaluate(() => { const b = [...document.querySelectorAll('.tabbar [role=tab]')], r = b.map(x => x.getBoundingClientRect()), T = x => { const g = document.createRange(); g.selectNodeContents(x.querySelector('.tl')); return g.getBoundingClientRect(); }, tx = b.map(T);
      return { n: b.map(x => x.dataset.tab).join(), fit: r.every(q => q.left >= 0 && q.right <= innerWidth && q.height >= 44) && tx.every((q, i) => q.left >= r[i].left && q.right <= r[i].right && (!i || q.left - tx[i - 1].right >= 4)), badge: !/\d/.test(document.querySelector('.tabbar').textContent) && b.every(x => { const i = x.querySelector('svg').getBoundingClientRect(), q = T(x); return Math.abs(i.left + i.width / 2 - q.left - q.width / 2) <= 1.5; }), acts: [...document.querySelectorAll('.nowacts')].every(a => [...a.children].map(x => x.textContent).join() === 'Finished it,Set it down,Back to the pile' && a.offsetHeight < 34), doc: document.documentElement.scrollWidth <= innerWidth }; });
    check(`${w} ${th}: four tabs fit, and every row shows its ways out on one line`, t.n === 'discover,saved,reading,you' && t.fit && t.badge && t.acts && t.doc, t); }
  copy.add(await page.innerText('.view.main'));
  await page.click('[data-now="stoner"] [data-n="back"]'); check('Back to the pile', await page.evaluate(() => S.saved.includes('stoner') && !S.reading.stoner && !/\d/.test(document.querySelector('.tabbar').textContent)));

  const bad = [...copy].flatMap(t => t.split('\n')).filter(t => BAD.test(t)); check('copy: no em-dash, no hour of the day, nothing unfilled', copy.size > 6 && !bad.length, bad.join(' | '));
  const sw = +fs.readFileSync(path.join(REPO, 'sw.js'), 'utf8').match(/handed-shell-v(\d+)/)[1]; check('the version on the page moves with the shell cache', await page.evaluate(() => VERSION) === sw && sw >= 21, sw);
  check('no console errors', !errors.length, errors.join(' | '));
  console.log(CHECKS.join('\n')); const f = CHECKS.filter(c => c.startsWith('FAIL')).length; console.log(f ? `WHY-SMOKE FAIL (${f})` : `WHY-SMOKE PASS (${CHECKS.length})`);
  await br.close(); srv.close(); process.exit(f ? 1 : 0);
})().catch(e => { console.log(CHECKS.join('\n')); console.error('FATAL', e); process.exit(1); });
