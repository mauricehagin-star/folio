/* n2-shots: the Library as one ranking, its piles, the verdict control, the outline quill.
   node tests/n2-shots.js <outdir> */
const { chromium } = require('playwright'), path = require('path'), { serve, mockOL } = require('./shelf-lib.js');
const OUT = process.argv[2] || path.join(__dirname, 'shots'), W = ms => new Promise(r => setTimeout(r, ms));
(async () => { const srv = await serve(4598), br = await chromium.launch(), errs = [];
  for(const [w, h, th] of [[390, 844, 'dark'], [390, 844, 'light'], [320, 568, 'dark']]){
    const p = await br.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 }); p.on('pageerror', e => errs.push(e.message)); await mockOL(p, { docs: [] });
    await p.addInitScript(t => localStorage.setItem('handed-theme', t), th); await p.goto('http://localhost:4598/'); await p.waitForFunction(() => { try { return SHELVED_ALL; } catch(e){ return false; } });
    const shot = async n => { await W(600); await p.screenshot({ path: path.join(OUT, `n2-${n}-${w}-${th}.png`) }); };
    const go = () => p.evaluate(() => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove());
      S = Object.assign(freshState(), { view: 'main', tab: 'you', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), hintOver: true, noteTaught: true, dnf: ['wolf-hall'],
        tiers: { loved: ['the-remains-of-the-day', 'stoner', 'never-let-me-go', 'circe', 'the-martian', 'project-hail-mary'], fine: ['sapiens-a-brief-history-of-humankind', 'dune', 'educated', 'hyperion', 'thinking-fast-and-slow', 'becoming', 'piranesi'], nope: ['the-shining', 'atomic-habits'] },
        notes: { 'the-remains-of-the-day': { text: 'So restrained, and it wrecked me by the last page.', d: 1 }, 'the-martian': { text: 'Funny in a way that sneaks up on you.', d: 1 }, dune: { text: 'The world is bigger than the people in it.', d: 1 } } }); rebuildProfile(); buildDeck(); render(); });
    await go(); await shot('alltime-top');
    await p.evaluate(() => { const s = document.querySelector('.libscroll'); s.scrollTop = document.querySelectorAll('#rank .rowb')[2].offsetTop - 60; }); await shot('alltime-seam');
    await p.evaluate(() => { document.querySelector('#noperows').previousElementSibling.scrollIntoView({ block: 'center' }); }); await shot('notforme');
    await go(); const first = await p.evaluate(() => LSORT.piles[0].id); await p.click(`[data-pile="${first}"]`); await shot('pile');
    await p.evaluate(() => openSheet(BY.dune)); await shot('verdict'); await p.click('#v-nope'); await shot('verdict-ask');
    await p.evaluate(() => openSheet(BY.dune)); await p.click('#pileb'); await shot('move');
    await go(); await p.evaluate(() => reverdict(BY.dune, 'loved')); await shot('duel'); await p.click('[data-pick="A"]'); await W(700); await p.click('[data-pick="B"]'); await W(200); await shot('landed'); await p.close(); }
  console.log(errs.join('\n') || 'ok'); await br.close(); srv.close(); })();
