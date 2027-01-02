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

const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==', 'base64');

const doc = (key, title, author, year, cover_i, isbn, avg, cnt, subject) =>
  ({key, title, author_name:[author], first_publish_year:year, cover_i, isbn:[isbn], ratings_average:avg, ratings_count:cnt, subject});
const FIX = {
  'the martian': [
    doc('/works/OLM1','The Martian Chronicles','Ray Bradbury',1950,99,'9781451678192',4.0,90000,['Science fiction','Classic']),
    doc('/works/OL1','The Martian','Andy Weir',2011,101,'9780804139021',4.41,900000,['Science fiction','Survival','Adventure']),
    doc('/works/OLM2','Martian Outpost Omnibus','A. Nobody',2019,98,'9999999999999',3.1,12,['Science fiction']),
  ],
  'lessons in chemistry': [
    doc('/works/OL3','Lessons in Chemistry','Bonnie Garmus',2022,103,'9780385547345',4.3,400000,['Historical fiction','Humor','Science']),
  ],
  'born to run': [
    doc('/works/OL4','Born to Run','Christopher McDougall',2009,104,'9780307279187',4.28,200000,['Running','Adventure','Science','Biography']),
  ],
  'the hobbit j.r.r. tolkien': [ doc('/works/OL5','The Hobbit','J.R.R. Tolkien',1937,105,'9780547928227',4.28,3000000,['Fantasy','Adventure','Classic']) ],
  'quiet susan cain': [ doc('/works/OL6','Quiet','Susan Cain',2012,106,'9780307352156',4.07,400000,['Psychology','Self-help']) ],
  'the road cormac mccarthy': [ doc('/works/OL7','The Road','Cormac McCarthy',2006,107,'9780307387899',3.98,900000,['Post-apocalyptic','Literary']) ],
  'circe madeline miller': [ doc('/works/OL8','Circe','Madeline Miller',2018,108,'9780316556347',4.25,1200000,['Fantasy','Mythology','Historical fiction']) ],
  'totally made up book title zzz': [],
};

(async () => {
  await new Promise(r => srv.listen(4312, r));
  const browser = await chromium.launch();
  const page = await browser.newPage({viewport:{width:390,height:800}, deviceScaleFactor:1});
  const errors = [];
  page.on('console', m => { if(m.type()==='error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR: '+e.message));
  await page.route('**/openlibrary.org/isbn/**', route => route.fulfill({contentType:'application/json',
    headers:{'access-control-allow-origin':'*'}, body:'{}'}));
  await page.route('**/openlibrary.org/works/**', route => route.fulfill({contentType:'application/json',
    headers:{'access-control-allow-origin':'*'}, body:'{"summary":{"average":null,"count":0},"counts":{}}'}));
  await page.route('**/openlibrary.org/search.json*', route => {
    const q = new URL(route.request().url()).searchParams.get('q')?.toLowerCase() || '';
    route.fulfill({ contentType:'application/json', body: JSON.stringify({docs: FIX[q] || []}),
      headers:{'access-control-allow-origin':'*'} });
  });
  // gr-assets: large size 404s (exercises cascade), medium serves a real jpeg
  await page.route('**/images.gr-assets.com/**', route =>
    /l\/\d+\.jpg$/.test(route.request().url())
      ? route.fulfill({status:404, body:''})
      : route.fulfill({contentType:'image/jpeg', body:JPEG}));
  await page.route('**/covers.openlibrary.org/**', route => route.abort());
  await page.route('**/openlibrary.org/trending/**', route => route.fulfill({contentType:'application/json',
    headers:{'access-control-allow-origin':'*'}, body:'{"works":[]}'}));
  await page.route('**/www.googleapis.com/books/**', route => route.fulfill({contentType:'application/json',
    headers:{'access-control-allow-origin':'*'}, body:'{"items":[]}'}));
  const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, {recursive:true});
  const shot = n => page.screenshot({path: path.join(SHOTS, n + '.png')});
  const checks = [];
  const check = (name, ok) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  const topCard = () => page.locator('.deck .card:not(.ask)').last();
  // today's hand closes the For-you deal after 5 placements; browsing on is a
  // first-class choice, so the suite takes it whenever the closing card is up
  const keepGoing = async () => { const k = await page.$('#keepb'); if(k){ await k.click(); await page.waitForTimeout(450); } };

  await page.goto('http://localhost:4312/');
  await page.waitForTimeout(900); await shot('g01-intro');
  await page.click('#go'); await page.waitForTimeout(500);

  // --- build: batch adds, NO duels ---
  await page.fill('#q', 'the martian'); await page.waitForTimeout(800); await shot('g02-search');
  const firstTitle = await page.locator('#res .rowb .t').first().textContent();
  check('search ranked by likelihood (The Martian first)', firstTitle.trim() === 'The Martian');
  await page.locator('#res .rowb', {hasText:'The Martian'}).first().locator('.addone').click(); await page.locator('#res [data-add="read"]').click();
  await page.waitForTimeout(350); await shot('g03-tier');
  await page.click('[data-t="loved"]'); await page.waitForTimeout(500);
  check('no duel during build', !(await page.$('.view.place')));
  check('still in build view', !!(await page.$('.view.build')));
  await page.fill('#q', 'lessons in chemistry'); await page.waitForTimeout(800);
  await page.locator('#res .rowb .addone').first().click(); await page.locator('#res [data-add="read"]').click(); await page.waitForTimeout(300);
  await page.click('[data-t="loved"]'); await page.waitForTimeout(400);
  check('still no duel after 2nd add', !(await page.$('.view.place')));
  await page.fill('#q', 'born to run'); await page.waitForTimeout(800);
  await page.locator('#res .rowb .addone').first().click(); await page.locator('#res [data-add="read"]').click(); await page.waitForTimeout(300);
  await page.click('[data-t="fine"]'); await page.waitForTimeout(400);
  // two more into the SAME tiers so the queue holds 3 books (the back-to-back duel path)
  await page.fill('#q', 'the hobbit j.r.r. tolkien'); await page.waitForTimeout(800);
  await page.locator('#res .rowb .addone').first().click(); await page.locator('#res [data-add="read"]').click(); await page.waitForTimeout(300);
  await page.click('[data-t="loved"]'); await page.waitForTimeout(400);
  await page.fill('#q', 'quiet susan cain'); await page.waitForTimeout(800);
  await page.locator('#res .rowb .addone').first().click(); await page.locator('#res [data-add="read"]').click(); await page.waitForTimeout(300);
  await page.click('[data-t="fine"]'); await page.waitForTimeout(400);

  // goodreads import
  await page.setInputFiles('#grfile', path.join(__dirname, 'gr.csv'));
  await page.click('#applyb'); await page.waitForTimeout(800); await shot('g04-import');
  check('to-read row saved for later', /1 saved for later/.test(await page.textContent('#grmsg')));
  // dedup: subtitled edition with a different ISBN must collapse onto the catalog copy
  const dd = await page.evaluate(() => ({
    cat: rankAll().includes('unbroken'),
    copies: rankAll().filter(id => BY[id] && fpOf(BY[id]) === fpOf(BY['unbroken'])).length,
    savedCat: S.saved.includes('the-nightingale'),
  }));
  check('subtitled import collapsed onto catalog copy (Unbroken)', dd.cat && dd.copies === 1);
  check('to-read import adopted the catalog id (Nightingale)', dd.savedCat);

  // --- rank interstitial + the full back-to-back queue (regression: blank view between duels) ---
  await page.click('#done'); await page.waitForTimeout(600);
  check('rank interstitial shown', !!(await page.$('.view.rankintro')));
  check('interstitial credits import-seeded books', /already ordered/.test(await page.textContent('.view.rankintro')));
  await shot('g05-rankintro');
  await page.click('#go'); await page.waitForTimeout(600); await shot('g06-duel');
  let duels = 0, viewsOk = true;
  while(await page.$('.view.place') && duels < 15){
    await page.click('.view.place .card2[data-pick="A"]'); await page.waitForTimeout(750);
    const views = await page.$$eval('.view', vs => vs.map(v => v.innerHTML.length));
    if(views.length !== 1 || views.some(len => len < 50)) viewsOk = false;
    duels++;
    if(duels === 2) await shot('g06b-queue-transition');
  }
  check('multiple queued books dueled back-to-back', duels >= 3);
  check('exactly one non-empty view through every transition', viewsOk);
  // a 3+ ranking run now earns exactly ONE note ask, for its highest-placed book
  check('long queue run ends on a single note ask', !!(await page.$('.view.note')));
  await page.click('#skipnote'); await page.waitForTimeout(500);
  check('landed in main after full queue', !!(await page.$('.view.main')));
  await page.click('[data-tab="you"]'); await page.waitForTimeout(500); await shot('g07-you-queue');
  check('queue pill gone after full run', !(await page.$('#runq')));

  // --- deck: swipe-only ---
  await page.click('[data-tab="discover"]').catch(()=>{});
  await page.waitForTimeout(700); await shot('g08-deck');
  check('no deck buttons', !(await page.$('.deckbtns')));
  // pin a premium card (it carries a cover_m) so the l/→m/ cascade is observable
  // whatever the 10k shelf dealt on top
  await page.evaluate(() => {
    S.mode = 'surprise'; S.deck = ['the-shadow-of-the-wind', ...S.deck.filter(id => id !== 'the-shadow-of-the-wind')];
    S.deckPos = 0; render();
  });
  await page.waitForTimeout(900);
  const covs = await page.$$eval('.deck .cov img', is => is.map(i => i.currentSrc));
  check('cover cascade fell back to medium jpeg', covs.some(s => /m\/\d+\.jpg/.test(s || '')));
  // decision-ready card front: real rating + a why-teaser, or clean absence
  const front = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.deck .card:not(.ask)')];
    const card = cards[cards.length - 1];
    let id = S.deck[S.deckPos];
    if(String(id).startsWith('ask:')) id = S.deck[S.deckPos + 1];
    const b = BY[id];
    const rate = card.querySelector('.rate'), tease = card.querySelector('.tease');
    return { hasRating: !!b.rating, rateShown: !!rate, rateTxt: rate?.textContent || '',
      expect: b.rating ? b.rating.toFixed(2) : '', teaseTxt: tease?.textContent || '',
      teaseBold: !!tease?.querySelector('b') };
  });
  check('front rating line shows real data (or cleanly absent)',
    front.hasRating ? (front.rateShown && front.rateTxt.includes(front.expect)) : !front.rateShown);
  // the pinned card's only tie was one saved book's genre, which no longer counts as evidence:
  // the teaser is judged across the hand instead, and a card without one must be clean
  await page.evaluate(() => { S.mode = 'foryou'; buildDeck(); render(); });
  const ties = await page.evaluate(() => S.deck.slice(1, 11).filter(id => BY[id]).map(id => frontTeaser(BY[id])));
  check('front why-teaser present with bolding', ties.filter(t => t.length > 10 && /<b>/.test(t)).length >= ties.length * .7 && (!front.teaseTxt || front.teaseBold), ties.length);
  // defense in depth: a ranked twin (other edition, other id) keeps its catalog copy out of the deck
  const fpDef = await page.evaluate(() => {
    const target = S.deck.map(id => BY[id]).find(b => b && !b.live);
    if(!target) return { skip: true };
    const dup = { id:'grdup-test', title: target.title + ': Special Edition', author: target.author,
      isbn13:'9791111111111', tags:[...(target.tags||[])], axes:[...(target.axes||[0.5,0.5,0.5,0.5])] };
    S.extra[dup.id] = dup; BY[dup.id] = dup; S.tiers.loved.push(dup.id);
    rebuildProfile(); buildDeck();
    const shown = S.deck.includes(target.id);
    S.tiers.loved = S.tiers.loved.filter(x => x !== dup.id); delete S.extra[dup.id]; delete BY[dup.id];
    rebuildProfile(); buildDeck();
    return { shown };
  });
  check('deck never deals the twin of a ranked edition', fpDef.skip || fpDef.shown === false);
  await page.waitForTimeout(400);
  // keyboard swipe save + pass
  await topCard().focus(); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(700);
  await topCard().focus(); await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(700);
  // flip for the why
  await topCard().click(); await page.waitForTimeout(800); await shot('g09-cardback');
  const whyHtmlStr = await page.locator('.deck .card:last-child [data-why]').innerHTML();
  check('why has bolding', /<b>/.test(whyHtmlStr));
  check('no fake confidence %', !/% sure/.test(await page.content()));
  // a duel citation must NAME its bridge; with no derivable bridge, no citation at all
  const bridge = await page.evaluate(() => {
    rebuildProfile();
    const phrases = [...Object.values(BRIDGE_TAGS), ...BRIDGE_AXES.flat()];
    let cited = 0, bridged = 0;
    for(const b of CATALOG.filter(x => !known(x.id)).slice(0, 400)){
      resetWhyState();
      const h = whysFor(b).filter(o => o.kind === 'rank').flatMap(o => o.say[1]).join(' ');
      if(h.includes('you put')){ cited++; if(phrases.some(p => h.includes(p))) bridged++; }
    }
    const saveLog = S.compLog;
    const ids = rankAll(); let flat = null;
    outer: for(const a of ids) for(const z of ids){
      if(a === z) continue;
      const A = BY[a], B = BY[z]; if(!A || !B) continue;
      if([0,1,2,3].every(k => Math.abs((A.axes?.[k] ?? .5) - (B.axes?.[k] ?? .5)) <= 0.25)){ flat = [a, z]; break outer; }
    }
    let noBridgeClean = true;
    if(flat){
      S.compLog = [flat]; resetWhyState();
      const h2 = whyHtml({ id:'nob', title:'No Bridge Book', author:'Z Z', hook:'A test.',
        adjs:'odd · plain', tags:['zzz-none'], axes:[0.5,0.5,0.5,0.5] });
      noBridgeClean = !h2.includes('you put');
      S.compLog = saveLog;
    }
    resetWhyState();
    return { cited, bridged, noBridgeClean, flat: !!flat };
  });
  check('every duel citation names its bridge', bridge.cited === bridge.bridged);
  check('bridged duel citations do occur', bridge.cited > 0);
  check('no derivable bridge -> no duel citation', bridge.noBridgeClean);
  check('old unexplained tie line is gone', !/rewards the same instinct/.test(await page.content()));
  // get a copy from the back
  await page.locator('.deck .card:last-child [data-buy]').click(); await page.waitForTimeout(700); await shot('g10-sheet-buy');
  const links = await page.$$eval('.prices .fmts a, .prices a.prow', as => as.map(a => a.href));   // Paper, Ebook, Audio, Bookshop, library
  const usedLinks = await page.$$eval('.ulinks a', as => as.map(a => a.href));
  check('Amazon first', /amazon\.com/.test(links[0] || ''));
  check('Amazon ebook second, audio third', /amazon\.com\/s\?.*i=digital-text/.test(links[1] || '') && /amazon\.com\/s\?.*i=audible/.test(links[2] || ''));
  check('Bookshop after Amazon', /bookshop\.org/.test(links[3] || ''));
  check('used row has both sellers', usedLinks.length === 2 && /abebooks/.test(usedLinks[0]) && /thriftbooks/.test(usedLinks[1]));
  const whySheet = await page.locator('#why').innerHTML();
  check('sheet why has bolding', /<b>/.test(whySheet));
  await page.click('.sheetx'); await page.waitForTimeout(400);
  // I've read this lives on the card front only: flip back, then tap it
  check('the card back has no second "I\'ve read this"', !(await page.$('[data-readb]')));
  await page.locator('.deck .card:last-child .cback button', { hasText: 'Cover' }).click(); await page.waitForTimeout(500);
  await page.locator('.deck .card:last-child [data-read]').click({timeout:4000});
  await page.waitForTimeout(400);
  if(await page.$('[data-t="fine"]')){ await page.click('[data-t="fine"]'); await page.waitForTimeout(500); }
  check('read-from-deck queued, no duel', !(await page.$('.view.place')));

  // --- saved -> read ---
  await page.click('[data-tab="saved"]'); await page.waitForTimeout(500); await shot('g11-saved');
  {
    await page.locator('.nsrows .rowb .t').first().click(); await page.waitForTimeout(400); await page.click('#readb'); await page.waitForTimeout(400);
    await page.click('[data-t="loved"]'); await page.waitForTimeout(500);
    check('saved->read queued, no duel', !(await page.$('.view.place')));
  }

  // --- remove from the nightstand: swipe left, then the revealed Remove; undo ---
  const swipeRow = async (frac) => {
    const bb = await page.locator('#rows .rowb.ns').first().boundingBox();
    const y = bb.y + 18;
    await page.mouse.move(bb.x + bb.width*0.55, y);
    await page.mouse.down();
    await page.mouse.move(bb.x + bb.width*0.55 - bb.width*frac, y, {steps: 8});
    await page.mouse.up();
    await page.waitForTimeout(400);
  };
  const rows0 = await page.$$eval('#rows .rowb.ns', r => r.length).catch(() => 0);
  if(rows0 > 0){
    check('nightstand label on the tab', /Saved/.test(await page.textContent('[data-tab="saved"]')));
    check('the tab bar is four names and nothing else', (await page.textContent('.tabbar')).replace(/\s+/g, ' ').trim() === 'DiscoverSavedReadingLibrary' || (await page.innerText('.tabbar')).replace(/\s+/g, ' ').trim().toLowerCase() === 'discover saved reading library');
    await swipeRow(0.3);   // partial swipe reveals Remove
    check('swipe-left reveals Remove', !!(await page.$('#rows .rowb.ns.open')));
    await shot('g11b-ns-swipe-open');
    await page.locator('#rows .rowb.ns.open .rowrm').click(); await page.waitForTimeout(450);
    check('revealed Remove drops the row', (await page.$$eval('#rows .rowb.ns', r => r.length)) === rows0 - 1);
    check('undo offered in toast', !!(await page.$('.toast .undob')));
    await page.click('.toast .undob'); await page.waitForTimeout(450);
    check('undo restores the saved book', (await page.$$eval('#rows .rowb.ns', r => r.length)) === rows0);
    await swipeRow(0.75);  // full swipe removes outright
    await page.waitForTimeout(300);
    check('full swipe removes outright', (await page.$$eval('#rows .rowb.ns', r => r.length)) === rows0 - 1);
    const badge = await page.evaluate(() => ({ bar: document.querySelector('.tabbar').textContent, n: S.saved.length }));
    check('the tab bar carries no count', !/\d/.test(badge.bar), badge.bar);
    await shot('g11b-saved-removed');
  }

  // --- you tab: ranks, drop list, counter notes ---
  await page.click('[data-tab="you"]'); await page.waitForTimeout(600); await shot('g12-you');
  const notesText = await page.textContent('#lifecard');
  check('no Strava/Spotify/Gmail vapor', !/Strava|Spotify|Gmail/.test(notesText));
  check('rank numbers render', !!(await page.$('.rowb.rank .rn')));
  check('queue pill shows after later adds', !!(await page.$('#runq')));
  // pill → one duel → bail out mid-queue
  if(await page.$('#runq')){
    await page.click('#runq'); await page.waitForTimeout(600);
    if(await page.$('.view.place .card2[data-pick="A"]')){
      await page.click('.view.place .card2[data-pick="A"]'); await page.waitForTimeout(750);
    }
    if(await page.$('#bail')){ await page.click('#bail'); await page.waitForTimeout(600); }
    // wherever we ended (bailed or queue ran dry), the app must be on a single live view
    for(let i=0;i<12 && await page.$('.view.place');i++){
      await page.click('.view.place .card2[data-pick="A"]'); await page.waitForTimeout(700);
    }
    check('pill run ends on one live view', (await page.$$eval('.view', vs => vs.filter(v => v.innerHTML.length > 50).length)) === 1);
    await page.click('[data-tab="you"]').catch(()=>{}); await page.waitForTimeout(500);
  }
  await page.setInputFiles('#dropfile2', path.join(__dirname, 'list.txt'));
  await page.waitForTimeout(2500); await shot('g13-droplist');
  const missLine = await page.textContent('#missline').catch(() => '');
  check('drop-list reports misses', /Totally Made Up/.test(missLine || ''));
  check('drop-list offers apply actions', await page.isVisible('#readall'));
  if(await page.isVisible('#readall')){ await page.click('#readall'); await page.click('#applyb'); await page.waitForTimeout(600); }
  else if(await page.$('.sheetx')){ await page.click('.sheetx'); await page.waitForTimeout(300); }
  // settle it
  if(await page.$('#settle')){
    await page.click('#settle'); await page.waitForTimeout(500); await shot('g14-settle');
    if(await page.$('.sheet .card2')){ await page.locator('.sheet .card2').first().click(); await page.waitForTimeout(500); }
  }
  // --- remove from shelf via the detail sheet; whys must forget the book ---
  await page.click('[data-tab="you"]').catch(()=>{}); await page.waitForTimeout(500);
  const preShelf = await page.evaluate(() => rankAll().length);
  const victimTitle = await page.evaluate(() => BY[rankAll()[0]].title);
  await page.locator('.rowb.rank .covw').first().click();   // by its cover: the quill follows the title now, so a short one puts it mid-row await page.waitForTimeout(500);
  check('sheet offers Remove from shelf', !!(await page.$('#rmbook')));
  await page.click('#rmbook'); await page.waitForTimeout(500);
  check('remove from shelf shrinks the rank list', (await page.evaluate(() => rankAll().length)) === preShelf - 1);
  const noCite = await page.evaluate(t => {
    rebuildProfile(); resetWhyState();
    return CATALOG.filter(b => !known(b.id) && !b.title.includes(t)).slice(0, 12)
      .every(b => !whyHtml(b).includes(t));
  }, victimTitle);
  check('whys never cite the removed book', noCite);
  await shot('g12b-shelf-removed');

  // --- add-from-anywhere round trips ---
  await page.click('[data-tab="discover"]'); await page.waitForTimeout(400);
  await page.click('#addbk'); await page.waitForTimeout(500);
  check('+ Add opens build in add mode', /Add to your shelf/.test(await page.textContent('.view.build h1')));
  await page.click('#done'); await page.waitForTimeout(500);
  if(await page.$('.view.rankintro')){ await page.click('#later'); await page.waitForTimeout(500); }
  check('Done returns to Discover', (await page.getAttribute('[data-tab="discover"]', 'aria-selected')) === 'true');
  await page.click('[data-tab="you"]'); await page.waitForTimeout(400);
  check('Library has one Add, always in the top bar', await page.isVisible('#addbk') && !(await page.$('#addb2')));
  await page.click('#addbk'); await page.waitForTimeout(500);
  await page.click('#done'); await page.waitForTimeout(500);
  if(await page.$('.view.rankintro')){ await page.click('#later'); await page.waitForTimeout(500); }
  check('Done returns to You tab', (await page.getAttribute('[data-tab="you"]', 'aria-selected')) === 'true');

  // life note
  await page.fill('#lnote input', 'I do triathlons and run a small business');
  await page.click('#lnote .chip:not(.achip), #lnote button').catch(()=>{});
  await page.locator('#lnote button').click().catch(()=>{});
  await page.waitForTimeout(400);

  // --- ask card ---
  await page.click('[data-tab="discover"]'); await page.waitForTimeout(600);
  for(let i=0;i<9;i++){
    if(await page.$('.deck .card.ask:last-child')) break;
    await keepGoing();
    await topCard().focus(); await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(550);
  }
  if(await page.$('.deck .card.ask:last-child')){
    await shot('g15-ask');
    await page.click('.deck .card.ask [data-o="0"]'); await page.waitForTimeout(900);
  }

  // --- persistence (plus: boot migration collapses a persisted duplicate edition) ---
  await page.evaluate(() => {
    const c = CATALOG.find(x => !known(x.id));
    const dup = { id:'grmig-test', title: c.title + ': Deluxe Edition', author: c.author,
      isbn13:'9791111111112', tags:[], axes:[0.5,0.5,0.5,0.5] };
    S.extra[dup.id] = dup; BY[dup.id] = dup; S.tiers.fine.push(dup.id); S.seeded[dup.id] = true;
    localStorage.setItem('mig-target', c.id); persist();
  });
  await page.waitForTimeout(500);
  const n1 = await page.evaluate(() => rankAll().length);
  const q1 = await page.evaluate(() => queueCount());
  await page.waitForTimeout(400);
  await page.reload(); await page.waitForTimeout(1000);
  const n2 = await page.evaluate(() => rankAll().length);
  const q2 = await page.evaluate(() => queueCount());
  check('rank count stable across reload', n1 === n2 && n1 > 8);
  check('queue stable across reload', q1 === q2);
  const mig = await page.evaluate(() => {
    const t = localStorage.getItem('mig-target');
    return { mapped: rankAll().includes(t), gone: !rankAll().includes('grmig-test') && !S.extra['grmig-test'] };
  });
  check('boot migration remapped persisted duplicate onto catalog id', mig.mapped && mig.gone);
  await page.click('[data-tab="you"]').catch(()=>{});
  await page.waitForTimeout(500); await shot('g16-reloaded');

  console.log(checks.join('\n'));
  console.log('RANKED:', n1, 'QUEUE:', q1);
  console.log('ERRORS:', JSON.stringify(errors, null, 1));
  const fails = checks.filter(c => c.startsWith('FAIL')).length;
  await browser.close(); srv.close();
  if(fails || errors.length) process.exit(1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
