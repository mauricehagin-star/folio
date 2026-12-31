const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..', '..', '..', '..', 'home'); // unused; real ROOT below
const APPDIR = '/home/user/folio';
const MIME = {html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',
  svg:'image/svg+xml',webmanifest:'application/manifest+json',wasm:'application/wasm',gz:'application/gzip',png:'image/png'};
const srv = http.createServer((req,res) => {
  let p = path.join(APPDIR, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/,'') || 'index.html');
  if(p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e,d) => { if(e){res.writeHead(404);res.end();return}
    res.writeHead(200, {'content-type': MIME[p.split('.').pop()]||'application/octet-stream'}); res.end(d); });
});

const TITLES = ['The Silent Patient', 'Project Hail Mary', 'Lessons in Chemistry', 'Tomorrow and Tomorrow'];

(async () => {
  await new Promise(r => srv.listen(4410, r));
  const browser = await chromium.launch();

  // 1) generate a "screenshot of a list" PNG
  const gen = await browser.newPage({viewport:{width:600,height:700}, deviceScaleFactor:2});
  await gen.setContent(`<body style="margin:0;background:#fff;font-family:Arial,Helvetica,sans-serif;padding:40px">
    <h2 style="font-size:22px;color:#444">My reading list</h2>
    ${TITLES.map(t => `<p style="font-size:30px;color:#111;margin:26px 0;font-weight:600">${t}</p>`).join('')}
  </body>`);
  const imgPath = path.join(__dirname, 'shots', 'ocr-input.png');
  fs.mkdirSync(path.join(__dirname, 'shots'), {recursive:true});
  await gen.screenshot({path: imgPath});
  await gen.close();

  // 2) drive the app
  const page = await browser.newPage({viewport:{width:390,height:800}, deviceScaleFactor:1});
  const errors = [];
  page.on('console', m => { if(m.type()==='error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR: '+e.message));
  let olQueries = [];
  await page.route('**/catalog2.json', r2 => r2.fulfill({status:404, body:''}));   // these checks pin the 233-book shelf
  await page.route('**/openlibrary.org/search.json*', route => {
    const q = new URL(route.request().url()).searchParams.get('q');
    olQueries.push(q);
    const hit = TITLES.find(t => q.toLowerCase().startsWith(t.toLowerCase().slice(0, 10)));
    const docs = hit ? [{key:'/works/OCR'+TITLES.indexOf(hit), title: hit, author_name:['Mock Author'],
      first_publish_year:2020, cover_i:null, isbn:['97805930000'+TITLES.indexOf(hit)+'4'],
      ratings_average:4.2, ratings_count:120000, subject:['Fiction']}] : [];
    route.fulfill({contentType:'application/json', headers:{'access-control-allow-origin':'*'},
      body: JSON.stringify({docs})});
  });
  await page.route(/gr-assets|covers\.openlibrary/, r => r.abort());

  await page.goto('http://localhost:4410/');
  await page.waitForTimeout(800);
  await page.click('#go');                       // build view
  await page.waitForTimeout(400);
  const t0 = Date.now();
  await page.setInputFiles('#dropfile', imgPath);
  await page.screenshot({path: path.join(__dirname, 'shots', 'ocr1-progress.png')});
  // OCR + matching; wait for the confirm sheet
  await page.waitForSelector('#found .rowb', {timeout: 120000}); await page.waitForSelector('#applyb', {state: 'visible', timeout: 60000});
  await page.waitForTimeout(2500);               // let all matches land
  const ocrMs = Date.now() - t0;
  await page.screenshot({path: path.join(__dirname, 'shots', 'ocr2-confirm.png')});
  const found = await page.$$eval('#found .rowb .t', els => els.map(e => e.textContent));
  await page.click('#readall'); await page.click('#applyb');
  await page.waitForTimeout(600);
  await page.screenshot({path: path.join(__dirname, 'shots', 'ocr3-applied.png')});
  const ranked = await page.evaluate(() => rankAll().length);

  const matched = TITLES.filter(t => found.some(f => f.includes(t)));
  console.log('OCR took ms:', ocrMs);
  console.log('OL queries:', JSON.stringify(olQueries));
  console.log('CONFIRM LIST:', JSON.stringify(found));
  console.log('MATCHED', matched.length, 'of', TITLES.length);
  console.log('RANKED after apply:', ranked);
  console.log('ERRORS:', JSON.stringify(errors));
  const pass = matched.length >= 3 && ranked >= 3 && errors.length === 0;
  console.log(pass ? 'OCR-SMOKE PASS' : 'OCR-SMOKE FAIL');
  await browser.close(); srv.close();
  process.exit(pass ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
