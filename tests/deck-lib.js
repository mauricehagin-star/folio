/* shared rig for deck-smoke and deck-shots */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const APPDIR = process.env.APPDIR || '/home/user/folio';
const MIME = {html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',
  svg:'image/svg+xml',webmanifest:'application/manifest+json'};
const srv = http.createServer((req,res) => {
  let p = path.join(APPDIR, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/,'') || 'index.html');
  if(p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e,d) => { if(e){res.writeHead(404);res.end();return}
    res.writeHead(200, {'content-type': MIME[p.split('.').pop()]||'application/octet-stream'}); res.end(d); });
});
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==', 'base64');
const cors = {'access-control-allow-origin':'*'};
async function wire(page, { live = false } = {}){
  await page.route('**/images.gr-assets.com/**', r => r.fulfill({contentType:'image/jpeg', body: JPEG}));
  await page.route('**/www.googleapis.com/**', r => r.fulfill({contentType:'application/json', headers:cors, body:'{"items":[]}'}));
  await page.route('**/rss.applemarketingtools.com/**', r => r.fulfill({contentType:'application/json', headers:cors, body:'{"feed":{"results":[]}}'}));
  if(live) return;
  await page.route('**/covers.openlibrary.org/**', r => r.abort());
  await page.route('**/openlibrary.org/**', r => { const u = r.request().url();
    r.fulfill({contentType:'application/json', headers:cors,
      body: u.includes('ratings') ? '{"summary":{"average":null,"count":0},"counts":{}}'
        : u.includes('search') ? '{"docs":[]}' : u.includes('trending') ? '{"works":[]}' : '{}'}); });
}
module.exports = { chromium, srv, wire, path, fs };
