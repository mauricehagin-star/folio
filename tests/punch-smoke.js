/* punch-smoke: the green room, couldn't-finish (DNF), many counter's notes,
   Library swipe-to-remove, the duel reason strip, a/an in the taste title. */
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
  await page.route('**/images.gr-assets.com/**', r => r.fulfill({contentType:'image/jpeg', body: JPEG}));
  await page.route('**/covers.openlibrary.org/**', r => r.abort());
  await page.route('**/openlibrary.org/**', r => r.fulfill({contentType:'application/json',
    headers:{'access-control-allow-origin':'*'},
    body: r.request().url().includes('ratings') ? '{"summary":{"average":null,"count":0},"counts":{}}'
        : r.request().url().includes('search') ? '{"docs":[]}'
        : r.request().url().includes('trending') ? '{"works":[]}' : '{}'}));
  await page.route('**/www.googleapis.com/**', r => r.fulfill({contentType:'application/json',
    headers:{'access-control-allow-origin':'*'}, body:'{"items":[]}'}));
  await page.route('**/rss.applemarketingtools.com/**', r => r.fulfill({contentType:'application/json',
    headers:{'access-control-allow-origin':'*'}, body:'{"feed":{"results":[]}}'}));
}
const lum = c => { const [r,g,b] = c.match(/\d+/g).map(Number).map(v => { v/=255;
  return v <= .03928 ? v/12.92 : Math.pow((v+.055)/1.055, 2.4); }); return .2126*r+.7152*g+.0722*b; };

(async () => {
  await new Promise(r => srv.listen(4320, r));
  const browser = await chromium.launch();
  const checks = [];
  const check = (name, ok, extra) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? '  [' + extra + ']' : ''}`);
  const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, {recursive:true});
  const page = await browser.newPage({viewport:{width:390,height:800}, deviceScaleFactor:2});
  const errors = [];
  page.on('console', m => { if(m.type()==='error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR: '+e.message));
  await wire(page);
  await page.goto('http://localhost:4320/');
  await page.waitForSelector('#skip', {timeout: 8000});

  // ---------- 0. the green room ----------
  const room = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return { paper: getComputedStyle(document.body).backgroundColor,
      ink2: cs.getPropertyValue('--ink2').trim(), shelf: cs.getPropertyValue('--shelf').trim(),
      theme: document.querySelector('meta[name="theme-color"]').content };
  });
  check('dark ground is library green (#0E1410)', room.paper === 'rgb(14, 20, 16)', room.paper);
  check('theme-color meta follows', room.theme === '#0E1410', room.theme);
  const hex2rgb = h => 'rgb(' + [1,3,5].map(i => parseInt(h.slice(i,i+2),16)).join(', ') + ')';
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p,q) => q-p); return (x+.05)/(y+.05); };
  const r1 = ratio(hex2rgb(room.ink2), hex2rgb(room.shelf));
  check('muted ink on panel clears 4.5:1', r1 >= 4.5, r1.toFixed(2));

  // ---------- 1. seed a shelf, duel it, meet the reason strip ----------
  await page.click('#skip');
  await page.waitForSelector('.deck .card', {timeout: 8000});
  await page.waitForFunction(() => { try { return CATALOG.length > 9000; } catch(e){ return false; } }, {timeout: 20000});
  // five fine books queued → duels; the strip must stay invisible for the first two comps
  const seedIds = await page.evaluate(() => {
    const ids = CATALOG.filter(b => b.sell).slice(0, 6).map(b => b.id);
    ids.forEach(id => seedToTier(id, 'fine'));
    runQueue();
    return ids;
  });
  await page.waitForTimeout(500);
  let sawEarlyStrip = false, sawLateStrip = false, comps = 0, stripLeft = false, shotTaken = false;
  for(let i = 0; i < 20; i++){
    const v = await page.evaluate(() => S.view);
    if(v !== 'place') break;
    await page.click('.view.place .card2[data-pick="A"]');
    await page.waitForTimeout(1050);  // strip lands 700ms after the pick
    comps = await page.evaluate(() => S.compLog.length);
    const strip = await page.$('.reasonstrip');
    if(comps <= 2 && strip) sawEarlyStrip = true;
    if(comps > 2 && strip){
      sawLateStrip = true;
      if(!shotTaken){ await page.screenshot({path: path.join(SHOTS, 'm-reasons-dark-390.png')}); shotTaken = true; }
      // tap every strip we meet: the LAST flagged comp then sits inside the
      // profile's last-12 window, which is where the half-weight must show
      await page.click('.reasonstrip [data-r="writing"]');
      await page.waitForTimeout(200);
      stripLeft = !(await page.$('.reasonstrip'));
    }
  }
  check('no reason strip inside the first two comparisons', !sawEarlyStrip);
  check('the strip appears once the duels are warm', sawLateStrip);
  const reason = await page.evaluate(() => ({ tagged: S.compLog.some(c => c[2] === 'writing') }));
  check('one tap stores the reason on that comparison', reason.tagged);
  check('…and the strip leaves at once', stripLeft);
  // the flagged comp counts at half weight: recompute both ways and compare
  const half = await page.evaluate(() => {
    const flagged = S.compLog.slice(-12).reverse().find(c => c[2] === 'writing');
    const wTags = (BY[flagged[0]].tags || []);
    rebuildProfile(); const withFlag = wTags.reduce((a,t) => a + (S.tagW[t]||0), 0);
    delete flagged[2];
    rebuildProfile(); const noFlag = wTags.reduce((a,t) => a + (S.tagW[t]||0), 0);
    flagged[2] = 'writing'; rebuildProfile();
    return { withFlag, noFlag };
  });
  check('a flagged duel moves the profile less than an unflagged one', half.withFlag < half.noFlag,
    `${half.withFlag.toFixed(2)} < ${half.noFlag.toFixed(2)}`);
  // the 3+ run ends on the single note ask — skip it like a reader would
  if(await page.$('.view.note')){ await page.click('#skipnote'); await page.waitForTimeout(400); }

  // ---------- 2. couldn't finish ----------
  // promote one book to loved so it can be cited, then DNF it and watch the citation die
  const cite = await page.evaluate(() => {
    const a = S.tiers.fine[0];                      // becomes the loved neighbor
    S.tiers.fine = S.tiers.fine.filter(x => x !== a);
    S.tiers.loved.unshift(a);
    rebuildProfile();
    const A = BY[a];
    const shared = (A.tags || []).find(t => !GENERIC_TAGS.has(t));
    const b = CATALOG.find(x => x.id !== a && !known(x.id) && (x.tags || []).includes(shared) && kinship(x, A) > 0);
    resetWhyState();
    const before = b ? whysFor(b).flatMap(o => o.say[1]).join(" ") : "";
    return { a, b: b && b.id, title: A.title, before };
  });
  check('a loved neighbor gets cited in the vein line', cite.b && cite.before.includes(cite.title), cite.title);
  const afterDnf = await page.evaluate(({a, b}) => {
    markDnf(a);
    resetWhyState();
    return { cited: whysFor(BY[b]).flatMap(o => o.say[1]).join(" ").includes(BY[a].title),
      inDnf: S.dnf.includes(a), ranked: rankAll().includes(a),
      comps: S.compLog.some(([w,l]) => w === a || l === a),
      known: known(a) };
  }, cite);
  check('DNF leaves the ranked shelf', afterDnf.inDnf && !afterDnf.ranked);
  check('DNF erases its duels', !afterDnf.comps);
  check('the why-engine stops citing a DNF\'d book', !afterDnf.cited);
  check('a DNF\'d book counts as known (never dealt again)', afterDnf.known);
  const neverDealt = await page.evaluate(a => { buildDeck(); return !S.deck.includes(a); }, cite.a);
  check('a fresh deck never holds it', neverDealt);
  const negative = await page.evaluate(a => {
    const tags = (BY[a].tags || []).filter(t => !GENERIC_TAGS.has(t));
    rebuildProfile();
    const withDnf = tags.reduce((s,t) => s + (S.tagW[t]||0), 0);
    S.dnf = S.dnf.filter(x => x !== a); rebuildProfile();
    const without = tags.reduce((s,t) => s + (S.tagW[t]||0), 0);
    S.dnf.push(a); rebuildProfile();
    return { withDnf, without };
  }, cite.a);
  check('DNF drags its tags hard negative', negative.withDnf < negative.without - 1,
    `${negative.withDnf.toFixed(2)} vs ${negative.without.toFixed(2)}`);
  check('a DNF placement never asks for a note', await page.evaluate(a => !noteWanted(a), cite.a));
  // the tier sheet offers it
  await page.evaluate(() => { const b = CATALOG.find(x => !known(x.id)); window.__tsb = b.id; tierSheet(b, t => seedToTier(b.id, t)); });
  await page.waitForSelector('[data-t="dnf"]');
  check('the "how was it?" sheet offers Couldn\'t finish', !!(await page.$('[data-t="dnf"]')));
  await page.click('[data-t="dnf"]'); await page.waitForTimeout(400);
  check('choosing it files the book under DNF', await page.evaluate(() => S.dnf.includes(window.__tsb)));

  // ---------- 3. the Library: DNF corner + swipe-to-remove ----------
  await page.click('[data-tab="you"]'); await page.waitForTimeout(600);
  const lib = await page.evaluate(() => ({
    corner: [...document.querySelectorAll('.kicker')].some(k => /Couldn't finish/.test(k.textContent)),
    rows: document.querySelectorAll('#dnfrows .rowb').length,
    rankSwipe: !!document.querySelector('#rank .rowb.rank.ns .rowrm'),
    margInvite: !!document.querySelector('#margcard') }));
  check('Library shows the Couldn\'t-finish corner', lib.corner && lib.rows >= 2, String(lib.rows));
  check('ranked rows carry the swipe-to-remove grammar', lib.rankSwipe);
  check('the marginalia card is there before any note exists', lib.margInvite);
  await page.screenshot({path: path.join(SHOTS, 'm-library-dark-390.png')});
  // swipe-remove a ranked book (via the revealed Remove, as the gesture's endpoint)
  const removed = await page.evaluate(() => {
    const row = document.querySelector('#rank .rowb.rank.ns');
    const id = rankAll()[0], t = BY[id].title;
    row.querySelector('.rowrm').click();
    return { id, t };
  });
  await page.waitForTimeout(500);
  const afterRm = await page.evaluate(id => ({ gone: !rankAll().includes(id),
    undo: !!document.querySelector('.toast .undob') }), removed.id);
  check('Remove takes the book off the shelf', afterRm.gone);
  check('…with an Undo toast', afterRm.undo);
  await page.click('.toast .undob'); await page.waitForTimeout(400);
  check('Undo puts it back', await page.evaluate(id => rankAll().includes(id), removed.id));
  // forget a DNF from its corner
  const forgot = await page.evaluate(() => {
    const id = S.dnf[0];
    document.querySelector('#dnfrows .rowb .rowrm').click();
    return id;
  });
  await page.waitForTimeout(500);
  check('Forget clears the DNF mark', await page.evaluate(id => !S.dnf.includes(id), forgot));
  await page.click('.toast .undob').catch(() => {}); await page.waitForTimeout(400);
  check('…and its Undo restores it', await page.evaluate(id => S.dnf.includes(id), forgot));

  // ---------- 4. the counter's notes: many facts, chips, cap ----------
  await page.fill('#lnote input', 'I do triathlons');
  await page.click('#lnote button'); await page.waitForTimeout(500);
  await page.fill('#lnote input', 'two kids under five');
  await page.click('#lnote button'); await page.waitForTimeout(500);
  const notes = await page.evaluate(() => ({
    n: S.lifeNotes.length, chips: document.querySelectorAll('[data-ln]').length,
    cleared: document.querySelector('#lnote input').value === '',
    adventure: (S.lifeW['adventure'] || 0) > 0 }));
  check('two facts kept as two chips', notes.n === 2 && notes.chips === 2);
  check('the input clears for the next fact', notes.cleared);
  check('"I do triathlons" reaches the profile bridge', notes.adventure);
  await page.screenshot({path: path.join(SHOTS, 'm-notes-dark-390.png')});
  const whyQuote = await page.evaluate(() => {
    const b = CATALOG.find(x => /^Born to Run: A Hidden/.test(x.title));   // about running, not merely tagged adventure
    resetWhyState();
    if(b && !hasCopy(b)) b.desc = 'A tribe of runners in the canyons.';
    return b ? whysFor(b).flatMap(o => o.say[1]).join(' ') : '';
  });
  check('the why-engine can quote the matching note', /I do triathlons/.test(whyQuote));
  await page.click('[data-ln="0"]'); await page.waitForTimeout(500);
  check('removing a chip removes the fact', await page.evaluate(() =>
    S.lifeNotes.length === 1 && S.lifeNotes[0] === 'two kids under five'));
  const capped = await page.evaluate(() => {
    S.lifeNotes = ['a','b','c','d','e','f','g','h'];
    persist(); return S.lifeNotes.length;
  });
  await page.fill('#lnote input', 'one too many');
  await page.click('#lnote button'); await page.waitForTimeout(400);
  check('the notes cap at 8, politely', await page.evaluate(() => S.lifeNotes.length === 8
    && !S.lifeNotes.includes('one too many')));
  // migration: an old single note becomes the first chip
  const mig = await browser.newPage({viewport:{width:390,height:800}});
  await wire(mig);
  await mig.goto('http://localhost:4320/');
  await mig.evaluate(() => { SAVE_HALT = true; localStorage.setItem('folio-v1',   // the page's own save on the way out must not win
    JSON.stringify({ view:'main', tiers:{loved:[],fine:[],nope:[]}, lifeNote:'startup founder' })); });
  await mig.reload(); await mig.waitForTimeout(800);
  check('an old single note migrates into the list', await mig.evaluate(() =>
    S.lifeNotes.includes('startup founder') && S.lifeNote === ''));
  await mig.close();

  // ---------- 5. a / an ----------
  const article = await page.evaluate(() => {
    const keep = { ax: [...S.ax], tw: S.tagW };
    S.ax = [.5,.5,.5,.5]; S.tagW = { fantasy: 3 };
    const t1 = localTasteTitle();
    S.tagW = { mystery: 3 };
    const t2 = localTasteTitle();
    S.ax = keep.ax; S.tagW = keep.tw;
    return { t1, t2 };
  });
  check('vowel flavors take "an" (an otherworld streak)', / an otherworld /.test(' ' + article.t1 + ' '), article.t1);
  check('consonant flavors keep "a" (a whodunit streak)', / a whodunit /.test(' ' + article.t2 + ' '), article.t2);

  // ---------- 6. sheet affordances ----------
  await page.evaluate(() => openSheet(BY[rankAll()[0]]));
  await page.waitForTimeout(400);
  check('a shelved book\'s sheet surfaces ✎ Add a note up top, once', await page.evaluate(() => { const n = [...document.querySelectorAll('.sheet button')].filter(b => /note/i.test(b.textContent)); return n.length === 1 && n[0].id === 'noteb' && !!n[0].previousElementSibling?.matches('.standing') && !!n[0].querySelector('svg') && /Say (why|what)/.test(n[0].textContent); }));
  await page.evaluate(() => { document.querySelector('.sheetx').click(); });
  await page.evaluate(() => openSheet(BY[S.dnf[0]]));
  await page.waitForTimeout(400);
  const sheetDnf = await page.evaluate(() => ({
    badge: /Set down unfinished/.test(document.querySelector('.sheet').textContent),
    undo: !!document.querySelector('#undnfb') }));
  check('a DNF\'d book\'s sheet says so and offers the way back', sheetDnf.badge && sheetDnf.undo);

  // ---------- light theme spot ----------
  await page.evaluate(() => { document.querySelector('.sheetx')?.click(); document.documentElement.setAttribute('data-theme','light'); });
  await page.waitForTimeout(300);
  const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  check('cream light theme untouched', lightBg === 'rgb(247, 239, 222)', lightBg);
  await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));

  console.log(checks.join('\n'));
  const fails = checks.filter(c => c.startsWith('FAIL')).length;
  console.log(`${checks.length - fails}/${checks.length} passed`);
  console.log('ERRORS:', JSON.stringify(errors));
  if(fails || errors.length){ console.log('RESULT: FAIL'); process.exit(1); }
  console.log('RESULT: ALL PASS');
  await browser.close(); srv.close();
  process.exit(0);
})();
