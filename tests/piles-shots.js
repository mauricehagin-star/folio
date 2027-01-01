// review screenshots for piles: the Saved tab, moving a book, naming a pile, the line on the top book
const { chromium } = require('playwright'), { serve, mockOL } = require('./shelf-lib.js');
const OUT = process.env.SHOTS || '/tmp/claude-0/s/781349683690/scratchpad/shots', sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const srv = await serve(4583), browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 390, height: 660 }, deviceScaleFactor: 2 });
  await mockOL(page, { docs: [] });
  await page.goto('http://localhost:4583/'); await page.waitForFunction(() => { try { return SHELVED_ALL; } catch(e){ return false; } });
  const put = s => page.evaluate(s => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove()); S = Object.assign(freshState(), { view: 'main', tab: 'saved', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), salt: 'abc' }, s); rebuildProfile(); render(); }, s);
  const shot = async (n, themes = ['dark']) => { for(const t of themes){ await page.evaluate(t => setTheme(t), t); await sleep(400); await page.screenshot({ path: `${OUT}/z2-${n}-${page.viewportSize().width}-${t}.png` }); } await page.evaluate(() => setTheme('dark')); };
  const base = { tiers: { loved: ['the-remains-of-the-day', 'never-let-me-go', 'the-martian'], fine: ['dune'], nope: [] },
    saved: ['circe', 'piranesi', 'stoner', 'the-night-circus', 'the-road', 'the-shining'], owned: { stoner: 1 }, piles: [{ id: 'b', name: 'Beach' }, { id: 'w', name: 'For work' }], pileOf: { circe: 'b', 'the-shining': 'b' } };
  for(const [w, h] of [[390, 660], [375, 667], [320, 568]]){
    await page.setViewportSize({ width: w, height: h });
    await put({ ...base, pins: { 'the-night-circus': 1 } }); await shot('piles-pinned', ['dark', 'light']);
    await page.locator('.nsrows .rowb .t').first().click(); await page.click('#pileb'); await shot('move', w === 390 ? ['dark', 'light'] : ['dark']);
    await put(base); await page.click('#newpile'); await shot('new-pile', w === 390 ? ['dark', 'light'] : ['dark']);
    await put({ ...base, tiers: { ...base.tiers, fine: [] }, pileOf: {}, owned: {} }); await page.evaluate(() => { const [, id] = S.saved; S.owned[id] = 1; render(); }); await shot('why-owned', w === 390 ? ['dark', 'light'] : ['dark']);
    await put({ ...base, owned: {} }); await shot('why-taste');
    await put({ ...base, pileAt: 'w' }); await shot('empty-pile');
    await put({ ...base, pileAt: 'b' }); await shot('own-pile'); await page.click('#editpile'); await shot('edit-pile'); await page.click('[data-delpile]'); await shot('delete-pile');
  }
  await browser.close(); srv.close(); console.log('done');
})().catch(e => { console.error(e); process.exit(1); });
