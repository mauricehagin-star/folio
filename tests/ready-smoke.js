/* ready-smoke: Round D, the test-ready package. Arrival, how-it-works + pledge, Settings,
   backup round-trip, voice tidy, marginalia prominence, reader file, review mock. */
const { chromium, srv, wire, path, fs } = require('./deck-lib.js');
const PORT = 4395, URL0 = `http://localhost:${PORT}/`, APP = '/home/user/folio';
const checks = [], errors = [];
const check = (n, ok, x = '') => checks.push(`${ok ? 'PASS' : 'FAIL'} ${n}${x !== '' && x !== undefined ? `  [${x}]` : ''}`);
const BAD = /\u2014|\btonight|\bevenings?\b|\bmorning|undefined|NaN|\[object/i;
const RICH = { tab: 'you', tiers: { loved: ['the-secret-history', 'circe', 'the-overstory', 'stoner', 'the-martian'], fine: ['educated', 'the-shining', 'dune'], nope: ['sapiens-a-brief-history-of-humankind'] },
  saved: ['the-night-circus', 'never-let-me-go'], dnf: ['piranesi'], mutedAuthors: ['Yuval Noah Harari', 'Paulo Coelho'], lifeNotes: ['I do triathlons'], noteTaught: true,
  lifeAns: [{ label: 'Teach me some history', tags: [], dom: 'history', line: 'you asked to be taught some history' }],
  compLog: [['circe', 'dune'], ['the-secret-history', 'circe']], notes: { circe: { text: 'I loved how lonely it was. The sentences are gorgeous.', d: 3 }, stoner: { text: 'I think about the last chapter most weeks \u{1F4DA} \u00e9t\u00e9.', d: 1 } } };

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const br = await chromium.launch();
  const open = async (opt = {}, init) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 660 }, acceptDownloads: true, ...opt });
    if(init) await ctx.addInitScript(init);
    const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message)); await wire(page);
    await page.goto(URL0); await page.waitForFunction(() => { try { return CATALOG.length > 9000; } catch(e){ return false; } });
    return page;
  };
  const ready = p => p.waitForFunction(() => { try { return CATALOG.length > 9000 && !!document.querySelector('.view'); } catch(e){ return false; } });
  const SR = () => { window.__SR = []; window.SpeechRecognition = class { constructor(){ __SR.push(this); } start(){} stop(){ this.onend && this.onend(); } }; };
  const page = await open({}, SR), W = ms => page.waitForTimeout(ms);
  const reset = x => page.evaluate(x => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove());
    S = Object.assign(freshState(), { view: 'main', tab: 'discover', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey() }, x);
    QUOTED.clear(); FACED = null; LAST_SWIPE = null; NOTE_CTX = null; resetWhyState(); rebuildProfile(); refreshTasteTitle(); buildDeck(); render(); saveNow(); }, x);
  const text = q => page.evaluate(q => document.querySelector(q)?.innerText || '', q);
  const toast = () => text('.toast');

  /* ---------- how it works, on the splash ---------- */
  const how = await page.evaluate(() => { const h = document.querySelector('.view.intro .how'); return { t: h?.textContent.replace(/\s+/g, ' ') || '', below: !!(document.querySelector('#skip').compareDocumentPosition(h) & 4), li: h?.querySelectorAll('li').length }; });
  const STEPS = ["Your personal bookstore, with a bookseller who truly knows you.", "Bring the books you love.", "The ones you still think about.", "Tell us what they meant to you.", "A line or two, in your own words. Voice, if you like.", "Browse a shelf stocked for you alone.", "A small, curated hand, every pick explained. That bookstore feeling, tailored to you.", "Buy wherever you like.", "Paper or audio, new or used, any store.",
    "Some links may earn us a small commission; the picks never depend on where you buy."];
  check('splash: value line, four steps and the fine-print pledge, word for word, under the buttons', how.below && how.li === 4 && STEPS.every(s => how.t.includes(s)) && !/free, always/i.test(how.t), how.t.slice(0, 80));
  check('splash: a brand-new reader is not "arriving"', await page.evaluate(() => S.view === 'intro' && S.lastVisit === todayKey()));

  /* ---------- arrival: by date only ---------- */
  await page.click('#skip'); await W(400);
  await page.evaluate(() => saveNow()); await page.reload(); await ready(page);
  check('arrival: same day, straight back to the shelves', await page.evaluate(() => S.view === 'main'));
  const lastSeen = async (d, more = {}) => { await page.evaluate(([d, more]) => { Object.assign(S, { lastVisit: d }, more); if(d === undefined) delete S.lastVisit; saveNow(); }, [d, more]); await page.reload(); await ready(page); };
  await reset({ mode: 'genre', genre: 'mystery', tab: 'saved', tiers: RICH.tiers }); await lastSeen('2026-01-01');
  const ar = await page.evaluate(() => ({ v: S.view, tab: S.tab, mode: S.mode, t: document.querySelector('.arriveline')?.innerText || '', top: document.querySelector('.handline')?.innerText || '', lv: S.lastVisit === todayKey(), splash: !!document.querySelector('.splash') }));
  check('arrival: a new day lands straight on today\'s hand, with the line over it, whatever tab was open last', ar.v === 'main' && ar.tab === 'discover' && ar.mode === 'foryou' && !ar.splash && /Today's hand is ready\./.test(ar.t) && ar.lv, ar.t.replace(/\n+/g, ' / '));
  check('arrival: no hour of the day in it', !BAD.test(ar.t) && !/afternoon|night\b|welcome back/i.test(ar.t));
  check('arrival: beside the hand counter', /Hand 1 of 5 \u00b7 today/.test(ar.top));
  await page.evaluate(() => saveNow()); await page.reload(); await ready(page);
  check('arrival: a reload before the first card doesn\'t lose the line', !!(await page.$('.arriveline')));
  await page.evaluate(() => document.querySelector('.deck .card:last-child')._fly(-1)); await W(500);
  check('arrival: it leaves with the first card', !(await page.$('.arriveline')) && !!(await page.$('.handmark')));
  await page.evaluate(() => saveNow()); await page.reload(); await ready(page);
  check('arrival: once a day', await page.evaluate(() => S.view === 'main' && !document.querySelector('.arriveline')));
  await lastSeen('2026-01-01', { view: 'place', pending: { id: 'circe', tier: 'loved', lo: 0, hi: 4, asked: 0 } });
  check('arrival: a duel in progress is left in peace', await page.evaluate(() => S.view === 'place' && S.lastVisit === todayKey()));
  check('arrival: …and still greeted at the deck afterwards', await page.evaluate(() => { S.pending = null; S.view = 'main'; S.tab = 'discover'; S.hand = null; render(); return !!document.querySelector('.arriveline'); }));
  await reset({ tiers: RICH.tiers }); await lastSeen(undefined, { hand: null });
  check('arrival: an install from before this round is not greeted by surprise', await page.evaluate(() => S.view === 'main'));
  const live = await page.evaluate(() => { S.lastVisit = '2026-01-01'; settingsSheet(); document.dispatchEvent(new Event('visibilitychange')); const kept = S.view; document.querySelector('.sheetx').click();
    S.lastVisit = '2026-01-01'; document.dispatchEvent(new Event('visibilitychange')); return [kept, S.view, !!document.querySelector('.arriveline')]; });
  check('arrival: an app left open greets the new day too, but not over an open sheet', live.join() === 'main,main,true', live.join());
  const fn = fs.readFileSync(path.join(APP, 'app.js'), 'utf8');
  check('arrival: nothing in the app reads the clock hour', !/getHours|getUTCHours|hour12|hour:/.test(fn));

  /* ---------- settings ---------- */
  await reset(RICH); await page.click('#settingsb'); await W(400);
  const door = async k => { await page.evaluate(() => document.querySelector('.sheetx')?.click()); await page.click('#settingsb'); await page.click(`[data-door="${k}"]`); await W(120); };
  let st = await text('.setsheet .inner');
  const front = await page.evaluate(() => ({ doors: [...document.querySelectorAll('.setsheet [data-door] b')].map(x => x.textContent).join(), lines: [...document.querySelectorAll('.setsheet [data-door] small')].every(x => x.textContent.length > 8 && x.textContent.length < 60), first: document.querySelector('.setsheet .inner').firstElementChild.className, forms: document.querySelectorAll('.setsheet .inner input, .setsheet .inner form').length, link: !!document.querySelector('.portrait [data-file]') }));
  check('settings: the front page is the portrait and four doors, nothing to fill in', front.doors === 'Your taste,Appearance,Your data,About' && front.lines && front.first === 'portrait' && !front.forms && front.link, JSON.stringify(front));
  const pages = {};
  for(const k of ['taste', 'look', 'data', 'about']){ await door(k); pages[k] = await text('.setsub'); st += pages[k];
    const nav = await page.evaluate(() => { const n = document.querySelectorAll('.sheet').length, p = document.querySelector('.setsub').dataset.page; document.querySelector('[data-back]').click(); return [n, p, document.querySelectorAll('.sheet').length, !!document.querySelector('.setsheet:not(.setsub) .portrait')].join(); });
    check(`settings: "${k}" opens on its own and leads back`, nav === `1,${k},1,true`, nav); }
  const inn = (k, ...w) => w.every(x => pages[k].toLowerCase().includes(x.toLowerCase()));
  check('settings: every control is behind the right door', inn('taste', 'Reader file', "THE COUNTER'S NOTES", 'MUTED AUTHORS', 'Yuval Noah Harari') && inn('look', 'Green', 'Cream') && inn('data', 'Backup', 'Restore', 'Your shelf, ranks and notes live on this device. Book details, covers and charts come from Open Library, Google Books, Apple Books and Goodreads') && inn('about', 'HOME SCREEN', 'Version'), JSON.stringify(pages).slice(0, 200));
  check('settings: how it works lives on the splash alone', !/how handed works|head-to-heads|small commission/i.test(st) && !/howHtml\(\)/.test(fn.slice(fn.indexOf('function settingsSheet'))));
  check('the version line and the shell cache move together', fs.readFileSync(path.join(APP, 'sw.js'), 'utf8').includes(`handed-shell-v${await page.evaluate(() => VERSION)}"`));
  check('settings: never "export", no dashes or hours', !/export/i.test(st) && !BAD.test(st));
  check('settings: no feedback row, no address, while the constant is empty', !(await page.$('[data-feedback]')) && /const FEEDBACK_EMAIL = "";/.test(fn) && !/mailto:[^$]/.test(fn));
  await door('look'); await page.click('[data-theme-to="light"]');
  const th = await page.evaluate(() => [isLight(), document.querySelector('meta[name="theme-color"]').content, localStorage.getItem('handed-theme'), document.querySelector('[data-theme-to="light"]').getAttribute('aria-pressed')]);
  await page.click('[data-theme-to="dark"]');
  check('settings: theme', th.join() === 'true,#F7EFDE,light,true' && !(await page.evaluate(() => isLight())), th.join());
  await door('taste'); await page.fill('.setsheet .lnotein', 'two kids under five'); await page.click('.setsheet [data-lform] button'); await W(200);
  const c1 = await page.evaluate(() => [S.lifeNotes.join('|'), document.querySelectorAll('.setsheet [data-sn]').length, document.querySelectorAll('#lifecard [data-ln]').length]);
  await page.click('.setsheet [data-sn="0"]'); await page.click('.setsheet [data-sa="0"]'); await W(200);
  const c2 = await page.evaluate(() => [S.lifeNotes.join('|'), S.lifeAns.length, !!S.lifeW.history]);
  check('settings: the counter\'s notes add and forget, Library in step', c1.join() === 'I do triathlons|two kids under five,2,2' && c2.join() === 'two kids under five,0,false', c1 + ' / ' + c2);
  await page.click('.setsheet [data-um="0"]'); await W(200);
  check('settings: unmute', await page.evaluate(() => S.mutedAuthors.join() === 'Paulo Coelho' && document.querySelectorAll('.setsheet [data-um]').length === 1 && document.querySelectorAll('[data-unmute]').length === 1) && /Harari is back/.test(await toast()));
  await page.click('.setsheet [data-door="file"]'); await W(300);
  check('settings: opens the reader file', !!(await page.$('.filesheet')) && !(await page.$('.setsheet')));
  await page.click('.filesheet [data-back]'); check('…which leads back to where it was opened', await page.evaluate(() => document.querySelector('.setsub')?.dataset.page === 'taste'));
  await page.click('[data-back]'); await page.click('.portrait [data-file]'); await W(100); check('the portrait leads on to the reader file too', !!(await page.$('.filesheet')));
  // feedback, once an address is set (a made-up one)
  { const p = await br.newPage(); await wire(p); await p.route('**/app.js', r => r.fulfill({ contentType: 'text/javascript', body: fn.replace('const FEEDBACK_EMAIL = "";', 'const FEEDBACK_EMAIL = "hello@example.com";') }));
    await p.goto(URL0); await p.click('#skip'); await p.click('#settingsb'); await p.click('[data-door="about"]'); check('settings: the row appears when it is', await p.getAttribute('[data-feedback]', 'href') === 'mailto:hello@example.com?subject=Handed%20feedback'); await p.close(); }
  for(const [os, ua, re] of [['iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1', /tap Share[\s\S]*Add to Home Screen[\s\S]*starts with an empty shelf/], ['Android', 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36', /three dots[\s\S]*Install app/]]){
    const p = await open({ userAgent: ua }); await p.click('#skip'); await p.click('#settingsb'); await p.click('[data-door="about"]'); check(`install steps for ${os}`, re.test(await p.evaluate(() => document.querySelector('[data-install]').innerText)));
    if(os === 'Android'){ const asked = await p.evaluate(async () => { document.querySelector('.sheetx').click(); const e = new Event('beforeinstallprompt'); e.prompt = () => { window.__asked = 1; }; e.userChoice = Promise.resolve({}); window.dispatchEvent(e); SET_PAGES.about(); document.querySelector('[data-installgo]').click(); await new Promise(r => setTimeout(r, 50)); return [window.__asked, !!document.querySelector('[data-installgo]')].join(); }); check('install: the browser\'s own prompt, when it offers one', asked === '1,false', asked); }
    await p.context().close(); }
  { const p = await open({}, () => { Object.defineProperty(navigator, 'standalone', { value: true }); }); await p.click('#skip'); await p.click('#settingsb'); await p.click('[data-door="about"]'); check('install card is gone once installed', !(await p.$('[data-install]'))); await p.context().close(); }

  /* ---------- backup ---------- */
  await reset(RICH); await page.click('#settingsb'); await page.click('[data-door="data"]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-backup]')]);
  const file = path.join(__dirname, 'shots', 'rt.handed'); await dl.saveAs(file); const blob = fs.readFileSync(file, 'utf8');
  check('backup: a dated .handed file with a versioned header', /^handed-backup-\d{4}-\d\d-\d\d\.handed$/.test(dl.suggestedFilename()) && blob.startsWith('HANDED-BACKUP/4\n'), dl.suggestedFilename());
  check('backup: nothing readable inside', !/circe|triathlon|tiers|[{}"]/i.test(blob));
  check('backup: says so', /Backed up\. Keep that file somewhere safe\./.test(await text('[data-bkmsg]')));
  const before = await page.evaluate(() => JSON.stringify([S.tiers, S.saved, S.dnf, S.notes, S.lifeNotes, S.lifeAns, S.mutedAuthors, S.compLog, S.salt]));
  const give = async (p, buf, name = 'x.handed') => { await p.setInputFiles('[data-restore]', { name, mimeType: 'application/octet-stream', buffer: Buffer.from(buf) }); await p.waitForTimeout(250); return p.evaluate(() => document.querySelector('[data-bkmsg]')?.innerText || ''); };
  const body = blob.split('\n')[2], flip = i => blob.replace(body, body.slice(0, i) + (body[i] === 'A' ? 'B' : 'A') + body.slice(i + 1));
  const bads = { alien: [await give(page, 'Title,Author\nDune,Herbert'), await give(page, '{"tiers":{}}'), await give(page, ''), await give(page, 'HANDED-BACKUP/x\nabc\ndef')],
    broken: [await give(page, flip(40)), await give(page, blob.slice(0, -60)), await give(page, 'HANDED-BACKUP/1'), await give(page, Buffer.from([0x48,0x41,0x4e,0x44,0x45,0x44,0x2d,0x42,0x41,0x43,0x4b,0x55,0x50,0x2f,0x31,10,255,254,0]))],
    newer: [await give(page, blob.replace('BACKUP/4', 'BACKUP/9'))] };
  check('restore: a file that isn\'t ours is named as such', bads.alien.every(m => m === "That isn't a Handed backup."), bads.alien.join(' | '));
  check('restore: a damaged one too', bads.broken.every(m => m === 'That backup is damaged, so we left your shelf alone.'), bads.broken.join(' | '));
  check('restore: and one from a later version', /newer Handed/.test(bads.newer[0]), bads.newer[0]);
  check('restore: none of that touched the shelf', before === await page.evaluate(() => JSON.stringify([S.tiers, S.saved, S.dnf, S.notes, S.lifeNotes, S.lifeAns, S.mutedAuthors, S.compLog, S.salt])));
  const ask = await give(page, blob); check('restore: asks before replacing a shelf', /This backup has 9 read, 2 saved, 1 set down and 2 notes\. ?It replaces what's here now: 9 read, 2 saved, 1 set down and 2 notes\./.test(ask.replace(/\s+/g, ' ')), ask);
  await page.click('[data-rno]'); check('restore: and no means no', await page.evaluate(() => document.querySelector('[data-bkmsg]').innerText === '' && S.tiers.loved.length === 5));
  { const p = await open(); await p.click('#skip'); await p.click('#settingsb'); await p.click('[data-door="data"]');
    await Promise.all([p.waitForNavigation(), p.setInputFiles('[data-restore]', file)]); await ready(p); await p.waitForTimeout(300);
    const got = await p.evaluate(() => ({ s: JSON.stringify([S.tiers, S.saved, S.dnf, S.notes, S.lifeNotes, S.lifeAns, S.mutedAuthors, S.compLog, S.salt]), v: S.view + S.tab, t: document.querySelector('.toast')?.innerText, rows: document.querySelectorAll('#rank .rowb, #noperows .rowb').length }));
    check('restore: a fresh install gets everything back, accents and all', got.s === before && got.v === 'mainyou' && got.rows === 9 && /Everything's back/.test(got.t || ''), got.t);
    await p.reload(); await ready(p); check('restore: and keeps it', await p.evaluate(() => S.tiers.loved.length === 5 && S.view === 'main')); await p.context().close(); }
  { const v = await page.evaluate(() => { S.extra['ol-x'] = { id: 'ol-x', title: 'Un livre', author: 'A B', tags: [] }; const st = readBackup(packBackup()); delete S.extra['ol-x'];
      const evil = s => { const b = btoa(JSON.stringify({ v: 1, state: s })); try { return Object.keys(readBackup(`HANDED-BACKUP/1\n${fnv(b)}\n${b}`)).includes('surprise'); } catch(e){ return e.message; } };
      return [st.extra['ol-x']?.title, evil({ tiers: { loved: [], fine: [], nope: [] }, surprise: 1, saved: 'x' }), evil({ nope: 1 }), evil(null)]; });
    check('restore: added books travel; unknown fields and wrong shapes don\'t', v.join() === 'Un livre,false,broken,broken', v.join()); }
  fs.unlinkSync(file);

  /* ---------- the voice tidy ---------- */
  const T = [
    // fillers, stutters, setting
    ['um i loved how lonely it was', 'I loved how lonely it was.'],
    ['it was, um, sad', 'It was sad.'],
    ['loved the start, uh, hated the end', 'Loved the start, hated the end.'],
    ['the the ending wrecked me uh', 'The ending wrecked me.'],
    ['I I I could not stop. it was, you know, perfect', 'I could not stop. It was perfect.'],
    ['You know, it grew on me', 'It grew on me.'],
    ['it was you know really sad', 'It was really sad.'],
    ["honestly i think i'm in love with it and i've told everyone", "Honestly I think I'm in love with it and I've told everyone."],
    ['great prose, uhm.', 'Great prose.'],
    // don't invent: only the capital and the stop may change
    ['you know the ending from page one', 'You know the ending from page one.'],
    ['if you know, you know', 'If you know, you know.'],
    ['once you meet her, you know, and that is that', 'Once you meet her, you know, and that is that.'],
    ['a book for everyone you know', 'A book for everyone you know.'],
    ['do you know what she had had to give up', 'Do you know what she had had to give up.'],
    ['loved it it was great', 'Loved it it was great.'],
    ['what it is is a love story', 'What it is is a love story.'],
    ['it was very very long', 'It was very very long.'],
    ['like it was kind of boring but i mean fine', 'Like it was kind of boring but I mean fine.'],
    ['a UM professor wrote it', 'A UM professor wrote it.'],
    ['uh-huh is all he says', 'Uh-huh is all he says.'],
    ['the umbrella scene', 'The umbrella scene.'],
    ['the band The The is in it', 'The band The The is in it.'],
    ['why did she leave', 'Why did she leave.'],
    ['iPhone notes in the margin', 'iPhone notes in the margin.'],
    ['mr. darcy vs. everyone', 'Mr. darcy vs. everyone.'],
    ['my wife and I I think agreed', 'My wife and I I think agreed.'],
    // already set: untouched
    ['Gorgeous from start to finish.', 'Gorgeous from start to finish.'], ['Really?', 'Really?'], ['She said "never again."', 'She said "never again."'], ['um', 'um'], ['', ''],
  ];
  const got = await page.evaluate(T => T.map(([a]) => tidyVoice(a, 'en-US')), T);
  T.forEach(([a, want], i) => check(`tidy: "${a}"`, got[i] === want, got[i] === want ? '' : got[i]));
  check('tidy: twice is the same as once', await page.evaluate(T => T.every(([a]) => tidyVoice(tidyVoice(a, 'en'), 'en') === tidyVoice(a, 'en')), T));
  check('tidy: "um" is a word in German', await page.evaluate(() => tidyVoice('es geht um die Liebe', 'de-DE')) === 'Es geht um die Liebe.');
  const inv = await page.evaluate(() => { const w = s => s.toLowerCase().match(/[\p{L}\p{N}'\u2019-]+/gu) || [], bad = []; let n = 0;
    for(const b of CATALOG.filter(b => b.sell)){ const src = b.sell.replace(/\*\*/g, ''), out = tidyVoice(src, 'en'); n++; if(w(src).join(' ') !== w(out).join(' ')) bad.push(src.slice(0, 60)); } return { n, bad }; });
  check('tidy: 233 clean paragraphs keep every word', inv.n === 233 && !inv.bad.length, inv.bad.slice(0, 2).join(' | '));

  /* ---------- marginalia ---------- */
  await reset({ tab: 'you', tiers: RICH.tiers, notes: { circe: { text: 'I loved how lonely it was.', d: 1 } }, noteTaught: false });
  const q = await page.evaluate(() => [...document.querySelectorAll('#rank .rowb, #noperows .rowb')].map(r => +!!r.querySelector('[data-quill]')).join(''));
  check('quill on Loved and Fine rows without a note, and only those', q === '101111110', q);
  await page.click('#rank [data-quill]'); await W(300);
  check('quill opens the note for that book; the first time says why we ask', /The Secret History/.test(await text('.notesheet h3').then(t => t.replace(/\w\S*/g, x => x[0].toUpperCase() + x.slice(1).toLowerCase()))) && /Why we ask\./.test(await text('.noteteach')));
  await page.click('.notesheet [data-mic]');
  const hear = t => page.evaluate(t => __SR.at(-1).onresult({ results: [Object.assign([{ transcript: t }], { isFinal: true })] }), t);
  await hear('um i could not put it down the the sentences are gorgeous'); check('while listening, the words show as heard', /um i could not/.test(await page.inputValue('[data-notetext]')) && await page.isHidden('[data-tidied]'));
  await page.click('.notesheet [data-keepnote]'); await W(300);   // Keep while still listening
  const nt = await page.evaluate(() => S.notes['the-secret-history']);
  check('kept tidied, with the raw transcript beside it', nt.text === 'I could not put it down the sentences are gorgeous.' && nt.raw === 'um i could not put it down the the sentences are gorgeous', JSON.stringify(nt));
  check('payoff toast', await toast() === 'Kept. It shapes your next hands.', await toast());
  await page.evaluate(() => noteSheet(BY.stoner)); check('the explainer shows once', !(await page.$('.noteteach')));
  await page.fill('[data-notetext]', 'um, typed on purpose'); await page.click('.notesheet [data-keepnote]');
  check('typed words are never tidied', await page.evaluate(() => S.notes.stoner.text === 'um, typed on purpose' && !('raw' in S.notes.stoner)));
  await page.evaluate(() => noteSheet(BY.stoner)); await page.fill('[data-notetext]', 'I liked the ending because'); await page.click('.notesheet [data-mic]'); await hear('uh it was honest'); await page.click('.notesheet [data-mic]');
  check('speaking after typing: joins mid-sentence, read-it-over line shown', await page.inputValue('[data-notetext]') === 'I liked the ending because it was honest.' && await page.isVisible('[data-review]'), await page.inputValue('[data-notetext]'));
  await page.fill('[data-notetext]', ''); check('clearing it forgets the recording', await page.isHidden('[data-tidied]') && await page.isHidden('[data-review]') && await page.isHidden('.asheard')); await page.click('.sheetx');
  await page.evaluate(() => { S.wordUse.notes['the-secret-history'] = ['the-night-circus', 'never-let-me-go']; openSheet(BY['the-secret-history']); }); await W(200);
  const bs = await page.evaluate(() => { const m = document.querySelector('.sheet .mynote'), c = getComputedStyle(m); return { t: m.innerText, rule: c.borderLeftWidth, it: getComputedStyle(m.querySelector('p')).fontStyle, up: !!(m.compareDocumentPosition(document.querySelector('.sheet .aboutsheet')) & 4), why: !!document.querySelector('.sheet #why'), n: document.querySelectorAll('#noteb').length }; });
  check('the book\'s own sheet carries your note as a quote', /sentences are gorgeous/.test(bs.t) && /Tidied for reading\. Every word you meant is still here\./.test(bs.t) && /Quoted for Never Let Me Go and 1 more\./.test(bs.t) && bs.rule === '2px' && bs.it === 'italic' && bs.up && !bs.why && bs.n === 1, JSON.stringify(bs));
  await page.click('#noteb'); await page.click('[data-heard]'); check('the words as spoken are one tap away', /^um i could not/.test(await text('[data-rawtext]')));
  await page.fill('[data-notetext]', 'Changed my mind, still gorgeous.'); await page.click('.notesheet [data-keepnote]'); await W(200);
  check('editing there returns to the book, note updated', /Changed my mind/.test(await text('.sheet .mynote')));

  /* ---------- receipts count what was shown ---------- */
  await reset({ tiers: RICH.tiers, notes: RICH.notes });
  const rc = await page.evaluate(() => { const id = noteQuoteCard(); if(!id) return null; S.deck = [id, ...S.deck.filter(x => x !== id)]; S.deckPos = 0; FACED = id; PLAN.key = null; render(); render(); openSheet(BY[id]);
    const n = Object.entries(S.wordUse.notes); const cited = noteQuoteFor(BY[id]).cites[0]; const shown = document.querySelector('.card:last-child .cfront').innerText + document.querySelector('#why').innerText; return { id, n, cited, quoted: shown.includes(noteSnippet(S.notes[cited].text)) }; });
  check('a quoted note is counted, once per book, however often it repaints', !!rc && rc.quoted && rc.n.length === 1 && rc.n[0][0] === rc.cited && rc.n[0][1].length === 1 && rc.n[0][1][0] === rc.id, JSON.stringify(rc));
  await page.evaluate(id => deleteNote(id), rc.cited); check('a deleted note takes its count along', await page.evaluate(() => !Object.keys(S.wordUse.notes).length));

  /* ---------- reader file ---------- */
  await reset({ ...RICH, wordUse: { notes: { circe: ['the-night-circus', 'never-let-me-go'] }, life: {} } });
  await page.click('#fileb'); await W(300); const rf = await text('.filesheet');
  check('file: opens from the Library with the taste title', rf.includes(await page.evaluate(() => S.tasteTitle)));
  const ev = await page.evaluate(() => { rebuildProfile(); return { leans: fileLeans().length, thr: fileThreads().length, ok: [...document.querySelectorAll('.filerow')].every(r => r.querySelector('small').textContent.trim().length > 8 && /[.\w]$/.test(r.querySelector('b').textContent)) }; });
  check('file: leans and threads, each with its evidence', ev.leans > 0 && ev.thr > 0 && ev.ok && /Going by .+(Secret History|Circe|Overstory|Stoner)/.test(rf), JSON.stringify(ev));
  check('file: your words, quoted, with their counts', /I loved how lonely it was/.test(rf) && /On Circe\.\s+Quoted for Never Let Me Go and 1 more\./.test(rf) && /I do triathlons/.test(rf));
  check('file: DNF, not-for-me and mutes in plain words', /You set down Piranesi\./.test(rf) && /Sapiens: not for you\./.test(rf) && /No more Yuval Noah Harari or Paulo Coelho\./.test(rf));
  check('file: on-device line; no scores, axes or percentages', /Your shelf, ranks and notes live on this device\. Book details, covers and charts come from Open Library, Google Books/.test(rf) && !/%|axis|\b0\.\d/i.test(rf) && !BAD.test(rf));
  await page.click('.filesheet [data-w="circe"]'); await W(200); await page.click('.notesheet .sheetx'); check('file: a quote opens its note, and closing comes back', !!(await page.$('.filesheet')));
  await reset({ tab: 'you' }); await page.click('#fileb'); const re0 = await text('.filesheet');
  check('file: empty profile says so and offers the way in', /Nothing on file yet\./.test(re0) && !!(await page.$('[data-addbooks]')) && !(await page.$('.filerow')) && !BAD.test(re0), re0.replace(/\n+/g, ' / '));
  await page.click('[data-addbooks]'); check('file: …which goes to adding books', await page.evaluate(() => S.view === 'build'));
  await reset({ tab: 'you', tiers: { loved: ['circe'], fine: [], nope: [] } }); await page.click('#fileb'); check('file: one book, no note: asks for the first', /Tell us why Circe landed/.test(await text('.filesheet')) && !!(await page.$('#firstnote')));
  await reset({ tab: 'you', tiers: RICH.tiers, notes: { circe: { text: '<img src=x onerror=window.__x=1>', d: 1 } }, lifeNotes: ['<b id=zz>hi</b>'], mutedAuthors: ['<i id=zz>'] });
  await page.evaluate(() => { readerFile(); }); await page.evaluate(() => settingsSheet()); await page.evaluate(() => openSheet(BY.circe)); await W(100);
  check('nothing the reader types becomes markup', await page.evaluate(() => !window.__x && !document.querySelector('#zz')));

  /* ---------- the book sheet: mock and pledge ---------- */
  for(const id of ['circe', 'piranesi', 'second']){
    await page.evaluate(id => openSheet(id === 'second' ? CATALOG.find(b => !b.sell && !heldOff(b)) : BY[id]), id);
    const m = await page.evaluate(() => { const r = document.querySelector('.readersay'), h = r?.previousElementSibling, buy = document.querySelector('#buy'); return { h: h?.textContent, t: r?.textContent, p: buy.nextElementSibling.className + '|' + buy.nextElementSibling.textContent, links: !!buy.nextElementSibling.nextElementSibling.querySelector('[data-fmt]') }; });
    check(`no readers' section on ${id} until readers have said something`, !m.t && !/What readers tell us/.test(await page.textContent('.sheet')), JSON.stringify(m.h));
    check(`pledge beside the buy links on ${id}`, m.p === 'pledge|Buy it anywhere. Some links may earn us a small commission. The pick never depends on it.' && m.links);
  }
  /* ---------- fit ---------- */
  for(const [w, h] of [[390, 660], [375, 550], [320, 568]]){ await page.setViewportSize({ width: w, height: h }); await reset(RICH);
    const o = await page.evaluate(() => { const out = [], look = n => { for(const e of document.querySelectorAll('.topbar, .sheet .inner, .view')) if(e.scrollWidth > e.clientWidth + 1) out.push(n + ' ' + e.className); };
      look('library'); settingsSheet(); look('settings'); for(const k in SET_PAGES){ SET_PAGES[k](); look(k); const x = document.querySelector('.sheetx').getBoundingClientRect(), h = document.querySelector('.pagehead h2').getBoundingClientRect(); if(h.right > x.left && h.bottom > x.top && h.top < x.bottom) out.push('x on ' + k); } settingsSheet(); const x = document.querySelector('.sheetx').getBoundingClientRect(), i = document.querySelector('.sheet .inner').getBoundingClientRect(); if(x.bottom > i.top + 1) out.push('x over content ' + (x.bottom - i.top)); readerFile(); look('file'); openSheet(BY.circe); look('book'); S.tab = 'discover'; S.arrived = todayKey(); S.hand = null; document.querySelector('.sheetx').click(); render(); { const a = document.querySelector('.arriveline').getBoundingClientRect(), m = document.querySelector('.handmark').getBoundingClientRect(); if(a.right > m.left || m.right > innerWidth) out.push('arrival line runs into the counter'); } return out; });
    check(`nothing spills or hides behind the \u00d7 at ${w}x${h}`, !o.length, o.join(' | ')); }

  check('no page errors', !errors.length, errors.join(' | '));
  await br.close(); srv.close();
  checks.forEach(c => console.log(c)); const f = checks.filter(c => c.startsWith('FAIL')).length;
  console.log(`${checks.length - f}/${checks.length} passed`); process.exit(f ? 1 : 0);
})().catch(e => { checks.forEach(c => console.log(c)); console.log('FATAL', e); process.exit(1); });
