/* share-shots: Round H review captures. usage: node tests/share-shots.js [outdir] */
const { chromium, srv, wire, path, fs } = require('./deck-lib.js');
const PORT = 4419, OUT = process.argv[2] || path.join(__dirname, 'shots');
const SHELF = { tiers: { loved: ['the-secret-history', 'circe', 'the-overstory', 'stoner', 'the-martian'], fine: ['educated', 'the-shining', 'dune'], nope: [] },
  notes: { circe: { text: 'She is a god who has to learn to be a person. I read the last hundred pages in one sitting and then sat there.', d: 1 } } };
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  await new Promise(r => srv.listen(PORT, r));
  const br = await chromium.launch(), page = await br.newPage({ viewport: { width: 390, height: 660 }, deviceScaleFactor: 2 });
  await wire(page);
  // a stand-in for real cover art, so the picture path is what gets looked at
  const ART = `<svg xmlns="http://www.w3.org/2000/svg" width="330" height="500"><rect width="330" height="500" fill="#C8552B"/><circle cx="165" cy="215" r="118" fill="#E9B44C"/><path d="M165 105c46 60 46 160 0 220c-46-60-46-160 0-220z" fill="#1F2B3A"/><text x="165" y="410" font-family="Georgia" font-size="44" fill="#FBF1DC" text-anchor="middle">COVER ART</text></svg>`;
  await page.route('**/covers.openlibrary.org/**', r => r.fulfill({ contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: ART }));
  await page.route('**/images.gr-assets.com/**', r => r.abort());
  const U = `http://localhost:${PORT}/`, W = ms => page.waitForTimeout(ms), shot = n => page.screenshot({ path: path.join(OUT, `x2-${n}.png`) });
  const ready = () => page.waitForFunction(() => { try { return SHELVED_ALL && !!document.querySelector('.view'); } catch(e){ return false; } });
  const theme = t => page.evaluate(t => setTheme(t), t);
  const png = async (n, src) => fs.writeFileSync(path.join(OUT, `x2-${n}.png`), Buffer.from(await page.evaluate(src => (0, eval)(`(async () => { const b = await (${src}); return await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(b); }); })()`), src), 'base64'));
  for(const t of ['dark', 'light']){
    await page.goto(U); await page.evaluate(() => localStorage.clear()); await page.goto(U + '?from=friend'); await ready(); await theme(t); await W(500); await shot(`splash-friend-${t}`);
    await page.evaluate(x => { S = Object.assign(freshState(), { view: 'main', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), noteTaught: true }, x); rebuildProfile(); refreshTasteTitle(); buildDeck(); render(); }, SHELF);
    await page.evaluate(() => { openSheet(BY.circe); document.querySelector('.sheet .inner').scrollTop = 1e5; }); await W(600); await shot(`sheet-row-${t}`);
    const line = 'I thought of you when I read this.';
    await png(`card-${t}`, `handedCard(BY.circe, "${line}", "")`);
    await png(`card-note-${t}`, `handedCard(BY.circe, "${line}", noteSnippet(S.notes.circe.text))`);
    await png(`card-spine-${t}`, `handedCard(BY['the-remains-of-the-day'], "Read this with me?", "", Promise.resolve(null))`);
    await png(`invite-${t}`, 'inviteCard()');
    await png(`plate-credit-${t}`, 'plateBlob(plateFour(), PLATE_LINES[1])');
    await page.evaluate(() => document.querySelector('#sendb').click()); await page.waitForSelector('[data-send]:not([disabled])', { timeout: 15000 }); await W(500); await shot(`composer-${t}`);
    await page.evaluate(() => document.querySelector('[data-withnote]').click()); await page.waitForSelector('[data-send]:not([disabled])', { timeout: 15000 }); await page.evaluate(() => { document.querySelector('.sendsheet .inner').scrollTop = 999; }); await W(300); await shot(`composer-note-${t}`);
    await page.evaluate(() => { document.querySelectorAll('.sheet,.sheetveil').forEach(x => x.remove()); inviteSheet(); }); await page.waitForSelector('[data-send]:not([disabled])'); await W(500); await shot(`invite-sheet-${t}`);
    await page.evaluate(() => { document.querySelectorAll('.sheet,.sheetveil').forEach(x => x.remove()); SET_PAGES.about(); }); await W(500); await shot(`about-${t}`);
    await page.evaluate(() => { document.querySelectorAll('.sheet,.sheetveil').forEach(x => x.remove()); bookplate(plateFour()); document.querySelector('[data-line="1"]').click(); document.querySelector('.platesheet .inner').scrollTop = 230; }); await W(500); await shot(`plate-sheet-${t}`);
    await page.evaluate(() => { document.querySelectorAll('.sheet,.sheetveil').forEach(x => x.remove()); handState().n = 5; render(); }); await W(300); await shot(`closing-${t}`);
  }
  await br.close(); srv.close(); console.log('shots in', OUT);
})().catch(e => { console.log('FATAL', e); process.exit(1); });
