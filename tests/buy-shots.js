/* buy-shots: Paper · Audio on the sheet, the Saved row, and the undo float beside Pass */
const { chromium, srv, wire, path } = require('./deck-lib.js');
(async () => {
  await new Promise(r => srv.listen(4344, r));
  const browser = await chromium.launch(), SH = path.join(__dirname, 'shots');
  for(const [w,h,theme] of [[390,660,'dark'],[375,550,'dark'],[320,568,'dark'],[390,660,'light']]){
    const page = await browser.newPage({viewport:{width:w,height:h}, deviceScaleFactor:2});
    page.on('pageerror', e => console.log('ERR', e.message));
    await wire(page); await page.goto('http://localhost:4344/'); await page.waitForSelector('#skip'); await page.click('#skip');
    await page.waitForFunction(() => CATALOG.length > 9000);
    if(theme === 'light') await page.evaluate(() => document.documentElement.setAttribute('data-theme','light'));
    const snap = n => page.screenshot({path: path.join(SH, `o-${n}-${theme}-${w}x${h}.png`)});
    await page.evaluate(() => { S = Object.assign(freshState(), {view:'main', tab:'discover', askSeen: ASKS.map(a => a.id)});
      S.saved = ['never-let-me-go','the-night-circus','the-remains-of-the-day']; S.saved.forEach(i => S.savedMeta[i] = {d: Date.now(), m:'For you'});
      rebuildProfile(); buildDeck(); render(); });
    await page.waitForTimeout(500); await page.evaluate(() => [...document.querySelectorAll('.deck .card')].pop()._fly(-1));
    await page.waitForTimeout(3200); await snap('undo');
    await page.click('[data-tab="saved"]'); await page.waitForTimeout(500); await snap('saved');
    await page.locator('.nsrows .rowb .t').first().click(); await page.click('#copyb'); await page.waitForTimeout(700); await snap('sheet');
    await page.close();
  }
  await browser.close(); srv.close(); process.exit(0);
})();
