/* The shelf is the reader's. Served the way the site is (service worker and all), then: a launch
   with no network, a launch where the second shelf fails, two tabs at once, a full phone, an
   update that lands mid-sentence, and the way back for books an old version lost. */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const MIME = { html:'text/html', js:'text/javascript', css:'text/css', json:'application/json', svg:'image/svg+xml', png:'image/png', webmanifest:'application/manifest+json' };
const checks = [], errors = [];
const check = (n, ok, more) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${n}${ok || more === undefined ? '' : ' :: ' + JSON.stringify(more)}`);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const serve = (st = {}) => new Promise(done => { const srv = http.createServer((q, s) => {
  const p = decodeURIComponent(q.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
  if(p === 'catalog2.json' && st.fail){ if(st.fail === 'html'){ s.writeHead(200, {'content-type':'text/html'}); return s.end('<html>Sign in to the wifi</html>'); } if(st.fail === 'empty'){ s.writeHead(200, {'content-type':'application/json'}); return s.end('[]'); } s.writeHead(503); return s.end(); }
  let d; try { d = fs.readFileSync(path.join(ROOT, p)); } catch(e){ s.writeHead(404); return s.end(); }
  // the worker registers on https only: here, on localhost too
  if(p === 'app.js') d = String(d).replace('location.protocol === "https:"', 'true').replace(/const VERSION = \d+/, m => st.ver ? 'const VERSION = ' + st.ver : m);
  if(p === 'sw.js') d = String(d).replace(/handed-shell-v\d+/, m => st.ver ? 'handed-shell-v' + st.ver : m);
  s.writeHead(200, { 'content-type': MIME[p.split('.').pop()] || 'application/octet-stream', 'cache-control': 'max-age=600' }); s.end(d);
}); srv.listen(0, () => done({ srv, st, url: `http://localhost:${srv.address().port}/` })); });

(async () => {
  const br = await chromium.launch();
  const open = async (st, sw = 'allow') => { const s = await serve(st), ctx = await br.newContext({ viewport:{ width:390, height:844 }, serviceWorkers: sw });
    await ctx.route(u => u.hostname !== 'localhost', r => r.abort());
    const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message)); await page.goto(s.url); await up(page); return { ...s, ctx, page }; };
  const up = p => p.waitForFunction(() => { try { return SHELVED_ALL && !!document.querySelector('.view'); } catch(e){ return false; } }, null, { timeout: 30000 });
  const shelve = p => p.evaluate(() => { const c = CATALOG.filter(b => !CURATED.has(b.id)).map(b => b.id);
    S = Object.assign(freshState(), { view:'main', tab:'you', salt:'abc', lastVisit: todayKey(), askSeen: ASKS.map(a => a.id), noteTaught: true, hintOver: true, lossChecked: 26,
      tiers:{ loved: c.slice(0, 20), fine: c.slice(20, 50), nope: c.slice(50, 60) }, saved: c.slice(60, 80), reading: { [c[81]]: { d: 1 } }, passes: c.slice(90, 95),
      notes:{ [c[1]]: { text:'I read this one twice and lent it to my brother.', d: 1 } } });
    rebuildProfile(); render(); saveNow(); });
  const kept = p => p.evaluate(() => { const r = JSON.parse(localStorage.getItem('folio-v1')); return [r.tiers.loved.length, r.tiers.fine.length, r.tiers.nope.length, r.saved.length, Object.keys(r.reading).length, r.passes.length, Object.keys(r.notes).length].join(); });
  const WHOLE = '20,30,10,20,1,5,1';
  const tap = async p => { for(const t of ['discover', 'saved', 'you']){ await p.click(`[data-tab="${t}"]`); await p.waitForTimeout(120); } await p.waitForTimeout(400); };

  // ---------- no network at all ----------
  { const t = await open({}); await sleep(1500); await shelve(t.page);
    const held = await t.page.evaluate(async () => { const o = {}; for(const k of await caches.keys()) o[k] = (await (await caches.open(k)).keys()).map(r => new URL(r.url).pathname); return o; });
    check('the second shelf is cached on the first visit, in a cache of its own', (held['handed-catalog-v1'] || []).includes('/catalog2.json'), Object.keys(held));
    t.srv.closeAllConnections(); t.srv.close(); await t.ctx.setOffline(true);
    await t.page.reload(); await up(t.page); await sleep(500);
    check('an offline launch has the whole catalog', await t.page.evaluate(() => CATALOG.length > 5000 && SHELF2_OK));
    await tap(t.page); check('and every shelf is as it was', await kept(t.page) === WHOLE, await kept(t.page));
    await t.ctx.close(); }

  // ---------- the second shelf fails ----------
  for(const how of ['503', 'html', 'empty']){
    const t = await open({}, 'block'); await shelve(t.page); t.st.fail = how;
    const warm = await t.ctx.newCDPSession(t.page); await warm.send('Network.clearBrowserCache');
    await t.page.reload(); await up(t.page); await tap(t.page);
    check(`a launch where the second shelf fails (${how}) keeps every book`, await kept(t.page) === WHOLE && await t.page.evaluate(() => !SHELF2_OK), await kept(t.page));
    check(`and still shows them by name (${how})`, await t.page.locator('#rank .rowb').count() === 50, await t.page.locator('#rank .rowb').count());
    if(how === '503'){ t.st.fail = null; await t.page.evaluate(() => dispatchEvent(new Event('online'))); await t.page.waitForFunction(() => SHELF2_OK);
      await sleep(400); check('the shelf arrives when the network does, without a reload', await t.page.evaluate(() => CATALOG.length > 5000) && await kept(t.page) === WHOLE); }
    await t.ctx.close(); t.srv.close(); }

  // ---------- the rule behind it ----------
  { const t = await open({}, 'block'); const p = t.page; await shelve(p);
    const r = await p.evaluate(() => { const gone = S.tiers.loved.slice(0, 15), held = gone.map(id => [id, BY[id]]); gone.forEach(id => delete BY[id]); const n = rankAll().length; pruneGhosts(); const after = rankAll().length; held.forEach(([id, b]) => BY[id] = b); return [n, after]; });
    check('no clean-up may take more than a fifth of the ranking', r[0] === 60 && r[1] === 60, r);
    const s = await p.evaluate(() => { S.tiers.fine.push('no-such-book'); pruneGhosts(); return S.tiers.fine.includes('no-such-book'); });
    check('one true stray is still cleared', !s);

    // ---------- what an old version lost ----------
    await p.evaluate(() => { const c = S.tiers.loved.slice(); S.compLog = [[c[0], c[1]], [c[1], c[2]], [c[2], c[3]]]; S.savedMeta = { [S.saved[0]]: { from:'For you', t: 1 } }; S.shelvedAt = { [S.tiers.fine[0]]: 1, [S.tiers.fine[1]]: 1 };
      window.__ids = [c[1], c[2], S.saved[0], S.tiers.fine[0]]; S.tiers.loved = S.tiers.loved.filter(id => id !== c[1] && id !== c[2]); S.saved = S.saved.slice(1); S.tiers.fine = S.tiers.fine.slice(1); delete S.lossChecked; S.notes = {}; saveNow(); });
    const ids = await p.evaluate(() => __ids); await p.reload(); await up(p); await p.waitForSelector('.lostbar');
    check('lost books are found and offered', /We found 3 books that went missing in an update\. Put them back\?/.test(await p.textContent('.lostbar')), await p.textContent('.lostbar'));
    await p.click('[data-lostsee]'); check('the unsure one is offered apart, and left out', await p.locator('.lostrow').count() === 4 && await p.locator('.lostrow[aria-pressed="true"]').count() === 3);
    await p.click('[data-putback]'); await p.waitForTimeout(200);
    let q = await p.evaluate(i => ({ a: S.tiers.loved.indexOf(i[1]) - S.tiers.loved.indexOf(i[0]), sav: S.saved.includes(i[2]), m: S.tiers.fine.includes(i[3]), seed: S.seeded[i[0]], n: S.tiers.loved.length, lost: !!S.lost }), ids);
    check('they go back in the band and order their duels say, marked as settling', q.a === 1 && q.n === 20 && q.seed === 2 && q.sav && !q.m && !q.lost, q);
    await p.click('.toast .undob'); q = await p.evaluate(i => [S.tiers.loved.includes(i[0]), !!S.lost, !!document.querySelector('.lostbar')], ids); check('with a way back', !q[0] && q[1] && q[2], q);
    await p.click('[data-lostlater]'); await p.click('#settingsb'); await p.click('[data-page="data"], [data-go="data"], .setdoor:nth-of-type(3)').catch(() => {}); check('and Not now leaves the offer in Settings', await p.evaluate(() => { SET_PAGES.data(); return !!document.querySelector('.sheet [data-lostsee]'); }));
    await t.ctx.close(); t.srv.close(); }

  // ---------- two tabs ----------
  { const t = await open({}, 'block'); const a = t.page; await shelve(a); const b = await t.ctx.newPage(); b.on('pageerror', e => errors.push(e.message)); await b.goto(t.url); await up(b);
    const ids = await a.evaluate(() => S.tiers.loved.slice(0, 6));
    await a.evaluate(i => saveNote(i[2], 'Written in the first tab.', ''), ids); await b.evaluate(i => saveNote(i[3], 'Written in the second tab.', ''), ids); await sleep(400);
    await a.evaluate(i => { removeBook(i[5]); saveNow(); }, ids); await b.evaluate(i => { reverdict(BY[i[4]], 'nope'); saveNow(); }, ids); await sleep(500);
    const s = await a.evaluate(() => JSON.parse(localStorage.getItem('folio-v1')));
    check('notes written in two tabs both survive', s.notes[ids[2]]?.text === 'Written in the first tab.' && s.notes[ids[3]]?.text === 'Written in the second tab.', Object.keys(s.notes));
    check('so do a removal in one and a verdict in the other', !s.tiers.loved.includes(ids[5]) && s.tiers.nope.includes(ids[4]) && !s.tiers.loved.includes(ids[4]) && s.tiers.loved.length === 18, s.tiers.loved.length);
    check('both tabs hold the same shelf', await a.evaluate(() => JSON.stringify([S.tiers, S.notes])) === await b.evaluate(() => JSON.stringify([S.tiers, S.notes])));
    // a tab that never heard the event (frozen in the background) still looks before it writes
    await a.evaluate(() => { const r = JSON.parse(localStorage.getItem('folio-v1')); r.notes['dune'] = { text:'From a third place.', d: 9e12 }; localStorage.setItem('folio-v1', JSON.stringify(r)); });
    await a.evaluate(i => { S.owned[i[0]] = 1; saveNow(); }, ids); check('a late save never rolls back a newer one', await a.evaluate(i => { const r = JSON.parse(localStorage.getItem('folio-v1')); return !!r.notes.dune && !!r.owned[i[0]]; }, ids));
    await b.close();

    // ---------- drafts, and a deleted note ----------
    await a.evaluate(i => noteSheet(BY[i[0]]), ids); await a.fill('.sheet [data-notetext]', 'Half a thought'); await a.click('.sheetveil', { position:{ x: 20, y: 10 } });
    check('a tap outside closes the sheet', !await a.$('.sheet')); await a.evaluate(i => noteSheet(BY[i[0]]), ids);
    check('and the words are there when it opens again', await a.inputValue('.sheet [data-notetext]') === 'Half a thought' && /as you left it/.test(await a.textContent('.sheet')));
    await a.click('[data-keepnote]'); check('keeping it clears the draft', await a.evaluate(i => S.notes[i[0]].text === 'Half a thought' && !localStorage.getItem('handed-drafts'), ids));
    await a.evaluate(i => noteSheet(BY[i[0]]), ids); await a.click('[data-delnote]'); check('a deleted note is gone', await a.evaluate(i => !S.notes[i[0]], ids)); await a.click('.toast .undob'); check('and Undo brings it back', await a.evaluate(i => S.notes[i[0]]?.text === 'Half a thought', ids));

    // ---------- a full phone ----------
    const full = await a.evaluate(i => { const real = Storage.prototype.setItem; Storage.prototype.setItem = function(k, v){ if(k === 'folio-v1') throw new DOMException('full', 'QuotaExceededError'); return real.call(this, k, v); };
      noteSheet(BY[i[1]]); const f = document.querySelector('.sheet [data-notetext]'); f.value = 'Too big to keep'; f.dispatchEvent(new Event('input')); document.querySelector('[data-keepnote]').click();
      return new Promise(r => setTimeout(() => { Storage.prototype.setItem = real; r({ open: !!document.querySelector('.sheet'), toast: document.querySelector('.toast')?.textContent || '' }); }, 120)); }, ids);
    check('a save that fails says so, and never says Kept', full.open && /out of room/.test(full.toast) && !/Kept/.test(full.toast), full);
    await t.ctx.close(); t.srv.close(); }

  // ---------- an update in the middle of a sentence ----------
  { const t = await open({ ver: 90 }); await sleep(1200); await shelve(t.page); await t.page.reload(); await up(t.page);
    await t.page.evaluate(() => noteSheet(BY[S.tiers.loved[0]])); await t.page.fill('.sheet [data-notetext]', 'Still typing this');
    t.st.ver = 91; await t.page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update())); await sleep(3000);
    check('an update waits while a note is open', await t.page.evaluate(() => VERSION === 90 && document.querySelector('.sheet [data-notetext]')?.value === 'Still typing this'));
    await t.page.click('.sheetx'); await t.page.waitForFunction(() => { try { return VERSION === 91 && SHELVED_ALL; } catch(e){ return false; } }, null, { timeout: 15000 }).catch(() => {});
    check('then swaps in once it closes, with the new files and the draft', await t.page.evaluate(() => VERSION === 91 && /Still typing this/.test(localStorage.getItem('handed-drafts') || '')));
    check('and the catalog cache came through the update', await t.page.evaluate(async () => !!await (await caches.open('handed-catalog-v1')).match('catalog2.json')) && await kept(t.page) === WHOLE);
    await t.ctx.close(); t.srv.close(); }

  await br.close();
  check('no page errors', !errors.length, errors);
  const f = checks.filter(c => c.startsWith('FAIL')).length;
  console.log(checks.join('\n')); console.log(`${checks.length - f}/${checks.length} passed`); process.exit(f ? 1 : 0);
})().catch(e => { console.log(checks.join('\n')); console.error('FATAL', e, errors); process.exit(2); });
