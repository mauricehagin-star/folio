/* buy-smoke: which ISBNs may become a /dp/ link, Paper · Audio everywhere, undo vs Pass,
   tie-in editions. hrefs only: Amazon is never fetched. */
const { chromium, srv, wire } = require('./deck-lib.js');
const cors = {'access-control-allow-origin':'*'};
(async () => {
  await new Promise(r => srv.listen(4343, r));
  const browser = await chromium.launch();
  const checks = [], errors = [], logs = [], amazonHits = [];
  const check = (name, ok, extra) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${name}${extra !== undefined ? '  [' + String(extra).slice(0, 300) + ']' : ''}`);
  const ctx = await browser.newContext({viewport:{width:390,height:660}});
  const page = await ctx.newPage();
  page.on('console', m => { logs.push(m.text()); if(m.type()==='error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR: '+e.message));
  page.on('request', r => { if(/amazon\./.test(r.url())) amazonHits.push(r.url()); });
  await wire(page);
  const ED = {};   // isbn13 -> Open Library edition record
  await page.route('**/openlibrary.org/isbn/**', r => { const i = r.request().url().match(/isbn\/(\d+)/)[1];
    r.fulfill({contentType:'application/json', headers:cors, body: JSON.stringify(ED[i] || {})}); });
  const boot = async () => { await page.goto('http://localhost:4343/');
    await page.waitForFunction(() => { try { return CATALOG.length > 9000; } catch(e){ return false; } }, null, {timeout: 20000}); };
  await boot(); await page.waitForSelector('#skip'); await page.click('#skip'); await page.waitForTimeout(300);

  /* ---------- 1. trust ---------- */
  const cur = await page.evaluate(() => {
    const bare = buyLinks(BY['never-let-me-go']).paper;
    AFF.amazon = 'handed0a-20';
    const prem = CATALOG.filter(b => CURATED.has(b.id)), rest = CATALOG.filter(b => !CURATED.has(b.id));
    const u = b => buyLinks(b).paper;
    return { bare, nlmg: u(BY['never-let-me-go']), shop: buyLinks(BY['never-let-me-go']).bookshop, n: prem.length,
      dp: prem.filter(b => /\/dp\//.test(u(b))).length,
      off: prem.filter(b => /\/dp\//.test(u(b)) && u(b) !== `https://www.amazon.com/dp/${b.isbn10}?tag=handed0a-20`).map(b => b.id),
      flagged: [...ISBN_FLAGGED].map(id => [!!BY[id], u(BY[id])]),
      restDp: rest.filter(b => /\/dp\//.test(u(b))).length,
      restSearch: rest.every(b => /^https:\/\/www\.amazon\.com\/s\?k=[^&]+&i=stripbooks&tag=handed0a-20$/.test(u(b))),
      audio: CATALOG.every(b => /^https:\/\/www\.amazon\.com\/s\?k=[^&]+&i=audible&tag=handed0a-20$/.test(buyLinks(b).audio)) };
  });
  check('without a tag set, the link stays clean', cur.bare === 'https://www.amazon.com/dp/1400078776', cur.bare);
  check('curated book: direct product page, tagged', cur.nlmg === 'https://www.amazon.com/dp/1400078776?tag=handed0a-20', cur.nlmg);
  check('…and the other shops get the right number, not the rounded isbn13', cur.shop.endsWith('9781400078776'), cur.shop);
  check('every curated /dp/ is that book\'s own isbn10', !cur.off.length && cur.dp > 100, `${cur.dp}/${cur.n} dp`);
  check('flagged curated numbers fall back to search', cur.flagged.every(([known, u]) => known && /i=stripbooks/.test(u)), JSON.stringify(cur.flagged));
  check('unchecked catalog books: stripbooks search, tagged, every one', cur.restDp === 0 && cur.restSearch, cur.restDp);
  check('audio is always the audible search, tagged, every book', cur.audio);

  const picks = await page.evaluate(() => { const c = CATALOG.filter(b => !CURATED.has(b.id) && b.isbn13 && b.isbn10 && !b.title.includes(':'));
    const dis = b => b.isbn13.slice(3, 12) !== b.isbn10.slice(0, 9);
    const split = c.filter(b => !dis(b))[2], off = c.pop(); split.isbn13 = off.isbn13; off.isbn13 = null;   // the shipped columns agree now: a row with someone else's number has to be made
    const P = b => ({id:b.id, title:b.title, i13:b.isbn13, i10:b.isbn10});
    return { good: P(c.find(b => !dis(b))), wrong: P(c.filter(b => !dis(b))[1]), split: P(split) }; });
  const LONG = 'A long enough description of the book to count as real jacket copy for the sheet.';
  ED[picks.good.i13]  = { title: picks.good.title, description: LONG };
  ED[picks.wrong.i13] = { title: 'Some Other Book Entirely', description: LONG };
  ED[picks.split.i13] = { title: 'Its Neighbor In The Catalog', description: LONG };
  const open = async id => { const first = await page.evaluate(id => { openSheet(BY[id]); return document.querySelector('.sheet [data-fmt="paper"]').getAttribute('href'); }, id);   // same tick: the check answers fast
    await page.waitForTimeout(500); const a = await page.$$eval('.sheet .fmts a', as => as.map(a => ({t:a.textContent, h:a.getAttribute('href')})));
    await page.click('.sheet .grab'); return { first, a }; };
  const good = await open(picks.good.id), wrong = await open(picks.wrong.id), split = await open(picks.split.id);
  check('before the title check: search', /i=stripbooks/.test(good.first), good.first);
  check('title agreed: the open sheet upgrades to /dp/', good.a[0].h === `https://www.amazon.com/dp/${picks.good.i10}?tag=handed0a-20`, good.a[0].h);
  check('title disagreed: stays a search', /\/s\?k=.*i=stripbooks&tag=/.test(wrong.a[0].h), wrong.a[0].h);
  check('isbn10 is not vouched for by a failed isbn13', /i=stripbooks/.test(split.a[0].h), split.a[0].h);
  check('sheet offers exactly Paper, Ebook and Audio', good.a.map(x => x.t).join() === 'Paper,Ebook,Audio' && /\/s\?k=.*i=digital-text/.test(good.a[1].h) && /i=audible/.test(good.a[2].h));
  await boot();
  check('the check is remembered after a reload', await page.evaluate(id => /\/dp\//.test(buyLinks(BY[id]).paper), picks.good.id));
  const ex = await page.evaluate(() => ({
    yes: [['Unbroken: A World War II Story','Unbroken'],['The Hobbit','Hobbit'],['Les Misérables','Les Miserables'],['Dune','Dune (Dune Chronicles, #1)']].every(([a,b]) => exactTitle({title:a}, b)) && exactTitle({title:'Quiet: The Power of Introverts'}, 'Quiet', 'the power of introverts in a world that can\'t stop talking'),
    no: [['Dune Messiah','Dune'],['Star Wars: Heir to the Empire','Star Wars: Dark Force Rising'],['Educated','Summary of Educated'],['It','Italy'],['Dune','']].filter(([a,b]) => exactTitle({title:a}, b)) }));
  check('title agreement for links: subtitles, articles, accents pass', ex.yes);
  check('…sequels, series-mates and summaries do not', !ex.no.length, JSON.stringify(ex.no));

  /* ---------- 2. encoding ---------- */
  const enc = await page.evaluate(() => { AFF.amazon = 'handed0a-20';
    return ['audio','paper'].map(f => amazonLink({ id:'x', title:"Ender's Größe & Co. #1?", author:'Jürgen Müller' }, f)); });
  const E = "Ender%27s%20Gr%C3%B6%C3%9Fe%20%26%20Co.%20%231%3F%20J%C3%BCrgen%20M%C3%BCller";
  check('apostrophes, umlauts, & # ? are encoded', enc[0] === `https://www.amazon.com/s?k=${E}&i=audible&tag=handed0a-20` && enc[1] === `https://www.amazon.com/s?k=${E}&i=stripbooks&tag=handed0a-20`, enc[0]);

  /* ---------- 3. the surfaces ---------- */
  for(const [w, h] of [[390,660],[375,550],[320,568]]){
    await page.setViewportSize({width:w, height:h});
    await page.evaluate(() => { AFF.amazon = 'handed0a-20'; S = Object.assign(freshState(), {view:'main', tab:'saved', askSeen: ASKS.map(a => a.id)});
      S.saved = ['never-let-me-go','the-night-circus','piranesi']; S.saved.forEach(i => S.savedMeta[i] = {d:Date.now(), m:'For you'}); rebuildProfile(); render(); });
    await page.waitForTimeout(300);
    const one = await page.$$eval('.nsrows .rowb', r => r.length === 3 && r.every(x => !x.querySelector('.rowslide button')));
    await page.locator('.nsrows .rowb .t').first().click(); await page.waitForTimeout(400); await page.click('#copyb'); await page.waitForTimeout(700);
    const g = await page.evaluate(() => { const box = document.querySelector('.sheet .inner').getBoundingClientRect(), R = q => document.querySelector(q).getBoundingClientRect();
      const inside = r => r.width > 0 && r.top >= box.top && r.bottom <= box.bottom && r.left >= 0 && r.right <= innerWidth;
      const hit = q => { const r = R(q); return document.elementFromPoint(r.left + r.width/2, r.top + r.height/2)?.closest(q) !== null; };
      const as = [...document.querySelectorAll('.sheet .fmts a')];
      return { head: inside(R('#buy')), p: inside(R('[data-fmt="paper"]')) && hit('[data-fmt="paper"]'), a: inside(R('[data-fmt="audio"]')) && hit('[data-fmt="audio"]'),
        apart: R('[data-fmt="paper"]').right <= R('[data-fmt="audio"]').left, blank: as.every(a => a.target === '_blank' && /noopener/.test(a.rel)) }; });
    check(`${w}: a Saved row is bare; its sheet's Get a copy jumps to the shop, Paper and Audio in view and tappable`, one && Object.values(g).every(Boolean), JSON.stringify(g));
    await page.click('.sheet .grab');
  }

  /* ---------- 4. undo beside Pass ---------- */
  for(const [w, h] of [[320,568],[360,640],[375,550],[390,660],[390,844]]){
    await page.setViewportSize({width:w, height:h});
    await page.evaluate(() => { LAST_SWIPE = null; S = Object.assign(freshState(), {view:'main', tab:'discover', askSeen: ASKS.map(a => a.id)}); S.tiers.loved = ['the-martian', 'circe', 'educated']; rebuildProfile(); buildDeck(); render(); });
    await page.waitForTimeout(300);
    await page.locator('.deck .card:last-child [data-flyleft]').click(); await page.waitForTimeout(700);
    const g = await page.evaluate(() => { const c = [...document.querySelectorAll('.deck .card')].pop(), R = e => e.getBoundingClientRect();
      const u = R(document.querySelector('.rewind')), p = R(c.querySelector('.actpass')), q = R(c.querySelector('.readchip')), s = R(c.querySelector('.actsave')), f = R(c.querySelector('.cfront'));
      const hitU = document.elementFromPoint(u.right - 3, u.top + u.height/2), hitP = document.elementFromPoint(p.left + 2, p.top + p.height/2);
      return { gap: Math.round((p.left - u.right) * 10) / 10, on: u.left >= 0 && u.bottom <= innerHeight, row: p.right <= q.left && q.right <= s.left && s.right <= f.right,
        hits: !!hitU.closest('.rewind') && !!hitP.closest('.actpass'), oneLine: p.height < 36 && s.height < 36 }; });
    check(`${w}x${h}: undo and Pass never overlap`, g.gap >= 2 && g.on && g.row && g.hits && g.oneLine, JSON.stringify(g));
    await page.click('.rewind'); await page.waitForTimeout(300);
    check(`${w}x${h}: undo still undoes`, await page.evaluate(() => S.passes.length === 0 && !document.querySelector('.rewind')));
  }

  /* ---------- 5. tie-in editions ---------- */
  const tie = await page.evaluate(() => { const T = title => isCompanion({ title, tags:['fantasy'] });
    const mc = CATALOG.find(b => /^The Manchurian Candidate/.test(b.title)); 
    return { title: mc.title, held: heldOff(mc), pool: poolForMode().some(b => b.id === mc.id),
      pass: ['X: Movie Tie-In Edition','X (Movie Tie-In)','X - Media Tie-In','X: TV Tie-in Edition','X (Film Tie-in Edition)','X [Movie Tie-In]','X (Official Movie Tie-In Edition)'].filter(T),
      fail: ['X: Visual Companion','X: Visual Companion (Movie Tie-In)','X: The Official Companion - Media Tie-In','X: The Movie Storybook (Movie Tie-In Edition)','X: A Movie Tie-In Activity Book','X: Movie Tie-In Guide'].filter(t => !T(t)),
      vc: CATALOG.filter(b => /Visual Companion/.test(b.title)).every(heldOff) }; });
  check('The Manchurian Candidate is back in the deck pool', !tie.held && tie.pool, tie.title);
  check('novels in tie-in editions pass, whatever the suffix', !tie.pass.length, tie.pass.join('; '));
  check('Visual Companions still fail, even wearing a tie-in suffix', tie.vc && !tie.fail.length, tie.fail.join('; '));
  check('held-off count logged', logs.some(l => /\d+ companions & tie-ins held off/.test(l)), logs.find(l => /companions/.test(l)));

  check('nothing ever requested Amazon', amazonHits.length === 0);
  check('no console errors', errors.length === 0, errors.join(' | '));
  console.log(checks.join('\n')); const f = checks.filter(c => c.startsWith('FAIL')).length;
  console.log(`${checks.length - f}/${checks.length} passed`);
  await browser.close(); srv.close(); process.exit(f ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
