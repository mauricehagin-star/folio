// review screenshots for the shelf photo: matching with the button up, the ending, closed halfway, the phone's report
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const { serve, mockOL, recording } = require('./shelf-lib.js');
const ROOT = '/tmp/claude-0/s/781349683690/scratchpad', OUT = process.env.SHOTS || ROOT + '/shots', FIX = process.env.SHELF_FIXTURES || ROOT + '/fixtures', sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const f = fs.existsSync(FIX) && fs.readdirSync(FIX).find(x => /^shelf2.*\.jpe?g$/i.test(x)); if(!f) return console.log('SKIPPED: no shelf photo');
  const srv = await serve(4583), browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await mockOL(page, recording(path.join(FIX, f.replace(/\.jpe?g$/i, '.ol.json'))));
  await page.addInitScript(() => { const F = window.fetch; let n = 0; window.fetch = (u, o) => /openlibrary\.org\/search/.test(String(u)) ? new Promise(r => setTimeout(r, window.SLOW ? 2600 + n++ % 3 * 900 : 0)).then(() => F(u, o)) : F(u, o); });
  await page.goto('http://localhost:4583/'); await page.waitForFunction(() => { try { return SHELVED_ALL; } catch(e){ return false; } });
  const shot = async (n, th = 'dark') => { await page.evaluate(t => setTheme(t), th); await sleep(350); await page.screenshot({ path: `${OUT}/q3-${n}-${th}.png` }); };
  const start = async slow => { await page.evaluate(s => { window.SLOW = s; document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove()); S = Object.assign(freshState(), { view: 'build', addFrom: 'you', askSeen: ASKS.map(a => a.id), lastVisit: todayKey() }); rebuildProfile(); render(); if(s && !window.held){ const o = scout; scout = () => {}; window.held = o; } }, slow); await page.click('#shelfb'); await page.setInputFiles('#shelffile', path.join(FIX, f)); };
  const rows = n => page.waitForFunction(n => document.querySelectorAll('.trow').length >= n, n, { timeout: 120000 }), done = () => page.waitForFunction(() => /We found/.test(document.querySelector('.triage h2')?.textContent || ''), null, { timeout: 120000 });
  await start(true); await page.waitForSelector('.triage', { timeout: 120000 }); await shot('looking-none'); await rows(3); await shot('midmatch');
  await page.click('#applyb'); await sleep(300); await shot('midmatch-added'); await rows(5); await sleep(2600); await shot('midmatch-more');
  await start(true); await rows(2); await page.click('.sheetx'); await sleep(200); await shot('nothing-added');
  await start(false); await done(); await shot('ending'); await shot('ending', 'light');
  for(const th of ['dark', 'light']){ await page.evaluate(() => { const i = document.querySelector('.triage .inner'); i.scrollTop = i.scrollHeight; }); await shot('ending-foot', th); }
  await page.evaluate(() => { document.querySelectorAll('.sheet,.sheetveil').forEach(e => e.remove()); SET_PAGES.about(); const i = document.querySelector('.pagesheet .inner'); i.scrollTop = i.scrollHeight; }); await shot('about');
  await browser.close(); srv.close(); console.log('done');
})().catch(e => { console.error(e); process.exit(1); });
