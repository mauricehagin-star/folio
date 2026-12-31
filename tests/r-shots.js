/* r-shots: badge-free deck cards, actions-first sheet, ledger rows */
const { chromium, srv, wire, path } = require('./deck-lib.js');
(async () => {
  await new Promise(r => srv.listen(4391, r));
  const br = await chromium.launch(), errs = [], out = [];
  for(const [w, h] of [[390, 660], [375, 550], [320, 568]]) for(const theme of ['dark', 'light']){
    if(w === 320 && theme === 'light') continue;
    const page = await br.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    page.on('pageerror', e => errs.push(e.message)); await wire(page);
    await page.goto('http://localhost:4391/'); await page.waitForFunction(() => { try { return CATALOG.length > 9000; } catch(e){ return false; } });
    if(theme === 'light') await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
    const go = x => page.evaluate(x => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove());
      S = Object.assign(freshState(), { view: 'main', tab: 'discover', salt: 'abc', askSeen: ASKS.map(a => a.id) }, x);
      S.tiers.loved = ['the-secret-history', 'circe', 'the-overstory', 'stoner', 'the-martian']; S.tiers.fine = ['educated', 'the-shining', 'dune'];
      FACED = null; rebuildProfile(); refreshTasteTitle(); buildDeck(); render(); }, x);
    const shot = async n => { await page.waitForTimeout(700); const f = path.join(__dirname, 'shots', `r-${n}-${theme}-${w}x${h}.png`); await page.screenshot({ path: f }); out.push(f); };
    const face = (id, hunch) => page.evaluate(([id, hunch]) => { S.deck = [id, ...S.deck.filter(x => x !== id)]; S.deckPos = 0; S.hunches = hunch ? [id] : []; FACED = id; render(); }, [id, hunch]);
    await go(); await face('tomorrow-and-tomorrow-and-tomorrow'); 
    if(!(await page.evaluate(() => S.deck[0] in BY))) await face('piranesi'); await shot('deck-t1');
    await face('piranesi', true); await shot('deck-hunch');
    const t2 = await page.evaluate(() => { const b = CATALOG.find(b => !b.sell && /^The Kite Runner|^The Alchemist|^The Name of/.test(b.title)); b.desc = "A sample description, standing in for the real copy from Open Library. It runs to a few sentences so the card is as full as it usually gets, with a family at its center and a long journey home. The last sentence is here to test where the excerpt ends."; return b.id; });
    await face(t2); await shot('deck-t2');
    await page.evaluate(() => openSheet(BY.piranesi)); await shot('sheet');
    await page.evaluate(() => openSheet(BY.circe)); await shot('sheet-read');
    await go({ tab: 'you', dnf: ['piranesi'] }); await shot('library');
    await go({ tab: 'saved', saved: ['the-night-circus', 'piranesi', 'never-let-me-go'] }); await shot('saved');
    await page.close();
  }
  console.log(out.join('\n'), JSON.stringify(errs)); await br.close(); srv.close();
})().catch(e => { console.log(e); process.exit(1); });
