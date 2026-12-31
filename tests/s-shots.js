/* s-shots: Round D surfaces, both sizes, both themes */
const { chromium, srv, wire, path } = require('./deck-lib.js');
(async () => {
  await new Promise(r => srv.listen(4392, r));
  const br = await chromium.launch(), errs = [], over = [];
  for(const [w, h] of [[390, 660], [375, 550], [320, 568]]) for(const theme of ['dark', 'light']){
    if(w === 320 && theme === 'light') continue;
    const page = await br.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    page.on('pageerror', e => errs.push(e.message)); await wire(page);
    await page.addInitScript(t => { window.SpeechRecognition = class { start(){} stop(){} }; if(!localStorage.getItem('handed-theme')) localStorage.setItem('handed-theme', t); }, theme);
    await page.goto('http://localhost:4392/'); await page.waitForFunction(() => { try { return CATALOG.length > 9000; } catch(e){ return false; } });
    const shot = async (n, sel) => { await page.waitForTimeout(650); await page.screenshot({ path: path.join(__dirname, 'shots', `s-${n}-${theme}-${w}x${h}.png`) });
      over.push(...await page.evaluate(n => [...document.querySelectorAll('.sheet .inner, .view, .splash')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => n + ':' + e.className + ' ' + e.scrollWidth + '>' + e.clientWidth), `${n} ${w}`)); };
    const scr = (q, y) => page.evaluate(([q, y]) => { const e = document.querySelector(q); e.scrollTop = typeof y === 'string' ? e.scrollTop + document.querySelector(y).getBoundingClientRect().top - e.getBoundingClientRect().top - 12 : y; }, [q, y]);
    await shot('splash'); await scr('.splash', 9999); await shot('splash-how');
    const go = x => page.evaluate(x => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove());
      S = Object.assign(freshState(), { view: 'main', tab: 'discover', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey() }, x);
      FACED = null; rebuildProfile(); refreshTasteTitle(); buildDeck(); render(); }, x);
    const rich = { tab: 'you', tiers: { loved: ['the-secret-history', 'circe', 'the-overstory', 'stoner', 'the-martian'], fine: ['educated', 'the-shining', 'dune'], nope: ['sapiens-a-brief-history-of-humankind'] },
      saved: ['the-night-circus', 'never-let-me-go'], dnf: ['piranesi'], mutedAuthors: ['Yuval Noah Harari', 'Paulo Coelho'], lifeNotes: ['I do triathlons', 'two kids under five'], lifeAns: [{ label: 'Teach me some history', line: 'you asked to be taught some history' }],
      noteTaught: true, compLog: [['circe', 'dune'], ['the-secret-history', 'circe'], ['stoner', 'the-martian']],
      notes: { circe: { text: 'I loved how lonely it was. The sentences are gorgeous.', raw: 'um i loved how lonely it was the the sentences are gorgeous', d: 3 }, 'the-martian': { text: 'Flew through it on one flight, laughed out loud twice.', d: 2 }, stoner: { text: 'I think about the last chapter most weeks.', d: 1 } },
      wordUse: { notes: { circe: ['the-song-of-achilles', 'the-night-circus', 'never-let-me-go'], 'the-martian': ['project-hail-mary'] }, life: { 'I do triathlons': ['born-to-run'] } } };
    await go(rich); await page.evaluate(() => { S.view = 'arrive'; render(); }); await shot('arrive');
    await go(rich); await shot('library');
    await page.click('#settingsb'); await shot('settings'); await scr('.sheet .inner', 330); await shot('settings-2'); await scr('.sheet .inner', '.setsheet .how'); await shot('settings-3');
    await page.evaluate(() => readerFile()); await shot('file'); await scr('.sheet .inner', 360); await shot('file-2'); await scr('.sheet .inner', 9999); await shot('file-3');
    await page.evaluate(() => openSheet(BY.circe)); await shot('book-note'); await scr('.sheet .inner', '.readersay'); await shot('review-mock');
    await page.evaluate(() => noteSheet(BY.circe)); await shot('note-edit');
    await go({ ...rich, notes: {}, wordUse: { notes: {}, life: {} }, noteTaught: false }); await page.evaluate(() => { NOTE_CTX = S.noteCtx = { id: 'circe', ret: 'main' }; setView('note'); }); await shot('note-first');
    await go({ tab: 'you' }); await page.evaluate(() => readerFile()); await shot('file-empty');
    await page.close();
  }
  console.log(JSON.stringify(errs), over.join('\n')); await br.close(); srv.close();
})().catch(e => { console.log(e); process.exit(1); });
