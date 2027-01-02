/* What the shop may say back, and what it lets in. Heavy notes are never quoted, complaints are
   never sold as praise, Not for me stays out of the ranking, and no file, search result or backup
   can run a script, blank the page or cost the shelf that was there. */
const { chromium, srv } = require('./deck-lib.js');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = 4631, U = `http://localhost:${PORT}/`;
const checks = [], errors = [];
const check = (n, ok, more) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${n}${ok || more === undefined ? '' : ' :: ' + JSON.stringify(more)}`);
const X = '<img src=x onerror="window.__pwn=1">';
const wrap = state => { const body = Buffer.from(JSON.stringify({ v: 4, at: 1, state })).toString('base64'); let h = 0x811c9dc5; for(const c of body) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193); return `HANDED-BACKUP/4\n${(h >>> 0).toString(16).padStart(8, '0')}\n${body}\n`; };
(async () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'), inline = html.match(/<script>([^]*?)<\/script>/)[1];
  check('the page carries a content policy that fits its one inline script', html.includes(`'sha256-${crypto.createHash('sha256').update(inline).digest('base64')}'`) && !/unsafe-eval'(?<!wasm-unsafe-eval')/.test(html));
  check('no outside stylesheet, font or script', !/(?:href|src)="https?:/.test(html));

  await new Promise(r => srv.listen(PORT, r));
  const br = await chromium.launch(), ctx = await br.newContext({ viewport:{ width: 390, height: 844 }, acceptDownloads: true }), asked = [];
  await ctx.route(u => !u.href.startsWith(U), r => { asked.push(r.request().url()); return /search\.json/.test(r.request().url()) ? r.fulfill({ contentType:'application/json', headers:{ 'access-control-allow-origin':'*' },
    body: JSON.stringify({ docs:[{ key:'/works/OL9W', title:'Zzq Fable', author_name:['Ann Bee'], first_publish_year: 1999, ratings_average: 4.1, ratings_count: X, subject:['fantasy'] }] }) }) : r.abort(); });
  const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if(/Content Security Policy/.test(m.text()) && !/inline event handler/.test(m.text())) errors.push(m.text()); });
  const up = () => p.waitForFunction(() => { try { return SHELVED_ALL && !!document.querySelector('.view'); } catch(e){ return false; } });
  const seed = x => p.evaluate(x => { SAVE_HALT = false; S = Object.assign(freshState(), { view:'main', tab:'discover', salt:'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), noteTaught: true, hintOver: true, lossChecked: 27 }, x); rebuildProfile(); buildDeck(); render(); saveNow(); }, x);
  const T = { loved:['circe', 'stoner', 'hamnet'], fine:['dune'], nope:[] };
  await p.goto(U); await up();

  // ---------- heavy words ----------
  const r = await p.evaluate(() => ({ yes: ['My dad died in March and I read this in the hospital.', 'I was grieving and this kept me company.', 'we lost our baby', 'chemo weeks', 'miss my grandmother', 'after the divorce', 'my dog died'].filter(t => !isTender(t)),
    no: ['a murder mystery where the victim is already dead', 'set in the Great Depression', 'I lost track of time', 'sad and beautiful', 'Everyone dies at the end.'].filter(isTender) }));
  check('words of loss, illness and harm are recognised', !r.yes.length && !r.no.length, r);
  for(const q of ['my dad died last month', 'something for grief', 'I have cancer and want company', 'going through a divorce']){
    await seed({ tiers: T }); const m = await p.evaluate(t => { const r = moodRead(t); return { t: !!r.tender, n: r.note, l: r.picks.map(x => x.b.title), w: r.picks.map(x => x.why).join(' ') }; }, q);
    check(`mood "${q}" is met gently`, m.t && m.l.length === 5 && !m.l.some(t => /Glad My Mom|Died|Dead|Death|Murder|Kill/i.test(t)) && !/You wanted|You said|instinct/.test(m.w), m);
  }
  const ex = await p.evaluate(() => { const r = moodRead('Strange but gentle, far away'); return { n: r.note, l: r.picks.map(x => x.b.title), w: r.picks.map(x => x.why) }; });
  check("the field's own example is answered as a mood, not by the word away", ex.l.length === 5 && !/away\u201D/.test(ex.w.join()) && !ex.l.some(t => /\baway\b/i.test(t)) && !/had nothing/.test(ex.n), ex);

  // ---------- what may be quoted ----------
  const q = async (text, tier = 'loved') => { await seed({ tiers:{ loved: tier === 'loved' ? ['circe', 'stoner', 'hamnet'] : ['stoner', 'hamnet'], fine: tier === 'fine' ? ['circe'] : [], nope: tier === 'nope' ? ['circe'] : [] }, notes:{ circe:{ text, d: 1 } } });
    return p.evaluate(() => { const all = CATALOG.filter(b => !known(b.id)).slice(0, 2500).map(b => noteQuoteFor(b)).filter(Boolean); sendSheet(BY.circe); const first = document.querySelector('[data-line]').textContent; document.querySelector('.sheetx').click();
      return { n: all.length, warm: warmText('circe'), first, offer: !!document.querySelector('[data-withnote]'), learn: S.tagW.funny || 0 }; }); };
  let a = await q('I loved how lonely it was. The sentences are gorgeous.'); check('praise on a loved book is quoted, and leads the card', a.n > 0 && /I loved how lonely|gorgeous/.test(a.first), a);
  a = await q('My mother died the week I read this. The sentences are gorgeous.'); check('a grieving note is never quoted or sent', a.n === 0 && !a.warm && a.first === 'I thought of you when I read this.' , a);
  a = await q('Gorgeous sentences but it dragged and I was bored by the end.'); check('a complaint is not trimmed into praise', a.n === 0 && !a.warm && a.first === 'I thought of you when I read this.', a);
  a = await q('It happens on an island. There is a lot of sailing.', 'fine'); check('a fine book is quoted only when the words are plainly for it', a.n === 0 && !a.warm, a);
  a = await q('So funny and gorgeous.', 'nope'); const base = (await q('It was a book.', 'nope')).learn; check('a turned-down book is not quoted, and its praise teaches nothing', a.n === 0 && a.learn === base, [a.learn, base]);
  await seed({ tiers: T, notes:{ circe:{ text:'The writing is lovely in the first half of it, and the island is so real that I could smell the salt. But it dragged after that and I nearly stopped.', d: 1 } } });
  check('a mixed note opens as they opened it', await p.evaluate(() => { const t = rowNote('circe'); return !/lovely/.test(t) || /lovely in the first half/.test(t); }));
  await seed({ tiers: T, tab:'you' }); const life = await p.evaluate(() => { const before = JSON.stringify(S.lifeW), k = addLifeNote('My mom died in the spring'); return { k, same: JSON.stringify(S.lifeW) === before, say: LIFE_SAY[k], used: CATALOG.some(b => lifeNoteFor(b)) }; });
  check("a heavy counter's note is kept, thanked for, and never argued from", life.k === 'tender' && life.same && !life.used && /Thank you/.test(life.say), life);

  // ---------- long notes ----------
  const long = 'I kept thinking about the house and the people in it. '.repeat(60).trim();
  await seed({ tiers: T }); check('a long note is kept whole', await p.evaluate(t => { saveNote('circe', t, t.toLowerCase()); return S.notes.circe.text === t && S.notes.circe.raw.length === t.length; }, long));
  await p.evaluate(t => { S.notes.circe = { text: t.slice(0, 600), raw: t.toLowerCase().slice(0, 1200).replace(/\./g, ''), d: 1 }; saveNow(); }, long); await p.reload(); await up();
  check('a note an earlier version cut is put back from its transcript', await p.evaluate(() => S.notes.circe.text.length > 1000 && /\.$/.test(S.notes.circe.text)));

  // ---------- Not for me ----------
  await seed({ tiers:{ loved:['circe'], fine:[], nope:['dune', 'stoner'] } });
  let s = await p.evaluate(() => { seedToTier('hamnet', 'nope'); beginPlace('the-martian', 'nope', 'main'); document.querySelectorAll('.toast').forEach(t => t.remove()); return { v: S.view, q: queueCount(), nope: S.tiers.nope.length, pend: S.pending, plate: plateFour(), shelf: plateShelf().join() }; });
  check('Not for me is never dueled or queued, from any door', s.v === 'main' && s.q === 0 && s.nope === 4 && !s.pend, s);
  check('and never on the plate or in its picker', s.plate.join() === 'circe' && s.shelf === 'circe', s);
  s = await p.evaluate(() => { S.placeQueue = [{ id:'dune', tier:'nope' }]; S.faves = ['dune']; return [queueCount(), plateFour().join()]; }); check('old queues and pins from before this rule are ignored', s[0] === 0 && s[1] === 'circe', s);

  // ---------- quiet counts, one invitation ----------
  await p.evaluate(() => { const c = CATALOG.filter(b => b.sell).map(b => b.id); S = Object.assign(freshState(), { view:'main', tab:'discover', salt:'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), hintOver: true, lossChecked: 27, tiers:{ loved: c.slice(0, 9), fine: [], nope: [] }, saved: c.slice(20, 23) }); rebuildProfile(); buildDeck(); render(); });
  check('the tab bar carries no numbers', await p.evaluate(() => S.saved.length === 3 && document.querySelector('.tabbar').innerText.replace(/\s+/g, ' ').trim().toLowerCase() === 'discover saved reading library'));
  const due = await p.evaluate(() => { const one = inviteDue(), again = inviteDue(); S.invited = '2026-01-01'; return [one, again, inviteDue()]; }); check('the invitation closes one day of hands, once', due.join() === 'true,true,false', due);
  check('no empty promise of other readers on a sheet', await p.evaluate(() => { openSheet(BY.circe); const t = document.querySelector('.sheet').textContent; document.querySelector('.sheetx').click(); return !/What readers tell us|0 recordings/.test(t); }));

  // ---------- who is told what ----------
  asked.length = 0; await p.evaluate(async () => { S.tagW = { fantasy: 9, horror: 8, romance: 1, mystery: 7, memoir: 20 }; S.lifeW = { memoir: 20 }; await fetchGoogleNew(); });
  const gq = asked.filter(u => /googleapis/.test(u)).map(u => new URL(u).searchParams.get('q'));
  check('Google Books hears the top three genre words, and never one that came from a life answer', gq.join() === 'subject:fantasy,subject:horror,subject:mystery', gq);
  check('a reader with hardly a shelf gets plain fiction', await p.evaluate(() => { S.tagW = {}; S.lifeW = {}; return genreAsks().length === 2 && /fiction/.test(genreAsks()[0]); }));
  const say = await p.evaluate(() => { SET_PAGES.data(); return document.querySelector('.sheet').textContent; }); check('Your data names everyone the app talks to', ['Open Library', 'Google Books', 'Apple Books', 'Goodreads'].every(n => say.includes(n)));
  check('…says what Google Books gets, and who hears the microphone', /Google Books also gets your top two or three genre words/.test(say) && /usually Apple or Google/.test(say), say);

  // ---------- nothing gets in ----------
  const pwn = () => p.evaluate(() => [window.__pwn || 0, document.querySelectorAll('img[src="x"]').length].join());
  await seed({ tiers: T, view:'build', addFrom:'discover' }); await p.fill('#q', 'zzq fable'); await p.waitForTimeout(1500); check('a search result cannot carry a script', await pwn() === '0,0');
  const restore = async (state, yes = true) => { await p.evaluate(() => { document.querySelectorAll('.sheet,.sheetveil').forEach(x => x.remove()); S.view = 'main'; render(); SET_PAGES.data(); });
    await p.setInputFiles('[data-restore]', { name:'a.handed', mimeType:'application/octet-stream', buffer: Buffer.from(wrap(state)) }); await p.waitForTimeout(250); const go = await p.$('[data-rgo]'); if(go && yes){ await Promise.all([p.waitForNavigation().catch(() => {}), go.click()]); await up(); await p.waitForTimeout(300); } };
  const evil = { id:'evil', title:'Evil ' + X, author: X, year: X, rating: X, ratings_count: X, tags:[X], cover:'javascript:alert(1)', axes:[.5, .5, .5, .5], dist:[X, 1, 1, 1, 1] };
  await restore({ tiers:{ loved:['circe', 'evil'], fine:[], nope:[] }, extra:{ evil } }); await p.evaluate(() => { for(const t of ['saved', 'you', 'discover']){ S.tab = t; render(); } openSheet(BY.evil); }); await p.waitForTimeout(200);
  check('a crafted backup cannot carry a script', await pwn() === '0,0' && await p.evaluate(() => S.tiers.loved.includes('evil') && BY.evil.ratings_count === 0));
  const bad = { 'a note that is null': { notes:{ circe: null, dune:{ text:'Kept.', d: 1 } } }, 'a note that is a number': { notes:{ circe:{ text: 5 } } }, 'a null duel': { compLog:[null] }, 'a null in the queue': { placeQueue:[null] }, 'a null answer': { lifeAns:[null] }, 'tags that are no list': { extra:{ z:{ id:'z', title:'Z', author:'Y', tags: 7 } } }, 'numbers for books': { saved:[1, null, 'stoner'] }, 'a broken pending': { pending:{ id:'dune' } } };
  for(const [n, x] of Object.entries(bad)){ await seed({ tiers: T }); await restore({ tiers:{ loved:['circe', 'dune'], fine:[], nope:[] }, ...x });
    check(`a backup with ${n} still opens`, await p.evaluate(() => { for(const t of ['saved', 'reading', 'you', 'discover']){ S.tab = t; render(); } return S.tiers.loved.join() === 'circe,dune' && !!document.querySelector('.tabbar'); })); }
  // a shelf that won't draw at all: the one before it comes back
  await seed({ tiers: T }); await p.evaluate(() => { saveNow(); sessionStorage.setItem('handed-before', localStorage.getItem('folio-v1')); SAVE_HALT = true; localStorage.setItem('folio-v1', '{"tiers":{"loved":["dune"]},"genre":"x"}'); });
  const trip = r => r.fetch().then(async f => r.fulfill({ response: f, body: (await f.text()).replace('  restore();\n', '  restore(); if(S.tiers.loved.join() === "dune") throw new Error("test");\n') })); await p.route('**/app.js', trip);
  await p.reload(); await up(); await p.waitForTimeout(300); s = await p.evaluate(() => ({ l: S.tiers.loved.join(), t: document.querySelector('.toast')?.textContent })); check('a restore that fails puts the old shelf back and says so', s.l === T.loved.join() && /as it was/.test(s.t), s);
  await p.evaluate(() => { SAVE_HALT = true; localStorage.setItem('folio-v1', '{"tiers":{"loved":["dune"]}}'); }); await p.reload(); await p.waitForSelector('.trouble');
  check('with nothing to fall back to, the page offers their data and never goes blank', /still on this device/.test(await p.textContent('.trouble')) && await p.evaluate(() => JSON.parse(localStorage.getItem('folio-v1')).tiers.loved[0] === 'dune')); await p.unroute('**/app.js', trip);
  await p.evaluate(() => { SAVE_HALT = true; localStorage.setItem('folio-v1', '{"tiers":{"loved":["du'); }); await p.reload(); await up(); check('an unreadable shelf is set aside, not written over', await p.evaluate(() => localStorage.getItem('handed-unread') === '{"tiers":{"loved":["du'));

  // ---------- the working parts, under the policy ----------
  await seed({ tiers: T }); await p.evaluate(() => sendSheet(BY.circe)); await p.waitForFunction(() => { const i = document.querySelector('.sendcard img'); return i && !i.hidden && i.naturalWidth > 300; }, null, { timeout: 15000 }).then(() => check('the share card still draws', true), () => check('the share card still draws', false));
  await p.evaluate(() => { document.querySelector('.sheetx').click(); document.querySelectorAll('.sheet,.sheetveil').forEach(x => x.remove()); SET_PAGES.data(); }); const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }), p.click('[data-backup]')]); check('a backup still downloads', /\.handed$/.test(dl.suggestedFilename()) && fs.readFileSync(await dl.path(), 'utf8').startsWith('HANDED-BACKUP'));
  check('the barcode reader still starts', await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 200; c.getContext('2d').fillRect(0, 0, 200, 200); const n = await decodeFrame(c).then(x => x ?? 'none', e => 'ERR ' + e.message); return !/^ERR/.test(String(n)); }));

  check('no page errors', !errors.filter(e => e !== 'test').length, errors);
  await br.close(); srv.close();
  const f = checks.filter(c => c.startsWith('FAIL')).length; console.log(checks.join('\n')); console.log(`${checks.length - f}/${checks.length} passed`); process.exit(f ? 1 : 0);
})().catch(e => { console.log(checks.join('\n')); console.error('FATAL', e, errors); process.exit(2); });
