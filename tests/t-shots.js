/* t-shots: Round E. A card led by author affinity, its back, and the reader file's authors, both themes */
const { chromium, srv, wire, path } = require('./deck-lib.js');
(async () => {
  await new Promise(r => srv.listen(4397, r)); const br = await chromium.launch(), errs = [];
  for(const theme of ['dark', 'light']){
    const page = await br.newPage({ viewport: { width: 390, height: 660 }, deviceScaleFactor: 2 }); page.on('pageerror', e => errs.push(e.message)); await wire(page);
    await page.addInitScript(t => localStorage.setItem('handed-theme', t), theme);
    await page.goto('http://localhost:4397/'); await page.waitForFunction(() => { try { return CATALOG.length > 9000; } catch(e){ return false; } });
    const shot = async n => { await page.waitForTimeout(700); await page.screenshot({ path: path.join(__dirname, 'shots', `t-${n}-${theme}-390x660.png`) }); };
    const line = await page.evaluate(() => { document.querySelectorAll('.toast').forEach(e => e.remove());
      const base = { view: 'main', tab: 'discover', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), hintOver: true, noteTaught: true,
        tiers: { loved: ['never-let-me-go', 'circe', 'the-shining', 'dune'], fine: ['the-martian'], nope: ['the-alchemist'] }, dnf: ['piranesi'],
        notes: { circe: { text: 'I read it for the plot but the sentences are what stayed.', d: 2 } } };
      for(let i = 0; i < 80; i++){ S = Object.assign(freshState(), structuredClone(base), { salt: 'k' + i }); QUOTED.clear(); FACED = null; resetWhyState(); rebuildProfile(); refreshTasteTitle(); buildDeck(); ensurePlan();
        const at = S.deck.findIndex(id => PLAN.ev.get(id)?.kind === 'author' && /different key|Same hands/.test(PLAN.ev.get(id).line));
        if(at < 0 || at > 20) continue;
        S.deckPos = at; const want = PLAN.ev.get(S.deck[at]).line; render(); if(PLAN.ev.get(S.deck[at])?.line === want || /different key|Same hands/.test(PLAN.ev.get(S.deck[at])?.line)) return at + ' ' + BY[S.deck[at]].title + ': ' + PLAN.ev.get(S.deck[at]).line; }
      return 'NONE'; });
    console.log(theme, line); await shot('author-card');
    await page.evaluate(() => { S.tiers.loved = ['never-let-me-go', 'the-remains-of-the-day', 'circe', 'the-shining', 'dune']; S.tab = 'you'; rebuildProfile(); refreshTasteTitle(); render(); readerFile();
      const inner = document.querySelector('.filesheet .inner'), h = [...inner.querySelectorAll('h3')].find(x => /Authors/.test(x.textContent)); inner.scrollTop += h.getBoundingClientRect().top - inner.getBoundingClientRect().top - 60; });
    await shot('file-authors'); await page.close();
  }
  console.log(JSON.stringify(errs)); await br.close(); srv.close();
})().catch(e => { console.log(e); process.exit(1); });
