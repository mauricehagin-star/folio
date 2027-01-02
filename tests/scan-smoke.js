/* scan-smoke: a barcode in, a book out. Barcodes are drawn here from known isbn13s and put
   through the real vendored decoder; the camera is a canvas standing in for one. */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const { REPO, serve, mockOL } = require('./shelf-lib.js');
const PORT = 4572, sleep = ms => new Promise(r => setTimeout(r, ms));
const BAD = /\u2014|\btonight|\bevenings?\b|\bmorning|undefined|NaN|\[object/i;
const DOCS = [{ key: '/works/OL9W', title: 'Quarterly Lanterns', author_name: ['Odile Brannock'], first_publish_year: 2021, isbn: ['9780306406157'], ratings_count: 3, subject: [] }];
(async () => {
  const srv = await serve(PORT), browser = await chromium.launch(), checks = [], errors = [], copy = new Set(), net = { docs: DOCS };
  const check = (n, ok, x) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${n}${x !== undefined && x !== '' ? '  [' + String(x).slice(0, 300) + ']' : ''}`);
  const page = await browser.newPage({ viewport: { width: 390, height: 660 } });
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if(m.type() === 'error' && !/Failed to load/.test(m.text())) errors.push(m.text()); });
  const asked = await mockOL(page, net), wasm = []; page.on('request', r => { if(/zxing/.test(r.url())) wasm.push(r.url()); });
  await page.addInitScript(() => {
    delete window.BarcodeDetector;   // the fallback is what's on trial; the native path is faked below
    const L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'], P = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
    const R = s => s.replace(/./g, c => c === '0' ? '1' : '0'), G = s => [...R(s)].reverse().join('');
    window.ean = code => '101' + [...code.slice(1, 7)].map((d, i) => P[+code[0]][i] === 'L' ? L[d] : G(L[d])).join('') + '01010' + [...code.slice(7)].map(d => R(L[d])).join('') + '101';
    window.drawCode = (c, code, { mod = 3, turn = 0, dim = false, blur = 0 } = {}) => { const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.filter = 'none'; g.fillStyle = dim ? '#8b7d66' : '#c9b48f'; g.fillRect(0, 0, c.width, c.height);
      if(!code) return c; const bits = ean(code), w = Math.floor(bits.length * mod / 2) * 2; g.filter = blur ? `blur(${blur}px)` : 'none'; g.translate(c.width / 2, c.height / 2); g.rotate(turn * Math.PI / 180);
      g.fillStyle = dim ? '#c8c2b4' : '#fff'; g.fillRect(-w / 2 - 40, -90, w + 80, 180); g.fillStyle = dim ? '#3b3833' : '#000'; [...bits].forEach((b, i) => { if(b === '1') g.fillRect(-w / 2 + i * mod, -70, mod, 130); }); return c; };
    window.frame = (code, o) => drawCode(Object.assign(document.createElement('canvas'), { width: 900, height: 600 }), code, o);
    window.CAM = Object.assign(document.createElement('canvas'), { width: 900, height: 600 }); window.CAM_ERR = null; window.CODE = null; window.STREAMS = [];
    setInterval(() => drawCode(CAM, CODE), 60);
    navigator.mediaDevices.getUserMedia = async c => { window.ASKED = c; if(CAM_ERR) throw new DOMException('x', CAM_ERR); const s = CAM.captureStream(15); STREAMS.push(s); return s; };
  });
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForFunction(() => { try { return SHELVED_ALL; } catch(e){ return false; } });
  const keep = async () => { copy.add(await page.evaluate(() => [...document.querySelectorAll('.sheet, .toast')].map(e => e.innerText).join('\n'))); };

  /* ---------- the decoder, on pictures ---------- */
  const T = ['The Martian', 'Circe', 'Dune', 'Beloved', 'The Hobbit', 'Gone Girl', 'The Rosie Project', 'Unbroken: A World War II Story of Survival, Resilience, and Redemption'];
  const isb = await page.evaluate(T => T.map(t => CATALOG.find(b => b.title === t)?.isbn13).filter(i => i && isbnFrom(i)), T);
  check('nothing is fetched until a scan', !wasm.length);
  const plain = await page.evaluate(async l => { const o = []; for(const i of l) o.push(await decodeFrame(frame(i))); return o; }, isb);
  check(`decodes ${isb.length} catalog barcodes`, isb.length >= 6 && plain.join() === isb.join(), plain.join());
  check('the reader comes from our own vendor folder', wasm.length === 2 && wasm.every(u => u.startsWith(`http://localhost:${PORT}/vendor/zxing/`)), wasm.join());
  const rough = await page.evaluate(async i => ({ tilt: await decodeFrame(frame(i, { turn: 12 })), over: await decodeFrame(frame(i, { turn: 180 })), side: await decodeFrame(frame(i, { turn: 90 })), dim: await decodeFrame(frame(i, { dim: true })), soft: await decodeFrame(frame(i, { blur: 1 })) }), isb[0]);
  check('tilted, upside down, sideways, dim or a little soft', Object.values(rough).every(x => x === isb[0]), JSON.stringify(rough));
  const no = await page.evaluate(async () => [await decodeFrame(frame(null)), await decodeFrame(frame('4006381333931')), isbnFrom('9780306406158'), isbnFrom('9780306406157'), isbnFrom('979-10-90636-07-1'), await decodeFrame(document.createElement('video'))]);
  check('no barcode, a grocery barcode, a bad check digit: null', no[0] === null && no[1] === null && no[2] === null && no[3] === '9780306406157' && no[4] === '9791090636071' && no[5] === null, JSON.stringify(no));
  const nat = await page.evaluate(async i => { nativeP = Promise.resolve({ detect: async () => [{ rawValue: '12' }, { rawValue: i }] }); const a = await decodeFrame(frame(null)); nativeP = Promise.resolve({ detect: async () => { throw new Error('no service'); } }); const b = await decodeFrame(frame(i)); return [a, b]; }, isb[1]);
  check("a phone's own reader is used, and a broken one falls through", nat.every(x => x === isb[1]), nat.join());

  /* ---------- the sheet ---------- */
  const reset = (s = {}) => page.evaluate(s => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove()); CODE = null; CAM_ERR = null; S = Object.assign(freshState(), { view: 'build', addFrom: 'you', lastVisit: todayKey(), askSeen: ASKS.map(a => a.id) }, s); rebuildProfile(); render(); }, s);
  const say = () => page.textContent('#scansay'), point = c => page.evaluate(c => { CODE = c; }, c), hit = () => page.waitForSelector('#scanhit .trow', { timeout: 8000 }), clear = () => page.waitForFunction(() => !document.querySelector('#scanhit .trow'));
  await reset();
  check('the add page offers a barcode beside a shelf photo', await page.evaluate(() => { const a = document.querySelector('#scanb'), b = document.querySelector('#shelfb'); return a.offsetParent && b.offsetParent && a.parentElement === b.parentElement; }));
  asked.length = 0; await page.click('#scanb'); await page.waitForSelector('.scansheet video'); await keep();
  check('asks for the back camera', await page.evaluate(() => ASKED.video.facingMode === 'environment' && ASKED.audio === false));
  await point(isb[0]); await hit(); await keep();
  check('a book we carry is named without going online', /The Martian/.test(await page.textContent('#scanhit')) && !asked.length, asked.join());
  check('scanning implies owning it', await page.getAttribute('#scanhit .owntog', 'aria-pressed') === 'true');
  await page.click('[data-k="want"]'); await clear(); await sleep(80); await keep();
  let st = await page.evaluate(() => ({ saved: S.saved.map(i => BY[i].title), own: Object.keys(S.owned).length, up: !!document.querySelector('.scansheet'), toast: document.querySelector('.toast')?.textContent, n: document.querySelector('#scancount').textContent }));
  check('Save it: saved, owned, a toast, and the sheet stays up', st.saved.join() === 'The Martian' && st.own === 1 && st.up && /The Martian is saved/.test(st.toast) && st.n === '1 book scanned.', JSON.stringify(st));
  await sleep(900);
  check('the same barcode still in view is not read twice', !await page.$('#scanhit .trow') && /Ready for the next one/.test(await say()));
  await point(isb[1]); await hit(); await page.click('[data-k="read"]'); await keep(); check('Read it asks how it was', await page.$$eval('.scanacts [data-t]', x => x.map(e => e.dataset.t).join()) === 'loved,fine,nope,dnf' && await say() === 'How was it?');
  await page.click('[data-t="loved"]'); await clear();
  st = await page.evaluate(() => ({ l: S.tiers.loved.map(i => BY[i].title).join(), own: Object.keys(S.owned).length, up: !!document.querySelector('.scansheet'), n: document.querySelector('#scancount').textContent }));
  check('second book, same session: shelved by its verdict', st.l === 'Circe' && st.own === 2 && st.up && st.n === '2 books scanned.', JSON.stringify(st));
  await point(isb[2]); await hit(); await page.click('.scansheet .owntog'); await page.click('[data-k="want"]'); await clear();
  check('the owned mark can be switched off', await page.evaluate(() => Object.keys(S.owned).length === 2 && S.saved.length === 2));
  await point('9780306406157'); await hit(); await keep();
  check('a stranger is looked up by ISBN and shown before anything is added', asked.join() === 'isbn:9780306406157' && /Quarterly Lanterns/.test(await page.textContent('#scanhit')) && await say() === 'Is this the one?');
  await page.click('[data-k="skip"]'); check('Not this one leaves no trace', await page.evaluate(() => Object.keys(S.extra).length === 0 && !!document.querySelector('.scansheet')));
  await point(isb[1]); await hit(); await keep(); check('a book already read only asks about owning it', await page.$$eval('.scanacts [data-k]', x => x.map(e => e.dataset.k).join()) === 'own,skip'); await page.click('[data-k="own"]'); await clear();
asked.length = 0; await point('9791090636071'); await page.waitForSelector('#scanq'); await keep();
  check('an ISBN nobody knows asks for the title, right there', await say() === "Nobody we know has this barcode. What's on the cover?" && await page.evaluate(() => document.activeElement.id === 'scanq' && !!document.querySelector('.scansheet')));
  await page.fill('#scanq', 'circe'); await page.waitForSelector('#scanres .rowb'); check('our own shelves answer the title first', /Circe/.test(await page.textContent('#scanres .rowb')));
  await page.fill('#scanq', 'zzyzx nowhere'); await page.waitForFunction(() => /Nobody we know has that one either/.test(document.querySelector('#scanres').textContent)); await keep(); check('a true dead end is said plainly, with the way back', await page.isVisible('#scanon') && await page.evaluate(() => Object.keys(S.extra).length) === 0);
  await page.fill('#scanq', 'quarterly lanterns'); await page.waitForFunction(() => /Quarterly Lanterns/.test(document.querySelector('#scanres .rowb')?.textContent || '')); await keep();
  for(const th of ['dark', 'light']){ await page.evaluate(t => setTheme(t), th); await page.setViewportSize({ width: 320, height: 568 }); check(`the title search fits at 320, ${th}`, await page.evaluate(() => { const i = document.querySelector('.scansheet .inner'); return i.scrollWidth <= i.clientWidth && [...document.querySelectorAll('#scanq, #scanres .rowb')].every(e => e.getBoundingClientRect().right <= 320); })); } await page.setViewportSize({ width: 390, height: 660 }); await page.evaluate(() => setTheme('dark'));
  check('looking adds nothing', await page.evaluate(() => Object.keys(S.extra).length) === 0);
  const had = await page.evaluate(() => S.saved.length); await page.click('#scanres .rowb'); await hit(); await keep(); check('a tap leads to the same Read it, Reading it, Save it', await say() === 'Is this the one?' && await page.$$eval('.scanacts [data-k]', x => x.map(e => e.dataset.k).join()) === 'read,now,want,skip');
  for(const w of [320, 390]){ await page.setViewportSize({ width: w, height: 660 }); check(`the three ways to add it are one bar, whole, side by side at ${w}`, await page.evaluate(() => { const b = [...document.querySelectorAll('.scanacts .slimbar button')], r = b.map(x => x.getBoundingClientRect()); return b.length === 3 && b.map(x => x.innerText.trim()).join() === 'Read it,Reading it,Save it' && r.every(q => Math.abs(q.top - r[0].top) < 1 && q.height >= 42 && q.height - 2 * parseFloat(getComputedStyle(b[0], '::after').top) >= 44 && q.right <= innerWidth) && b.every(x => x.scrollWidth <= x.clientWidth); })); }
  await page.click('[data-k="want"]'); await clear(); check('saved and owned, and scanning goes on', await page.evaluate(n => S.saved.length === n + 1 && S.saved.some(i => BY[i].title === 'Quarterly Lanterns' && S.owned[i]) && !document.querySelector('#scanq') && !document.querySelector('.scansheet').classList.contains('hit'), had) && /Ready for the next one/.test(await say()));
  await point(null); await sleep(1900); await point('9791090636071'); await page.waitForSelector('#scanq'); await page.click('#scanon'); check('Back to scanning goes back', !await page.$('#scanq') && !!await page.$('.scansheet video'));
  const FIX = process.env.SHELF_FIXTURES || '/tmp/claude-0/s/781349683690/scratchpad/fixtures', real = path.join(FIX, 'scan-miss.json');   // a printing that really is missing, with what Open Library really said; private
  if(!fs.existsSync(real)) console.log('SKIPPED: no recorded barcode miss in ' + FIX);
  else { const r = JSON.parse(fs.readFileSync(real)); Object.assign(net, { docs: r.docs, asked: r.asked }); await point(null); await sleep(1900); await point(r.isbn); await page.waitForSelector('#scanq'); await page.fill('#scanq', r.type); await page.waitForFunction(t => document.querySelector('#scanres .rowb .t')?.textContent.toLowerCase() === t.toLowerCase(), r.title); await page.click('#scanres .rowb'); await hit();
    check('the real miss: found by its title', (await page.textContent('#scanhit')).includes(r.author)); await page.click('[data-k="read"]'); await page.click('[data-t="loved"]'); await clear(); check('the real miss: on the shelf', await page.evaluate(t => S.tiers.loved.some(i => BY[i].title.toLowerCase() === t.toLowerCase()), r.title)); Object.assign(net, { docs: DOCS, asked: null }); }
  net.down = true; await point('9780140449136'); await page.waitForFunction(() => /isn't answering/.test(document.querySelector('#scansay').textContent), null, { timeout: 20000 }); await keep(); net.down = false; check('offline is said plainly', true);
  await page.click('.scansheet .sheetx'); await sleep(300);
  check('closing lets go of the camera', await page.evaluate(() => STREAMS.every(s => s.getTracks().every(t => t.readyState === 'ended'))));
  await reset(); await page.click('#scanb'); await page.waitForSelector('.scansheet video'); await sleep(600);
  await page.evaluate(() => { render(); }); await sleep(500);
  check('so does the page changing underneath', await page.evaluate(() => STREAMS.every(s => s.getTracks().every(t => t.readyState === 'ended'))));
  await reset(); await page.click('#scanb'); await page.waitForFunction(() => /Nothing yet/.test(document.querySelector('#scansay')?.textContent || ''), null, { timeout: 14000 }); await keep(); check('eight seconds of nothing earns a hint', true);
  for(const [err, re] of [['NotAllowedError', /switched off for Handed/], ['NotFoundError', /couldn't open a camera/]]){
    await reset(); await page.evaluate(e => { CAM_ERR = e; }, err); await page.click('#scanb'); await page.waitForSelector('.scansheet.nocam'); await keep();
    check(`${err}: plain words and the photo instead`, re.test(await say()) && !await page.isVisible('.finder') && !!await page.$('#scanhit input[type="file"][accept="image/*"]') && /One shelf at a time/.test(await page.textContent('#scanhit')), await say()); }

  /* ---------- the plumbing ---------- */
  const sw = fs.readFileSync(path.join(REPO, 'sw.js'), 'utf8');
  check('the barcode reader rides the vendor cache, not the install', !/zxing/.test(sw.match(/const ASSETS = .*/)[0]) && /includes\("\/vendor\/"\)/.test(sw) && fs.existsSync(path.join(REPO, 'vendor/zxing/zxing_reader.wasm')) && fs.existsSync(path.join(REPO, 'vendor/zxing/LICENSE')));
  const bad = [...copy].flatMap(t => t.split('\n')).filter(l => BAD.test(l));
  check('copy: no em-dashes, no time of day, nothing unfilled', copy.size > 8 && !bad.length, bad.join(' | '));
  check('no console errors', !errors.length, errors.join(' | '));
  console.log(checks.join('\n')); const f = checks.filter(c => c.startsWith('FAIL')).length;
  console.log(f ? `SCAN-SMOKE FAIL (${f})` : `SCAN-SMOKE PASS (${checks.length})`);
  await browser.close(); srv.close(); process.exit(f ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
