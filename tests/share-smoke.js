/* share-smoke: Round H, handing a book, an invitation or a shelf to one person, and arriving by their link. */
const { chromium, srv, wire, path, fs } = require('./deck-lib.js');
const PORT = 4418, U = `http://localhost:${PORT}/`;
const checks = [], errors = [];
const check = (n, ok, x = '') => checks.push(`${ok ? 'PASS' : 'FAIL'} ${n}${x !== '' && x !== undefined ? `  [${x}]` : ''}`);
const BAD = /\u2014|\btonight|\bevenings?\b|\bmorning|undefined|NaN|\[object/i;
const EIGHT = { loved: ['the-secret-history', 'circe', 'the-overstory', 'stoner', 'the-martian'], fine: ['educated', 'the-shining', 'dune'], nope: [] };
const NOTE = 'She is a god who has to learn to be a person. I loved every page of it and I still think about the island.';
const ART = '<svg xmlns="http://www.w3.org/2000/svg" width="330" height="500"><rect width="330" height="500" fill="#C8552B"/><circle cx="165" cy="215" r="118" fill="#E9B44C"/></svg>';
(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const br = await chromium.launch();
  let ctx, page;
  const W = ms => page.waitForTimeout(ms);
  const fresh = async ({ hold } = {}) => { await ctx?.close(); ctx = await br.newContext({ viewport: { width: 390, height: 660 } });
    await ctx.addInitScript(() => { window.__said = []; const o = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function(s){ __said.push(String(s).replace(/\u2019/g, "'")); return o.apply(this, arguments); };
      window.__sent = []; window.__clip = []; window.__mode = 'files';
      Object.defineProperty(navigator, 'canShare', { configurable: true, get: () => __mode === 'files' ? () => true : undefined });
      Object.defineProperty(navigator, 'share', { configurable: true, get: () => __mode === 'none' ? undefined : async d => { if(__mode === 'abort') throw new DOMException('x', 'AbortError'); __sent.push({ text: d.text, files: (d.files || []).map(f => [f.name, f.type, f.size]) }); } });
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { __clip.push(t); } } }); });
    page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message)); await wire(page);
    if(hold) await page.route('**/catalog2.json', async r => { await hold; await r.continue(); }); };
  const ready = () => page.waitForFunction(() => { try { return SHELVED_ALL && !!document.querySelector('.view'); } catch(e){ return false; } });
  const reset = x => page.evaluate(x => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove());
    S = Object.assign(freshState(), { view: 'main', tab: 'discover', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), noteTaught: true, hintOver: true }, x);
    rebuildProfile(); refreshTasteTitle(); buildDeck(); render(); saveNow(); }, x);
  const drawn = () => page.waitForSelector('[data-send]:not([disabled])', { timeout: 15000 });
  const copy = []; const read = async () => copy.push(await page.evaluate(() => document.querySelector('.sheet')?.innerText || ''));
  const sheetT = () => page.evaluate(() => document.querySelector('.sheet .head .t')?.textContent || '');
  const search = () => page.evaluate(() => location.search);

  /* ---------- the card ---------- */
  await fresh(); await page.goto(U); await ready(); await reset({ tiers: EIGHT, notes: { circe: { text: NOTE, d: 1 } } });
  const pics = await page.evaluate(async art => {
    const px = async b => { const i = await createImageBitmap(b), c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return { w: i.width, h: i.height, mid: [...c.getImageData(540, 520, 1, 1).data].join() }; };
    const url = 'data:image/svg+xml,' + encodeURIComponent(art), hash = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].join('');
    const line = 'This has you all over it.', cov = await handedCard(BY.circe, line, '', plateImg([url])), bare = await handedCard(BY.circe, line, '', plateImg([]));
    const again = await handedCard(BY.circe, line, '', plateImg([])), other = await handedCard(BY.circe, 'Read this so we can talk about it.', '', plateImg([])), inv = await inviteCard();
    return { cov: { ...await px(cov), size: cov.size, type: cov.type }, bare: { ...await px(bare), size: bare.size, type: bare.type }, inv: { ...await px(inv), size: inv.size }, same: await hash(bare) === await hash(again), differ: await hash(bare) !== await hash(other) }; }, ART);
  check('card: a real 1080x1350 PNG with a cover', pics.cov.type === 'image/png' && pics.cov.size > 20000 && pics.cov.w === 1080 && pics.cov.h === 1350 && pics.cov.mid.startsWith('233,180,76'), JSON.stringify(pics.cov));
  check('card: and with a painted spine when there is none', pics.bare.type === 'image/png' && pics.bare.size > 20000 && pics.bare.mid !== pics.cov.mid, JSON.stringify(pics.bare));
  check('card: another line is another picture', pics.same && pics.differ);
  check('invite card: a real 1080x1350 PNG', pics.inv.w === 1080 && pics.inv.h === 1350 && pics.inv.size > 10000, pics.inv.size);
  const fit = await page.evaluate(async () => { const out = [], o = CanvasRenderingContext2D.prototype.fillText; let on = [];
    CanvasRenderingContext2D.prototype.fillText = function(s, x, y){ on.push([String(s), this.measureText(s).width, y]); return o.apply(this, arguments); };
    const long = CATALOG.slice().sort((a, z) => fullT(z.title).length - fullT(a.title).length).slice(0, 12);
    for(const b of long){ on = []; await handedCard(b, HAND_LINES.read[0], 'x'.repeat(4) + ' the sentences are gorgeous and the ending devastated me in a way that I did not see coming at all, and I would hand it to anyone who asked me today', plateImg([]));
      const mark = on.at(-1)[2], rest = on.slice(0, -1); if(rest.some(r => r[1] > 860) || Math.max(...rest.map(r => r[2])) > mark - 45) out.push(b.title + ' ' + Math.max(...rest.map(r => r[2])) + '/' + mark); }
    CanvasRenderingContext2D.prototype.fillText = o; return out; });
  check('card: the longest titles with a full quote stay inside the frame and off the mark', !fit.length, fit.join(' | '));

  /* ---------- the sheet row and the composer ---------- */
  await page.evaluate(() => openSheet(BY.circe));
  const row = await page.evaluate(() => { const at = q => { const e = document.querySelector('.sheet ' + q); return e.getBoundingClientRect().top; }; return { n: document.querySelectorAll('#sendb').length, low: at('#sendb') > at('.standing') && at('#sendb') > at('.prices') && at('#sendb') < at('.quietacts'), t: document.querySelector('#sendb').textContent, old: /Share it/.test(document.querySelector('.sheet').textContent) }; });
  check('sheet: one share row, down with the quiet actions', row.n === 1 && row.low && row.t === 'Send it to someone' && !row.old, JSON.stringify(row));
  await page.click('#sendb'); await drawn(); await read();
  const LINES = ['I thought of you when I read this.', 'This has you all over it.', 'Read this so we can talk about it.'];
  const opts = await page.$$eval('.linepick button', x => x.map(b => [b.textContent, b.getAttribute('aria-pressed')]));
  const KEY = await page.evaluate(() => noteSnippet(S.notes.circe.text)), LEAD = `\u201c${KEY}\u201d I thought of you.`, ALL = [LEAD, ...LINES];
  check('composer: their own words lead and are chosen, and the three lines stay', opts.map(o => o[0]).join() === ALL.join() && opts.map(o => o[1]).join() === 'true,false,false,false', JSON.stringify(opts));
  check('composer: the card shows that quote before anything is sent, and it isn\'t offered twice', await page.evaluate(l => __said.join(' ').includes(l) && document.querySelector('.notetoggle').hidden, LEAD));
  for(const i of [1, 2, 3, 0, 1]){ await page.evaluate(() => { __said = []; }); await page.click(`[data-line="${i}"]`); await drawn();
    const said = (await page.evaluate(() => __said.join(' ')));
    check(`composer: line ${i + 1} is the one drawn`, said.includes(ALL[i]) && ALL.every((l, k) => k === i || !said.includes(l)) && /Circe/.test(said) && /H A N D E D/.test(said), said); }
  const off = await page.evaluate(() => ({ on: document.querySelector('[data-withnote]').checked, said: __said.join(' '), q: noteSnippet(S.notes.circe.text) }));
  check('note: offered, and off until asked for', !off.on && !off.said.includes('In my own words'), JSON.stringify(off));
  await page.click('[data-withnote]'); await drawn();
  const on = await page.evaluate(() => __said.join(' '));
  check('note: the key sentence goes on in quotes, as the reader\'s own', on.includes('In my own words') && on.includes(`\u201c${off.q}\u201d`), on);
  await page.click('[data-send]'); await page.waitForFunction(() => /Handed over/.test(document.querySelector('[data-send]').textContent));
  const sent = await page.evaluate(() => __sent.pop());
  check('send: the card and the words go through the share sheet, with the book\'s link', sent.files[0][1] === 'image/png' && sent.files[0][2] > 20000 && sent.text.startsWith(LINES[0]) && sent.text.includes(off.q) && sent.text.trim().endsWith(U + '?b=circe'), JSON.stringify(sent));
  await W(2900); check('send: the button comes back', await page.textContent('[data-send]') === 'Send it');
  await page.evaluate(() => { __mode = 'abort'; }); await page.click('[data-send]'); await W(100);
  check('send: changing your mind says nothing and copies nothing', await page.textContent('[data-send]') === 'Send it' && await page.evaluate(() => !__clip.length));
  await page.evaluate(() => { __mode = 'none'; }); await page.click('[data-line="2"]'); await drawn(); await page.click('[data-send]'); await W(100);
  const clip = await page.evaluate(() => ({ t: document.querySelector('[data-send]').textContent, c: __clip.at(-1), keep: !document.querySelector('[data-savecard]').hidden }));
  check('send: no share sheet means copied, ready to paste, and the card can be saved', clip.t === 'Copied, ready to paste' && clip.c.startsWith(LINES[1]) && clip.c.includes('?b=circe') && clip.keep, JSON.stringify(clip));
  copy.push(sent.text, clip.c);
  await page.click('.sendsheet .sheetx'); check('composer: closing it goes back to the book', await sheetT() === 'Circe');
  await page.evaluate(() => { document.querySelector('.sheet .inner').scrollTop = 1e5; openSheet(BY.stoner); document.querySelector('#sendb').click(); });
  check('note: no note, no toggle', !(await page.$('[data-withnote]')) && !!(await page.$('.sendsheet')));
  await page.evaluate(() => sendSheet(BY.piranesi)); await drawn(); await read();
  check('unread: the lines never claim it was read', !/when I read/.test(copy.at(-1)) && /I saw this and thought of you\./.test(copy.at(-1)));
  const links = await page.evaluate(() => { S.extra.ol5 = BY.ol5 = { id: 'ol5', title: 'Odd', author: 'One', ol: true, tags: [], axes: [.5, .5, .5, .5] }; return [bookLink(BY.ol5), bookLink(CATALOG.at(-1))]; });
  check('link: a book only this phone knows doesn\'t get a dead link', links[0] === U + '?from=friend' && links[1].startsWith(U + '?b='), links.join(' '));

  /* ---------- the invitation ---------- */
  await reset({ tiers: EIGHT }); await page.evaluate(() => { __mode = 'files'; SET_PAGES.about(); }); await read();
  await page.click('[data-invite]'); await drawn(); await read(); await page.click('[data-send]'); await W(100);
  const inv = await page.evaluate(() => __sent.pop()); copy.push(inv.text);
  check('invite: from About, the card and the words with ?from=friend', inv.files.length === 1 && inv.text === `I found a bookseller who knows me. It might get to know you too.\n${U}?from=friend`, JSON.stringify(inv));
  await page.click('.sendsheet .sheetx'); check('invite: closing it goes back to About', await page.evaluate(() => document.querySelector('.sheet')?.dataset.page === 'about'));
  for(const n of [7, 8]){ await reset({ tiers: { ...EIGHT, fine: EIGHT.fine.slice(0, n - 5) } }); await page.evaluate(() => { handState().n = 5; render(); });
    const t = await page.evaluate(() => document.querySelector('.handclose').innerText); if(n === 8) copy.push(t);
    check(`closing card: ${n} shelved, ${n < 8 ? 'nothing asked' : 'the invitation line'}`, /Someone you'd trade shelves with\? Hand them an invitation\./.test(t) === (n >= 8), t.replace(/\s+/g, ' ')); }
  await page.click('#inviteb'); check('closing card: the line opens the invitation', !!(await page.$('.sendsheet')));
  await reset({ tiers: EIGHT }); check('no share prompt while a hand is being played', await page.evaluate(() => !document.querySelector('.hc-invite, .sharerow, .sendsheet')));

  /* ---------- the bookplate ---------- */
  await page.evaluate(() => bookplate(plateFour())); await read();
  const px = ['square', 'story'];
  for(const s of px){ await page.evaluate(() => { __said = []; }); if(s === 'story') await page.click('[data-shape="story"]'); else { await page.click('[data-shape="story"]'); await page.click('[data-shape="square"]'); } await page.waitForSelector('#shareplate:not([disabled])'); await page.click('#shareplate'); await page.waitForFunction(() => /\u2713/.test(document.querySelector('#shareplate').textContent), null, { timeout: 30000 });
    const r = await page.evaluate(async () => { const i = document.querySelector('.sendcard img'); await i.decode(); return { said: __said.join(' '), line: plateLine(), w: i.naturalWidth, h: i.naturalHeight, f: __sent.pop()?.files?.[0] }; });
    check(`plate: ${s} goes out ready to post, signed, with a line on the reader`, r.w === 1080 && r.h === (s === 'square' ? 1080 : 1920) && r.said.includes('Handed to you, like a friend would.') && r.said.includes('H A N D E D') && r.said.includes(r.line.split(' ')[0]) && r.f?.[0] === `handed-bookplate-${s}.png` && r.f?.[2] > 20000, JSON.stringify(r)); copy.push(r.line); }
  await page.click('#copyplate'); const pc = await page.evaluate(() => __clip.at(-1)); copy.push(pc); check('plate: the copied text names the books and signs off', /The Secret History by Donna Tartt/.test(pc) && /like a friend would\.$/.test(pc) && !/Educated|The Shining/.test(pc), pc);
  await page.click('[data-lane="friend"]'); check('lanes: a friend needs a book first, and only loved ones are offered', await page.evaluate(() => [...document.querySelectorAll('.friendpick [data-pick]')].map(x => x.dataset.pick).join() === S.tiers.loved.join()));
  await page.click('.friendpick [data-pick="circe"]'); await drawn(); await page.click('[data-lane="show"]'); check('lanes: and back to the shelf', !!await page.$('.platesheet')); await page.click('[data-lane="friend"]'); await drawn(); check('lanes: the book they came from is still the one', (await page.evaluate(() => document.querySelector('.sendcard img').alt)).length > 5 && !await page.$('.friendpick'));
  await page.evaluate(() => { const was = S.tiers; S.tiers = { loved: [], fine: was.fine, nope: [] }; sendSheet(BY.educated); window.__l = !!document.querySelector('.lanes'); S.tiers = was; }); check('lanes: with nothing loved there is no shelf to show', !await page.evaluate(() => __l));

  /* ---------- arriving by link: a returning reader ---------- */
  await page.evaluate(() => { document.querySelectorAll('.sheet,.sheetveil').forEach(x => x.remove()); saveNow(); });
  const second = await page.evaluate(() => { const b = CATALOG.find(b => !CURATED.has(b.id)); return { id: b.id, t: b.title }; });
  await page.goto(U + '?b=dune'); await page.waitForSelector('.sheet .head'); check('?b= books.json: the sheet opens over the reader\'s own view, and the address is clean', await sheetT() === 'Dune' && await page.evaluate(() => S.view === 'main') && await search() === '');
  await ready(); await W(300); check('?b= …and is still there when the second shelf lands', await sheetT() === 'Dune');
  await page.goto(U + '?x=1&b=no-such-book'); await ready(); await W(200);
  check('?b= unknown: silent, and gone from the address', !(await page.$('.sheet, .toast')) && await search() === '?x=1', await search());
  await page.goto(U + '?b=constructor'); await ready(); await W(200); check('?b= a word every object knows is still unknown', !(await page.$('.sheet')) && await search() === '');
  await page.goto(U + '?from=friend'); await ready(); check('?from=friend: a returning reader sees nothing new', !(await page.$('.tpfriend, .sheet')) && await search() === '');
  // over a duel: whatever the sheet starts, the book mid-placement isn't lost
  await page.evaluate(() => { beginPlace('piranesi', 'loved', 'main'); saveNow(); }); await page.goto(U + '?b=circe'); await page.waitForSelector('.sheet .head'); await page.click('#rerank'); await page.click('[data-t="fine"]');
  check('?b= over a duel: the book being placed keeps a spot and its turn', await page.evaluate(() => S.pending?.id === 'circe' && S.tiers.loved.filter(x => x === 'piranesi').length === 1 && S.placeQueue.some(e => e.id === 'piranesi')));

  /* ---------- arriving by link: the second shelf is slow ---------- */
  let go; await fresh({ hold: new Promise(r => { go = r; }) });
  await page.goto(U + '?b=' + encodeURIComponent(second.id)); await page.waitForSelector('#skip'); await W(300);
  check('?b= newcomer: the title page first, no sheet', !(await page.$('.sheet')) && !(await page.$('.tpfriend')));
  await page.click('#skip'); await W(300); check('?b= second shelf: waits for it', !(await page.$('.sheet')) && await search() !== '');
  go(); await page.waitForSelector('.sheet .head', { timeout: 15000 }); check('?b= second shelf: then opens the right book', await sheetT() === second.t && await search() === '', second.t);
  await fresh(); await page.goto(U + '?b=dune'); await page.waitForSelector('#go'); await page.click('#go'); await page.waitForSelector('.sheet .head'); await W(500);
  check('?b= newcomer: "Build my shelf" shows it too, with no keyboard over it', await sheetT() === 'Dune' && await page.evaluate(() => S.view === 'build' && document.activeElement?.id !== 'q'));

  /* ---------- the warmed title page ---------- */
  await fresh(); await page.goto(U); await page.waitForSelector('#go'); const plain = await page.evaluate(() => document.querySelector('.view').innerText);
  await page.goto(U + '?from=friend'); await page.waitForSelector('#go');
  const warm = await page.evaluate(() => { const f = document.querySelector('.tpfriend'), h = document.querySelector('h1.wordmark').getBoundingClientRect(), s = getComputedStyle(f), p = document.createElement('i'); p.style.color = 'var(--brass)'; document.body.append(p);
    return { all: document.querySelector('.view').innerText, above: f.getBoundingClientRect().bottom <= h.top, brass: s.color === getComputedStyle(p).color, small: parseFloat(s.fontSize) < 15, q: location.search }; });
  check('?from=friend: "A friend handed you this." above the name, small and brass, and the address is clean', warm.above && warm.brass && warm.small && warm.q === '' && warm.all.trim().startsWith('A friend handed you this.'), JSON.stringify({ ...warm, all: 0 }));
  check('?from=friend: nothing else on the page changes', warm.all.replace('A friend handed you this.', '').replace(/\s+/g, ' ').trim() === plain.replace(/\s+/g, ' ').trim());
  copy.push(warm.all);

  /* ---------- small phones ---------- */
  for(const [w, h] of [[320, 568], [375, 667]]) for(const t of ['dark', 'light']){ await page.setViewportSize({ width: w, height: h }); await reset({ tiers: EIGHT, notes: { circe: { text: NOTE, d: 1 } } });
    const wide = []; for(const f of ['openSheet(BY.circe)', 'sendSheet(BY.circe)', 'inviteSheet()', 'bookplate(plateFour())']){ await page.evaluate(([f, t]) => { setTheme(t); document.querySelectorAll('.sheet,.sheetveil').forEach(x => x.remove()); (0, eval)(f); }, [f, t]); await W(350);
      if(await page.evaluate(() => { const s = document.querySelector('.sheet'), b = s.querySelector('[data-send]')?.getBoundingClientRect(); return s.scrollWidth > innerWidth || [...s.querySelectorAll('.sharerow button,.linepick button,.notetoggle,.sendfoot *')].some(e => e.getBoundingClientRect().right > innerWidth - 8) || b && b.bottom > innerHeight; })) wide.push(f); }
    check(`${w} ${t}: nothing spills, and Send is always on screen`, !wide.length, wide.join()); }

  check('copy: no em-dashes, no time of day, nothing unfilled', copy.length > 10 && copy.every(c => c && !BAD.test(c)), copy.filter(c => BAD.test(c)).join(' | '));
  check('no page errors', !errors.length, errors.join(' | '));
  console.log(checks.join('\n')); await br.close(); srv.close();
  process.exit(checks.some(c => c.startsWith('FAIL')) ? 1 : 0);
})().catch(e => { console.log(checks.join('\n')); console.log('FATAL', e); process.exit(1); });
