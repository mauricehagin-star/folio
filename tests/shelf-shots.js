// review screenshots for the ways in: sorting sheet, scanner, Saved tag, no-luck page, buy blocks
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const { serve, mockOL, recording } = require('./shelf-lib.js');
const ROOT = '/tmp/claude-0/s/781349683690/scratchpad', OUT = process.env.SHOTS || ROOT + '/shots', FIX = process.env.SHELF_FIXTURES || ROOT + '/fixtures', sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const srv = await serve(4573), browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 390, height: 660 }, deviceScaleFactor: 2 });
  const f = fs.existsSync(FIX) && fs.readdirSync(FIX).find(x => /^shelf-.*\.jpe?g$/i.test(x));
  await mockOL(page, f ? recording(path.join(FIX, f.replace(/\.jpe?g$/i, '.ol.json'))) : { docs: [] });
  await page.addInitScript(() => { const c = Object.assign(document.createElement('canvas'), { width: 900, height: 700 }), g = c.getContext('2d');
    setInterval(() => { g.fillStyle = '#6d5a42'; g.fillRect(0, 0, 900, 700); g.fillStyle = '#23405a'; g.fillRect(120, 40, 660, 640); g.fillStyle = '#fff'; g.fillRect(290, 280, 320, 170); g.fillStyle = '#111'; for(let i = 0; i < 95; i++) if((i * 7919) % 5 < 2) g.fillRect(307 + i * 3, 300, 3, 120); }, 80);
    navigator.mediaDevices.getUserMedia = async () => c.captureStream(12); });
  await page.goto('http://localhost:4573/'); await page.waitForFunction(() => { try { return SHELVED_ALL; } catch(e){ return false; } });
  const shot = async (n, w = '') => { for(const t of ['dark', 'light']){ await page.evaluate(t => setTheme(t), t); await sleep(250); await page.screenshot({ path: `${OUT}/y2-${n}${w}-${t}.png` }); } };
  const put = s => page.evaluate(s => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove()); S = Object.assign(freshState(), { view: 'main', askSeen: ASKS.map(a => a.id), lastVisit: todayKey() }, s); rebuildProfile(); render(); }, s);
  await put({ view: 'build', addFrom: 'you' }); await shot('add');
  if(f){ await page.click('#shelfb'); await page.setInputFiles('#shelffile', path.join(FIX, f)); await page.waitForFunction(() => /We found/.test(document.querySelector('.triage h2')?.textContent || ''), null, { timeout: 90000 });
    await page.evaluate(() => { document.querySelectorAll('.trow')[1].querySelector('[data-d="read"]').click(); }); await shot('triage');
    await page.evaluate(() => { const r = document.querySelectorAll('.trow'); r[3].querySelector('[data-d="skip"]').click(); r[4].querySelector('.owntog').click(); r[3].scrollIntoView(); }); await shot('triage-mixed'); }
  await put({ view: 'build', addFrom: 'you' });
  await page.evaluate(() => { matchPhoto([{ deg: 270, words: [['WALTER', 0], ['ISAACSON', 60]].map(([raw, x]) => ({ raw, n: plain(raw), c: 95, line: 1, x0: x, x1: x + 50, y: 40, h: 20 })).concat([{ raw: 'cuDETO', n: 'cudeto', c: 50, line: 2, x0: 0, x1: 40, y: 90, h: 20 }]) }], () => {}, [NO_SPINES, 'Straight-on, good light, and close helps.']); });
  await page.waitForFunction(() => /couldn't place/.test(document.querySelector('.triage h2')?.textContent || '')); await shot('noluck');
  await put({ view: 'build', addFrom: 'you' });
  { const g = await browser.newPage({ viewport: { width: 600, height: 400 } }); await g.setContent('<body style="background:linear-gradient(#998,#554)"></body>'); await page.click('#shelfb'); await page.setInputFiles('#shelffile', { name: 'x.png', mimeType: 'image/png', buffer: await g.screenshot() }); await g.close(); }
  await page.waitForSelector('.photosheet .btn', { timeout: 60000 }); await shot('nospines');
  await put({ view: 'build', addFrom: 'you' }); await page.click('#scanb'); await sleep(900); await shot('scanner');
  await page.evaluate(() => { const real = decodeFrame; window.__i = CATALOG.find(b => b.title === 'Circe').isbn13; nativeP = Promise.resolve({ detect: async () => [{ rawValue: window.__i }] }); }); await page.waitForSelector('#scanhit .trow'); await page.evaluate(() => { nativeP = Promise.resolve({ detect: async () => [] }); }); await shot('scanner-hit');
  await page.click('[data-k="read"]'); await shot('scanner-read');
  const four = { saved: ['circe', 'piranesi', 'stoner', 'the-night-circus'], owned: { circe: 1, stoner: 1 }, tiers: { loved: ['the-remains-of-the-day', 'the-martian'], fine: [], nope: [] } };
  await put({ ...four, tab: 'saved' }); await shot('saved-owned');
  await page.evaluate(() => openSheet(BY['the-martian'])); await page.evaluate(() => { const i = document.querySelector('.sheet .inner'); i.scrollTop = i.scrollHeight; }); await shot('shelved-sheet');
  await page.click('#againb'); await page.evaluate(() => { const i = document.querySelector('.sheet .inner'); i.scrollTop = i.scrollHeight; }); await shot('shelved-sheet-open');
  for(const w of [390, 320]){ await page.setViewportSize({ width: w, height: w === 320 ? 568 : 660 }); for(const [n, id] of [['owned-sheet', 'circe'], ['saved-sheet', 'piranesi']]){ await page.evaluate(id => { document.querySelectorAll('.sheet,.sheetveil').forEach(e => e.remove()); openSheet(BY[id], { scrollBuy: true }); }, id); await shot(n, w === 320 ? '-320' : ''); } }
  await page.setViewportSize({ width: 320, height: 568 }); await put({ ...four, saved: [] }); await page.evaluate(() => { const t = triageSheet({ kicker: 'From your photo', title: 'We found 2 books.', own: true, from: 'x' }); t.add({ id: 'circe' }); t.add({ id: 'the-night-circus' }); t.ready(); }); await shot('triage', '-320');
  await browser.close(); srv.close(); console.log('done');
})().catch(e => { console.error(e); process.exit(1); });
