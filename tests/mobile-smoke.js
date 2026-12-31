/* Small-viewport rendering suite: the two failure modes from Maurice's iPhone
   screenshots (ask-card overflow behind the tab bar; behind-card bleed above the
   stack) must not reproduce at 390×660 or 375×550, light or dark. */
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

(async () => {
  await new Promise(r => srv.listen(4313, r));
  const browser = await chromium.launch();
  const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, {recursive:true});
  const checks = [];
  const check = (name, ok) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  const errors = [];

  async function runViewport(W, H, scheme, label){
    const ctx = await browser.newContext({ viewport:{width:W, height:H}, deviceScaleFactor:1, colorScheme: scheme });
    const page = await ctx.newPage();
    page.on('console', m => { if(m.type()==='error' && !/Failed to load resource/.test(m.text())) errors.push(label+': '+m.text()); });
    page.on('pageerror', e => errors.push(label+' PAGEERROR: '+e.message));
    await page.route('**/catalog2.json', r2 => r2.fulfill({status:404, body:''}));   // these checks pin the 233-book shelf
    await page.route('**/openlibrary.org/**', r => r.fulfill({contentType:'application/json',
      headers:{'access-control-allow-origin':'*'}, body:'{"docs":[],"works":[]}'}));
    await page.route('**/www.googleapis.com/**', r => r.fulfill({contentType:'application/json',
      headers:{'access-control-allow-origin':'*'}, body:'{"items":[]}'}));
    await page.route('**/images.gr-assets.com/**', r => r.abort());
    await page.route('**/covers.openlibrary.org/**', r => r.abort());
    await page.goto('http://localhost:4313/');
    await page.waitForTimeout(800);

    // intro fits
    const go = await page.locator('#go').boundingBox();
    check(`${label} intro CTA on screen`, !!go && go.y + go.height <= H + 0.5);
    await page.click('#skip'); await page.waitForTimeout(600);

    // main chrome fits exactly
    const noHScroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    check(`${label} no horizontal overflow`, noHScroll);
    const tb = await page.locator('.tabbar').boundingBox();
    check(`${label} tab bar fully on screen`, !!tb && tb.y + tb.height <= H + 0.5 && tb.y + tb.height >= H - 40);
    const clip = await page.evaluate(() => getComputedStyle(document.querySelector('.deckwrap')).overflow);
    check(`${label} deck stack clipped (no bleed above)`, clip === 'hidden');
    const card = await page.locator('.deck .card').last().boundingBox();
    const wrap = await page.locator('.deckwrap').boundingBox();
    check(`${label} top card inside the stage`, !!card && !!wrap &&
      card.y >= wrap.y - 1 && card.y + card.height <= tb.y + 1);
    check(`${label} card front shows rating`, !!(await page.$('.deck .card:not(.ask) .rate')));
    await page.screenshot({path: path.join(SHOTS, `m-${label}-deck.png`)});

    // swipe to the ask card and prove it fits whole
    let sawAsk = false;
    for(let i = 0; i < 9; i++){
      if(await page.$('.deck .card.ask:last-child')){ sawAsk = true; break; }
      const k = await page.$('#keepb');                    // today's hand closed: browse on
      if(k){ await k.click(); await page.waitForTimeout(400); continue; }
      await page.locator('.deck .card').last().focus();
      await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(450);
    }
    if(sawAsk){
      const face = await page.locator('.card.ask .askface').boundingBox();
      const lastOpt = await page.locator('.card.ask .opts .chip').last().boundingBox();
      check(`${label} ask card fits above the tab bar`, !!face && face.y >= 0 && face.y + face.height <= tb.y + 1);
      const noteVisible = await page.locator('.card.ask .asknote').isVisible();
      if(H >= 600){
        const note = await page.locator('.card.ask .asknote').boundingBox();
        check(`${label} ask footnote fully visible`, noteVisible && !!note && note.y + note.height <= tb.y + 1);
      } else {
        // sub-600 screens drop the flavor footnote rather than clip it
        check(`${label} footnote hidden cleanly, never clipped`, !noteVisible);
      }
      check(`${label} every answer chip visible`, !!lastOpt && lastOpt.y + lastOpt.height <= tb.y + 1);
      check(`${label} no internal scroll needed on the ask card`, await page.evaluate(() => {
        const f = document.querySelector('.card.ask .askface');
        return f.scrollHeight <= f.clientHeight + 1;
      }));
      await page.screenshot({path: path.join(SHOTS, `m-${label}-ask.png`)});
    } else check(`${label} ask card reachable`, false);

    // saved tab empty state links to add flow, and Done comes back
    await page.click('[data-tab="saved"]'); await page.waitForTimeout(400);
    check(`${label} saved empty state offers Add`, !!(await page.$('#addsv')));
    await page.click('#addsv'); await page.waitForTimeout(500);
    check(`${label} add view reached from Saved`, !!(await page.$('.view.build')));
    const foot = await page.locator('.view.build .foot').boundingBox();
    check(`${label} build footer on screen`, !!foot && foot.y + foot.height <= H + 0.5);
    await page.click('#done'); await page.waitForTimeout(500);
    check(`${label} Done returns to Saved tab`,
      (await page.getAttribute('[data-tab="saved"]', 'aria-selected')) === 'true');
    await ctx.close();
  }

  await runViewport(390, 660, 'light', '390x660-light');
  await runViewport(390, 660, 'dark',  '390x660-dark');
  await runViewport(375, 550, 'light', '375x550-light');

  console.log(checks.join('\n'));
  console.log('ERRORS:', JSON.stringify(errors, null, 1));
  const fails = checks.filter(c => c.startsWith('FAIL')).length;
  await browser.close(); srv.close();
  if(fails || errors.length) process.exit(1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
