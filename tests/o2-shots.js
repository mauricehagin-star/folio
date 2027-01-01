/* o2-shots: the quill at four sizes, the Library's two headings with a mark after each title, undo.
   node tests/o2-shots.js <outdir> */
const { chromium } = require('playwright'), path = require('path'), { serve, mockOL } = require('./shelf-lib.js');
const OUT = process.argv[2] || path.join(__dirname, 'shots'), W = ms => new Promise(r => setTimeout(r, ms));
(async () => { const srv = await serve(4599), br = await chromium.launch(), errs = [];
  for(const [w, h, th] of [[390, 844, 'dark'], [390, 844, 'light'], [320, 568, 'dark']]){
    const p = await br.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 3 }); p.on('pageerror', e => errs.push(e.message)); await mockOL(p, { docs: [] });
    await p.addInitScript(t => localStorage.setItem('handed-theme', t), th); await p.goto('http://localhost:4599/'); await p.waitForFunction(() => { try { return SHELVED_ALL; } catch(e){ return false; } });
    const shot = async (n, t = 600) => { await W(t); await p.screenshot({ path: path.join(OUT, `o2-${n}-${w}-${th}.png`) }); };
    const go = (x = {}) => p.evaluate(x => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove());
      S = Object.assign(freshState(), { view: 'main', tab: 'you', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), hintOver: true, noteTaught: true, dnf: ['wolf-hall'],
        tiers: { loved: ['the-remains-of-the-day', 'stoner', 'never-let-me-go', 'circe', 'the-martian'], fine: ['sapiens-a-brief-history-of-humankind', 'dune', 'educated', 'hyperion', 'thinking-fast-and-slow', 'becoming', 'piranesi'], nope: ['the-shining', 'atomic-habits'] },
        notes: { 'the-remains-of-the-day': { text: 'So restrained, and it wrecked me by the last page.', d: 1 }, 'the-martian': { text: 'Funny in a way that sneaks up on you.', d: 1 }, dune: { text: 'The world is bigger than the people in it.', d: 1 }, 'the-shining': { text: 'Too long in the hotel.', d: 1 } } }, x); rebuildProfile(); buildDeck(); render(); }, x);
    const to = q => p.evaluate(q => { const s = document.querySelector('.libscroll'); s.scrollTop = document.querySelector(q).offsetTop - 210; }, q);
    await go(); await to('#rank .tierhead'); await shot('headers-top');
    await p.evaluate(() => { const s = document.querySelector('.libscroll'); s.scrollTop = document.querySelectorAll('#rank .tierhead')[1].offsetTop - innerHeight / 2; }); await shot('seam');
    await p.evaluate(() => document.querySelector('#noperows').scrollIntoView({ block: 'center' })); await shot('below');
    await p.evaluate(() => { const L = CATALOG.filter(b => b.title.length > 42).sort((a, z) => z.title.length - a.title.length).slice(0, 8).map(b => b.id);
      S.tiers.loved = [...L.slice(0, 4), 'stoner']; S.tiers.fine = L.slice(4); S.notes = { [L[1]]: { text: 'Worth it.', d: 1 }, [L[4]]: { text: 'Worth it.', d: 1 } }; render(); }); await to('#rank .tierhead'); await shot('wrapped');
    await go(); await p.evaluate(() => readerFile()); await p.evaluate(() => document.querySelector('.wordrow').scrollIntoView({ block: 'center' })); await shot('readerfile');
    await go({ tab: 'reading', reading: { hamnet: { t: 1 }, babel: { t: 2 } }, notes: { hamnet: { text: 'Slow, then all at once.', d: 1, mid: 1 } } }); await shot('reading');
    await go(); await p.evaluate(() => reverdict(BY.circe, 'fine')); for(const c of 'BA'){ await p.click(`[data-pick="${c}"]`); await W(650); } await shot('undo', 250);
    await go({ noteAsked: {} }); await p.evaluate(() => beginPlace('dune', 'loved', 'main')); while(await p.$('.place [data-pick]')){ await p.click('[data-pick="A"]'); await W(650); } await shot('undo-notecard', 250);
    if(w === 390 && th === 'dark'){   // the glyph on its own, from the app's own drawing
      await p.setViewportSize({ width: 620, height: 400 }); await p.evaluate(() => { const side = t => { setTheme(t); const c = getComputedStyle(document.documentElement), v = n => c.getPropertyValue(n), box = `background:${v('--paper')};color:${v('--ink')}`;
          return `<div style="${box};padding:22px;--brass:${v('--brass')};font:600 16px/1.2 ${v('--disp')}">${[14, 16, 18, 24].map(n => `<div style="display:flex;align-items:center;gap:26px;height:44px"><small style="font:11px sans-serif;width:30px">${n}px</small>${quill(n, true)}<span style="color:${v('--ink2')};display:flex">${quill(n)}</span></div>`).join('')}<div style="display:flex;gap:30px;margin-top:10px">${quill(96, true)}<span style="color:${v('--ink2')}">${quill(96)}</span></div></div>`; };
        document.body.innerHTML = `<div id="proof" style="display:grid;grid-template-columns:1fr 1fr;width:620px">${side('dark')}${side('light')}</div>`; });
      await p.locator('#proof').screenshot({ path: path.join(OUT, 'o2-glyph-proof.png') }); }
    await p.close(); }
  console.log(errs.join('\n') || 'ok'); await br.close(); srv.close(); })();
