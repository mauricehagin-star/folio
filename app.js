/* Folio — a real, installable book-taste app. Plain JS, no build step.
   Real: Open Library search + covers, Goodreads CSV import, pairwise stack-ranking,
   localStorage persistence. Recommendations draw on a curated catalog with real
   Goodreads rating distributions plus anything you add. */
"use strict";

const APP = "Folio";
const app = document.getElementById("app");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let CATALOG = [], BY = {};

/* ---------- state ---------- */
function freshState(){
  return { view:"intro", tab:"discover", retView:null,
    extra:{},                                   // user-added books (from search / import)
    tiers:{ loved:[], fine:[], nope:[] },       // the stack rank: ordered ids, best first
    seeded:{},                                  // id -> true when placed by import, not by duels
    pending:null,                               // {id, tier, lo, hi, asked} mid-placement
    compLog:[],                                 // [[winnerId, loserId]] every comparison ever made
    saved:[], passes:[], savedMeta:{},
    lifeAns:[], lifeNote:"", askSeen:[],
    tagW:{}, lifeW:{}, ax:[0.5,0.5,0.5,0.5],
    mode:"foryou", genre:null, deck:[], deckPos:0, hunches:[],
    tasteTitle:"", sinceTitle:0, grImported:false,
  };
}
let S = freshState();

const GENRES = [["literary","Literary"],["sci-fi","Sci-fi"],["fantasy","Fantasy"],["mystery","Mystery"],
  ["thriller","Thriller"],["romance","Romance"],["historical","Historical"],["nonfiction","Nonfiction"],
  ["memoir","Memoir"],["horror","Horror"],["classic","Classics"]];

/* ---------- the counter's questions (life context, one card at a time) ---------- */
const ASKS = [
  { id:"offhours", q:"When you're not reading, where would we find you?", a:[
    { label:"Training for something", tags:["adventure","survival","memoir","nonfiction"], line:"you're training for something" },
    { label:"Building something at work", tags:["big-ideas","economics","psychology","nonfiction"], line:"you're building something at work" },
    { label:"Out in the wild", tags:["nature","adventure","science"], line:"your weekends happen outdoors" },
    { label:"Feeding people", tags:["heartwarming","family-saga","funny","contemporary"], line:"you'd rather be feeding people" },
  ]},
  { id:"tool", q:"Sometimes a book is a tool. What should one do for you right now?", a:[
    { label:"Coach me", tags:["psychology","big-ideas","memoir","nonfiction"], line:"you asked for a book that coaches" },
    { label:"Teach me some history", tags:["history","historical","war","biography"], line:"you asked to be taught some history" },
    { label:"Explain how the world works", tags:["science","economics","big-ideas","nonfiction"], line:"you want the world explained" },
    { label:"Carry me somewhere else", tags:["fantasy","adventure","epic"], line:"you asked to be carried somewhere else" },
  ]},
  { id:"when", q:"Honestly — when does the reading actually happen?", a:[
    { label:"Twenty minutes before sleep", tags:[], line:"you read in short sittings", ax:[3,-.08] },
    { label:"Long weekend stretches", tags:["epic"], line:"you read in long stretches", ax:[3,.08] },
    { label:"Planes and trains", tags:["adventure","thriller"], line:"you read on planes and trains" },
    { label:"With a pencil in hand", tags:["literary","philosophical","classic"], line:"you read with a pencil in hand" },
  ]},
];
const NOTE_BRIDGE = [
  [/triathl|marathon|cycling|running|climb|swim|train/i, ["adventure","survival","memoir","nonfiction"]],
  [/startup|business|founder|invest|product|career/i, ["big-ideas","economics","psychology","nonfiction"]],
  [/history/i, ["history","historical","war","biography"]],
  [/science|space|physics/i, ["science","sci-fi","big-ideas"]],
  [/cook|food|garden/i, ["heartwarming","charming","contemporary"]],
  [/hik|camp|outdoor|mountain|nature/i, ["nature","adventure","science"]],
  [/kid|parent|family/i, ["family","motherhood","family-saga"]],
];

/* ---------- persistence ---------- */
let saveT = null;
function persist(){
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try {
      const { tagW, lifeW, ...keep } = S;
      localStorage.setItem("folio-v1", JSON.stringify(keep));
    } catch(e){}
  }, 250);
}
function restore(){
  try {
    const raw = localStorage.getItem("folio-v1");
    if(!raw) return;
    const r = JSON.parse(raw);
    if(r && r.tiers) S = Object.assign(freshState(), r);
  } catch(e){}
}

/* ---------- helpers ---------- */
function hash32(s){ let h = 7; for(const c of String(s)) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0; return Math.abs(h); }
function stars(r){ const f = Math.round(r || 0); return "★".repeat(f) + "☆".repeat(5-f); }
function fmtCount(n){ return n >= 1e6 ? (n/1e6).toFixed(1)+"M" : n >= 1e3 ? Math.round(n/1e3)+"K" : String(n || 0); }
function toast(msg){
  document.querySelectorAll(".toast").forEach(t => t.remove());
  const t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
  app.appendChild(t); setTimeout(() => t.remove(), 2400);
}
const SPINE_COLORS = [
  ["#1F4A38","#143327"],["#6E2B26","#4E1D1A"],["#2C3A58","#1E2A42"],["#7A5A1E","#5C4315"],
  ["#4A2E4D","#362039"],["#2A3439","#1C2428"],["#5B3A29","#42291D"],["#44503A","#303A29"],
];
function coverUrl(b, size="L"){
  if(b.cover_i) return `https://covers.openlibrary.org/b/id/${b.cover_i}-${size}.jpg`;
  if(b.isbn13)  return `https://covers.openlibrary.org/b/isbn/${b.isbn13}-${size}.jpg?default=false`;
  return null;
}
function cover(b, cls=""){
  const [c1, c2] = SPINE_COLORS[hash32(b.id) % SPINE_COLORS.length];
  const u = coverUrl(b);
  return `<span class="covw ${cls}" style="background:linear-gradient(165deg,${c1},${c2})">
    <span class="covt"><b>${esc(b.title)}</b><i>${esc(b.author)}</i></span>
    ${u ? `<img src="${esc(u)}" alt="Cover of ${esc(b.title)}" loading="lazy">` : ""}</span>`;
}
document.addEventListener("error", e => {
  const t = e.target;
  if(t && t.tagName === "IMG" && t.closest && t.closest(".covw")) t.remove();
}, true);
/* Real store links, ordered cheapest-first (used sellers, then new).
   For books the ISBN-10 is Amazon's ASIN, so /dp/{isbn10} is a direct product page.
   AFF holds affiliate tags — fill in later, links work without them. */
const AFF = { amazon: "" };   // e.g. "folio0a-20" once the affiliate account exists
function isbn10of(b){
  if(b.isbn10) return b.isbn10;
  const s = b.isbn13;
  if(!s || !/^978\d{10}$/.test(s)) return null;
  const core = s.slice(3, 12); let sum = 0;
  for(let i = 0; i < 9; i++) sum += (10 - i) * +core[i];
  const r = (11 - sum % 11) % 11;
  return core + (r === 10 ? "X" : r);
}
function buyLinks(b){
  const i13 = b.isbn13, i10 = isbn10of(b);
  const q = encodeURIComponent(b.title + " " + (b.author || ""));
  const amz = i10 ? `https://www.amazon.com/dp/${i10}` : `https://www.amazon.com/s?k=${i13 || q}`;
  return [
    { name:"AbeBooks", note:"used · usually the cheapest copy",
      url: i13 ? `https://www.abebooks.com/servlet/SearchResults?isbn=${i13}&sortby=17` : `https://www.abebooks.com/servlet/SearchResults?kn=${q}&sortby=17` },
    { name:"ThriftBooks", note:"used · ships cheap",
      url:`https://www.thriftbooks.com/browse/?b.search=${i13 || q}` },
    { name:"Amazon", note:"new · fast shipping",
      url: AFF.amazon ? amz + (amz.includes("?") ? "&" : "?") + "tag=" + AFF.amazon : amz },
    { name:"Bookshop.org", note:"new · supports local bookshops",
      url:`https://bookshop.org/search?keywords=${i13 || q}` },
  ];
}
function libraryLink(b){
  return `https://search.worldcat.org/search?q=${encodeURIComponent(b.title + " " + (b.author || ""))}`;
}
function modeLabel(){
  return S.mode === "surprise" ? "Surprise me"
    : S.mode === "genre" && S.genre ? (GENRES.find(g => g[0] === S.genre)?.[1] || "the shelves")
    : "For you";
}

/* ---------- the stack rank ---------- */
const TIER_LABEL = { loved:"Loved", fine:"Fine", nope:"Not for me" };
function rankAll(){ return [...S.tiers.loved, ...S.tiers.fine, ...S.tiers.nope]; }
function readSet(){ return new Set(rankAll()); }
function overallRank(id){ return rankAll().indexOf(id) + 1; }
function known(id){ return readSet().has(id) || S.saved.includes(id) || S.passes.includes(id); }

/* Place a book in its tier with pairwise duels — binary insertion, log2(n) questions. */
function beginPlace(id, tier, retView){
  // leaving any previous home
  for(const t of Object.keys(S.tiers)) S.tiers[t] = S.tiers[t].filter(x => x !== id);
  S.saved = S.saved.filter(x => x !== id);
  delete S.seeded[id];
  const arr = S.tiers[tier];
  if(!arr.length){ arr.push(id); afterPlace(id, retView); return; }
  S.pending = { id, tier, lo:0, hi:arr.length, asked:0, retView };
  setView("place");
}
function afterPlace(id, retView){
  S.pending = null;
  rebuildProfile(); refreshTasteTitle(); persist();
  const r = overallRank(id), n = rankAll().length;
  toast(`${BY[id]?.title || "It"} lands at #${r} of ${n} on your shelf`);
  if(retView === "build") setView("build");
  else { S.view = "main"; render(); }
}

/* ---------- taste engine ---------- */
function rebuildProfile(){
  const tw = {}; let ax = [0,0,0,0], n = 0;
  const add = (b, w, axw) => { if(!b) return;
    (b.tags || []).forEach(t => tw[t] = (tw[t]||0) + w);
    if(axw && b.axes){ ax = ax.map((v,i) => v + b.axes[i]*axw); n += axw; } };
  const weigh = (ids, hi, lo, axw) => ids.forEach((id, i) => {
    const w = ids.length === 1 ? hi : hi - (hi - lo) * (i / (ids.length - 1));
    add(BY[id], w, axw ? Math.max(0, w) * axw : 0);
  });
  weigh(S.tiers.loved, 1.7, 1.0, .7);
  weigh(S.tiers.fine, 0.6, 0.2, .25);
  weigh(S.tiers.nope, -0.7, -1.1, 0);
  S.compLog.slice(-12).forEach(([w,l]) => { add(BY[w], .35, .3); add(BY[l], -.1, 0); });
  S.saved.forEach(id => add(BY[id], .9, .5));
  S.passes.forEach(id => add(BY[id], -.5, 0));
  S.ax = n ? ax.map(v => Math.min(1, Math.max(0, v/n))) : [0.5,0.5,0.5,0.5];
  const lw = {};
  S.lifeAns.forEach(a => a.tags.forEach(t => lw[t] = (lw[t]||0) + .7));
  if(S.lifeNote) NOTE_BRIDGE.forEach(([re, tags]) => { if(re.test(S.lifeNote)) tags.forEach(t => lw[t] = (lw[t]||0) + .7); });
  Object.entries(lw).forEach(([t,v]) => tw[t] = (tw[t]||0) + v);
  S.lifeAns.forEach(a => { if(a.ax) S.ax[a.ax[0]] = Math.min(1, Math.max(0, S.ax[a.ax[0]] + a.ax[1])); });
  S.lifeW = lw; S.tagW = tw;
}
function score(b, {wild=false, mood=null} = {}){
  let target = S.ax;
  if(mood) target = [mood.heavy ?? S.ax[0], S.ax[1], S.ax[2], mood.slow ?? S.ax[3]];
  const axes = b.axes || [0.5,0.5,0.5,0.5];
  const sim = 1 - (Math.abs(axes[0]-target[0]) + Math.abs(axes[1]-target[1])*0.8 +
                   Math.abs(axes[2]-target[2]) + Math.abs(axes[3]-target[3])*0.6) / 3.4;
  const tagsHit = (b.tags||[]).reduce((a,t) => a + (S.tagW[t]||0), 0);
  const tagScore = Math.tanh(tagsHit / 3);
  const lifeHit = (b.tags||[]).reduce((a,t) => a + (S.lifeW?.[t]||0), 0);
  const lifeScore = Math.tanh(lifeHit / 2) * 0.7;
  const prior = ((b.rating || 3.9) - 3.9) * 0.35;
  return wild ? sim*1.45 - Math.max(0,tagScore)*1.1 + prior + lifeScore*0.5
              : sim*1.0 + tagScore*0.85 + prior + lifeScore;
}
function buildDeck(){
  rebuildProfile();
  let pool = CATALOG.filter(b => !known(b.id));
  if(S.mode === "genre" && S.genre) pool = pool.filter(b => b.tags.includes(S.genre));
  const wild = S.mode === "surprise";
  const scored = pool.map(b => [score(b, {wild}), b]).sort((a,z) => z[0]-a[0]);
  let deck = scored.slice(0, 24).map(x => x[1].id);
  if(S.mode === "foryou" && deck.length > 2){
    const overlap = id => BY[id].tags.reduce((a,t) => a + Math.max(0, S.tagW[t]||0), 0);
    const i0 = deck.slice(0, 6).map((id,i) => [overlap(id), i]).sort((a,z) => z[0]-a[0])[0][1];
    if(i0 > 0){ const [lead] = deck.splice(i0, 1); deck.unshift(lead); }
  }
  S.hunches = [];
  if(S.mode !== "genre" && deck.length > 8){
    const near = b => (b.axes||[0.5,0.5,0.5,0.5]).reduce((a,v,i) => a + Math.abs(v - S.ax[i]), 0) <= 0.75
      && (b.tags||[]).some(t => (S.tagW[t]||0) > 0);
    const wpool = pool.filter(near);
    const wilds = (wpool.length > 6 ? wpool : pool).map(b => [score(b,{wild:true}), b]).sort((a,z) => z[0]-a[0]).map(x => x[1].id);
    [4, 13].forEach(pos => {
      const w = wilds.find(id => !deck.slice(0, pos).includes(id) && !S.hunches.includes(id));
      if(w && pos < deck.length){ deck = deck.filter(id => id !== w); deck.splice(pos, 0, w); S.hunches.push(w); }
    });
  }
  if(S.mode !== "genre" && deck.length > 7){
    const ask = ASKS.find(a => !S.askSeen.includes(a.id));
    if(ask) deck.splice(6, 0, "ask:" + ask.id);
  }
  S.deck = deck; S.deckPos = 0; persist();
}

/* ---------- the living taste label ---------- */
function localTasteTitle(){
  const [d,s,l,p] = S.ax;
  const adj = s > .6 ? "quietly strange" : d > .65 ? "midnight" : d < .38 ? "sunlit" : l > .68 ? "prose-first" : "well-thumbed";
  const noun = l > .62 ? (p > .6 ? "slow-burn loyalist" : "literary magpie") : p < .42 ? "page-turner" : "story collector";
  const tags = Object.entries(S.tagW).sort((a,b) => b[1]-a[1]).map(x => x[0]);
  const FLAV = {ghost:"ghost-story", gothic:"gothic", "sci-fi":"spacefaring", fantasy:"otherworld", mystery:"whodunit",
    thriller:"nerve", romance:"romantic", memoir:"true-story", nonfiction:"curious-mind", horror:"after-dark",
    "post-apocalyptic":"end-times", "magical-realism":"flying-house", classic:"backlist", war:"front-line",
    historical:"time-slip", funny:"dry-wit", quiet:"hushed", surreal:"dream-logic", adventure:"expedition",
    "big-ideas":"big-ideas", science:"lab-notes", psychology:"inner-weather"};
  const fl = tags.map(t => FLAV[t]).find(Boolean) || "left-field";
  return `${adj} ${noun} with a ${fl} streak`;
}
function refreshTasteTitle(){
  rebuildProfile();
  S.tasteTitle = rankAll().length || S.saved.length || S.lifeAns.length ? localTasteTitle() : "";
  document.querySelectorAll("[data-tastetitle]").forEach(el => {
    if(el.textContent === S.tasteTitle) return;
    el.style.opacity = "0";
    setTimeout(() => { el.textContent = S.tasteTitle || "still reading you…"; el.style.opacity = "1"; }, 260);
  });
}
function nudgeTitle(){ S.sinceTitle++; if(S.sinceTitle >= 5){ S.sinceTitle = 0; refreshTasteTitle(); } }

/* ---------- why you: evidence-based hand-sell ---------- */
function evidenceBits(){
  const bits = [];
  S.compLog.slice(-6).forEach(([w,l]) => { if(BY[w] && BY[l]) bits.push({
    t:`you ranked ${BY[w].title} above ${BY[l].title}`, b:BY[w], l:BY[l], kind:"duel" }); });
  const top = S.tiers.loved[0];
  if(BY[top] && rankAll().length > 2) bits.push({ t:`${BY[top].title} holds #1 on your shelf`, b:BY[top], kind:"top" });
  S.tiers.nope.slice(0,2).forEach(id => BY[id] && bits.push({
    t:`${BY[id].title} didn't make your shelf`, b:BY[id], kind:"dnf" }));
  const waiting = S.saved.filter(id => BY[id]).slice(-2).map(id => BY[id]);
  if(waiting.length > 1) bits.push({ t:`${waiting[0].title} and ${waiting[1].title} both wait on your saved list`, b:waiting[0], kind:"unread" });
  else if(waiting.length) bits.push({ t:`${waiting[0].title} waits on your saved list`, b:waiting[0], kind:"unread" });
  if(S.lifeNote) bits.push({ t:`you told us "${S.lifeNote.slice(0,60)}"`, kind:"life" });
  S.lifeAns.slice(-2).forEach(a => bits.push({ t:`you told us ${a.line}`, kind:"life" }));
  return bits;
}
function traitFor(book, ev){
  if(ev && ev.kind === "duel" && ev.l && ev.b.axes && ev.l.axes){
    const w = ev.b, l = ev.l;
    if(w.axes[2] - l.axes[2] > .12) return "when it comes down to it, you pick the sentences";
    if(w.axes[3] - l.axes[3] > .12) return "you'll take the slow burn over the sure thing";
    if(w.axes[0] - l.axes[0] > .12) return "you back the book that leaves a mark";
    return "you choose the book you'd defend, not the easy one";
  }
  if(ev && ev.kind === "duel") return "you choose the book you'd defend, not the easy one";
  if(ev && ev.kind === "top") return "we know what the top of your shelf looks like";
  if(ev && ev.kind === "dnf") return "a book has to earn your hours";
  if(ev && ev.kind === "unread") return "you save appetites, not obligations";
  if(ev && ev.kind === "life") return "the right book has to fit the life around it";
  const [d,s,l,p] = book.axes || [0.5,0.5,0.5,0.5];
  if(s > .6 && l > .7) return "you like your strangeness delivered quietly, not theatrically";
  if(d > .7 && l > .7) return "you'll follow dark material anywhere, as long as the prose earns it";
  if(p > .7) return "you forgive slowness when a book knows where it's going";
  if(d < .35) return "you protect the reading mood, and this one respects that";
  if(l > .75) return "you read for sentences first and forgive everything else";
  return "you want a story that trusts you to keep up";
}
function whyFor(book){
  rebuildProfile();
  const bits = evidenceBits();
  const h = hash32(book.id);
  const ev = bits.length ? bits[h % bits.length] : null;
  let ev2 = null;
  for(let j = 1; ev && j < bits.length; j++){
    const c = bits[(h + j) % bits.length];
    if(c.kind !== ev.kind && c.t !== ev.t){ ev2 = c; break; }
  }
  const [adj1, adj2] = (book.adjs || "well-loved · much-recommended").split(" · ");
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  if(!ev) return `${cap(adj1)}, ${adj2}, and squarely inside the world your shelf is building — this is the one we'd hand you today.`;
  const skels = [
    () => `${cap(ev.t)}${ev2 ? `, and ${ev2.t}` : ""} — that tells us ${traitFor(book, ev)}. ${book.title} is that bet.`,
    () => `${cap(ev.t)}. That's the tell: ${traitFor(book, ev)} — and ${book.author} wrote the ${adj1} proof.`,
    () => `We noticed ${ev.t}. Readers who do that tend to fall hard for ${book.title}'s ${adj1} side — we'd put you among them.`,
    () => `Call it a pattern: ${ev.t}${ev2 ? `, then ${ev2.t}` : ""}. ${book.title} is where the pattern leads.`,
  ];
  return skels[h % skels.length]();
}
function moodPicks(text){
  const cands = CATALOG.filter(b => !known(b.id))
    .map(b => [score(b), b]).sort((a,z) => z[0]-a[0]).slice(0, 44).map(x => x[1]);
  const words = text.toLowerCase().split(/\W+/).filter(w => w.length > 3);
  const hit = b => words.reduce((a,w) => a + ((b.tags||[]).join(" ").includes(w) || (b.hook||"").toLowerCase().includes(w) || (b.adjs||"").includes(w) ? 1 : 0), 0);
  const CLAUSES = [
    b => `${(b.adjs||"the right kind of").split(" · ")[0]} and ${(b.adjs||"· true").split(" · ")[1]} — the shelf we'd walk you to for that.`,
    b => `Our first instinct for tonight: ${(b.adjs||"this").split(" · ")[0]}, no second-guessing.`,
    b => `Less obvious, but it fits your words.`,
    b => `If tonight goes the way you described, this is the one still in your hands at 1am.`,
    b => `A ${(b.adjs||"fitting").split(" · ")[0]} answer to exactly what you asked.`,
  ];
  return cands.map(b => [hit(b), b]).sort((a,z) => z[0]-a[0]).slice(0,5)
    .map((x,i) => ({ b: x[1], why: CLAUSES[i % CLAUSES.length](x[1]) }));
}

/* ---------- Open Library search ---------- */
const OL_FIELDS = "key,title,author_name,first_publish_year,cover_i,isbn,ratings_average,ratings_count,subject";
const SUBJ2TAG = [
  ["science fiction","sci-fi"],["fantasy","fantasy"],["mystery","mystery"],["thriller","thriller"],
  ["romance","romance"],["historical fiction","historical"],["biography","biography"],["history","history"],
  ["memoir","memoir"],["horror","horror"],["humor","funny"],["classic","classic"],["war","war"],
  ["nature","nature"],["science","science"],["psychology","psychology"],["self-help","big-ideas"],
  ["business","economics"],["adventure","adventure"],["graphic novel","graphic-novel"],["poetry","literary"],
  ["literary","literary"],["philosophy","philosophical"],["dystopia","dystopia"],["travel","adventure"],
];
const TAG2AX = { literary:[2,.22], classic:[2,.1], philosophical:[2,.18], thriller:[3,-.2], mystery:[3,-.12],
  horror:[0,.22], war:[0,.15], funny:[0,-.2], heartwarming:[0,-.2], epic:[3,.22], "sci-fi":[1,.15],
  fantasy:[1,.12], surreal:[1,.25], nonfiction:[2,-.08] };
function olToBook(doc){
  const subjects = (doc.subject || []).slice(0, 40).map(s => String(s).toLowerCase());
  const tags = [...new Set(SUBJ2TAG.filter(([k]) => subjects.some(s => s.includes(k))).map(x => x[1]))].slice(0, 5);
  const axes = [0.5, 0.5, 0.5, 0.5];
  tags.forEach(t => { const m = TAG2AX[t]; if(m) axes[m[0]] = Math.min(1, Math.max(0, axes[m[0]] + m[1])); });
  const isbn13 = (doc.isbn || []).find(i => /^97[89]\d{10}$/.test(i)) || null;
  return {
    id: "ol" + hash32(doc.key),
    title: doc.title, author: (doc.author_name || ["Unknown"])[0],
    year: doc.first_publish_year || "", cover_i: doc.cover_i || null, isbn13,
    rating: doc.ratings_average ? Math.round(doc.ratings_average * 100) / 100 : null,
    ratings_count: doc.ratings_count || 0, tags, axes, ol: true,
  };
}
let searchCtl = null;
async function olSearch(q){
  if(searchCtl) searchCtl.abort();
  searchCtl = new AbortController();
  const u = `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&fields=${OL_FIELDS}&limit=8`;
  const r = await fetch(u, { signal: searchCtl.signal });
  if(!r.ok) throw new Error("search " + r.status);
  const j = await r.json();
  return (j.docs || []).filter(d => d.title && d.author_name).map(olToBook);
}
function adopt(b){
  // prefer our catalog copy when it's the same book (richer data)
  const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const hitC = CATALOG.find(c => (b.isbn13 && c.isbn13 === b.isbn13) ||
    (norm(c.title) === norm(b.title) && norm(c.author).split(" ").pop() === norm(b.author).split(" ").pop()));
  if(hitC) return hitC.id;
  if(!BY[b.id]){ S.extra[b.id] = b; BY[b.id] = b; }
  return b.id;
}

/* ---------- Goodreads CSV import ---------- */
function parseCSV(text){
  const rows = []; let row = [], cell = "", q = false;
  for(let i = 0; i < text.length; i++){
    const c = text[i];
    if(q){ if(c === '"'){ if(text[i+1] === '"'){ cell += '"'; i++; } else q = false; } else cell += c; }
    else if(c === '"') q = true;
    else if(c === ","){ row.push(cell); cell = ""; }
    else if(c === "\n" || c === "\r"){ if(c === "\r" && text[i+1] === "\n") i++;
      row.push(cell); cell = ""; if(row.some(x => x !== "")) rows.push(row); row = []; }
    else cell += c;
  }
  if(cell !== "" || row.length){ row.push(cell); if(row.some(x => x !== "")) rows.push(row); }
  if(!rows.length) return [];
  const head = rows[0].map(h => h.trim());
  return rows.slice(1).map(r => Object.fromEntries(head.map((h,i) => [h, r[i] ?? ""])));
}
function importGoodreads(text){
  const recs = parseCSV(text);
  let read = 0, want = 0;
  const seedsByTier = { loved:[], fine:[], nope:[] };
  recs.forEach(r => {
    const title = r["Title"], author = r["Author"];
    if(!title || !author) return;
    const my = parseInt(r["My Rating"]) || 0;
    const avg = parseFloat(r["Average Rating"]) || null;
    const isbn13 = (r["ISBN13"] || "").replace(/[="]/g, "") || null;
    const shelf = (r["Exclusive Shelf"] || "read").trim();
    const id = adopt({ id: "gr" + (r["Book Id"] || hash32(title+author)), title: title.replace(/\s*\(.*?\)\s*$/, ""),
      author, year: r["Original Publication Year"] || r["Year Published"] || "", cover_i: null, isbn13,
      rating: avg, ratings_count: 0, tags: [], axes: [0.5,0.5,0.5,0.5], gr: true });
    if(known(id)) return;
    if(shelf === "to-read"){ S.saved.push(id); S.savedMeta[id] = { d: Date.now(), m: "your Goodreads list" }; want++; return; }
    if(shelf !== "read" && shelf !== "currently-reading") return;
    const tier = my >= 4 ? "loved" : my === 3 || my === 0 ? "fine" : "nope";
    seedsByTier[tier].push({ id, my, avg: avg || 0 });
    read++;
  });
  for(const t of Object.keys(seedsByTier)){
    seedsByTier[t].sort((a,z) => z.my - a.my || z.avg - a.avg)
      .forEach(s => { S.tiers[t].push(s.id); S.seeded[s.id] = true; });
  }
  S.grImported = true;
  rebuildProfile(); refreshTasteTitle(); persist();
  return { read, want };
}

/* ---------- views ---------- */
function setView(v){ S.view = v; render(); }
function render(){
  app.innerHTML = "";
  const v = S.view;
  const el = document.createElement("div");
  el.className = "view " + v;
  VIEWS[v]?.(el);
  if(S.view === v) app.appendChild(el);
  persist();
}

const VIEWS = {
  intro(el){
    el.classList.add("splash");
    const spines = [["#7C2F2A",52],["#1F4A38",66],["#C9A24B",44],["#22271F",60],["#7C2F2A",48],["#1F4A38",70],["#6E5119",56]]
      .map(([c,h],i) => `<i class="spine" style="background:${c};height:${h}px;animation-delay:${i*70}ms"></i>`).join("");
    el.innerHTML = `
      <div class="spines" aria-hidden="true">${spines}</div>
      <div class="wordmark" style="font-size:58px">${APP}<span class="corner" style="margin-left:4px"></span></div>
      <p class="tagline">Handed to you, like a friend would.</p>
      <button class="btn" id="go">Build my shelf</button>
      <button class="btn quiet alt" id="skip">Just show me books</button>`;
    el.querySelector("#go").onclick = () => setView("build");
    el.querySelector("#skip").onclick = () => { S.view = "main"; render(); };
  },

  /* add what you've read: real search + Goodreads import */
  build(el){
    const n = rankAll().length;
    el.innerHTML = `
      <div class="pad">
        <span class="kicker">Your shelf</span>
        <h1 class="h-display" style="font-size:26px">What have you read?</h1>
        <p class="muted" style="font-size:15px">Search anything. Each book you add gets ranked against the last — two at a time, like you'd argue it out with a friend.</p>
        <input id="q" type="search" autocomplete="off" placeholder="Search by title or author…"
          style="font:inherit;font-size:16.5px;padding:13px 15px;border-radius:12px;border:1.5px solid var(--line);background:var(--shelf);color:var(--ink);margin-top:8px">
      </div>
      <div class="scroll">
        <div class="rows" id="res" style="padding-top:0"></div>
        <div class="pad" style="padding-top:4px">
          <div class="statcard" style="margin:0">
            <b style="font-family:var(--disp);font-size:16px">Have a Goodreads account?</b>
            <p class="muted" style="font-size:13.5px;margin-top:3px">Export your library (goodreads.com → My Books → Import/Export) and drop the CSV here. Your stars seed the ranks; quick duels sharpen them later.</p>
            <label class="chip achip" style="margin-top:10px;cursor:pointer">Import Goodreads CSV<input id="grfile" type="file" accept=".csv,text/csv" hidden></label>
            <div id="grmsg" class="muted" style="font-size:13px;font-style:italic;margin-top:6px"></div>
          </div>
        </div>
      </div>
      <div class="foot" style="flex-direction:column;gap:6px">
        <button class="btn" id="done">${n ? "To the shelves" : "Skip for now"}</button>
        <span class="muted" id="cnt" style="font-size:13px">${n ? `${n} ranked so far — more books, sharper taste.` : "Even three books gives us a real start."}</span>
      </div>`;
    const res = el.querySelector("#res"), q = el.querySelector("#q");
    let t = null;
    q.oninput = () => {
      clearTimeout(t);
      const v = q.value.trim();
      if(v.length < 3){ res.innerHTML = ""; return; }
      t = setTimeout(async () => {
        res.innerHTML = `<div class="empty" style="padding:14px;font-size:14.5px">Searching the stacks…</div>`;
        try {
          const books = await olSearch(v);
          res.innerHTML = "";
          books.forEach(b => {
            const id0 = adopt(b), bb = BY[id0];
            const row = document.createElement("div"); row.className = "rowb";
            row.innerHTML = `${cover(bb)}<div class="ri">
                <div class="t">${esc(bb.title)}</div>
                <div class="sub nw">${esc(bb.author)}${bb.year ? " · " + esc(bb.year) : ""}</div>
                <div class="sub nw">${bb.rating ? `${stars(bb.rating)} ${bb.rating.toFixed(2)}${bb.ratings_count ? " · " + fmtCount(bb.ratings_count) + " ratings" : ""}` : ""}</div>
              </div>
              <button class="chip achip" style="flex:none">${known(id0) ? "On your shelf ✓" : "I read it"}</button>`;
            const btn = row.querySelector("button");
            if(!known(id0)) btn.onclick = () => tierSheet(bb, "build");
            row.querySelector(".ri").onclick = () => openSheet(bb);
            res.appendChild(row);
          });
          if(!books.length) res.innerHTML = `<div class="empty" style="padding:14px">Nothing by that name — try the author?</div>`;
        } catch(e){ if(e.name !== "AbortError") res.innerHTML = `<div class="empty" style="padding:14px">The stacks aren't answering. Check your connection and try again.</div>`; }
      }, 350);
    };
    el.querySelector("#grfile").onchange = async e => {
      const f = e.target.files[0]; if(!f) return;
      const msg = el.querySelector("#grmsg");
      msg.textContent = "Reading your library…";
      try {
        const { read, want } = importGoodreads(await f.text());
        msg.textContent = `${read} read books ranked by your stars · ${want} saved for later. Duels will sharpen the order as you go.`;
        el.querySelector("#cnt").textContent = `${rankAll().length} on your shelf.`;
        el.querySelector("#done").textContent = "To the shelves";
      } catch(err){ msg.textContent = "That file didn't parse — is it the Goodreads export CSV?"; }
    };
    el.querySelector("#done").onclick = () => { S.view = "main"; render(); };
    setTimeout(() => q.focus(), 300);
  },

  /* pairwise placement: which did you like better? */
  place(el){
    const p = S.pending;
    if(!p){ setView("main"); return; }
    const arr = S.tiers[p.tier];
    if(p.lo >= p.hi){
      arr.splice(p.lo, 0, p.id);
      afterPlace(p.id, p.retView);
      return;
    }
    const mid = (p.lo + p.hi) >> 1;
    const A = BY[p.id], B = BY[arr[mid]];
    if(!A || !B){ arr.splice(Math.min(p.lo, arr.length), 0, p.id); afterPlace(p.id, p.retView); return; }
    const total = Math.ceil(Math.log2(arr.length + 1));
    el.classList.add("duel");
    el.innerHTML = `
      <span class="kicker">Placing it — ${Math.min(p.asked + 1, total)} of ~${total}</span>
      <h1 class="h-display" style="font-size:25px;max-width:22ch">Which did you like better?</h1>
      <div class="pair">
        <button class="card2" data-pick="A">${cover(A)}<span class="t">${esc(A.title)}</span></button>
        <span class="vs">or</span>
        <button class="card2" data-pick="B">${cover(B)}<span class="t">${esc(B.title)}</span></button>
      </div>
      <div class="rankline" style="opacity:.8">${esc(TIER_LABEL[p.tier])} shelf · ${arr.length + 1} books</div>
      <button class="btn quiet" id="skip">Too close to call</button>`;
    let picked = false;
    el.querySelectorAll(".card2").forEach(btn => btn.onclick = () => {
      if(picked) return; picked = true;
      const a = btn.dataset.pick === "A";
      S.compLog.push(a ? [p.id, arr[mid]] : [arr[mid], p.id]);
      if(a) p.hi = mid; else p.lo = mid + 1;
      p.asked++;
      btn.classList.add("won");
      el.querySelector(`.card2[data-pick="${a ? "B" : "A"}"]`).classList.add("lost");
      setTimeout(render, 550);
    });
    el.querySelector("#skip").onclick = () => { if(picked) return; picked = true;
      arr.splice(mid + 1, 0, p.id); afterPlace(p.id, p.retView); };
  },

  main(el){
    el.innerHTML = `
      <div class="topbar">
        <span class="wordmark">${APP}<span class="corner" style="margin-left:2px"></span></span>
        <button class="btn quiet" id="themeb" aria-label="Toggle theme" style="padding:6px 10px">◐</button>
      </div>
      <div id="tabwrap" style="flex:1;display:flex;flex-direction:column;min-height:0"></div>
      <nav class="tabbar" role="tablist">
        <button role="tab" data-tab="discover" aria-selected="false"><svg viewBox="0 0 24 24"><path d="M4 19V7a2 2 0 0 1 2-2h3l2 2h7a2 2 0 0 1 2 2v10"/><path d="M4 19h16"/><path d="M12 9v6m-3-3h6"/></svg>Discover</button>
        <button role="tab" data-tab="saved" aria-selected="false"><svg viewBox="0 0 24 24"><path d="M7 4h10v16l-5-4-5 4z"/></svg>Saved</button>
        <button role="tab" data-tab="you" aria-selected="false"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.4"/><path d="M5 20c1.2-3.6 3.8-5.4 7-5.4s5.8 1.8 7 5.4"/></svg>You</button>
      </nav>`;
    el.querySelector("#themeb").onclick = () => {
      const r = document.documentElement;
      const cur = r.getAttribute("data-theme");
      const dark = matchMedia("(prefers-color-scheme: dark)").matches;
      r.setAttribute("data-theme", (cur ? cur === "dark" : dark) ? "light" : "dark");
    };
    el.querySelectorAll("[role=tab]").forEach(t => t.onclick = () => { S.tab = t.dataset.tab; paintTab(el); });
    paintTab(el);
    if(S.saved.length) bumpBadge();
  },
};
function paintTab(el){
  el.querySelectorAll("[role=tab]").forEach(t => t.setAttribute("aria-selected", String(t.dataset.tab === S.tab)));
  const w = el.querySelector("#tabwrap"); w.innerHTML = "";
  TABS[S.tab](w);
  persist();
}
function bumpBadge(){
  const t = document.querySelector('[data-tab="saved"]');
  if(!t) return;
  let b = t.querySelector(".nbadge");
  if(!b){ b = document.createElement("span"); b.className = "nbadge"; t.appendChild(b); }
  b.textContent = S.saved.length;
  b.classList.remove("tick"); void b.offsetWidth; b.classList.add("tick");
}

/* ---------- tier sheet ---------- */
function tierSheet(b, retView){
  document.querySelectorAll(".sheet,.sheetveil").forEach(x => x.remove());
  const veil = document.createElement("div"); veil.className = "sheetveil";
  const d = document.createElement("div"); d.className = "sheet"; d.style.top = "auto";
  d.innerHTML = `<div class="grab"></div><div class="inner" style="text-align:center;padding-bottom:30px">
    <h2 class="h-display" style="font-size:22px;margin:6px 0 2px">${esc(b.title)}</h2>
    <p class="muted" style="font-size:14.5px;margin-bottom:14px">How was it?</p>
    <div style="display:flex;flex-direction:column;gap:9px;max-width:280px;margin:0 auto">
      <button class="btn" data-t="loved">Loved it</button>
      <button class="btn ghost" data-t="fine">It was fine</button>
      <button class="btn quiet" data-t="nope" style="box-shadow:inset 0 0 0 1.5px var(--line);border-radius:999px">Not for me</button>
    </div></div>`;
  const close = () => { veil.remove(); d.remove(); };
  veil.onclick = close;
  d.querySelectorAll("[data-t]").forEach(x => x.onclick = () => { close(); beginPlace(b.id, x.dataset.t, retView); });
  app.append(veil, d);
}

/* ---------- tabs ---------- */
const TABS = {
  discover(w){
    const modeChips = [["foryou","For you"],["surprise","Surprise me"],["mood","Tonight I want…"]];
    w.innerHTML = `
      <div class="modes" id="modes">
        ${modeChips.map(([k,t]) => `<button class="chip" data-m="${k}" aria-pressed="${String(S.mode===k)}">${t}</button>`).join("")}
        ${GENRES.map(([k,t]) => `<button class="chip" data-g="${k}" aria-pressed="${String(S.mode==="genre"&&S.genre===k)}">${t}</button>`).join("")}
      </div>
      <div class="tastebar"><span class="kicker" style="font-size:10.5px">Reading you as</span><em data-tastetitle>${esc(S.tasteTitle || "still reading you…")}</em></div>
      <div id="deckarea" style="flex:1;display:flex;flex-direction:column;min-height:0"></div>`;
    refreshTasteTitle();
    w.querySelectorAll("[data-m]").forEach(c => c.onclick = () => {
      if(c.dataset.m === "mood"){ moodFlow(w); return; }
      S.mode = c.dataset.m; S.genre = null; buildDeck(); paintTab(w.closest(".view"));
    });
    w.querySelectorAll("[data-g]").forEach(c => c.onclick = () => {
      S.mode = "genre"; S.genre = c.dataset.g; buildDeck(); paintTab(w.closest(".view"));
    });
    if(!S.deck.length || S.deckPos >= S.deck.length) buildDeck();
    drawDeck(w.querySelector("#deckarea"));
  },

  saved(w){
    const ids = S.saved;
    w.innerHTML = `<div class="pad" style="padding-bottom:8px">
        <span class="kicker">Saved</span>
        <h1 class="h-display" style="font-size:26px">${ids.length ? `${ids.length} book${ids.length>1?"s":""} waiting` : "Nothing saved yet"}</h1>
        ${ids.length ? `<p class="muted" style="font-size:15px">No due dates. When you finish one, tell us — it joins your ranks.</p>` : ""}
      </div>
      <div class="scroll"><div class="rows" id="rows"></div></div>`;
    const rows = w.querySelector("#rows");
    if(!ids.length){
      rows.innerHTML = `<div class="empty"><span style="font-size:34px" aria-hidden="true">⌂</span>
        Swipe right on anything you'd want handed to you.<br>It lands here.</div>`;
      return;
    }
    ids.slice().reverse().forEach(id => {
      const b = BY[id]; if(!b) return;
      const fm = S.savedMeta[id];
      const when = fm ? new Date(fm.d).toLocaleDateString(undefined, {month:"short", day:"numeric"}) : "";
      const row = document.createElement("div"); row.className = "rowb";
      row.innerHTML = `${cover(b)}
        <div class="ri">
          <div class="t">${esc(b.title)}</div>
          <div class="sub nw">${esc(b.author)}${b.rating ? ` · ${stars(b.rating)} ${b.rating.toFixed(2)}` : ""}</div>
          ${fm ? `<div class="sub nw" style="font-style:italic">Saved ${esc(when)} · from ${esc(fm.m)}</div>` : ""}
          <div class="sub actions2">
            <button class="chip achip" data-a="open">Details</button>
            <button class="chip achip" data-a="read">I read it</button>
          </div>
        </div>`;
      row.querySelector('[data-a="open"]').onclick = e => { e.stopPropagation(); openSheet(b); };
      row.querySelector('[data-a="read"]').onclick = e => { e.stopPropagation(); tierSheet(b, "main"); };
      row.onclick = () => openSheet(b);
      rows.appendChild(row);
    });
    const ground = document.createElement("p");
    ground.className = "groundline";
    ground.textContent = "A saved list is a promise to yourself. No due dates here.";
    rows.appendChild(ground);
  },

  you(w){
    rebuildProfile();
    const [d,s,l,p] = S.ax;
    const axes = [["Light","Dark",d],["Grounded","Strange",s],["Plot-first","Prose-first",l],["Quick","Slow burn",p]];
    const all = rankAll();
    const four = all.slice(0,4);
    w.innerHTML = `
      <div class="scroll">
        <div class="pad" style="padding-bottom:6px"><span class="kicker">Reader file</span>
          <h1 class="h-display" style="font-size:25px;font-style:italic;font-weight:480" data-tastetitle>${esc(S.tasteTitle || "still reading you…")}</h1></div>
        ${all.length ? `
        <div class="pad" style="padding-top:0;padding-bottom:4px;flex-direction:row;justify-content:space-between;align-items:baseline">
          <span class="kicker">Your shelf, ranked · ${all.length}</span>
          ${all.length > 2 ? `<button class="chip achip" id="sharpen" style="font-size:13px">Sharpen ranks</button>` : ""}
        </div>
        <div class="rows" id="rank" style="padding-top:2px"></div>` : `
        <div class="pad" style="padding-top:0"><div class="statcard" style="margin:0">
          <b style="font-family:var(--disp)">Your shelf is empty.</b>
          <p class="muted" style="font-size:14px;margin-top:4px">Add books you've read and rank them two at a time — that ranking is what teaches us your taste.</p>
          <button class="chip achip" id="addb" style="margin-top:10px">Add books</button></div></div>`}
        <div class="pad" style="padding-top:8px;padding-bottom:4px;flex-direction:row;justify-content:space-between;align-items:baseline">
          <span class="kicker">Taste profile</span>
          ${four.length ? `<button class="chip achip" id="plateb" style="font-size:13px">Share your bookplate</button>` : ""}
        </div>
        <div class="statcard" style="margin-top:0">
          ${axes.map(([a,b2,v]) => `<div class="axis"><div class="lbl"><span>${a}</span><span>${b2}</span></div><div class="bar"><i style="left:${(v*100).toFixed(0)}%"></i></div></div>`).join("")}
        </div>
        <div class="pad" style="padding-top:8px;padding-bottom:4px"><span class="kicker">The counter's notes</span></div>
        <div class="statcard" id="lifecard" style="margin-top:0">
          <p class="muted" style="font-size:14px;margin-bottom:10px">What you've told us, beyond the shelf. The richer this gets, the better we hand-sell.</p>
          ${S.lifeAns.length ? `<div class="tagrow" style="margin-bottom:12px">${S.lifeAns.map(a => `<span class="tag" style="font-size:13px">${esc(a.label)}</span>`).join("")}</div>` : ""}
          <form id="lnote" style="display:flex;gap:8px">
            <input type="text" autocomplete="off" value="${esc(S.lifeNote)}" placeholder="One thing your shelf can't tell us — &#8220;I do triathlons&#8221;"
              style="flex:1;min-width:0;font:inherit;font-size:14.5px;padding:10px 13px;border-radius:10px;border:1.5px solid var(--line);background:var(--paper);color:var(--ink)">
            <button class="chip achip" style="flex:none">Keep it</button>
          </form>
          <div id="lnoted" class="muted" style="font-size:13px;font-style:italic;margin-top:6px;${S.lifeNote ? "" : "display:none"}">Kept. It'll shape what we hand you.</div>
          <div class="intros" style="margin-top:14px">
            <div class="introw">
              <div class="ipn"><b>Goodreads</b><small>Bring your library over in one go — stars seed the ranks.</small>
                ${S.grImported ? `<small class="insight">Imported — duels will keep sharpening the order.</small>` : ""}</div>
              <label class="chip achip" style="flex:none;font-size:12.5px;cursor:pointer">${S.grImported ? "Import again" : "Import CSV"}<input id="grfile2" type="file" accept=".csv,text/csv" hidden></label>
            </div>
            ${[["Gmail","Order receipts and the newsletters you actually open — never the mail itself."],
               ["Strava","Your other obsession, counted in miles."],
               ["Spotify","Taste rhymes across mediums."]].map(([n,pr]) => `<div class="introw" style="opacity:.55">
              <div class="ipn"><b>${n}</b><small>${pr}</small></div>
              <span class="chip" style="flex:none;font-size:12.5px">Soon</span>
            </div>`).join("")}
          </div>
        </div>
        <div style="height:24px"></div>
      </div>`;
    const rank = w.querySelector("#rank");
    if(rank){
      let shown = 0;
      for(const t of ["loved","fine","nope"]){
        if(!S.tiers[t].length) continue;
        const hd = document.createElement("div");
        hd.className = "tierhead"; hd.textContent = TIER_LABEL[t];
        rank.appendChild(hd);
        S.tiers[t].forEach(id => {
          const b = BY[id]; if(!b) return;
          shown++;
          const row = document.createElement("div"); row.className = "rowb rank";
          row.innerHTML = `<span class="rn">${overallRank(id)}</span>${cover(b)}<div class="ri">
              <div class="t">${esc(b.title)}</div>
              <div class="sub nw">${esc(b.author)}${S.seeded[id] ? ` · <i>seeded — not dueled yet</i>` : ""}</div>
            </div>`;
          row.onclick = () => openSheet(b);
          rank.appendChild(row);
        });
      }
      if(shown > 60) rank.style.maxHeight = "none";
    }
    w.querySelector("#sharpen")?.addEventListener("click", () => sharpen(w));
    w.querySelector("#addb")?.addEventListener("click", () => setView("build"));
    w.querySelector("#plateb")?.addEventListener("click", () => bookplate(four));
    const lf = w.querySelector("#lnote");
    lf.onsubmit = e => {
      e.preventDefault();
      const v = lf.querySelector("input").value.trim();
      S.lifeNote = v;
      w.querySelector("#lnoted").style.display = v ? "" : "none";
      if(v){ rebuildProfile(); refreshTasteTitle(); toast("Noted — the counter remembers."); }
      persist();
    };
    const gf = w.querySelector("#grfile2");
    gf.onchange = async e => {
      const f = e.target.files[0]; if(!f) return;
      try { const { read, want } = importGoodreads(await f.text());
        toast(`${read} ranked · ${want} saved from Goodreads`); paintTab(w.closest(".view")); }
      catch(err){ toast("That CSV didn't parse — is it the Goodreads export?"); }
    };
  },
};

/* sharpen: duel two neighbors; if the lower one wins, they swap */
function sharpen(w){
  const pairs = [];
  for(const t of ["loved","fine"]){
    const arr = S.tiers[t];
    for(let i = 0; i + 1 < arr.length; i++)
      if(S.seeded[arr[i]] || S.seeded[arr[i+1]]) pairs.push([t, i]);
    if(arr.length > 1) pairs.push([t, Math.floor(Math.random() * (arr.length - 1))]);
  }
  if(!pairs.length){ toast("Rank two more books first"); return; }
  const [t, i] = pairs[hash32(String(Date.now())) % pairs.length];
  const arr = S.tiers[t];
  const [a, b2] = [arr[i], arr[i+1]];
  const A = BY[a], B = BY[b2];
  const veil = document.createElement("div"); veil.className = "sheetveil";
  const d = document.createElement("div"); d.className = "sheet"; d.style.top = "auto";
  d.innerHTML = `<div class="grab"></div><div class="inner" style="text-align:center">
      <h2 class="h-display" style="font-size:22px;margin:8px 0 16px">Which did you like better?</h2>
      <div class="pair" style="display:flex;gap:14px;justify-content:center">
        <button class="card2" style="flex:1;max-width:150px;border:1px solid var(--line);border-radius:10px;overflow:hidden" data-p="${esc(a)}">${cover(A)}<span class="t" style="display:block;padding:8px;font-family:var(--disp);font-size:14px">${esc(A.title)}</span></button>
        <button class="card2" style="flex:1;max-width:150px;border:1px solid var(--line);border-radius:10px;overflow:hidden" data-p="${esc(b2)}">${cover(B)}<span class="t" style="display:block;padding:8px;font-family:var(--disp);font-size:14px">${esc(B.title)}</span></button>
      </div>
      <button class="btn quiet" id="xskip" style="margin-top:12px">Too close to call</button></div>`;
  const close = () => { veil.remove(); d.remove(); };
  veil.onclick = close;
  d.querySelector("#xskip").onclick = close;
  d.querySelectorAll("[data-p]").forEach(x => x.onclick = () => {
    const win = x.dataset.p, lose = win === a ? b2 : a;
    S.compLog.push([win, lose]);
    delete S.seeded[a]; delete S.seeded[b2];
    if(win === b2){ arr[i] = b2; arr[i+1] = a; }
    rebuildProfile(); refreshTasteTitle(); persist(); close();
    toast(`${BY[win].title} holds #${overallRank(win)}`);
    paintTab(w.closest(".view"));
  });
  app.append(veil, d);
}

/* ---------- bookplate ---------- */
function bookplate(four){
  const veil = document.createElement("div"); veil.className = "sheetveil";
  const d = document.createElement("div"); d.className = "sheet"; d.style.top = "10%";
  const title = S.tasteTitle || localTasteTitle();
  const date = new Date().toLocaleDateString(undefined, {month:"long", year:"numeric"});
  d.innerHTML = `<div class="grab"></div><button class="sheetx" aria-label="Close">×</button><div class="inner">
    <div class="plate">
      <div class="plate-in">
        <span class="kicker" style="letter-spacing:.2em">${APP} · Reader file</span>
        <div class="plate-title">${esc(title)}</div>
        <div class="plate-four">${four.map(id => BY[id] ? `<span>${cover(BY[id])}</span>` : "").join("")}</div>
        <div class="plate-trait">Top of the shelf: ${esc(BY[four[0]]?.title || "")}</div>
        <div class="plate-foot"><span class="wordmark" style="font-size:17px">${APP}<span class="corner" style="width:.5em;height:.5em"></span></span><span class="muted" style="font-size:12px">${esc(date)}</span></div>
      </div>
    </div>
    <div class="actions" style="margin-top:16px">
      <button class="btn ghost" id="copyplate">Copy as text</button>
    </div>
    <p class="demonote">Screenshot it, send it — your taste, typeset.</p>
  </div>`;
  const close = () => { veil.remove(); d.remove(); };
  veil.onclick = close; d.querySelector(".sheetx").onclick = close;
  d.querySelector("#copyplate").onclick = async e => {
    const txt = `My ${APP} reader file: ${title}\nTop of my shelf: ${four.map(id => BY[id]?.title).filter(Boolean).join(" · ")}`;
    try { await navigator.clipboard.writeText(txt); e.target.textContent = "Copied ✓"; }
    catch(err){ e.target.textContent = "Couldn't copy — screenshot instead"; }
  };
  app.append(veil, d);
}

/* ---------- mood flow ---------- */
function moodFlow(w){
  const veil = document.createElement("div"); veil.className = "sheetveil";
  const d = document.createElement("div"); d.className = "sheet"; d.style.top = "12%";
  d.innerHTML = `<div class="grab"></div><div class="inner">
    <span class="kicker">Tonight I want…</span>
    <h2 class="h-display" style="font-size:23px;margin:6px 0 12px">Say it like you'd say it to us at the counter.</h2>
    <form id="mf"><input id="mi" type="text" autocomplete="off" placeholder="e.g. something strange but gentle, set far away"
      style="width:100%;font:inherit;font-size:16.5px;padding:13px 15px;border-radius:12px;border:1.5px solid var(--line);background:var(--shelf);color:var(--ink)">
    <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
      ${["rainy Sunday comfort","smart but not homework","short and devastating","a world to disappear into"].map(x => `<button type="button" class="chip" data-s>${x}</button>`).join("")}
    </div>
    <button class="btn" style="margin-top:16px;width:100%">Find tonight's book</button></form>
    <div id="mres" class="rows" style="padding:16px 0 6px"></div></div>`;
  const close = () => { veil.remove(); d.remove(); };
  veil.onclick = close;
  const input = d.querySelector("#mi");
  d.querySelectorAll("[data-s]").forEach(x => x.onclick = () => { input.value = x.textContent; });
  d.querySelector("#mf").onsubmit = e => {
    e.preventDefault();
    const text = input.value.trim(); if(!text) return;
    const res = d.querySelector("#mres");
    const picks = moodPicks(text);
    d.querySelector("#mf .btn").textContent = "Ask the counter again";
    res.innerHTML = "";
    picks.forEach(({b, why}) => {
      const row = document.createElement("button"); row.className = "rowb";
      row.innerHTML = `${cover(b)}<div class="ri">
        <div class="t">${esc(b.title)}</div>
        <div class="sub">${esc(b.author)} · ${stars(b.rating)} ${(b.rating||0).toFixed(2)}</div>
        <div class="sub" style="font-style:italic;margin-top:3px"></div></div>`;
      row.querySelector(".sub:last-child").textContent = why;
      row.onclick = () => { close(); openSheet(b); };
      res.appendChild(row);
    });
    if(!picks.length) res.innerHTML = `<div class="empty" style="padding:16px">Nothing sang tonight. Try different words?</div>`;
  };
  app.append(veil, d);
  setTimeout(() => input.focus(), 350);
}

/* ---------- swipe deck ---------- */
function drawDeck(area){
  area.innerHTML = `<div class="deckwrap"><div class="deck" id="deck"></div></div>
    <div class="deckbtns">
      <div class="dbwrap"><button class="no" aria-label="Pass"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button><span>Pass</span></div>
      <div class="dbwrap"><button class="info" aria-label="Details"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.2"/><path d="M12 10.5V17m0-9.5v.2"/></svg></button><span>Details</span></div>
      <div class="dbwrap"><button class="yes" aria-label="Save it"><svg viewBox="0 0 24 24"><path d="M7 4h10v16l-5-4-5 4z"/></svg></button><span>Save</span></div>
    </div>`;
  const deckEl = area.querySelector("#deck");
  const paint = () => {
    deckEl.innerHTML = "";
    const next = S.deck.slice(S.deckPos, S.deckPos + 3);
    if(!next.length){
      deckEl.innerHTML = `<div class="empty">That's the stack for now.<br>Good browsing needs pauses — come back after tea.<br><br><button class="btn ghost" id="re">Deal again</button></div>`;
      deckEl.querySelector("#re").onclick = () => { S.passes = S.passes.slice(-4); buildDeck(); paint(); };
      return;
    }
    next.slice().reverse().forEach((id, k) => {
      const top = k === next.length - 1;
      if(id.startsWith("ask:")){
        const ask = ASKS.find(a => a.id === id.slice(4));
        const c = document.createElement("article"); c.className = "card ask";
        c.style.transform = top ? "" : `scale(${1 - (next.length-1-k)*0.045}) translateY(${(next.length-1-k)*-12}px)`;
        c.innerHTML = `<div class="askface">
            <span class="kicker">The counter asks</span>
            <div class="q h-display">${esc(ask?.q || "")}</div>
            <div class="opts">${(ask?.a || []).map((o,i) => `<button class="chip achip" data-o="${i}">${esc(o.label)}</button>`).join("")}</div>
            <button class="btn quiet" data-skip>Just the books, thanks</button>
            <div class="asknote">One question now and then. It beats a signup form.</div>
          </div>`;
        const out = after => { c.style.transition = "transform .4s ease, opacity .35s"; c.style.opacity = "0";
          c.style.transform = "translateY(-40px) rotate(-2deg)"; setTimeout(after, 220); };
        if(top && ask){
          c.querySelectorAll("[data-o]").forEach(x => x.onclick = () => {
            S.lifeAns.push(ask.a[+x.dataset.o]);
            S.askSeen.push(ask.id);
            refreshTasteTitle();
            buildDeck();
            toast("Noted — the shelves just rearranged for you.");
            out(paint);
          });
          c.querySelector("[data-skip]").onclick = () => { S.askSeen.push(ask.id); S.deckPos++; persist(); out(paint); };
        } else c.style.pointerEvents = "none";
        deckEl.appendChild(c);
        return;
      }
      const b = BY[id];
      const wager = S.hunches.includes(id);
      const hunch = wager || S.mode === "surprise";
      const conf = 80 + (hash32(id + "conf") % 16);
      const c = document.createElement("article"); c.className = "card" + (hunch ? " hunch" : "");
      c.style.transform = top ? "" : `scale(${1 - (next.length-1-k)*0.045}) translateY(${(next.length-1-k)*-12}px)`;
      const total = (b.dist || []).reduce((a,x) => a+x, 0) || 0;
      c.innerHTML = `
        <div class="cardinner">
          <div class="cface cfront">
            <div class="cov">${cover(b)}
              ${hunch ? `<span class="seal"><i></i>a hunch</span>` : ""}
              <span class="badge fold">Save</span><span class="badge pass">Pass</span>
            </div>
            <div class="meta">
              <div class="t">${esc(b.title)}</div>
              <div class="a">${esc(b.author)}${b.year ? " · " + esc(b.year) : ""}</div>
              <div class="hook">${wager ? `Nothing on your shelf predicts this one. We're ${conf}% sure anyway.` : esc(b.hook || "")}</div>
              <div class="fliphint">tap to turn over</div>
            </div>
          </div>
          <div class="cface cback">
            <div class="t" style="font-family:var(--disp);font-size:20px;font-weight:600">${esc(b.title)}</div>
            <div class="stars" style="font-size:16px;margin-top:6px">${stars(b.rating)}</div>
            <div style="font-size:14.5px" class="nw"><b style="font-variant-numeric:tabular-nums">${(b.rating||0).toFixed(2)}</b> <span class="muted">· ${fmtCount(b.ratings_count)} ratings${total ? ` · ${((b.dist[4]/total)*100).toFixed(0)}% gave 5★` : ""}</span></div>
            ${b.adjs ? `<p class="callit">Readers call it — ${esc(b.adjs)}</p>` : ""}
            <div class="whyline" data-why></div>
            <button class="chip achip" data-more style="margin-top:auto;align-self:center">Details</button>
          </div>
        </div>`;
      if(top){
        if(S.saved.length + S.passes.length === 0){
          const hint = document.createElement("div"); hint.className = "deckhint";
          hint.textContent = "swipe right to save it";
          c.querySelector(".cfront .cov").appendChild(hint);
        }
        wireSwipe(c, b, paint);
        c.querySelector("[data-more]").addEventListener("click", e => { e.stopPropagation(); openSheet(b); });
        let whyAsked = false;
        c.addEventListener("click", () => {
          if(!c.classList.contains("flipped") || whyAsked) return;
          whyAsked = true;
          c.querySelector("[data-why]").textContent = whyFor(b);
        });
      } else c.style.pointerEvents = "none";
      deckEl.appendChild(c);
    });
  };
  const topCard = () => deckEl.querySelector(".card:last-child");
  area.querySelector(".no").onclick = () => { const c = topCard(); if(c?._fly) c._fly(-1); };
  area.querySelector(".yes").onclick = () => { const c = topCard(); if(c?._fly) c._fly(1); };
  area.querySelector(".info").onclick = () => { const id = S.deck[S.deckPos]; if(BY[id]) openSheet(BY[id]); };
  paint();
}
function wireSwipe(c, b, repaint){
  let x0 = null, dx = 0, dy = 0, dragged = false, flown = false;
  const bF = c.querySelector(".badge.fold"), bP = c.querySelector(".badge.pass");
  const move = e => {
    if(x0 === null) return;
    dx = e.clientX - x0.x; dy = e.clientY - x0.y;
    if(Math.abs(dx) > 6 || Math.abs(dy) > 6) dragged = true;
    c.style.transition = "none";
    c.style.transform = `translate(${dx}px,${dy*0.35}px) rotate(${dx*0.055}deg)`;
    bF.style.opacity = Math.min(1, Math.max(0, dx/110));
    bP.style.opacity = Math.min(1, Math.max(0, -dx/110));
  };
  const fly = dir => {
    if(flown) return; flown = true;
    c.style.transition = "transform .42s cubic-bezier(.2,.7,.3,1), opacity .4s";
    c.style.transform = `translate(${dir*560}px,${dy*0.3 - 30}px) rotate(${dir*14}deg)`;
    c.style.opacity = "0";
    if(dir > 0){ if(!S.saved.includes(b.id)) S.saved.push(b.id);
      S.savedMeta[b.id] = { d: Date.now(), m: modeLabel() };
      S.passes = S.passes.filter(x => x !== b.id); toast("Saved — it's on your list"); bumpBadge(); }
    else if(!S.passes.includes(b.id) && !S.saved.includes(b.id)) S.passes.push(b.id);
    rebuildProfile(); nudgeTitle(); persist();
    S.deckPos++;
    setTimeout(repaint, 240);
  };
  c._fly = dir => { dy = 0; fly(dir); };
  const up = () => {
    if(x0 === null) return;
    if(dx > 95) fly(1);
    else if(dx < -95) fly(-1);
    else { c.style.transition = "transform .3s ease"; c.style.transform = "";
      bF.style.opacity = bP.style.opacity = 0; }
    x0 = null; dx = dy = 0;
  };
  c.addEventListener("pointerdown", e => { x0 = {x:e.clientX, y:e.clientY}; c.setPointerCapture(e.pointerId); });
  c.addEventListener("pointermove", move);
  c.addEventListener("pointerup", up);
  c.addEventListener("pointercancel", up);
  c.addEventListener("click", e => {
    if(dragged){ dragged = false; return; }
    if(e.detail) c.classList.toggle("flipped");
  });
  c.addEventListener("keydown", e => {
    if(e.key === "ArrowRight") c._fly(1);
    if(e.key === "ArrowLeft") c._fly(-1);
    if(e.key === "Enter") openSheet(b);
  });
  c.tabIndex = 0;
}

/* ---------- detail sheet ---------- */
function openSheet(b){
  document.querySelectorAll(".sheet,.sheetveil").forEach(x => x.remove());
  const total = (b.dist || []).reduce((a,x) => a+x, 0) || 0;
  const read = readSet().has(b.id);
  const veil = document.createElement("div"); veil.className = "sheetveil";
  const d = document.createElement("div"); d.className = "sheet";
  d.innerHTML = `<div class="grab"></div><button class="sheetx" aria-label="Close">×</button><div class="inner">
    <div class="head">${cover(b)}
      <div>
        <div class="t">${esc(b.title)}</div>
        <div class="muted" style="font-size:15px;margin-top:3px">${esc(b.author)}${b.year ? " · " + esc(b.year) : ""}</div>
        ${b.rating ? `<div class="stars" style="margin-top:7px;font-size:16px">${stars(b.rating)}</div>
        <div style="font-size:14px;margin-top:2px"><b style="font-variant-numeric:tabular-nums">${b.rating.toFixed(2)}</b> <span class="muted">· ${fmtCount(b.ratings_count)} ratings</span></div>` : ""}
        <div class="tagrow" style="margin-top:9px">${(b.tags||[]).slice(0,3).map(t => `<span class="tag">${esc(t)}</span>`).join("")}</div>
        ${read ? `<div class="sub" style="margin-top:8px;font-style:italic;color:var(--brass)">#${overallRank(b.id)} on your shelf</div>` : ""}
      </div>
    </div>

    <h3>Why you, specifically</h3>
    <div class="whylive" id="why">${esc(whyFor(b))}</div>

    ${b.hook ? `<h3>The hand-sell</h3>
    <p class="quote">“${esc(b.hook)}”${b.adjs ? `<footer>Readers call it: ${esc(b.adjs)}</footer>` : ""}</p>` : ""}

    ${total ? `<h3>How ${fmtCount(b.ratings_count)} readers rated it</h3>
    <div class="dist">${[5,4,3,2,1].map(i => { const v = b.dist[i-1];
      return `<div class="dr"><span>${i} ★</span><span class="db"><i style="width:${(v/total*100).toFixed(1)}%"></i></span><span>${(v/total*100).toFixed(0)}%</span></div>`; }).join("")}</div>` : ""}

    <h3>Get a copy — cheapest first</h3>
    <div class="prices">
      ${buyLinks(b).map((s, i) => `<a class="prow${i === 0 ? " hero" : ""}" target="_blank" rel="noopener" href="${esc(s.url)}">
        <span class="pn"><b>${esc(s.name)}</b><small>${esc(s.note)}</small></span><span class="go">Open →</span></a>`).join("")}
      <a class="prow" target="_blank" rel="noopener" href="${libraryLink(b)}">
        <span class="pn"><b>Your library</b><small>or borrow it free — check availability</small></span><span class="go">Check →</span></a>
    </div>

    <div class="actions">
      ${read ? `<button class="btn ghost" id="rerank">Re-rank it</button>` : `<button class="btn ghost" id="readb">I read it</button>`}
      <button class="btn" id="saveb">${S.saved.includes(b.id) ? "Saved ✓" : read ? "Share it" : "Save it"}</button>
    </div>
  </div>`;
  const close = () => { veil.remove(); d.remove(); };
  veil.onclick = close;
  d.querySelector(".sheetx").onclick = close;
  d.querySelector(".grab").onclick = close;
  let sy = null;
  d.addEventListener("touchstart", e => { if(d.querySelector(".inner").scrollTop <= 0) sy = e.touches[0].clientY; }, {passive:true});
  d.addEventListener("touchmove", e => { if(sy !== null && e.touches[0].clientY - sy > 90) { close(); sy = null; } }, {passive:true});
  app.append(veil, d);
  d.querySelector("#readb")?.addEventListener("click", () => { close(); tierSheet(b, S.view === "build" ? "build" : "main"); });
  d.querySelector("#rerank")?.addEventListener("click", () => { close(); tierSheet(b, "main"); });
  d.querySelector("#saveb").onclick = async e => {
    if(readSet().has(b.id)){
      try { await navigator.clipboard.writeText(`I think this one has your name on it: ${b.title} — ${b.author}`);
        e.target.textContent = "Copied ✓"; } catch(err){ e.target.textContent = "Screenshot it"; }
      return;
    }
    if(!S.saved.includes(b.id)){ S.saved.push(b.id); S.savedMeta[b.id] = { d: Date.now(), m: "the shop" };
      S.passes = S.passes.filter(x => x !== b.id);
      rebuildProfile(); persist(); e.target.textContent = "Saved ✓"; toast("Saved — it's on your list"); bumpBadge(); }
  };
}

/* ---------- boot ---------- */
async function boot(){
  try {
    const r = await fetch("books.json");
    CATALOG = await r.json();
  } catch(e){
    app.innerHTML = `<div class="empty">The shelf wobbled. Give us a second, then reload.</div>`;
    return;
  }
  CATALOG.forEach(b => { delete b.prices; delete b.cover; BY[b.id] = b; });
  restore();
  Object.values(S.extra || {}).forEach(b => { if(b && b.id) BY[b.id] = b; });
  for(const t of Object.keys(S.tiers)) S.tiers[t] = S.tiers[t].filter(id => BY[id]);
  for(const k of ["saved","passes"]) S[k] = (S[k]||[]).filter(id => BY[id]);
  S.deck = (S.deck||[]).filter(id => BY[id] || (typeof id === "string" && id.startsWith("ask:")
    && ASKS.some(a => a.id === id.slice(4) && !S.askSeen.includes(a.id))));
  if(S.deckPos > S.deck.length) S.deckPos = S.deck.length;
  if(S.pending && !BY[S.pending.id]) S.pending = null;
  if(S.view === "place" && !S.pending) S.view = "main";
  rebuildProfile();
  S.tasteTitle = rankAll().length || S.saved.length || S.lifeAns.length ? localTasteTitle() : "";
  render();
  if("serviceWorker" in navigator && location.protocol === "https:")
    navigator.serviceWorker.register("sw.js").catch(() => {});
}
boot();
