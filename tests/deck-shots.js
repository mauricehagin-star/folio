/* deck-shots: the deck-quality round, with live Open Library copy and covers */
const { chromium, srv, wire, path, fs } = require('./deck-lib.js');
(async () => {
  await new Promise(r => srv.listen(4342, r));
  const browser = await chromium.launch(), SH = path.join(__dirname, 'shots'), errors = [], over = [];
  for(const [w, h] of [[390,660],[375,660],[375,550]]) for(const theme of ['dark','light']){
    if(theme === 'light' && w === 375) continue;
    const page = await browser.newPage({viewport:{width:w,height:h}, deviceScaleFactor:2});
    page.on('pageerror', e => errors.push(e.message));
    await wire(page, { live:true });
    await page.goto('http://localhost:4342/'); await page.waitForSelector('#skip'); await page.click('#skip');
    await page.waitForFunction(() => CATALOG.length > 9000);
    if(theme === 'light') await page.evaluate(() => document.documentElement.setAttribute('data-theme','light'));
    await page.evaluate(() => {
      const T = t => CATALOG.find(b => b.title.startsWith(t)).id;
      S = Object.assign(freshState(), { view:'main', salt:'maurice1', askSeen: ASKS.map(a => a.id), lifeAns:[ASKS[0].a[0]] });
      S.tiers.loved = ['Into Thin Air','Sapiens','The Martian','Educated','Unbroken'].map(T);
      resetWhyState(); buildDeck(); render();
    });
    const shots = [];
    for(let i = 0; i < 5; i++){
      await page.waitForTimeout(2600);
      const f = path.join(SH, `n-hand${i+1}-${theme}-${w}x${h}.png`); await page.screenshot({path:f}); shots.push(f);
      over.push(await page.evaluate(k => { const c = [...document.querySelectorAll('.deck .card')].pop(), f = c.querySelector('.cfront'), a = f.querySelector('.acts').getBoundingClientRect(), r = c.getBoundingClientRect();
        const texts = [...f.querySelectorAll('.sell,.jsub,.tease')].filter(e => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height);
        return `${k} ${c.querySelector('.t').textContent.slice(0,28)} | overActs=${texts.some(e => e.getBoundingClientRect().bottom > a.top + 1)} actsOut=${a.bottom > r.bottom + 1} scrollOver=${f.scrollHeight > f.clientHeight + 1} label=${!!f.querySelector('.jlabel')} clampCut=${[...f.querySelectorAll('.jclamp,.jtxt')].some(e => e.scrollHeight > e.clientHeight + 2)}`; }, `${w}x${h}-${theme}-${i+1}`));
      await page.evaluate(() => [...document.querySelectorAll('.deck .card')].pop()._fly(-1));
    }
    const m = await browser.newPage({viewport:{width:w*5+60,height:h+20}});
    await m.setContent(`<body style="margin:10px;background:#444;display:flex;gap:10px">${shots.map(f => `<img width=${w} src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}">`).join('')}`);
    await m.waitForTimeout(200); await m.screenshot({path: path.join(SH, `n-hand-${theme}-${w}x${h}.png`)}); await m.close(); await page.close();
  }
  console.log(over.join('\n')); console.log('ERRORS', JSON.stringify(errors));
  await browser.close(); srv.close(); process.exit(0);
})();
