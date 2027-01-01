/* p3-shots: the slim bar in its three states, clean Saved rows, the fan half open and open, a short
   reason set large beside a full card, the kicker, the deck's Read it.
   node tests/p3-shots.js <outdir> */
const { chromium } = require('playwright'), path = require('path'), { serve, mockOL } = require('./shelf-lib.js');
const OUT = process.argv[2] || path.join(__dirname, 'shots'), W = ms => new Promise(r => setTimeout(r, ms));
(async () => { const srv = await serve(4612), br = await chromium.launch(), errs = [];
  for(const [w, h, th] of [[390, 844, 'dark'], [390, 844, 'light'], [320, 568, 'dark'], [320, 568, 'light']]){
    const p = await br.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 }); p.on('pageerror', e => errs.push(e.message)); await mockOL(p, { docs: [] });
    await p.addInitScript(t => localStorage.setItem('handed-theme', t), th); await p.goto('http://localhost:4612/'); await p.waitForFunction(() => { try { return SHELVED_ALL; } catch(e){ return false; } });
    const shot = async (n, t = 600) => { await W(t); await p.screenshot({ path: path.join(OUT, `p3-${n}-${w}-${th}.png`) }); };
    const go = (x = {}) => p.evaluate(x => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove());
      S = Object.assign(freshState(), { view: 'main', tab: 'discover', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), hintOver: true, noteTaught: true,
        tiers: { loved: ['the-remains-of-the-day', 'stoner', 'never-let-me-go', 'circe', 'the-martian'], fine: ['sapiens-a-brief-history-of-humankind', 'dune', 'educated', 'hyperion'], nope: ['atomic-habits'] },
        saved: ['wolf-hall', 'piranesi', 'hamnet', 'pachinko', 'babel', 'the-secret-history', 'endurance-lansing'].filter(i => BY[i]), owned: { piranesi: true }, reading: { 'thinking-fast-and-slow': { d: Date.now() - 6e8 } },
        notes: { 'the-remains-of-the-day': { text: 'So restrained, and it wrecked me by the last page.', d: 1 } } }, x); FRESH = []; QUOTE_STEP.clear(); rebuildProfile(); buildDeck(); render(); }, x);
    const sheet = async (n, id) => { await p.evaluate(id => openSheet(BY[id] || CATALOG.find(b => !known(b.id))), id); await shot('sheet-' + n, 700); };
    await go(); await shot('kicker');
    const ends = await p.evaluate(() => { const o = { short: null, full: null }; let lo = 9, hi = 0; for(const id of poolForMode().filter(hasWhy).slice(0, 260).map(b => b.id)){ S.deck = [id]; S.deckPos = 0; PLAN.key = null; FACED = id; paintTab(document.querySelector('.view.main'));
        const f = document.querySelector('.cfront'); if(!f || !f.querySelector('.whyfirst')) continue; const n = [...f.querySelectorAll('.sell,.tease')].reduce((s, e) => s + e.textContent.length, 0); if(n < lo || lo === 9){ lo = n; o.short = id; } if(n > hi && !f.dataset.up){ hi = n; o.full = id; } } return o; });
    for(const k of ['short', 'full']){ await p.evaluate(id => { S.deck = [id]; S.deckPos = 0; PLAN.key = null; FACED = id; paintTab(document.querySelector('.view.main')); }, ends[k]); await shot('card-' + k); }
    for(const m of ['surprise', 'genre']){ await p.evaluate(m => { S.mode = m; S.genre = m === 'genre' ? GENRES[0][0] : null; buildDeck(); paintTab(document.querySelector('.view.main')); }, m); await shot('deck-' + m, 900); }
    await go({ tab: 'saved' }); await shot('saved'); await go({ tab: 'you' }); await p.evaluate(() => { const s = document.querySelector('.libscroll'); s.scrollTop = document.querySelector('#rank .tierhead').offsetTop - 210; }); await shot('library');
    await go(); await sheet('read', 'stoner'); await p.click('#nowb'); await shot('sheet-read-ask', 300);
    await go(); await sheet('reading', 'thinking-fast-and-slow'); await go(); await sheet('saved', 'wolf-hall'); await go(); await sheet('none', 'hamnet-x');
    await go({ view: 'build', addFrom: 'saved' }); await p.fill('#q', 'kafka'); await W(900);
    await p.locator('#res .addone').nth(1).click();
    await p.evaluate(() => { document.querySelectorAll('.fan button').forEach(b => b.getAnimations().forEach(a => { a.pause(); a.currentTime = 110; })); }); await shot('fan-mid', 50);
    await p.evaluate(() => document.querySelectorAll('.fan button').forEach(b => b.getAnimations().forEach(a => a.finish()))); await shot('fan-open', 300);
    await p.mouse.click(40, h - 30 > 0 ? 120 : 0); await W(400); await p.locator('#res .addone').first().click(); await shot('fan-first', 500);
    await p.close(); }
  console.log(errs.join('\n') || 'ok'); await br.close(); srv.close(); })();
