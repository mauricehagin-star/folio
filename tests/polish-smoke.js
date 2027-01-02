/* polish-smoke: Round B regressions (fix list C19-C27, D1-D7, E1-E3), one block per item. */
const { chromium, srv, wire, path, fs } = require('./deck-lib.js');
const ts = require('typescript');
const APP = '/home/user/folio', PORT = 4381;
const checks = [], errors = [];
const check = (n, ok, x = '') => checks.push(`${ok ? 'PASS' : 'FAIL'} ${n}${x !== '' && x !== undefined ? `  [${x}]` : ''}`);
const read = f => fs.readFileSync(path.join(APP, f), 'utf8');

/* ---------- E1/E2, at the source ----------
   Every string and template in app.js as the parser sees it (escapes cooked). Comments and
   regular expressions aren't copy; String.raw is only ever a regex pattern here. */
function strings(src){
  const sf = ts.createSourceFile('app.js', src, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS), out = [];
  const walk = n => {
    if(ts.isTaggedTemplateExpression(n) && n.tag.getText() === 'String.raw') return;
    if(ts.isStringLiteralLike(n) || [ts.SyntaxKind.TemplateHead, ts.SyntaxKind.TemplateMiddle, ts.SyntaxKind.TemplateTail].includes(n.kind))
      out.push([sf.getLineAndCharacterOfPosition(n.getStart()).line + 1, n.text]);
    ts.forEachChild(n, walk);
  };
  walk(sf); return out;
}
const DASH = /\u2014|&mdash;|&#8212;|&#x2014;/i, HOUR = /\btonight|\bevenings?\b/i;
const S0 = strings(read('app.js'));
const probe = strings('x = "a\\u2014b"; y = `c ${1} \u2014 d`; /* \u2014 */ z = /[\u2014]/;');
check('E1 the scanner itself sees escapes and templates, not comments or regexes', probe.filter(([, t]) => DASH.test(t)).length === 2 && S0.length > 1500, S0.length);
const dashed = S0.filter(([, t]) => DASH.test(t)), timed = S0.filter(([, t]) => HOUR.test(t));
check('E1 no em-dash in any string in app.js', !dashed.length, dashed.slice(0, 4).map(x => x[0] + ': ' + x[1].slice(0, 60)).join(' | '));
for(const f of ['index.html', 'books.json', 'catalog2.json', 'editorial.json', 'manifest.webmanifest', 'README.md'])
  check(`E1 no em-dash in ${f}`, !DASH.test(read(f)) && !/\\u2014/i.test(read(f)));
check('E2 no "tonight" or "evening" in the app\'s own copy', !timed.length && ['index.html', 'manifest.webmanifest', 'README.md'].every(f => !HOUR.test(read(f))), timed.slice(0, 4).map(x => x.join(': ')).join(' | '));
check('E2 "midnight" and "Twenty minutes before sleep" are still ours', S0.some(x => x[1] === 'midnight') && S0.some(x => x[1] === 'Twenty minutes before sleep'));
{ const B = JSON.parse(read('books.json')), odd = [];
  for(const b of B) for(const k of ['hook', 'sell']){ const v = b[k] || '';
    if(/[,;:]{2}|\s[,.;:]|\s{2}/.test(v) || (v.match(/\*\*/g) || []).length % 2 || /(?<!Mrs|Mr|Dr|St|vs)[.!?](?:\*\*)?\s+(?:\*\*)?[a-z]/.test(v)) odd.push(b.id + '.' + k); }
  check('E1 every pitch is still well-formed: capitals after stops, no doubled marks', B.length === 233 && !odd.length, odd.join(', ')); }

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage(), W = ms => page.waitForTimeout(ms);
  page.on('console', m => { if(m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await wire(page);
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => { try { return CATALOG.length > 9000; } catch(e){ return false; } }, { timeout: 20000 });
  const size = (w, h) => page.setViewportSize({ width: w, height: h });
  const LOVED = ['the-secret-history', 'circe', 'the-overstory', 'stoner', 'the-martian', 'sapiens-a-brief-history-of-humankind', 'the-night-circus', 'beloved'];
  const reset = (x = {}) => page.evaluate(([x, L]) => {
    document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove());
    S = Object.assign(freshState(), { view: 'main', tab: 'discover', salt: 'abc', askSeen: ASKS.map(a => a.id) }, x);
    if(!x.bare) S.tiers.loved = L.filter(i => BY[i]), S.tiers.fine = ['educated', 'the-shining', 'normal-people', 'gone-girl', 'dune'].filter(i => BY[i]);
    LAST_SWIPE = null; FACED = null; rebuildProfile(); refreshTasteTitle(); buildDeck(); render();
  }, [x, LOVED]);

  /* ---------- C21 shortT ---------- */
  const st = await page.evaluate(() => {
    const small = new Set('a an and the of in on at to for from with by or but'.split(' ')), bad = [];
    let cut = 0;
    for(const b of CATALOG){
      const s = shortT(b.title), full = String(b.title).split(':')[0].trim();
      if(s.length > 28 || !s) bad.push(['long', s]);
      if(!s.endsWith('…') || full.endsWith('…')) continue;
      cut++;
      const body = s.slice(0, -1), next = full[body.length];
      if(!full.startsWith(body) || /[\p{L}\p{N}]/u.test(next || '') && /\s/.test(full.slice(0, 27))) bad.push(['midword', s, full]);
      if(small.has(body.split(/\s+/).pop().toLowerCase())) bad.push(['hanging', s]);
    }
    return { cut, bad: bad.length, eg: JSON.stringify(bad.slice(0, 5)), one: shortT('The Curious Incident of the Dog in the Night-Time'), keep: shortT('The Remains of the Day'), mono: shortT('Supercalifragilisticexpialidocious'), note: cutWords('I do triathlons and I am training for one this summer in Hamburg', 48) };
  });
  check('C21 shortT cuts between words, within 28, never on a small word', st.cut > 300 && !st.bad, `${st.cut} cut; ${st.eg}`);
  check('C21 …and by example', st.one === 'The Curious Incident…' && st.keep === 'The Remains of the Day' && st.mono.length === 28 && /for one…$/.test(st.note), JSON.stringify(st));
  check('C21 counts stay short', await page.evaluate(() => fmtCount(526000) === '526K' && fmtCount(999900) === '1M' && fmtCount(1240000) === '1.2M'));

  /* ---------- C21 marginalia previews ---------- */
  const NOTE = 'I picked this up at an airport because the cover was green and the line was short. It took me two weeks to finish. The sentences are gorgeous and the ending devastated me in a way I did not see coming. My sister borrowed it afterwards.';
  await reset({ notes: { circe: { text: NOTE, d: 1 }, stoner: { text: 'Quiet and perfect.', d: 2 } }, tab: 'you' });
  const mg = await page.evaluate(() => [...document.querySelectorAll('.margrow span')].map(x => x.textContent));
  check('C21 a long note previews as its most telling sentence, whole words', mg.some(t => /^The sentences are gorgeous/.test(t) && t.length <= 110) && mg.includes('Quiet and perfect.'), mg.join(' | '));
  await page.click('[data-note="circe"]'); await W(300);
  check('C21 …and a tap opens the full note', await page.inputValue('[data-notetext]') === NOTE);

  const q = await page.evaluate(n => [noteSnippet(n), noteSnippet('Gorgeous from start to finish. I read it on a train.')], NOTE);
  check('C21 the quote picks the line that says something, verbatim', q[0] === 'The sentences are gorgeous and the ending devastated me in a way I did not see coming.' && q[1] === 'Gorgeous from start to finish.', q.join(' | '));
  /* ---------- C19 every sheet's × ---------- */
  const SHEETS = { detail: () => openSheet(BY['the-remains-of-the-day']), buy: () => openSheet(BY['the-remains-of-the-day'], { scrollBuy: true }), read: () => openSheet(BY.circe), send: () => sendSheet(BY.circe), invite: () => inviteSheet(),
    note: () => noteSheet(BY['sapiens-a-brief-history-of-humankind']), plate: () => bookplate(plateFour()), list: () => { confirmList([{ title: 'Dune', author: '' }]); },
    mood: () => document.querySelector('[data-m="mood"]').click(), scan: () => { window.BarcodeDetector = class { detect(){ return []; } }; navigator.mediaDevices ??= {}; navigator.mediaDevices.getUserMedia = () => new Promise(() => {}); scanFlow(); } };
  for(const [w, h] of [[390, 660], [375, 550], [320, 568]]){ await size(w, h);
    const off = [];
    for(const k in SHEETS){ await reset(); await page.evaluate(`(${SHEETS[k]})()`); await W(420);
      const g = await page.evaluate(() => { const x = document.querySelector('.sheetx').getBoundingClientRect(), s = document.querySelector('.sheet').getBoundingClientRect(), R = document.createRange();
        const hits = []; const tw = document.createTreeWalker(document.querySelector('.sheet .inner'), NodeFilter.SHOW_TEXT);
        while(tw.nextNode()){ if(!tw.currentNode.data.trim()) continue; R.selectNodeContents(tw.currentNode);
          for(const r of R.getClientRects()) if(r.left < x.right && r.right > x.left && r.top < x.bottom && r.bottom > x.top) hits.push(tw.currentNode.data.trim().slice(0, 20)); }
        return { tap: document.elementFromPoint(x.x + 18, x.y + 18)?.closest('.sheetx') !== null, ok: Math.round(s.right - x.right) === 14 && Math.round(x.top - s.top) === 10 && x.width === 36, hits, inner: document.querySelector('.sheet .inner').getBoundingClientRect().top - s.top }; });
      if(!g.ok || !g.tap || g.hits.length && k !== 'buy' || k !== 'mood' && g.inner > 20) off.push(k + JSON.stringify(g)); }
    check(`C19 ${w}: the × sits top right on all ${Object.keys(SHEETS).length} sheets, over no text, taking no room`, !off.length, off.join(' '));
  }

  /* ---------- C20, D2, C27: the detail sheet ---------- */
  await size(375, 667);
  for(const theme of ['dark', 'light']){
    await reset(); await page.evaluate(t => { document.documentElement.toggleAttribute('data-theme', false); if(t === 'light') document.documentElement.setAttribute('data-theme', 'light'); openSheet(BY.circe); }, theme); await W(400);
    const r = await page.evaluate(() => { const L = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(x => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
      const go = [...document.querySelectorAll('.prow .go')].map(e => { const a = L(getComputedStyle(e).color), b = L(getComputedStyle(e.closest('.prow')).backgroundColor); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); });
      const m = [...document.querySelectorAll('.quietacts .morelink')].map(e => getComputedStyle(e));
      return { go: Math.min(...go), n: go.length, m: m.length >= 2 && m.every(s => s.fontSize === '12.5px' && /underline/.test(s.textDecorationLine)), notes: [...document.querySelectorAll('.sheet button')].filter(e => /note/i.test(e.textContent)).length }; });
    check(`C20 ${theme}: Open → and Check → read at 4.5:1 or better`, r.n === 2 && r.go >= 4.5, r.go.toFixed(2));
    check(`C27 ${theme}: quiet links are quiet, and there is one way to add a note`, r.m && r.notes === 1, JSON.stringify(r));
  }
  await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
  for(const w of [390, 375]){ await size(w, 667); await reset(); await page.evaluate(() => openSheet(BY['the-remains-of-the-day'])); await W(400);
    const h = await page.evaluate(() => ({ rows: new Set([...document.querySelectorAll('.sheet .head .tag')].map(t => Math.round(t.getBoundingClientRect().top))).size, cov: document.querySelector('.sheet .head .covw').getBoundingClientRect(), n: document.querySelectorAll('.sheet .head .tag').length }));
    check(`D2 ${w}: the genre chips keep to one line and the cover keeps its shape`, h.n === 3 && h.rows === 1 && Math.abs(h.cov.height / h.cov.width - 1.5) < .02, JSON.stringify(h)); }

  /* ---------- R2 the sheet: actions straight after the head, from every way in ---------- */
  const order = () => page.evaluate(() => { const I = document.querySelector('.sheet .inner'), k = [...I.children], at = q => k.findIndex(e => e.matches(q) || e.querySelector(q)), T = q => I.querySelector(q).getBoundingClientRect(), a = I.querySelector('.standing'), box = I.getBoundingClientRect(), r = a.getBoundingClientRect(), x = document.querySelector('.sheetx').getBoundingClientRect();
    return { head: at('.head'), act: at('.standing'), rows: I.querySelectorAll('.standing').length, why: at('#why'), jac: at('[data-jacket]'), dist: at('[data-shdist]'), buy: at('#buy'), like: at('#likeb'), quiet: at('.quietacts'),
      btns: [...a.querySelectorAll('button')].map(b => b.id).join(), below: r.top >= T('.head').bottom && r.bottom <= T(I.querySelector('#why') ? '#why' : '.aboutsheet').top, seen: r.bottom <= box.bottom && [...a.querySelectorAll('button')].every(b => { const q = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2)); }), clear: x.bottom <= r.top, pad: getComputedStyle(I.querySelector('.head .t')).paddingRight }; });
  const WAYS = {
    deck: async () => { await reset(); await page.evaluate(() => document.querySelector('.deck .card:last-child [data-more]').click()); },
    library: async () => { await reset({ tab: 'you' }); await page.click('#rank .rowb .t'); },
    saved: async () => { await reset({ tab: 'saved', saved: ['piranesi', 'never-let-me-go'] }); await page.click('.nsrows .rowb .t'); },
    search: async () => { await reset(); await page.evaluate(() => setView('build')); await page.fill('#q', 'Piranesi'); await page.waitForSelector('#res .rowb'); await W(500); await page.locator('#res .rowb .t').first().click(); },
    mood: async () => { await reset(); await page.click('[data-m="mood"]'); await W(400); await page.fill('.moodsheet input,.moodsheet textarea', 'a haunted house in winter'); await page.click('#mgo'); await page.waitForSelector('.moodsheet .rowb'); await W(200); await page.locator('.moodsheet .rowb').first().click(); } };
  for(const [w, h] of [[390, 660], [375, 550]]){ await size(w, h); const bad = [];
    for(const k in WAYS){ await WAYS[k](); await page.waitForSelector('.sheet .aboutsheet'); await W(400); const o = await order();
      const want = k === 'library' ? 'readb,nowb,saveb,v-loved,v-fine,v-nope,rerank,pileb' : k === 'saved' ? 'readb,nowb,saveb,pileb,copyb' : 'readb,nowb,saveb', lib = k === 'library';
      if(!(o.head === 0 && o.act === 1 && o.rows === 1 && (lib ? o.why < 0 && o.jac > o.act : o.why > o.act && o.jac > o.why) && o.dist > o.jac && (k === 'library' ? o.buy > o.quiet : o.buy > o.dist && o.like > o.buy) && o.quiet > o.like && o.btns === want && o.below && o.seen && o.clear && o.pad === '26px')) bad.push(k + JSON.stringify(o)); }
    check(`R2 ${w}x${h}: actions sit between the head and Why it's for you, on screen and tappable, from all ${Object.keys(WAYS).length} ways in`, !bad.length, bad.join(' ')); }

  /* ---------- the kicker over the reasons, card back and sheet ---------- */
  for(const w of [390, 320]) for(const th of ['dark', 'light']){ await size(w, 568); await reset(); await page.evaluate(t => setTheme(t), th);
    const k = await page.evaluate(() => { const one = e => { const r = document.createRange(); r.selectNodeContents(e); const q = r.getClientRects(), box = e.parentElement.getBoundingClientRect(); return [e.textContent, q.length, q[0].right <= box.right + .5 && e.scrollWidth <= e.clientWidth + 1]; };
      const back = one(document.querySelector('.deck .card:last-child .whyk')); openSheet(BY[document.querySelector('.deck .card:last-child').dataset.bid]); return { back, sheet: one(document.querySelector('.sheet #why').previousElementSibling), old: /\bwhy you\b/i.test(document.body.textContent) }; });
    check(`${w} ${th}: "Why it's for you" on one line, on the card back and the sheet`, k.back[0] === "Why it's for you" && k.sheet[0] === "Why it's for you" && k.back[1] === 1 && k.sheet[1] === 1 && k.sheet[2] && !k.old, JSON.stringify(k)); }
  await page.evaluate(() => setTheme('dark'));

  /* ---------- C22 toasts keep off the buttons ---------- */
  const LONG = 'The Curious Incident… lands at #12 of 134. Your shelf is in order.', SHORT = "That's four. Tap one to take it off first.";
  const STAGES = { deck: () => {}, build: () => setView('build'), note: () => { NOTE_CTX = S.noteCtx = { id: 'circe', ret: 'main' }; setView('note'); },
    duel: () => { S.pending = { id: 'emma', tier: 'loved', lo: 0, hi: 8, asked: 0 }; BY.emma || (S.pending.id = 'dune'); setView('place'); }, sheet: () => openSheet(BY['the-remains-of-the-day']),
    rankintro: () => { S.placeQueue = [{ id: 'circe', tier: 'loved' }]; setView('rankintro'); }, ask: () => { S.askSeen = []; S.deck = ['ask:tool', 'dune']; S.deckPos = 0; render(); } };
  for(const [w, h] of [[390, 844], [390, 660], [375, 550]]){ await size(w, h);
    const hit = [];
    for(const k in STAGES){ await reset(); await page.evaluate(`(${STAGES[k]})()`); await W(450);
      for(const undo of [false, true]){
        await page.evaluate(([u, m]) => u ? toastUndo(m, () => {}) : toast(m), [undo, undo || k === 'sheet' ? SHORT : LONG]);
        const r = await page.evaluate(() => { const t = document.querySelector('.toast'), a = t.getBoundingClientRect(), sheet = document.querySelector('.sheet'), sp = t.querySelector('span');
          const on = [...(sheet || document).querySelectorAll('button,a,label')].filter(b => !t.contains(b) && !b.closest('.topbar') && b.offsetParent).filter(b => { const r = b.getBoundingClientRect();
            const x0 = Math.max(r.left, a.left), x1 = Math.min(r.right, a.right), y0 = Math.max(r.top, a.top), y1 = Math.min(r.bottom, a.bottom);
            if(x1 - x0 < 1 || y1 - y0 < 1) return false;
            // only what the reader can see counts: the next card's buttons are behind this one
            return [.1, .5, .9].some(i => [.1, .5, .9].some(j => { const e = document.elementsFromPoint(x0 + (x1 - x0) * i, y0 + (y1 - y0) * j).filter(q => !t.contains(q))[0]; return e && b.contains(e); })); });
          return { on: on.map(b => b.textContent.trim().slice(0, 18)), in: a.top >= 0 && a.bottom <= innerHeight && a.left >= 0 && a.right <= innerWidth, lines: Math.round(sp.getBoundingClientRect().height / parseFloat(getComputedStyle(sp).lineHeight)), clipped: sp.scrollHeight > sp.clientHeight + 1 }; });
        if(r.on.length || !r.in || r.lines > 2 || !undo && k !== 'sheet' && r.lines !== 2 || r.clipped) hit.push(k + (undo ? '+undo' : '') + JSON.stringify(r)); } }
    check(`C22 ${w}x${h}: toasts wrap to two lines and cover no action`, !hit.length, hit.join(' ')); }

  for(const theme of ['dark', 'light']){ const c = await page.evaluate(t => { t === 'light' ? document.documentElement.setAttribute('data-theme', t) : document.documentElement.removeAttribute('data-theme'); toastUndo('x', () => {});
      const L = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(x => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
      const a = L(getComputedStyle(document.querySelector('.undob')).color), b = L(getComputedStyle(document.querySelector('.toast')).backgroundColor); document.documentElement.removeAttribute('data-theme'); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); }, theme);
    check(`C22 ${theme}: Undo reads at 4.5:1 or better`, c >= 4.5, c.toFixed(2)); }

  /* ---------- C23 / D1: every pitch, nine sizes ---------- */
  await reset();
  for(const [w, h] of [[320, 568], [375, 550], [375, 600], [375, 667], [390, 660], [390, 720], [390, 763], [390, 844], [430, 850]]){ await size(w, h);
    // our pitch leads off For you; in For you the reason does, and every one of those has to fit too
    const sweep = mode => page.evaluate(mode => {
      S.hand = null; S.hintOver = false; S.hintDay = null; S.mode = mode; buildDeck(); render();
      CATALOG.filter(b => b.sell && b.live_ratings).forEach(b => Object.assign(b, { rating: 4.23, ratings_count: 12345, rating_src: 'ol', olr_done: true }));
      const bad = []; let n = 0, mark = 0, card = null; const shelf = S.tiers.loved;
      for(const b of CATALOG.filter(x => x.sell && (mode !== 'foryou' || !known(x.id) && hasWhy(x)))){
        S.tiers.loved = shelf.filter(x => x !== b.id); S.deck = [b.id]; S.deckPos = 0; S.dealt = []; S.hunches = n % 5 === 2 ? [b.id] : []; PLAN.key = null; drawDeck(document.querySelector('#deckarea'));
        const c = document.querySelector('.deck .card:last-child'); if(c?.dataset.bid !== b.id){ bad.push([b.id, 'not dealt']); continue; }
        n++; const f = c.querySelector('.cfront'), box = f.getBoundingClientRect(), R = c.querySelector('.ritual'), wager = S.hunches.includes(b.id), sell = c.querySelector('.sell');
        const kids = [...f.querySelectorAll('.sell,.tease,.acts,.readchip,.ritual')].some(e => { const q = e.getBoundingClientRect(); return q.bottom > box.bottom - 4 || q.right > box.right - 4; });
        if(f.scrollHeight > f.clientHeight || !!R !== wager || R && (R.textContent.trim() !== 'a hunch' || !R.offsetHeight) || c.querySelector('.htyou') || /handed to you/i.test(c.textContent) || kids || sell.scrollHeight > sell.clientHeight + 1) bad.push([b.id, f.scrollHeight - f.clientHeight]);
        if(mode === 'foryou' ? !sell.matches('.whyfirst') || f.querySelector('.jtxt') || f.textContent.includes(b.sell.replace(/\*\*/g, '').slice(0, 40)) : !f.textContent.includes(b.sell.replace(/\*\*/g, ''))) bad.push([b.id, 'wrong lead']);
        const m = document.querySelector('.handmark'), q = m?.getBoundingClientRect(), tabs = document.querySelector('#modes').getBoundingClientRect(); if(m && !m.closest('.deck') && m.textContent === 'Hand 1 of 5 · today' && q.height > 0 && q.left >= 0 && q.right <= innerWidth && q.top >= tabs.bottom - 1 && q.bottom <= c.getBoundingClientRect().top && document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2) === m) mark++;
        if(!f.dataset.up) card ??= [c.offsetWidth, c.offsetHeight, getComputedStyle(sell).fontSize, getComputedStyle(c.querySelector('.tease') || c).borderTopWidth];
      }
      S.tiers.loved = shelf;
      return { n, mark, bad, card: card || [] };
    }, mode);
    const r = await sweep('surprise'), y = await sweep('foryou');
    check(`M1 ${w}x${h}: every For you card leads with its reason, whole, and the pitch waits behind Details`, y.n >= 80 && !y.bad.length, `${y.n} dealt, ${JSON.stringify(y.bad.slice(0, 4))} card ${y.card}`);
    check(`C23 ${w}x${h}: all 233 pitches fit whole, buttons included`, r.n === 233 && !r.bad.length, `${r.n} dealt, ${r.bad.length} over ${JSON.stringify(r.bad.slice(0, 3))} card ${r.card}`);
    check(`E2 ${w}x${h}: "Hand 1 of 5 · today" is in plain sight between the tabs and the card, never on it`, y.mark === y.n && y.n >= 80, y.mark + '/' + y.n);
    if(h === 844) check('D1 card is capped at 346x572, pitch 19.5px, no rule above the tie', r.card.join() === '346,572,19.5px,0px', r.card.join());
    if(w === 375 && h === 667) check('D1 pitch is 17px at 375x667', r.card[2] === '17px', r.card[2]);
  }

  /* ---------- D1, D3, D7, E2 on the deck ---------- */
  await size(390, 844); await reset();
  const dk = await page.evaluate(() => { const q = getComputedStyle(document.querySelector('#themeb')), a = getComputedStyle(document.querySelector('#addbk')), br = getComputedStyle(document.documentElement).getPropertyValue('--brass').trim();
    const d = document.createElement('i'); d.style.color = br; document.body.append(d); const brass = getComputedStyle(d).color; d.remove();
    return { taste: /Reading you as/i.test(document.querySelector('.view').textContent), box: q.borderTopColor, add: a.color === brass, moon: !!document.querySelector('#themeb svg') && !/◐/.test(document.querySelector('#themeb').textContent),
      tabs: [...document.querySelectorAll('#modes .chip')].slice(0, 4).map(x => x.textContent).join(), hint: document.querySelector('.deck .card:last-child .fliphint')?.textContent, badge: !!document.querySelector('.deck .htyou') || /handed to you/i.test(document.querySelector('.deck').textContent), cards: document.querySelectorAll('.deck .card').length, gap: (c => Math.round(c.querySelector('.top').getBoundingClientRect().top - c.querySelector('.cfront').getBoundingClientRect().top))(document.querySelector('.deck .card:last-child')) }; });
  check('D1 "Reading you as" is off the deck', !dk.taste);
  check('D3 quiet buttons lose the box, + Add is brass, the moon is drawn', dk.box === 'rgba(0, 0, 0, 0)' && dk.add && dk.moon, JSON.stringify(dk));
  check('E2 tabs read For you, Mood, Surprise me, New', dk.tabs === 'For you,Mood,Surprise me,New', dk.tabs);
  check('R1 no "Handed to you" badge on any deck card; the cover starts at the card\'s own padding', !dk.badge && dk.cards === 3 && dk.gap <= 22, JSON.stringify([dk.cards, dk.gap]));
  for(const [w, h] of [[320, 568], [375, 667], [390, 844]]){ await size(w, h); await reset(); const p = await page.evaluate(() => { const m = document.querySelector('.handline .handmark'), r = m.getBoundingClientRect(); return { t: m.textContent, fs: parseFloat(getComputedStyle(m).fontSize), in: r.left >= 0 && r.right <= innerWidth && r.height > 0, n: document.querySelectorAll('.handmark').length }; });
    check(`R1 ${w}: one hand counter, outside the card, readable`, p.t === 'Hand 1 of 5 · today' && p.fs >= 12 && p.in && p.n === 1, JSON.stringify(p)); }
  await size(390, 844); await reset();
  check('D7 first hand: "Tap for more"', dk.hint === 'Tap for more', dk.hint);
  const hint = await page.evaluate(() => { const see = () => { render(); return !!document.querySelector('.deck .card:last-child .fliphint'); };
    for(let i = 0; i < 5; i++) handTick();
    const o = { over: S.hintOver, browse: (handState().free = true, see()) };
    S.hand = { d: '2000-01-01', n: 5, free: false }; o.next = see(); o.mark = !!document.querySelector('.handmark');
    S.hintOver = false; S.hintDay = '2000-01-01'; S.hand = null; o.left = see(); return o; });
  check('D7 …and never again, that day or the next', hint.over && !hint.browse && !hint.next && hint.mark && !hint.left, JSON.stringify(hint));
  await reset(); await page.evaluate(() => { handState().n = 5; render(); });
  const close = await page.evaluate(() => document.querySelector('.handclose').innerText);
  check('E2 closing card', /^That's today's hand\.\s+Five more tomorrow\. Or keep going\.\s+Keep browsing\s+Someone you'd trade shelves with\? Hand them an invitation\.$/.test(close.trim()), close);
  const back = await page.evaluate(() => { handState().n = 0; render(); return [...document.querySelectorAll('.deck .card:last-child .cback button')].map(x => x.textContent.trim()).join(); });
  check('E3 the card back has one of everything', back === '‹ Cover,Get a copy,More like this,Full details', back);

  /* ---------- C25 the strip ---------- */
  for(const w of [390, 320]){ await size(w, 700); await reset(); const out = [];
    for(const g of ['fantasy', 'romance', 'classic', 'horror', 'literary']){
      await page.evaluate(g => { const c = document.querySelector(`[data-g="${g}"]`); c.scrollIntoView({ inline: 'center' }); }, g); await W(120);
      await page.click(`[data-g="${g}"]`); await W(250);
      const v = await page.evaluate(() => { const c = document.querySelector('#modes [aria-pressed="true"]'), r = c.getBoundingClientRect(), m = document.querySelector('#modes').getBoundingClientRect(); return { g: c.dataset.g, in: r.left >= m.left && r.right <= m.right - 19.5, at: [r.left, r.right, m.left, m.right] }; });
      if(v.g !== g || !v.in) out.push(JSON.stringify(v)); }
    await page.evaluate(() => { S.tab = 'you'; render(); S.tab = 'discover'; render(); }); await W(120);
    const again = await page.evaluate(() => { const r = document.querySelector('#modes [aria-pressed="true"]').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; });
    check(`C25 ${w}: the chosen genre stays in view after the repaint`, !out.length && again, out.join(' ')); }

  /* ---------- C26 the Library keeps its place ---------- */
  await size(390, 660);
  const at = () => page.evaluate(() => document.querySelector('#tabwrap > .scroll').scrollTop);
  const lib = async () => { await reset({ tab: 'you', notes: { circe: { text: 'Loved it, start to finish.', d: 1 } } }); await W(200); await page.evaluate(() => { document.querySelector('#tabwrap > .scroll').scrollTop = 330; }); };
  const kept = {};
  await lib(); await page.evaluate(() => document.querySelectorAll('.rowb.rank .rowrm')[7].click()); await W(150); kept.remove = await at();
  await page.click('.toast .undob'); await W(150); kept.undo = await at();
  await lib(); await page.evaluate(() => { document.querySelector('#settle').click(); document.querySelector('[data-p]').click(); }); await W(150); kept.settle = await at();
  await lib(); await page.evaluate(() => document.querySelector('[data-note="circe"]').click()); await W(150); await page.fill('[data-notetext]', 'Loved it more the second time.'); await page.click('[data-keepnote]'); await W(150); kept.note = await at();
  await lib(); await page.evaluate(() => openSheet(BY.stoner)); await page.evaluate(() => document.querySelector('#rmbook').click()); await W(150); kept.sheet = await at();
  check('C26 remove, undo, Settle it, note edits and the sheet keep the scroll', Object.values(kept).every(v => Math.abs(v - 330) < 3), JSON.stringify(kept));
  await page.click('[data-tab="saved"]'); await page.click('[data-tab="you"]'); await W(150);
  check('C26 …but arriving from another tab starts at the top', await at() === 0);

  /* ---------- D4 the Library rows ---------- */
  await lib();
  const rows = await page.evaluate(() => ({ star: /[☆★]/.test(document.querySelector('#rank').textContent) || !!document.querySelector('.favpin'), add: [...document.querySelectorAll('.view button')].filter(b => /^\+ ?Add/.test(b.textContent)).length, h: document.querySelector('.rowb.rank').offsetHeight, kick: [...document.querySelectorAll('.kicker')].map(k => k.textContent).join('|') }));
  check('D4 no stars on the rows, one Add, rows under 72px', !rows.star && rows.add === 1 && rows.h < 72, JSON.stringify(rows));
  /* ---------- R3 the ledger ---------- */
  const ledger = q => page.evaluate(q => { const px = c => { const d = document.createElement('i'); d.style.color = c; document.body.append(d); const v = getComputedStyle(d).color; d.remove(); return v; }, V = n => px(getComputedStyle(document.documentElement).getPropertyValue(n).trim()), line = V('--line'), paper = V('--paper');
    const r = [...document.querySelectorAll(q + ' .rowb')], bad = r.filter(e => { const s = getComputedStyle(e), l = getComputedStyle(e.querySelector('.rowslide'));
      return !(s.borderTopWidth === '0px' && s.borderLeftWidth === '0px' && s.borderRightWidth === '0px' && s.borderBottomWidth === '1px' && s.borderBottomStyle === 'solid' && s.borderBottomColor === line && s.borderTopLeftRadius === '0px' && s.boxShadow === 'none' && l.backgroundColor === paper && e.offsetHeight >= 56); });
    const flush = r.every((e, i) => { const p = e.previousElementSibling; return !p?.matches('.rowb') || Math.abs(e.getBoundingClientRect().top - p.getBoundingClientRect().bottom) < 1; });
    return { n: r.length, bad: bad.length, flush, seen: line !== paper, rn: r.map(e => e.querySelector('.rn')?.textContent || '').join(), h: r.map(e => e.offsetHeight).sort((a, z) => a - z)[0] }; }, q);
  for(const theme of ['dark', 'light']){ const go = async x => { await reset(x); await page.evaluate(t => t === 'light' ? document.documentElement.setAttribute('data-theme', t) : document.documentElement.removeAttribute('data-theme'), theme); };
    await go({ tab: 'you', dnf: ['piranesi', 'never-let-me-go'] }); const L = await ledger('#rank'), D = await ledger('#dnfrows');
    check(`R3 ${theme}: Library rows have no box, one hairline, their number, 56px or more`, L.n === 13 && !L.bad && L.flush && L.seen && L.rn === '1,2,3,4,5,6,7,8,9,10,11,12,13' && D.n === 2 && !D.bad && D.flush, JSON.stringify([L, D]));
    await go({ tab: 'saved', saved: ['piranesi', 'never-let-me-go', 'the-road'].filter(Boolean) }); const V = await ledger('.nsrows');
    check(`R3 ${theme}: Saved rows the same`, V.n >= 2 && !V.bad && V.flush && V.seen, JSON.stringify(V)); }
  await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
  check('R3 a saved row carries nothing to tap but the book and its handle', await page.evaluate(() => { const r = [...document.querySelectorAll('.nsrows .rowslide')]; return r.length >= 2 && r.every(x => !x.querySelector('button, .chip') && x.querySelectorAll('svg').length === x.querySelectorAll('.nshandle svg, .pilewhy svg, .owntag svg').length); }));
  { const n0 = await page.evaluate(() => [...S.saved]), g = await page.locator('.nshandle').first().boundingBox(), r1 = await page.locator('.nsrows .rowb').nth(1).boundingBox();
    await page.mouse.move(g.x + 8, g.y + g.height / 2); await page.mouse.down(); await page.mouse.move(g.x + 8, r1.y + r1.height * .75, { steps: 8 }); await W(250);
    const mid = await page.evaluate(() => { const r = [...document.querySelectorAll('.nsrows .rowb')]; return new DOMMatrix(getComputedStyle(r[1]).transform).m42 + r[0].offsetHeight; });
    await page.mouse.up(); await W(200); const n1 = await page.evaluate(() => [...S.saved]);
    check('R3 a drag moves the neighbour exactly one row up and swaps the two', Math.abs(mid) < 1 && n1[0] === n0[1] && n1[1] === n0[0], JSON.stringify([mid, n0, n1])); }
  { await reset({ tab: 'you' }); const b = await page.locator('#rank .rowb').nth(1).boundingBox(), swipe = async d => { await page.mouse.move(b.x + 280, b.y + 30); await page.mouse.down(); await page.mouse.move(b.x + 280 - d, b.y + 30, { steps: 8 }); await page.mouse.up(); await W(350); };
    const at0 = await page.evaluate(() => document.elementFromPoint(340, document.querySelectorAll('#rank .rowb')[1].getBoundingClientRect().top + 30).closest('.rowrm') !== null);
    await swipe(90); const s = await page.evaluate(() => { const r = document.querySelectorAll('#rank .rowb')[1], q = r.querySelector('.rowrm').getBoundingClientRect(); return { open: r.classList.contains('open'), hit: document.elementFromPoint(q.right - 40, q.y + q.height / 2)?.closest('.rowrm') !== null, id: S.tiers.loved[1] }; });
    await page.locator('#rank .rowb').nth(1).locator('.rowrm').click(); await W(200); const gone = await page.evaluate(id => !S.tiers.loved.includes(id), s.id);
    check('R3 Remove hides under the row, shows on a swipe, and removes', !at0 && s.open && s.hit && gone, JSON.stringify([at0, s, gone])); }
  await lib();
  check('E3 "Your shelf · N"', /Your shelf · 13/.test(rows.kick), rows.kick);

  /* ---------- D4 choose your four ---------- */
  await reset({ tab: 'you' }); await page.click('#plateb'); await W(400);
  const FIFTH = LOVED[4]; const plate = async () => { await page.waitForSelector('#shareplate:not([disabled])'); return page.evaluate(() => ({ on: [...document.querySelectorAll('.pick[aria-pressed="true"]')].map(x => x.dataset.pick), f: [...S.faves], plate: document.querySelector('.sendcard img').alt, n: document.querySelectorAll('.pick').length, toast: document.querySelector('.toast')?.textContent || '', off: document.querySelector('#shareplate').disabled })); };
  const t = id => page.evaluate(id => BY[id].title, id), tap = id => page.click(`[data-pick="${id}"]`);
  const p0 = await plate();
  check('D4 the picker lists the shelf with the plate\'s four lit, and opening it pins nothing', p0.n === LOVED.length && p0.on.join() === LOVED.slice(0, 4).join() && !p0.f.length, JSON.stringify(p0));
  await tap(FIFTH); const p1 = await plate();
  check('D4 four is the cap: a fifth is refused and nothing changes', p1.on.length === 4 && !p1.on.includes(FIFTH) && !p1.f.length && /four/i.test(p1.toast), JSON.stringify(p1));
  await tap('circe'); const p2 = await plate();
  check('D4 a tap takes one off and leaves its place open', p2.on.length === 3 && p2.f.length === 3 && !p2.plate.includes(await t('circe')), JSON.stringify(p2));
  await tap(FIFTH); const p3 = await plate();
  check('D4 …and the swap lands on the plate', p3.f.length === 4 && p3.f[3] === FIFTH && p3.plate.includes(await t(FIFTH)), JSON.stringify(p3));
  await page.evaluate(() => { plateImg = async () => null; window.__t = []; const o = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function(s, x, y){ __t.push([String(s), y]); return o.apply(this, arguments); }; });
  await page.click('[data-shape="story"]'); await page.click('[data-shape="square"]'); await page.waitForSelector('#shareplate:not([disabled])'); await page.click('#shareplate'); await page.waitForFunction(() => /✓|instead/.test(document.querySelector('#shareplate').textContent), null, { timeout: 30000 });
  const png = await page.evaluate(() => __t), BY5 = (await t(FIFTH)).split(' ').pop();
  check('D4 the shared image carries the four just chosen', (await plate()).plate.includes(BY5) && !/Circe/.test((await plate()).plate), png.map(x => x[0]).join('|'));
  check('C24 it signs off inside the frame, in the shop\'s own words', png.at(-1)[0] === 'Handed to you, like a friend would.' && png.at(-1)[1] <= 1080 - 64 - 30, JSON.stringify(png.at(-1)));
  await page.evaluate(() => { document.querySelector('.sheetx').click(); }); await page.click('#plateb'); await W(300);
  check('D4 the choice is there on the next visit', (await plate()).on.includes(FIFTH) && !(await plate()).on.includes('circe'));
  await page.evaluate(() => { document.querySelector('.sheetx').click(); S.faves = []; S.tiers.loved = CATALOG.slice(300, 360).map(b => b.id); render(); }); await page.click('#plateb'); await W(300);
  const many = (await plate()).n; await page.click('.pickall'); check('D4 a big shelf opens in two steps', many <= 24 && (await plate()).n === 60, many);

  /* ---------- D5 saved, C27 pill + theme ---------- */
  await reset({ saved: ['piranesi', 'never-let-me-go'], savedMeta: { piranesi: { d: 1, m: 'For you' } }, pins: { piranesi: 0 }, tab: 'saved' });
  const sv = await page.evaluate(() => ({ subs: [...document.querySelectorAll('.nsrows .ri')].map(r => [...r.querySelectorAll('.t,.sub')].map(x => x.textContent.trim()).join('/')), txt: document.querySelector('.pad').innerText.trim() + ' / ' + document.querySelector('.pileline').innerText.replace(/\s+/g, ' ').trim() }));
  await reset({ saved: ['piranesi', 'never-let-me-go'], tab: 'saved' }); sv.txt2 = await page.evaluate(() => document.querySelector('.pileline').innerText.trim());
  check('D5 a saved row is title and author, nothing else', sv.subs.join() === 'Piranesi/Susanna Clarke,Never Let Me Go/Kazuo Ishiguro', sv.subs.join());
  check('E3 Saved says it once', sv.txt === '2 books saved / Pinned books stay put. Let Handed order it' && sv.txt2 === 'In our order. Drag to change it.', sv.txt + ' | ' + sv.txt2);
  await size(320, 568); await reset({ tab: 'you', placeQueue: [{ id: 'circe', tier: 'loved' }, { id: 'stoner', tier: 'loved' }] });
  check('C27 the pill reads as one line of text', await page.evaluate(() => getComputedStyle(document.querySelector('#runq')).display === 'block' && document.querySelector('#runq').offsetHeight < 80));
  const tc = () => page.evaluate(() => document.querySelector('meta[name="theme-color"]').content);
  await page.click('#themeb'); const l1 = await tc(); await page.reload(); await W(500); const l2 = await tc(); await page.click('#themeb'); const d1 = await tc();
  check('C27 the browser bar follows the theme, reload included', l1 === '#F7EFDE' && l2 === '#F7EFDE' && d1 === '#0E1410', [l1, l2, d1].join());
  await page.waitForFunction(() => CATALOG.length > 9000);

  /* ---------- D6 / E3 duel and note ---------- */
  await size(390, 844); await reset(); await page.evaluate(() => { S.pending = { id: 'dune', tier: 'loved', lo: 0, hi: 8, asked: 0 }; setView('place'); }); await W(500);
  const du = await page.evaluate(() => { const c = document.querySelector('.card2'), v = c.querySelector('.covw'), l = document.querySelector('.rankline'), i2 = getComputedStyle(document.querySelector('.muted') || document.querySelector('.btn.quiet')).color;
    return { edge: c.clientWidth - v.offsetWidth, top: v.offsetTop - c.clientTop, line: l.textContent, muted: getComputedStyle(l).color === i2 }; });
  check('D6 covers run edge to edge; the count is quiet', du.edge === 0 && du.top === 0 && du.muted && /^1 of about \d$/.test(du.line), JSON.stringify(du));
  await page.evaluate(() => { window.webkitSpeechRecognition ??= class {}; S.pending = null; NOTE_CTX = S.noteCtx = { id: 'circe', ret: 'main' }; setView('note'); });
  const nt = await page.evaluate(() => document.querySelector('.view.note').innerText);
  check('E3 the note card: one question, one promise, and the speech disclosure', /What made it great\?/.test(nt) && /Tell it like you would to a friend\. We quote you back\./.test(nt) && !/word for word/.test(nt) && /Transcription runs through your browser.s speech service\./.test(nt), nt.replace(/\n+/g, ' / '));

  /* ---------- E1/E2 as rendered ---------- */
  await reset({ saved: ['piranesi', 'never-let-me-go'], lifeNotes: ['I do triathlons'], notes: { circe: { text: 'I loved how lonely it was', d: 1 } }, compLog: [['circe', 'dune'], ['the-martian', 'educated'], ['stoner', 'the-shining']], lifeAns: [] });
  const said = await page.evaluate(() => { const out = [], bk = CATALOG.filter(b => !heldOff(b) && !known(b.id)); let n = 0;
    S.lifeAns = [ASKS[0].a[2], ASKS[1].a[2]]; rebuildProfile();
    const bad = s => { n++; if(/\u2014|tonight|evening|undefined|NaN/i.test(s)) out.push(s.slice(0, 120)); };
    for(const m of ['foryou', 'surprise', 'like']){ S.mode = m; S.likeId = m === 'like' ? 'circe' : null; resetWhyState(); buildDeck();
      for(let i = 0; i < 400; i++){ const b = bk[(i * 23) % bk.length]; for(const h of [false, true]){ evidenceOptions(b, { hunch: h }).forEach(o => o.say[1].forEach(bad)); bad(whyHtml(b, { hunch: h, surprise: m === 'surprise' && !h }).replace(esc(b.desc || ''), '')); } } }
    return { n, out: out.slice(0, 3) }; });
  check('E1 nothing the why-engine can say has a dash or an hour in it', said.n > 5000 && !said.out.length, said.n + ' ' + said.out.join(' | '));
  const jk = await page.evaluate(() => [undash('A house \u2014 and a war\u2014changes them.'), undash('"A triumph." \u2014The Times'), undash('He waits \u2014'), undash(null)]);
  check('E1 jacket copy is set without em-dashes too', jk[0] === 'A house, and a war, changes them.' && jk[1] === '"A triumph." The Times' && jk[2] === 'He waits' && jk[3] === null, JSON.stringify(jk));

  check('no page errors', !errors.length, errors.join(' | '));
  await browser.close(); srv.close();
  checks.forEach(c => console.log(c));
  const fails = checks.filter(c => c.startsWith('FAIL')).length;
  console.log(`${checks.length - fails}/${checks.length} passed`); process.exit(fails ? 1 : 0);
})().catch(e => { checks.forEach(c => console.log(c)); console.log('FATAL', e); process.exit(1); });
