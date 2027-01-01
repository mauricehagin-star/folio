// review screenshots for Reading now and the piles Handed sorts
const { chromium } = require('playwright'), { serve, mockOL } = require('./shelf-lib.js');
const OUT = process.env.SHOTS || '/tmp/claude-0/s/781349683690/scratchpad/shots', sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const srv = await serve(4584), browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 390, height: 660 }, deviceScaleFactor: 2 });
  await mockOL(page, { docs: [] });
  await page.goto('http://localhost:4584/'); await page.waitForFunction(() => { try { return SHELVED_ALL; } catch(e){ return false; } });
  const put = s => page.evaluate(s => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove()); S = Object.assign(freshState(), { view: 'main', tab: 'saved', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), salt: 'abc', noteTaught: true }, s);
    for(const id in S.reading) S.reading[id].d = S.reading[id].d && new Date(new Date().getFullYear(), 0, S.reading[id].d).getTime(); rebuildProfile(); S.mode = 'foryou'; buildDeck(); render(); }, s);
  const shot = async (n, themes = ['dark']) => { for(const t of themes){ await page.evaluate(t => setTheme(t), t); await sleep(450); await page.screenshot({ path: `${OUT}/l2-${n}-${page.viewportSize().width}-${t}.png` }); } await page.evaluate(() => setTheme('dark')); };
  const base = { tiers: { loved: ['the-remains-of-the-day', 'the-martian', 'educated'], fine: ['dune'], nope: [] }, reading: { 'never-let-me-go': { d: 1 }, 'the-wager': { d: 0 } },
    saved: ['stoner', 'small-things-like-these', 'hamnet', 'the-dutch-house', 'wolf-hall', 'circe', 'piranesi', 'project-hail-mary', 'babel', 'hyperion', 'atomic-habits', 'sapiens-a-brief-history-of-humankind', 'range', 'entangled-life', 'thinking-fast-and-slow', 'crying-in-h-mart', 'just-kids', 'becoming', 'the-thursday-murder-club', 'the-shining'],
    owned: { 'the-dutch-house': 1 } };
  const both = ['dark', 'light'];
  for(const [w, h] of [[390, 660], [375, 667], [320, 568]]){
    await page.setViewportSize({ width: w, height: h }); const th = w === 375 ? ['dark'] : both;
    await put(base); await shot('saved', th);
    const first = await page.evaluate(() => SORT.piles[0].id); await page.click(`[data-pile="${first}"]`); await shot('autopile', th);
    await page.evaluate(() => { document.querySelector('.savedscroll').scrollTop = 9999; }); await shot('scrolled');
    await put({ ...base, reading: {}, pileAt: first }); await shot('autopile-alone', th);
    await page.click('#editpile'); await shot('claim', th); await page.click('.sheetx');
    await page.locator('.nsrows .rowb .t').first().click(); await page.click('#pileb'); await shot('move', th); await page.click('.sheetx');
    await put(base); await page.click('[data-now="never-let-me-go"] [data-n="open"]'); await shot('sheet', th);
    await put(base); await page.click('[data-now="never-let-me-go"] [data-n="note"]'); await shot('notesheet', th); await page.fill('[data-notetext]', 'The sentences are so quiet and I keep dreading what they leave out.'); await page.click('[data-keepnote]'); await page.evaluate(() => document.querySelector('.toast')?.remove()); await shot('noted', th);
    await put({ ...base, reading: {} }); await page.evaluate(() => openSheet(BY['circe'])); await shot('sheet-saved', th);
    await put({ ...base, tab: 'discover', arrived: await page.evaluate(() => todayKey()) }); await shot('arrival', th);
    await put({ ...base, saved: [] }); await shot('only-reading', th);
  }
  await browser.close(); srv.close(); console.log('done');
})().catch(e => { console.error(e); process.exit(1); });
