/* marginalia-smoke: the note moment after placements, voice capture (mocked SR),
   skip-never-re-asks, extractor weights, verbatim self-quotes with escaping,
   Library marginalia section (edit/delete), sheet entry point, persistence. */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const APPDIR = '/home/user/folio';
const MIME = {html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',
  svg:'image/svg+xml',webmanifest:'application/manifest+json'};
const srv = http.createServer((req,res) => {
  let p = path.join(APPDIR, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/,'') || 'index.html');
  if(p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e,d) => { if(e){res.writeHead(404);res.end();return}
    res.writeHead(200, {'content-type': MIME[p.split('.').pop()]||'application/octet-stream'}); res.end(d); });
});
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==', 'base64');

async function wire(page){
  page.on('console', m => { if(m.type()==='error' && !/Failed to load resource/.test(m.text())) ERRORS.push(m.text()); });
  page.on('pageerror', e => ERRORS.push('PAGEERROR: '+e.message));
  await page.route('**/catalog2.json', r2 => r2.fulfill({status:404, body:''}));   // these checks pin the 233-book shelf
  for(const pat of ['**/openlibrary.org/**', '**/www.googleapis.com/**', '**/rss.applemarketingtools.com/**'])
    await page.route(pat, route => route.fulfill({contentType:'application/json',
      headers:{'access-control-allow-origin':'*'}, body:'{}'}));
  await page.route('**/images.gr-assets.com/**', route => route.fulfill({contentType:'image/jpeg', body:JPEG}));
  await page.route('**/covers.openlibrary.org/**', route => route.abort());
}
const ERRORS = [];
const checks = [];
const check = (name, ok) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);

(async () => {
  await new Promise(r => srv.listen(4319, r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({viewport:{width:390,height:800}, deviceScaleFactor:1});
  await ctx.addInitScript(() => {
    window.__SR = [];
    window.SpeechRecognition = class {
      constructor(){ window.__SR.push(this); this.started = false; }
      start(){ this.started = true; }
      stop(){ this.started = false; if(this.onend) this.onend(); }
    };
  });
  const page = await ctx.newPage();
  await wire(page);
  const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, {recursive:true});
  const shot = n => page.screenshot({path: path.join(SHOTS, n + '.png')});

  await page.goto('http://localhost:4319/');
  await page.waitForTimeout(800);
  await page.click('#skip'); await page.waitForTimeout(500);

  // pick stable guinea pigs: five catalog books, two sharing a specific tag
  const ids = await page.evaluate(() => {
    const pool = CATALOG.filter(b => (b.tags||[]).some(t => !GENERIC_TAGS.has(t)));
    const a = pool[0];
    const t = a.tags.find(x => !GENERIC_TAGS.has(x));
    const twin = pool.find(b => b.id !== a.id && (b.tags||[]).includes(t));
    const twin2 = pool.find(b => b.id !== a.id && b.id !== twin.id && (b.tags||[]).includes(t));
    const rest = pool.filter(b => ![a.id, twin.id, twin2.id].includes(b.id)).slice(0, 5).map(b => b.id);
    return { a: a.id, tag: t, twin: twin.id, twin2: twin2.id, rest };
  });

  // ---------- 1. the note card appears after a Loved placement ----------
  await page.evaluate(id => beginPlace(id, 'loved', null), ids.a);
  await page.waitForTimeout(400);
  const card1 = await page.evaluate(() => ({
    view: S.view,
    head: document.querySelector('.view.note h1')?.textContent || '',
    mic: !!document.querySelector('.view.note [data-mic]'),
    honesty: document.querySelector('.view.note .micnote')?.textContent || '',
    keepDisabled: document.querySelector('#keepnote')?.disabled,
    skip: !!document.querySelector('#skipnote'),
  }));
  check('note card appears after a loved placement', card1.view === 'note');
  check('it asks like a friend would', /What made it great\?|What worked, and what didn.t\?/.test(card1.head));
  check('voice-first: mic button present (SR mocked)', card1.mic);
  check('honest line about the browser speech service', /browser.s speech service/.test(card1.honesty));
  check('Keep disabled until there are words', card1.keepDisabled === true && card1.skip);
  await shot('marg-notecard');

  // ---------- 2. mock voice: live transcript lands in the field ----------
  await page.click('.view.note [data-mic]');
  const micOn = await page.evaluate(() => ({
    started: window.__SR.at(-1)?.started, rec: document.querySelector('[data-mic]').classList.contains('rec'),
    live: !document.querySelector('[data-miclive]').hidden }));
  check('mic starts recognition and shows listening state', micOn.started && micOn.rec && micOn.live);
  await page.evaluate(() => {
    const r = window.__SR.at(-1);
    r.onresult({ results: [ Object.assign([{ transcript: "couldn't put it down, " }], { isFinal: true }),
                            Object.assign([{ transcript: 'the prose was gorgeous' }], { isFinal: false }) ] });
  });
  const voiced = await page.evaluate(() => ({
    val: document.querySelector('[data-notetext]').value,
    keep: document.querySelector('#keepnote').disabled }));
  check('interim + final transcript land live in the field', /couldn't put it down, the prose was gorgeous/.test(voiced.val));
  check('Keep enables once words exist', voiced.keep === false);
  await page.click('.view.note [data-mic]');   // stop
  await page.click('#keepnote');
  await page.waitForTimeout(400);
  const kept = await page.evaluate(id => ({
    view: S.view, note: S.notes[id]?.text || '',
    toast: document.querySelector('.toast')?.textContent || '' }), ids.a);
  check('Keep stores the spoken note, tidied, and returns to main', kept.view === 'main' && kept.note === "Couldn't put it down, the prose was gorgeous.", kept.note);
  check('toast names the payoff', kept.toast === 'Kept. It shapes your next hands.');

  // ---------- 3. skip is remembered: never asked twice; nope never asks ----------
  await page.evaluate(id => beginPlace(id, 'fine', null), ids.rest[0]);
  await page.waitForTimeout(300);
  check('fine placement also offers the card', await page.evaluate(() => S.view === 'note'));
  await page.click('#skipnote'); await page.waitForTimeout(300);
  const afterSkip = await page.evaluate(id => ({ view: S.view, asked: !!S.noteAsked[id], note: !!S.notes[id] }), ids.rest[0]);
  check('skip returns to main, stores no note, marks asked', afterSkip.view === 'main' && afterSkip.asked && !afterSkip.note);
  // re-place the same book: no second ask (empty-ish tier → may duel; click through)
  await page.evaluate(id => beginPlace(id, 'fine', null), ids.rest[0]);
  for(let i = 0; i < 6; i++){
    if(await page.evaluate(() => S.view !== 'place')) break;
    await page.click('.card2'); await page.waitForTimeout(700);
  }
  check('a skipped book is never asked again', await page.evaluate(() => S.view === 'main'));
  await page.evaluate(id => beginPlace(id, 'nope', null), ids.rest[1]);
  await page.waitForTimeout(300);
  check('a Nope placement never asks for a note', await page.evaluate(() => S.view === 'main'));

  // ---------- 4. a 3+ book queue run skips the ask entirely ----------
  await page.evaluate(ids4 => ids4.forEach(id => seedToTier(id, 'fine')), [ids.rest[2], ids.rest[3], ids.rest[4], ids.twin2]);
  await page.evaluate(() => runQueue());
  await page.waitForTimeout(400);
  for(let i = 0; i < 20; i++){
    const v = await page.evaluate(() => S.view);
    if(v === 'place'){ await page.click('.card2'); await page.waitForTimeout(750); continue; }
    break;
  }
  // the new intent: a long run earns exactly ONE ask, for its highest-placed book —
  // never a gauntlet of cards, never zero (that hid the feature from batch rankers)
  const afterRun = await page.evaluate(() => ({ view: S.view, q: queueCount(),
    noteFor: NOTE_CTX && NOTE_CTX.id }));
  check('a 3+ book ranking run ends on exactly one note ask', afterRun.view === 'note' && afterRun.q === 0);
  const bestOfRun = await page.evaluate(ids4 => {
    const ranked = ids4.filter(id => S.tiers.loved.includes(id) || S.tiers.fine.includes(id));
    return ranked.sort((a, z) => overallRank(a) - overallRank(z))[0];
  }, [ids.rest[2], ids.rest[3], ids.rest[4], ids.twin2]);
  check('the one ask is for the run\'s highest-placed book', afterRun.noteFor === bestOfRun);
  await page.click('#skipnote'); await page.waitForTimeout(400);
  check('skipping the run-end ask lands in main', await page.evaluate(() => S.view === 'main'));
  check('the ask is never repeated for that book', await page.evaluate(id => !!S.noteAsked[id], bestOfRun));

  // ---------- 5. the extractor: your words move the profile ----------
  const extract = await page.evaluate(tid => {
    const before = { ax3: S.ax[3], ax2: S.ax[2], lit: S.tagW['literary'] || 0 };
    rebuildProfile();
    const tags = BY[tid] ? specific(BY[tid].tags) : [];
    const tagBefore = tags.reduce((a,t) => a + (S.tagW[t]||0), 0);
    // the note saved in step 2 (couldn't put it down + gorgeous prose) is live
    const after = { ax3: S.ax[3], ax2: S.ax[2], lit: S.tagW['literary'] || 0 };
    // wipe the note, rebuild, compare
    const saved = S.notes[tid]; delete S.notes[tid]; rebuildProfile();
    const tagWithout = tags.reduce((a,t) => a + (S.tagW[t]||0), 0);
    const axWithout = { ax3: S.ax[3], ax2: S.ax[2] };
    S.notes[tid] = saved; rebuildProfile();
    return { tagBefore, tagWithout, after, axWithout };
  }, ids.a);
  check('note moves weight onto the noted book\'s own tags', extract.tagBefore > extract.tagWithout + .3);
  check('"couldn\'t put it down" nudges pace toward quick', extract.after.ax3 < extract.axWithout.ax3);
  check('"gorgeous prose" nudges the prose axis + literary', extract.after.ax2 > extract.axWithout.ax2 && extract.after.lit >= .5);

  // ---------- 6. verbatim self-quote: top evidence tier, once per deal, escaped ----------
  const quote = await page.evaluate(({twin, a, tag}) => {
    S.mode = 'foryou'; buildDeck();
    S.deck = [twin, ...S.deck.filter(id => id !== twin)];
    resetWhyState();
    QUOTED.clear();                                  // the page has dealt already this session: a quote is spent once shown
    const tease = frontTeaser(BY[twin]);
    const back = whyHtml(BY[twin]);
    const cardId = noteQuoteCard();
    // another deck card that ALSO shares the tag must not get the quote this deal
    const other = S.deck.find(id => id !== twin && BY[id] && !readSet().has(id) && specific(BY[id].tags).includes(tag));
    const otherTease = other ? frontTeaser(BY[other]) : '';
    return { tease, back, cardId, aTitle: BY[a].title, otherHasQuote: /You called|You said of/.test(otherTease) };
  }, ids);
  check('front teaser quotes your words verbatim', /You called|You said of/.test(quote.tease) && /Couldn&#39;t put it down/.test(quote.tease));
  check('back why leads with the same quote', /^<p class="whylead">You (?:called|said of)/.test(quote.back) && /Couldn&#39;t put it down/.test(quote.back));
  check('the quote is pinned to one card per deal', quote.cardId === ids.twin && quote.otherHasQuote === false);

  const esc1 = await page.evaluate(({a}) => {
    const saved = S.notes[a];
    S.notes[a] = { text: '<b>sneaky & wild</b> stuff', d: Date.now() };
    rebuildProfile(); resetWhyState(); QUOTED.clear();
    const card = noteQuoteCard();
    const tease = card ? frontTeaser(BY[card]) : '';
    S.notes[a] = saved; rebuildProfile(); resetWhyState();
    return { tease };
  }, ids);
  check('your words are HTML-escaped, never injected', /&lt;b&gt;sneaky &amp; wild&lt;\/b&gt;/.test(esc1.tease) && !/<b>sneaky/.test(esc1.tease));

  // rotation across deals
  const rotate = await page.evaluate(({a, twin2}) => {
    saveNote(twin2, 'it was devastating and brilliant');
    seedToTier(twin2, 'loved');                     // weight so both qualify… already fine via tags
    const picks = new Set();
    for(let d = 0; d < 4; d++){ S.dealCount = d; resetWhyState();
      const card = noteQuoteCard();
      if(card){ const t = frontTeaser(BY[card]); const m = t.match(/You (?:called|said of) <b>([^<]+)<\/b>/); if(m) picks.add(m[1]); } }
    deleteNote(twin2);
    return [...picks];
  }, ids);
  check('the quote rotates among noted books deal by deal', rotate.length >= 2);

  // ---------- 7. Library: Your marginalia (edit, delete) + sheet entry ----------
  await page.evaluate(() => { S.tab = 'you'; S.view = 'main'; render(); });
  await page.waitForTimeout(400);
  const lib = await page.evaluate(() => ({
    kicker: [...document.querySelectorAll('.kicker')].some(k => /Your marginalia/.test(k.textContent)),
    row: document.querySelector('.margrow')?.textContent || '' }));
  check('Library shows "Your marginalia"', lib.kicker);
  check('the row shows the book and your words', /Couldn't put it down/.test(lib.row));
  await shot('marg-library');
  await page.click('.margrow');
  await page.waitForTimeout(300);
  const sheet1 = await page.evaluate(() => ({
    open: !!document.querySelector('.notesheet'),
    val: document.querySelector('.notesheet [data-notetext]')?.value || '',
    del: !!document.querySelector('.notesheet [data-delnote]') }));
  check('tapping a row opens the editor prefilled, with Delete', sheet1.open && /Couldn't put it down/.test(sheet1.val) && sheet1.del);
  await shot('marg-editor');
  await page.fill('.notesheet [data-notetext]', 'flew through it on a train');
  await page.click('.notesheet [data-keepnote]');
  await page.waitForTimeout(300);
  check('editing updates the note', await page.evaluate(id => S.notes[id].text === 'flew through it on a train', ids.a));
  await page.click('.margrow');
  await page.waitForTimeout(250);
  await page.click('.notesheet [data-delnote]');
  await page.waitForTimeout(300);
  const afterDel = await page.evaluate(id => ({
    gone: !S.notes[id],
    section: [...document.querySelectorAll('.kicker')].some(k => /Your marginalia/.test(k.textContent)),
    rows: document.querySelectorAll('.margrow').length,
    invite: /Open a book you.ve read/.test(document.querySelector('#margcard')?.textContent || ''),
    toast: document.querySelector('.toast')?.textContent || '' }), ids.a);
  // the section now stays visible when empty, inviting the first note
  check('delete removes the note; the section stays and invites', afterDel.gone && afterDel.section && afterDel.rows === 0 && afterDel.invite);
  check('delete toast stays warm and honest', /ranking still counts/.test(afterDel.toast));
  // sheet entry point for read books
  await page.evaluate(id => openSheet(BY[id]), ids.a);
  await page.waitForTimeout(300);
  check('a read book\'s sheet offers "Add a note"', /Add a note/.test(await page.textContent('.sheet')));
  await page.click('#noteb');
  await page.waitForTimeout(250);
  check('…which opens the note editor', await page.evaluate(() => !!document.querySelector('.notesheet')));
  await page.evaluate(() => { document.querySelector('.notesheet [data-notetext]').value = 'made me cry twice'; });
  await page.evaluate(() => { const f = document.querySelector('.notesheet [data-notetext]'); f.dispatchEvent(new Event('input')); });
  await page.click('.notesheet [data-keepnote]');
  await page.waitForTimeout(250);
  check('a note saved from the sheet lands in S.notes', await page.evaluate(id => /made me cry/.test(S.notes[id]?.text || ''), ids.a));

  // ---------- 8. persistence across reloads ----------
  await page.waitForTimeout(500);   // let the debounced persist fire
  await page.reload(); await page.waitForTimeout(900);
  check('notes and noteAsked survive a reload', await page.evaluate(ids8 =>
    /made me cry/.test(S.notes[ids8.a]?.text || '') && !!S.noteAsked[ids8.rest[0]], ids));

  // ---------- 9. no speech support: text-only, no mic, no broken UI ----------
  const ctx2 = await browser.newContext({viewport:{width:390,height:800}, deviceScaleFactor:1});
  await ctx2.addInitScript(() => {
    try { Object.defineProperty(window, 'SpeechRecognition', { value: undefined }); } catch(e){}
    try { Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined }); } catch(e){}
  });
  const p2 = await ctx2.newPage();
  await wire(p2);
  await p2.goto('http://localhost:4319/');
  await p2.waitForTimeout(800);
  await p2.click('#skip'); await p2.waitForTimeout(500);
  await p2.evaluate(() => beginPlace(CATALOG[3].id, 'loved', null));
  await p2.waitForTimeout(300);
  const noSR = await p2.evaluate(() => ({
    view: S.view, mic: !!document.querySelector('[data-mic]'),
    field: !!document.querySelector('[data-notetext]'),
    honesty: !!document.querySelector('.micnote') }));
  check('without speech support: text-only card, no mic, no stray honesty line',
    noSR.view === 'note' && !noSR.mic && noSR.field && !noSR.honesty);
  await p2.fill('[data-notetext]', 'learned so much about fungi');
  await p2.click('#keepnote'); await p2.waitForTimeout(300);
  check('typing still works end to end', await p2.evaluate(() => S.view === 'main' && Object.keys(S.notes).length === 1));

  console.log(checks.join('\n'));
  console.log(`\n${checks.filter(c => c.startsWith('PASS')).length}/${checks.length} checks, ERRORS: [${ERRORS.join(' | ')}]`);
  console.log(checks.every(c => c.startsWith('PASS')) && !ERRORS.length ? 'ALL PASS' : 'FAILURES PRESENT');
  await browser.close(); srv.close();
  process.exit(checks.every(c => c.startsWith('PASS')) && !ERRORS.length ? 0 : 1);
})().catch(e => { console.error('RIG ERROR', e); process.exit(1); });
