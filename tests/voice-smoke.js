/* voice-smoke: "Say your shelf". First what hearShelf() makes of speech the way a recogniser writes
   it down (mishearings, fillers, pauses, garbage), then the sheets, driven by a stand-in recogniser. */
const { serve, mockOL } = require('./shelf-lib.js');
const { chromium } = require('playwright');
const PORT = 4431, U = `http://localhost:${PORT}/`;
const checks = [], errors = [];
const check = (n, ok, x = '') => checks.push(`${ok ? 'PASS' : 'FAIL'} ${n}${x !== '' && !ok ? `  [${typeof x === 'string' ? x : JSON.stringify(x)}]` : ''}`);
const BAD = /\u2014|\btonight|\bevening/i;
/* A recogniser under our thumb: __rec.say([[words, final, confidence], ...]) is everything heard this session. */
const EARS = () => { window.__recs = 0; window.__log = [];
  window.SpeechRecognition = window.webkitSpeechRecognition = class { constructor(){ window.__rec = this; }
    start(){ if(window.__die){ this.up = true; setTimeout(() => this.end(), 5); } this.up = true; __recs++; __log.push([this.lang, this.continuous, this.interimResults].join()); }
    stop(){ if(this.up){ this.up = false; setTimeout(() => { if(window.__late){ const l = __late; window.__late = null; this.say(l); } this.onend?.({}); }, 20); } } abort(){ this.up = false; window.__aborted = true; }
    end(){ this.up = false; this.onend?.({}); } fail(e){ this.onerror?.({ error: e }); this.end(); }
    say(l){ this.onresult?.({ resultIndex: 0, results: l.map(([t, f = true, c = .9]) => Object.assign([{ transcript: t, confidence: c }], { isFinal: f })) }); } }; };
const OL = [{ key: '/works/OL1W', title: 'The Seven Husbands of Evelyn Hugo', author_name: ['Taylor Jenkins Reid'], first_publish_year: 2017, ratings_count: 3000, ratings_average: 4.3 },
  { key: '/works/OL2W', title: 'Quilting for Otters', author_name: ['Jane Roe'], first_publish_year: 1999, ratings_count: 1, ratings_average: 3 }];
(async () => {
  const srv = await serve(PORT), br = await chromium.launch(); let ctx, p, asked, state;
  const W = ms => p.waitForTimeout(ms), st = (f, a) => p.evaluate(f, a);
  const open = async ({ ears = true, w = 390, h = 700 } = {}) => { await ctx?.close(); ctx = await br.newContext({ viewport: { width: w, height: h } }); if(ears) await ctx.addInitScript(EARS); else await ctx.addInitScript(() => { delete window.webkitSpeechRecognition; delete window.SpeechRecognition; });
    p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); state = { docs: OL }; asked = await mockOL(p, state); await p.goto(U); await p.waitForFunction(() => { try { return SHELVED_ALL && !!document.querySelector('.view'); } catch(e){ return false; } }); await put(); };
  const put = (x = {}) => st(x => { document.querySelectorAll('.sheet,.sheetveil,.toast').forEach(e => e.remove()); S = Object.assign(freshState(), { view: 'main', tab: 'discover', salt: 'abc', askSeen: ASKS.map(a => a.id), lastVisit: todayKey(), noteTaught: true, hintOver: true, tiers: { loved: ['circe', 'stoner'], fine: ['dune'], nope: [] } }, x); rebuildProfile(); buildDeck(); render(); saveNow(); }, x);

  /* ---------- what it makes of what it hears ---------- */
  await open();
  const hear = t => st(t => hearShelf(t).map(x => x.b ? '=' + x.b.id : (x.maybe.length ? '?' : '!') + x.say), t);
  const ids = async t => (await hear(t)).filter(x => x[0] === '=').map(x => x.slice(1)).join();
  for(const [t, want] of [
    ['a man called oveh', 'a-man-called-ove'], ['project hail mary', 'project-hail-mary'], ['clara and the sun', 'klara-and-the-sun'], ['ze great gatsby', 'the-great-gatsby'], ['siddharta', 'siddhartha'],
    ['umm project hail mary then a man called oveh next uh clara and the sun', 'project-hail-mary,a-man-called-ove,klara-and-the-sun'],
    ['i read and then there were none and circe', 'and-then-there-were-none,circe'], ['nineteen eighty four | catch 22 | slaughterhouse 5 | the road', '1984,catch-22,slaughterhouse-five,the-road'],
    ['a man called | oveh', 'a-man-called-ove'], ['circe by madeline miller', 'circe'], ['normal people | sally rooney | circe', 'normal-people,circe'], ['i read dune and circe and stoner', 'dune,circe,stoner'],
    ['so the next one is beloved and the one after that is educated', 'beloved,educated'], ['Project Hail Mary. A Man Called Ove, Circe.', 'project-hail-mary,a-man-called-ove,circe']]) { const g = await ids(t); check(`hears "${t}"`, g === want || g.split(',').length === want.split(',').length && await st(([g, w]) => g.split(',').every((id, i) => stripTitle(BY[id].title) === stripTitle(BY[w.split(',')[i]]?.title || BY[id].title)), [g, want]), [g, want]); }
  for(const t of ['banana telephone seven', 'what was it called i cant remember', 'pass me the salt', 'it was wild', 'we went home', 'blah blah | the weather is nice today', 'can you turn the lights on please', 'um so yeah okay', 'circe by stephen king', 'harry potter', 'the night circle', 'the one about the man stranded on mars', 'the kazuo ishiguro one', 'little man', 'home', 'it']) check(`never sure about "${t}"`, await ids(t) === '', await hear(t));
  check('"harry potter" is a question with several answers', (await hear('harry potter'))[0] === '?harry potter');
  check('"the one about the man stranded on mars" asks about The Martian', await st(() => hearShelf('the one about the man stranded on mars')[0].maybe[0].id === 'the-martian'));
  check('only talk leaves nothing behind', !(await hear('um so yeah okay')).length);
  check('a phrase it cannot place is kept, as it was said', (await hear('circe | banana telephone seven')).join() === '=circe,!banana telephone seven');
  check('the same book said twice is one book', (await hear('circe | dune | circe')).length === 2);
  check('words still being spoken are not judged', (await hear('~ a man called')).length === 0 && (await ids('gone girl ~ a man called')) === 'gone-girl');
  const slow = await st(() => { const t0 = performance.now(); hearShelf(Array.from({ length: 30 }, (_, i) => `some odd phrase number ${i}`).join(' | ')); const a = performance.now() - t0, t1 = performance.now(); hearShelf(Array.from({ length: 30 }, (_, i) => `some odd phrase number ${i}`).join(' | ')); return [a, performance.now() - t1]; }); check('thirty strangers are heard out in good time, and the second pass is free', slow[0] < 6000 && slow[1] < 200, slow);

  /* ---------- the way in ---------- */
  await st(() => { S.addFrom = 'you'; setView('build'); }); check('Add has the door', await p.isVisible('#voiceb') && await p.innerText('#voiceb') === 'Say your shelf');
  await p.click('#voiceb'); const intro = await p.innerText('.voicesheet'); check('before the microphone, it says who hears it', /usually Apple or Google/.test(intro) && /We never get the recording/.test(intro) && !BAD.test(intro) && await st(() => __recs === 0), intro);
  await p.click('[data-vgo]'); check('one tap and it listens, in English, without stopping, with the words as they come', await st(() => __log[0] === 'en-US,true,true') && /listening/i.test(await p.innerText('.vtop')));
  await st(() => __rec.say([['umm project hail mary'], ['a man called oveh'], ['banana telephone seven'], ['harry potter'], ['gone girl and then', false]])); await W(200);
  const rows = () => st(() => [...document.querySelectorAll('.vrow .t')].map(x => x.textContent)); check('rows land while they talk', (await rows()).join() === 'Project Hail Mary,A Man Called Ove', await rows());
  await W(1100); check('a silence ends a title even when the phone never says so', (await rows()).includes('Gone Girl'), await rows());
  check('a doubt is a question, and a stranger is shown as said', /Did you mean/.test(await p.innerText('[data-vasks]')) && /We could not place these/i.test(await p.innerText('[data-vasks]')) && /banana telephone seven/.test(await p.innerText('[data-vasks]')));
  await p.click('.vrow:first-child .vx'); check('× takes one off', !(await rows()).includes('Project Hail Mary')); await st(() => __rec.say([['umm project hail mary'], ['a man called oveh'], ['banana telephone seven'], ['harry potter'], ['gone girl'], ['the seven husbands of evelyn hugo']])); await W(700); check('…and it stays off as more is heard', !(await rows()).includes('Project Hail Mary') && (await rows()).includes('The Seven Husbands of Evelyn Hugo'), await rows());
  await p.click('.vask [data-vg="0"]'); check('Yes puts it on the list', (await rows()).some(x => /Harry Potter/.test(x)), await rows());
  await st(() => __rec.end()); await W(120); check('the browser stops by itself, and it carries on', await st(() => __recs === 2 && document.querySelector('.vlive') !== null) && (await rows()).length === 4, await rows());
  await st(() => __rec.say([['stoner']])); await W(150); check('what was said before the break is still there', (await rows()).length === 5);
  await p.click('.vask [data-vfind]'); await p.fill('.vfind input', 'normal people'); await p.waitForSelector('.vfind [data-vr]'); await p.click('.vfind [data-vr="0"]'); check('a stranger can be looked for, right there', (await rows()).includes('Normal People') && !/banana/.test(await p.innerText('[data-vasks]')), await rows());
  await st(() => { window.__late = [['stoner'], ['educated']]; }); await p.click('[data-vdone]'); await p.waitForFunction(() => /We heard/.test(document.querySelector('.triage h2')?.textContent || ''), null, { timeout: 30000 });
  const end = await p.innerText('.triage h2'); check('Done closes with what came of it, late words included', /^We heard about 7 titles\. We matched them all\.$/.test(end), end);
  const tri = await st(() => [...document.querySelectorAll('.trow')].map(r => [r.querySelector('.t').textContent, r.querySelector('.seg [aria-pressed="true"]')?.textContent || 'known'].join(':'))); check('read is where each one starts, and a book already read is not asked about', tri.filter(x => /:Read it$/.test(x)).length === 6 && tri.includes('Stoner:known'), tri);
  const before = await st(() => [rankAll().length, S.saved.length]); await p.click('.trow:nth-child(2) [data-d="want"]'); await p.click('#applyb'); await W(200); check('added', (await st(() => [rankAll().length, S.saved.length])).join() === [before[0] + 5, before[1] + 1].join(), await p.innerText('.toast'));
  await p.click('.toast .undob'); await W(150); check('and undone, all of it', (await st(() => [rankAll().length, S.saved.length])).join() === before.join());

  /* ---------- the ways it can go wrong ---------- */
  const talk = async () => { await put(); await st(() => voiceFlow(repaintHere)); }, toast = () => st(() => document.querySelector('.toast')?.textContent || ''), doors = () => st(() => document.querySelectorAll('.doorchips > *').length === 3);
  await talk(); await st(() => __rec.fail('not-allowed')); await W(60); check('no permission: one warm line and three other doors', /We can't hear you/.test(await p.innerText('.voicesheet')) && await doors() && !BAD.test(await p.innerText('.voicesheet')));
  await p.click('[data-vphoto]'); check('…and the doors open', /Show us your books/.test(await p.innerText('.sheet')));
  await talk(); await st(() => __rec.fail('audio-capture')); await W(60); check('no microphone: said plainly', /can't find a microphone/.test(await p.innerText('.voicesheet')) && await doors()); await p.click('[data-vsearch]'); check('search is one of them', await st(() => S.view === 'build' && document.activeElement.id === 'q'));
  await talk(); await st(() => { __rec.say([['stoner']]); __rec.fail('network'); }); await W(80); check('the connection drops: paused, said so, nothing lost', /lost the connection/.test(await p.innerText('.vtop')) && await p.isVisible('[data-vagain]') && (await rows()).length === 1 && !await p.$('.vlive')); const n0 = await st(() => __recs); await p.click('[data-vagain]'); check('Keep talking goes on', await st(() => __recs) === n0 + 1 && !!await p.$('.vlive') && (await rows()).length === 1);
  await st(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; }); await W(60); check('leaving the page closes the microphone', /while you were away/.test(await p.innerText('.vtop')) && await st(() => !__rec.up));
  await p.click('.sheetx'); check('× is never silent', await toast() === 'Nothing added.');
  await put(); await st(() => { window.__die = true; voiceFlow(repaintHere); }); await W(1900); check('a listener that keeps dying is not restarted for ever', await st(() => { const n = __recs; window.__die = false; return n; }) < 60 && /stopped by itself/.test(await p.innerText('.vtop')));
  await talk(); await p.click('[data-vdone]'); await p.waitForSelector('.voicesheet [data-vgo]'); check('nothing heard: try again, or another door', /didn't catch any titles/.test(await p.innerText('.voicesheet')) && await doors());
  await talk(); await st(() => __rec.say([['circe'.repeat(1)]])); await W(80); await st(() => history.back()); await W(300); check('Back closes it and lets go of the microphone', !await p.$('.voicesheet') && await st(() => __aborted === true || !__rec.up));
  state.down = true; await talk(); await st(() => __rec.say([['stoner'], ['the seven husbands of evelyn hugo']])); await W(100); await p.click('[data-vdone]'); await p.waitForFunction(() => /We heard/.test(document.querySelector('.triage h2')?.textContent || ''), null, { timeout: 40000 }); check('Open Library is out: it ends, says so, and the phrase can still be searched', /We heard about 2 titles\. We matched 1\./.test(await p.innerText('.triage h2')) && /isn't answering/.test(await p.innerText('#missline')) && await p.isVisible('.vleft [data-vfind]')); state.down = false;
  await p.click('.sheetx'); check('closing the sorting says what came of it', await toast() === 'Nothing added.');
  asked.length = 0; await talk(); await st(() => __rec.say([['quilting for otters'], ['the one about the blue whale and the piano tuner'], ['one two three four five six seven eight nine ten eleven']])); await W(700); check('a book hardly anyone has read is asked about, not added', !(await rows()).length && /Quilting for Otters/.test(await p.innerText('[data-vasks]')), await p.innerText('[data-vasks]')); check('only what sounds like a title is looked up', asked.every(q => /quilting/.test(q)), asked);
  await talk(); await st(() => __rec.say([['a', true, 0], ['a man', true, 0], ['a man called ove', true, 0]])); await W(100); check('an Android that repeats itself is heard once', (await rows()).join() === 'A Man Called Ove' && !await p.$('.vask'), await rows());
  for(const th of ['dark', 'light']) for(const w of [320, 375, 390]){ await p.setViewportSize({ width: w, height: 600 }); await talk(); await st(t => { setTheme(t); __rec.say([['project hail mary'], ['harry potter'], ['banana telephone seven'], ['tomorrow and tomorrow and tomorrow']]); }, th); await W(150);
    check(`${w} ${th}: nothing spills, every button can be hit, Done is in view`, await st(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.voicesheet .vx, .voicesheet .vguess')].every(x => x.getBoundingClientRect().height >= 43.5) && [...document.querySelectorAll('.voicesheet .inner *')].every(x => x.getBoundingClientRect().right <= innerWidth) && document.querySelector('[data-vdone]').getBoundingClientRect().bottom <= innerHeight), await st(() => [document.documentElement.scrollWidth, [...document.querySelectorAll('.voicesheet .vx, .voicesheet .vguess')].map(x => x.getBoundingClientRect().height).join(), document.querySelector('[data-vdone]').getBoundingClientRect().bottom, [...document.querySelectorAll('.voicesheet .inner *')].filter(x => x.getBoundingClientRect().right > innerWidth).map(x => x.className)])); }
  await open({ ears: false }); await st(() => { S.tab = 'you'; render(); }); await p.click('#voiceb2'); check('a browser that cannot listen says so and points elsewhere', /We can't listen in this browser/.test(await p.innerText('.voicesheet')) && await doors());

  console.log(checks.join('\n')); console.log('ERRORS', errors);
  await br.close(); srv.close(); process.exit(errors.length || checks.some(c => c.startsWith('FAIL')) ? 1 : 0);
})().catch(e => { console.log(checks.join('\n')); console.error('FATAL', e, errors); process.exit(2); });
