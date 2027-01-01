/* m2-shots: Round M surfaces. node tests/m2-shots.js <outdir> */
const { chromium } = require('playwright'), path = require('path'), { serve, mockOL } = require('./shelf-lib.js');
const OUT = process.argv[2] || path.join(__dirname, 'shots'), W = ms => new Promise(r => setTimeout(r, ms));
(async () => { const srv = await serve(4594), br = await chromium.launch(), errs = [];
  for(const [w, h, th] of [[390, 844, 'dark'], [390, 844, 'light'], [320, 568, 'dark']]){
    const p = await br.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 }); p.on('pageerror', e => errs.push(e.message)); await mockOL(p, { docs: [] });
    await p.addInitScript(t => localStorage.setItem('handed-theme', t), th); await p.goto('http://localhost:4594/'); await p.waitForFunction(() => { try { return SHELVED_ALL; } catch(e){ return false; } });
    const shot = async (n, o = {}) => { await W(700); await p.screenshot({ path: path.join(OUT, `m2-${n}-${w}-${th}.png`), ...o }); };
    const go = x => p.evaluate(x => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove()); const I = l => l.map(t => CATALOG.filter(b => b.title.startsWith(t)).sort((a, z) => (z.ratings_count || 0) - (a.ratings_count || 0))[0]?.id).filter(Boolean);
      S = Object.assign(freshState(), { view: 'main', tab: 'discover', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), hintOver: true, noteTaught: true, tiers: { loved: I(['The Remains of the Day', 'A Short History of Nearly', 'The Psychology of Money', 'Sapiens', 'Into Thin Air', 'Siddhartha', 'The Martian', 'Born to Run']), fine: I(['The Alchemist', 'Outliers', 'Shoe Dog']), nope: [] },
        saved: I(['Einstein', 'Cosmos', 'Meditations', 'The Innovators', 'Project Hail Mary', 'Endurance', 'Entangled Life', 'Circe']), notes: { 'the-remains-of-the-day': { text: 'So restrained, and it wrecked me by the last page.', d: 1 }, 'the-martian': { text: 'Funny in a way that sneaks up on you. I kept reading bits out loud.', d: 1 } } }, x); QUOTED.clear(); resetWhyState(); rebuildProfile(); buildDeck(); render(); }, x);
    const top = f => p.evaluate(f => { const c = document.querySelector('.deck .card:last-child'); f === 'flip' ? c.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })) : c._fly(-1); }, f);
    await go({}); await shot('card'); await top('flip'); await shot('card-back'); await go({}); await top('fly'); await shot('card-2');
    await p.evaluate(() => openSheet(BY['wolf-hall'])); await shot('sheet');
    await go({}); await p.evaluate(() => { const t = triageSheet({ kicker: 'Your list', title: 'Four books to sort', from: 'your list' }); ['wolf-hall', 'hamnet', 'stoner', 'piranesi'].forEach((id, i) => t.add({ id, dest: ['read', 'now', 'want', 'skip'][i] })); t.ready(); }); await shot('triage');
    await go({}); await p.evaluate(() => sendSheet(BY['the-martian'])); await shot('share'); await p.fill('[data-ownline]', 'Für Jürgen: „das hier“ musst du lesen.'); await shot('share-own');
    await go({ tab: 'reading', reading: { 'never-let-me-go': { d: Date.now() - 5 * 864e5 }, dune: { d: 0 } } }); await p.evaluate(() => { S.notes['never-let-me-go'] = { text: 'So quiet, and I keep dreading what it leaves out.', d: 1, mid: 1 }; render(); }); await shot('reading'); await shot('tabbar', { clip: { x: 0, y: h - 76, width: w, height: 76 } });
    await go({ tab: 'reading' }); await shot('reading-empty'); await go({ tab: 'saved' }); await shot('saved');
    await p.evaluate(() => { S.addFrom = 'saved'; setView('build'); }); await p.fill('#q', 'wolf'); await W(700); await shot('search'); await p.locator('.addone').first().click(); await shot('search-open'); await p.close(); }
  console.log(errs.join('\n') || 'ok'); await br.close(); srv.close(); })();
