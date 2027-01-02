/* Handed — a real, installable book-taste app. Plain JS, no build step.
   Real: Open Library search + covers, Goodreads CSV import, pairwise stack-ranking,
   localStorage persistence. Recommendations draw on a curated catalog with real
   Goodreads rating distributions plus anything you add. */
"use strict";

const APP = "Handed";
const app = document.getElementById("app");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let CATALOG = [], BY = {};
/* Fast lookups over the whole shelf (10k books): fingerprint → book and isbn13 → book,
   maintained by registerCatalog so adopt/merge never scan the array. */
const CAT_FP = new Map(), CAT_ISBN = new Map();
function registerCatalog(list){
  let added = 0;
  for(const b of list){
    if(!b || !b.id || BY[b.id]) continue;
    delete b.prices;
    const fp = fpOf(b);
    if(CAT_FP.has(fp)) continue;             // the premium copy stays the only copy
    CATALOG.push(b); BY[b.id] = b;
    CAT_FP.set(fp, b);
    if(b.isbn13 && !CAT_ISBN.has(b.isbn13)) CAT_ISBN.set(b.isbn13, b);
    added++;
  }
  return added;
}

/* ---------- state ---------- */
function freshState(){
  return { view:"intro", tab:"discover", retView:null,
    extra:{},                                   // user-added books (from search / import)
    tiers:{ loved:[], fine:[], nope:[] },       // the stack rank: ordered ids, best first
    seeded:{},                                  // id -> true when placed without duels (yet), 2 when a change of verdict left it only roughly placed
    placeQueue:[],                              // [{id, tier}] waiting for their duels
    pending:null,                               // {id, tier, lo, hi, asked} mid-placement
    compLog:[],                                 // [[winnerId, loserId, reason?]] every comparison ever made
    saved:[], passes:[], savedMeta:{},           // saved is kept in shown order: Up next, then each pile (orderPiles)
    piles:[], pileOf:{}, pins:{},                // [{id, name}] the reader's own piles; book -> the pile they put it in; book -> its hand-picked place there (in no pile: its place in Up next)
    up:{},                                       // the same for Up next, for a book that also has a place of its own in a pile
    themes:[],                                   // which of our piles are standing, so one more save doesn't redraw them all
    reading:{},                                  // id -> {d: started (0: before we knew), p: the pile it came off, m: its savedMeta}
    pileAt:"next",                               // the pile on screen
    lib:{ piles:[], of:{}, themes:[], at:"all" },   // the Library's piles, kept apart from Saved's: theirs, book -> where they put it, which of ours stand, the one on screen
    dnf:[],                                     // couldn't finish: never ranked, never dealt, a strong signal
    lifeAns:[], lifeNote:"", lifeNotes:[], askSeen:[],
    tagW:{}, lifeW:{}, ax:[0.5,0.5,0.5,0.5],
    blind:false,                                 // came in by "Just show me books": wild cards until there's a loved book to go on
    mode:"foryou", genre:null, deck:[], deckPos:0, hunches:[],
    tasteTitle:"", sinceTitle:0, grImported:false, addFrom:null,
    swipes:0, resortNoted:false,
    mutedAuthors:[],                            // display names; matched on normalized form
    likeId:null,                                // seed of a "More like this" deck (session-only)
    exposure:{}, dealCount:0, encore:[],        // which books were shown when: repeat cooldowns
    nsOrdered:true,                             // nightstand list stored in display (queue) order
    notes:{},                                   // id -> {text, d}: your marginalia, in your own words
    noteAsked:{},                               // id -> true once the note card was answered: kept or skipped (never twice)
    noteTaught:false,                           // the one-time "why we ask" has been read
    wordUse:{ notes:{}, life:{} },              // receipts: whose words were quoted on which books ({key: [book ids]})
    lastVisit:"",                               // local date of the last visit, "YYYY-MM-DD"
    arrived:"",                                 // the date whose first visit was greeted: the arrival line is for that day
    invited:"",                                 // the day the closing card mentioned the invitation: once, ever
    handed:{},                                  // id -> 1 when a book read had first been saved off a card we dealt
    noteCtx:null,                               // {id, ret} while the note card is up: a reload offers it again
    hand:null,                                  // today's hand: {d:"YYYY-MM-DD", n, free}
    hintDay:null, hintOver:false,               // "Tap for more" shows on the very first hand, then never
    faves:[],                                   // pinned bookplate favorites, in pin order (max 4)
    owned:{},                                   // id -> when we learned it's on their shelf at home; read or not
    shelvedAt:{},                               // id -> when it first landed on the shelf
    salt:"",                                    // per-reader phrasing seed, minted once (readerSalt)
    dealt:[],                                   // the last few cards shown: [{id, a, c:[cited ids], k}]
    sinks:[],                                   // passes made in this deal: what their cards leaned on
  };
}
let S = freshState();

const GENRES = [["literary","Literary"],["sci-fi","Sci-fi"],["fantasy","Fantasy"],["mystery","Mystery"],
  ["thriller","Thriller"],["romance","Romance"],["historical","Historical"],["nonfiction","Nonfiction"],
  ["memoir","Memoir"],["horror","Horror"],["classic","Classics"]];

/* ---------- the counter's questions (life context, one card at a time) ---------- */
/* `tags` tilt the ranking; `dom` decides what the answer may be QUOTED on. A tag is a
   lean, not proof: "adventure" can nudge the order, but only a book that is actually
   about the thing may carry the line (see LIFE_DOMAINS). */
const ASKS = [
  { id:"offhours", q:"When you're not reading, where would we find you?", a:[
    { label:"Training for something", tags:["adventure","nonfiction"], dom:"training", line:"you're training for something" },
    { label:"Building something at work", tags:["big-ideas","economics","psychology","nonfiction"], dom:"business", line:"you're building something at work" },
    { label:"Out in the wild", tags:["nature","adventure","science"], dom:"outdoors", line:"your weekends happen outdoors" },
    { label:"Feeding people", tags:["heartwarming","family-saga","funny"], dom:"food", line:"you'd rather be feeding people" },
  ]},
  { id:"tool", q:"Sometimes a book is a tool. What should one do for you right now?", a:[
    { label:"Coach me", tags:["psychology","big-ideas","nonfiction"], dom:"coach", line:"you asked for a book that coaches" },
    { label:"Teach me some history", tags:["history"], dom:"history", line:"you asked to be taught some history" },
    { label:"Explain how the world works", tags:["science","economics","big-ideas","nonfiction"], dom:"world", line:"you want the world explained" },
    { label:"Carry me somewhere else", tags:["fantasy","adventure","epic"], dom:"elsewhere", line:"you asked to be carried somewhere else" },
  ]},
  { id:"when", q:"Honestly, when does the reading actually happen?", a:[
    { label:"Twenty minutes before sleep", tags:[], line:"you read in short sittings", ax:[3,-.08] },
    { label:"Long weekend stretches", tags:["epic"], dom:"long", line:"you read in long stretches", ax:[3,.08] },
    { label:"Planes and trains", tags:["adventure","thriller"], dom:"pageturner", line:"you read on planes and trains" },
    { label:"With a pencil in hand", tags:["literary","philosophical"], dom:"pencil", line:"you read with a pencil in hand" },
  ]},
];
/* Answers are saved whole, so an older install carries the old, broader tags: always
   read an answer through today's definition of it. */
const ASK_BY_LABEL = new Map(ASKS.flatMap(q => q.a.map(a => [a.label, a])));
const askNow = a => ASK_BY_LABEL.get(a.label) || a;
/* Typed notes: [what the note says, tags it leans toward, domain it may be quoted on].
   Whole words only — "a train", "campaign" and "investigate" are not hobbies. */
const NOTE_BRIDGE = [
  [/\b(?:triathl\w*|(?:ultra)?marathon\w*|ironman|cycling|cyclist|swim(?:ming|mer|s)?|rowing|crossfit|(?:rock )?climb(?:ing|er|s)?|runner|training|(?:i|we) (?:run|train)|train(?:ing)? for|running(?! (?:a|an|my|our|the|out)\b))\b/i, ["adventure","nonfiction"], "training"],
  [/\b(?:start-?ups?|business|founders?|invest(?:ing|or|ors|ment|ments)?|product|career|entrepreneur\w*)\b/i, ["big-ideas","economics","psychology","nonfiction"], "business"],
  [/\bhistory\b/i, ["history"], "history"],
  [/\b(?:science|scientist|space|physics|physicist|astronomy)\b/i, ["science","big-ideas"], "science"],
  [/\b(?:cook(?:ing|s)?|chef|food|baking|baker|garden(?:ing|er|s)?)\b/i, ["heartwarming","charming"], "food"],
  [/\b(?:hik(?:e|es|ing|er)|camping|outdoors?|outdoorsy|mountains?|nature|backpacking)\b/i, ["nature","adventure","science"], "outdoors"],
  [/\b(?:kids?|child|children|parents?|parenting|family|toddlers?|baby|mom|mum|dad)\b/i, ["family","motherhood","family-saga"], "family"],
];
/* ---------- the tone guard ----------
   A reader's life note never gets bridged onto a tragedy. Dark tags, dark words in the
   title or our own copy, and the well-known heavy memoirs whose titles give nothing
   away. Over-inclusive on purpose: the cost of a false hit is one missing small line. */
const DARK_TAGS = new Set(["war","military","grief","true-crime","tragedy","heavy","bleak","violent","disaster",
  "mortality","tearjerker","narrated-by-death","mental-health","dark","post-apocalyptic","horror"]);
const DARK_RE = new RegExp(String.raw`\b(?:wars?|warfare|genocid\w*|holocaust|nazis?|hitler|auschwitz|camp \d+|concentration camps?|cambodia\w*|khmer|rwanda\w*|massacres?|slave|slaves|slavery|enslaved|grief|griev\w*|mourning|widow\w*|abus\w+|rape|raped|incest|molest\w*|cancer|leukemia|alzheimer\S*|dementia|terminal(?:ly)? ill\w*|illness|suicid\w*|overdose|addict\w*|methamphetamines?|heroin|murder\w*|kill(?:ed|er|ers|ing|ings|s)?|homicide|serial killer|assassin\w*|kidnap\w*|captive|captivity|hostage|tortur\w*|death|deaths|dead|deadly|deadliest|died|dying|tragic|tragedy|survivors?|refugees?|child soldiers?|terroris\w*|terror|hiroshima|famine|plague|pandemic|lost boys?)\b`, "i");
const DARK_TITLES = new Set(["night","a long way gone","a child called it","the lost boy","a man named dave","the glass castle",
  "running with scissors","lucky","girl interrupted","man s search for meaning","the diary of a young girl",
  "the diary of anne frank","the hiding place","what is the what","columbine","sybil","prozac nation","tuesdays with morrie",
  "the last lecture","angela s ashes","evicted","infidel","tweak","strength in what remains","left to tell",
  "it s not about the bike","the climb","into the wild","i m glad my mom died","the bell jar","beloved","mountains beyond mountains",
  "there are no children here","sleepers","beyond belief","papillon","shantaram","the perfect storm","the psychopath test","wild","educated","the kitchen house"]);
const DARK_CACHE = new WeakMap();
function isDark(b){
  let d = DARK_CACHE.get(b);
  if(d === undefined){
    d = (b.tags || []).some(t => DARK_TAGS.has(t)) || DARK_TITLES.has(stripTitle(b.title))
      || DARK_RE.test([b.title, b.hook, b.sell].filter(Boolean).join(" . "));
    DARK_CACHE.set(b, d);
  }
  return d || isGrave(b) || (typeof b.desc === "string" && DARK_RE.test(b.desc));   // jacket copy arrives later: never cached
}
/* Atrocity is a step past dark. A book about a genocide, a massacre or a war crime is never
   "more of the same" as something saved for fun: no cheerful bridge of any kind reaches it,
   only a plain line from another shelved book about the same history. [subject, words, titles] */
const GRAVE = [
  ["shoah", /\b(?:holocaust|shoah|nazis?|third reich|hitler\S*|himmler|eichmann|auschwitz|birkenau|dachau|treblinka|buchenwald|bergen-belsen|warsaw ghetto|schindler\S*|anne frank|death camps?|concentration camps?)\b/i,
    ["night","maus","the complete maus","man s search for meaning","the hiding place","the diary of a young girl","ordinary men","the boy in the striped pajamas","the boy in the striped pyjamas","sarah s key","if this is a man","the drowned and the saved","number the stars","sophie s choice","the zookeeper s wife","all but my life","i have lived a thousand years","in the garden of beasts"]],
  ["slavery", /\b(?:slave (?:trade|ship)\w*|slavery|enslaved|lynch(?:ing|ings|ed))\b/i, ["twelve years a slave","12 years a slave","beloved"]],
  ["genocide", /\b(?:genocid\w*|ethnic cleansing|khmer|killing fields|cambodia\w*|rwanda\w*|srebrenica|darfur|armenian)\b/i,
    ["left to tell","we wish to inform you that tomorrow we will be killed with our families","first they killed my father","a problem from hell","shake hands with the devil"]],
  ["camps", /\b(?:gulags?|labou?r camps?|camp 14|holodomor)\b/i, ["bloodlands","escape from camp 14"]],
  ["bomb", /\b(?:hiroshima|nagasaki)\b/i, []],
  ["other", /\b(?:war crimes?|atrocit(?:y|ies)(?! archives)|massacres?|exterminat\w+|nanking|nanjing|my lai|wounded knee|trail of tears|leopold\S* ghost|child soldiers?|boy soldiers?|islamic state|school shooting|columbine)\b/i, ["a long way gone","what is the what","caste"]],
].map(([k, re, titles]) => [k, re, new Set(titles)]);
const GRAVE_CACHE = new WeakMap();
/* Which history a book is about, or "" for the great majority that aren't about one. */
function graveOf(b){
  const read = (text, t) => (GRAVE.find(([,, titles]) => t && titles.has(t)) || GRAVE.find(([, re]) => re.test(text)) || [""])[0];
  let g = GRAVE_CACHE.get(b);
  if(g === undefined) GRAVE_CACHE.set(b, g = read([b.title, b.hook, b.sell].filter(Boolean).join(" . "), stripTitle(b.title)));
  return g || (typeof b.desc === "string" ? read(b.desc, "") : "");
}
const isGrave = b => !!graveOf(b);
/* What a life note may be quoted on: each test asks whether the BOOK is about it. */
const has = (b, ...ts) => (b.tags || []).some(t => ts.includes(t));
const SPORT_RE = /\b(?:ultra-?marathon|triathl\w*|ironman|(?:super)?athletes?|athletic|when i talk about running|once a runner|boys in the boat|talent code|talent is overrated|grit: passion|4-hour body|workouts?|endurance (?:sport|athlet|training)\w*)\b/i;
const FOOD_RE = /\b(?:cook|cooks|cooking|cooked|cookbook|chef|recipes?|baking|kitchen confidential|my kitchen|food|foodie|butter|culinary|cuisines?|gardening)\b/i;
const WORK_RE = /\b(?:business|start-?ups?|entrepreneurs?|leadership|leaders|innovat\w+|companies)\b/i;
const COACH_RE = /\b(?:habits?|how to|guide|power of|art of|success\w*|happiness|mindset|willpower|focus|grit|effective|productiv\w*|getting things done|change your|influence|flow|rules|laws|agreements|motivat\w*|better)\b/i;
const LIFE_DOMAINS = {
  training: b => has(b, "nonfiction") && (SPORT_RE.test(b.title) || ["outlive","breath"].includes(stripTitle(b.title))),
  business: b => has(b, "nonfiction") && !has(b, "memoir") && (has(b, "economics") || has(b, "big-ideas") && has(b, "psychology") || WORK_RE.test(b.title)),
  outdoors: b => b.sell && has(b, "nature") || has(b, "nonfiction") && (has(b, "adventure") || has(b, "nature") && !has(b, "science","political","faith")),
  food:     b => has(b, "nonfiction") && !has(b, "political","economics") && FOOD_RE.test(b.title),
  coach:    b => has(b, "nonfiction") && has(b, "psychology","big-ideas") && !has(b, "memoir","biography","history") && (!!b.sell || COACH_RE.test(b.title) && !FOOD_RE.test(b.title)),
  history:  b => has(b, "history") && has(b, "nonfiction") && !has(b, "memoir"),
  world:    b => has(b, "nonfiction") && has(b, "science","economics","big-ideas") && !has(b, "memoir","biography"),
  science:  b => has(b, "science") && has(b, "nonfiction"),
  family:   b => has(b, "family","motherhood","family-saga"),
  elsewhere:b => has(b, "fantasy") || has(b, "adventure") && !has(b, "nonfiction"),
  long:     b => has(b, "epic"),
  pageturner: b => has(b, "thriller") || has(b, "adventure") && !has(b, "nonfiction"),
  pencil:   b => has(b, "literary","philosophical"),
};
/* The shelf a book really stands on. Two books on different ones are never "the same vein",
   whatever tag they happen to share. */
const FICTIONISH = ["fantasy","sci-fi","historical","literary","romance","mystery","thriller","horror","dystopia","magical-realism","fairy-tale","contemporary","YA","coming-of-age"];
function kindOf(b){
  if(has(b, "graphic-novel")) return "comic";
  if(has(b, "poetry")) return "verse";
  if(has(b, "nonfiction", "memoir", "biography", "true-crime")) return "fact";
  return has(b, "history", "science", "economics", "big-ideas") && !has(b, ...FICTIONISH) ? "fact" : "fiction";
}
const axDist = (a, b) => { const x = a.axes || [.5,.5,.5,.5], y = b.axes || [.5,.5,.5,.5]; return x.reduce((s, v, i) => s + Math.abs(v - y[i]), 0); };
const TONE_TAGS = new Set(["funny","comedy","dark","epic","heartwarming","charming","quiet","YA","family","satire","suspense"]);
/* How well two books really go together: 0 is no case at all. Two shared threads that agree
   in feel, or the same first subject and a fair match in feel. A tone ("funny") is not a subject. */
function kinship(a, b){
  if(kindOf(a) !== kindOf(b)) return 0;
  const bt = new Set(specific(b.tags)), on = specific(a.tags).filter(t => bt.has(t)), d = axDist(a, b);
  if(!on.some(t => !TONE_TAGS.has(t))) return 0;
  // tags run most-shelved first, so the first specific one is what a book mostly is: a circus
  // fantasy with some romance in it is no neighbor of a romance
  const la = specific(a.tags)[0], lb = specific(b.tags)[0];
  if(on.length >= 2 && d <= 1.2 && (on.includes(la) || on.includes(lb))) return on.length + 1 - d / 2;
  return la === lb && d <= 1 ? 1.9 - d : 0;
}
const DOM_CACHE = new WeakMap();
function inDomain(b, dom){
  if(!dom || !LIFE_DOMAINS[dom]) return false;
  let m = DOM_CACHE.get(b);
  if(!m) DOM_CACHE.set(b, m = {});
  return m[dom] ?? (m[dom] = !!LIFE_DOMAINS[dom](b));
}
const lifeAnsFor = b => isDark(b) ? null : S.lifeAns.map(askNow).find(a => inDomain(b, a.dom)) || null;
const lifeNoteFor = b => isDark(b) ? null
  : (S.lifeNotes || []).filter(n => !isTender(n)).find(n => NOTE_BRIDGE.some(([re, , dom]) => re.test(n) && inDomain(b, dom))) || null;
/* ---------- the register of what the reader writes ----------
   A book can be light and the note on it heavy. So before the shop repeats anyone's words, or
   answers them, it reads the WORDS. Loss, illness or harm: nothing is quoted, sold against or
   learned from. Anything that isn't plainly warm isn't quoted either: a complaint is never
   offered as a reason to read, and a kind half-sentence is never cut out of an unkind whole. */
const TENDER_RE = new RegExp(String.raw`\b(?:grief|griev\w*|mourn(?:s|ed|ing)?|bereav\w*|funerals?|hospice|passed away|passing of|widow(?:s|ed|er|ers|hood)?|miscarr\w*|stillb\w*|infertil\w*|suicid\w*|self[- ]harm\w*|overdos\w*|cancer|chemo\w*|tumou?rs?|biopsy|diagnos\w*|terminal(?:ly)?|dementia|alzheimer\S*|(?<!great )depression|depressed|panic attacks?|anxiety|ptsd|trauma\w*|abus(?:e|ed|er|ers|ive)|rap(?:e|ed|ist)|assault(?:ed|s)?|molest\w*|divorc\w*|addict(?:ion|ed|s)?|sobriety|relaps\w*|alcoholi\w*|anorexi\w*|bulimi\w*|eating disorder|heartbroken|heart attack|had a stroke|in (?:the )?hospital|intensive care|laid off|lost my job)\b`, "i");
const LOST_RE = /\b(?:died|dies|die|dying|dead|death|killed|gone now|no longer with us|passed)\b/i, OURS_RE = /\b(?:my|our|i|i['\u2019]m|i['\u2019]ve|we|me|us)\b/i;
const LOST_ONE = /\b(?:los(?:t|ing)|lost|miss|without) (?:my|our) (?:\w+ )?(?:mom|mum|mam|mother|dad|father|parents?|husband|wife|partner|brother|sister|son|daughter|baby|child|kids?|friend|gran\w*|nan\w*|pop|aunt\w*|uncle|cousin|dog|cat|boy|girl|love)\b/i;
const isTender = text => { const t = String(text || ""); return TENDER_RE.test(t) || LOST_ONE.test(t) || LOST_RE.test(t) && OURS_RE.test(t); };
const SENTS = /(?<=[.!?]["\u201D\u2019)]?)\s+|\u2026\s*|\.{3,}\s*|\n+/;
const KNOCK = /\b(?:disappoint\w*|wasted?|hat(?:e|ed|es|ing)|dislik\w*|bor(?:ed|ing|edom)|dull|slog|drag(?:s|ged|ging)?|tedious|annoy\w*|irritat\w*|frustrat\w*|confus\w*|forgettable|shallow|predictable|clich\S*|contrived|preachy|pretentious|overrated|over(?:wrought|written|done|long)|bloated|repetitive|messy|clunky|clumsy|awkward|choppy|stilted|wooden|flat|thin|weak|poor|poorly|bad|badly|worse|worst|awful|terrible|horrible|ridiculous|stupid|pointless|rushed|meh|so-so|okay|ok|fine|average|mediocre|skimm\w*|skipp\w*|g(?:a|i)ve up|struggl\w*|lost (?:me|interest)|too|could have|should have|would have|wish\w*|expected|unfortunately|sadly|however|but|though|although|except|not|never|no|nothing|none|neither|nor|barely|hardly|without|lack\w*|missing|problem\w*|issues?|cringe\w*|gratuitous|manipulat\w*|unlike?able|hard to|slow)\b|n['\u2019]t\b/i;
/* "Couldn't put it down" is a no that means yes. */
const YES_NOS = /\b(?:could|can)(?:n['\u2019]t|not| not) (?:put|stop|get over|get enough|wait)\b|\b(?:did|do)n['\u2019]t want (?:it|this|them|the \w+) to (?:end|stop|finish)|\bnever (?:wanted (?:it|this) to end|shows? off|showed off|left me|forget\w*)|\bwon['\u2019]t forget|\bnot (?:a|one) (?:single )?(?:word|sentence|page|scene|note) (?:wasted|too many|out of place)|\b(?:have|has|had)n['\u2019]t stopped (?:thinking|talking)|\b(?:did|could)(?:n['\u2019]t| not) (?:see|expect) (?:it |that )?coming|\bslow burn\b/gi;
const CHEER = /\b(?:gorgeous|beautiful\w*|lovely|stunning|funny|hilarious|laugh\w*|devastat\w*|wreck\w*|fascinat\w*|gripping|tender|smart|clever|brilliant\w*|haunt\w*|cried|loved?|adore\w*|great|good|excellent|perfect\w*|masterpiece|favou?rite|best|wonderful\w*|warm\w*|kind|sharp|incredible|amazing|delight\w*|charming|vivid|alive|immersive|moved|moving|recommend\w*|one sitting|two sittings|devoured|(?:flew|tore) through|stayed with me|stuck with me|couldn['\u2019]t (?:put|stop)|restrained|honest|generous)\b/i;
const isKnock = s => KNOCK.test(s.replace(YES_NOS, " "));
/* The sentences on one book the shop may repeat, as the text to quote from. Loved books: whole
   sentences with nothing against them. Fine ones: only those that are plainly for it. */
function warmText(id){
  const t = S.notes?.[id]?.text, loved = S.tiers.loved.includes(id);
  if(!t || isTender(t) || !loved && !S.tiers.fine.includes(id) && !S.reading[id]) return "";
  return String(t).split(SENTS).filter(s => s && s.trim() && !isKnock(s) && (loved || CHEER.test(s))).join("\n");
}
/* ---------- marginalia: what your own words about a book teach the profile ----------
   Each rule reads a note and moves weight onto THAT book's specific tags (never invented
   ones), plus a small axis nudge. Modest on purpose: your ranking stays the louder signal. */
const MARGIN_RULES = [
  [/couldn.?t put it down|one sitting|flew through|tore through|devoured|page.?turner/i, { tags:.4, ax:[3,-.05] }],
  [/the sentences|the prose|beautifully written|gorgeous|the writing itself/i, { tags:.25, plus:["literary"], plusW:.5, ax:[2,.06] }],
  [/learned so much|fascinat|mind.?blow|taught me|eye.?open/i, { tags:.4 }],
  [/made me cry|devastat|wrecked|moved me|heartbreak|haunt/i, { tags:.3, ax:[0,.05] }],
  [/funny|laughed|hilarious|witty/i, { tags:.2, plus:["funny"], plusW:.4 }],
  [/slow burn|slow but worth|worth the patience/i, { ax:[3,.06] }],
  [/dragged|too long|a slog|lost me/i, { fineOnly:true, tags:-.15, ax:[3,-.04] }],
];
/* Praise for the PROSE belongs to whoever wrote it, so it follows the author to their other
   books. Read clause by clause: "the writing was clumsy" is about the writing, not for it. */
const PROSE_RE = /\b(?:sentences|every sentence|prose|(?:the|her|his|their|such|(?:\w+(?:ful|ous|ant|ing))) writing(?! (?:an?|his|her|their|process|desk|on the wall)\b)|(?:beautifully|gorgeously|brilliantly|wonderfully|exquisitely|elegantly|superbly|well|so)[ -]written|writes (?:so|like|beautifully|with))\b/i;
const PROSE_KNOCK = /\b(?:not|never|no|nothing|without|despite|hat(?:e|ed)|dislik\w*|bad|badly|poor|poorly|weak|worse|worst|awful|terrible|clunky|clumsy|flat|dull|stiff|awkward|choppy|dry|lazy|boring|bored|repetitive|annoy\w*|irritat\w*|distract\w*|dragged|slog|over(?:wrought|written|done)|purple|pretentious|okay|ok|fine|average|plain|meh|so-so|struggled|skimmed|skipped|too)\b|n['\u2019]t\b/i;
const HOOKED = /\b(?:could|can)(?:n['\u2019]t|not| not) (?=(?:put|stop|get over|get enough)\b)/gi;
const praisesProse = text => String(text || "").replace(HOOKED, "").split(/[.!?;,\u2014\u2013\n]+|\b(?:but|though|although|yet)\b/i)
  .some(c => PROSE_RE.test(c) && !PROSE_KNOCK.test(c));

/* ---------- persistence ---------- */
let saveT = null;
let SAVE_HALT = false;    // a restore has just written the file's state: nothing may save over it before the reload
let LAST_RAW = null;      // the saved shelf exactly as this tab last read or wrote it
let SAVE_FAILED = false;
function saveNow(){
  clearTimeout(saveT); saveT = null;
  if(SAVE_HALT) return false;
  takeTheirs();
  const raw = JSON.stringify({ ...packState(), stash: stashBooks() });
  if(raw === LAST_RAW) return true;
  const put = () => { localStorage.setItem("folio-v1", raw); LAST_RAW = raw; };
  try { put(); }
  catch(e){
    // full: everything here that can be fetched again makes way for what can't
    try { ["old-desc-v4", "olr-v1", "fresh-v2"].forEach(k => localStorage.removeItem(k)); put(); }
    catch(e2){
      console.warn("[handed] couldn't save:", e2 && e2.name);
      if(!SAVE_FAILED){ SAVE_FAILED = true; setTimeout(() => toast("This phone is out of room, so your last change isn't saved. Back up in Settings, then free some space."), 30); }
      return false;
    }
  }
  SAVE_FAILED = false; keepStorage();
  return true;
}
/* Ask the browser, once, not to clear the shelf when it runs short of room. */
function keepStorage(){
  try {
    if(localStorage.getItem("handed-persist") || !navigator.storage?.persist || !(rankAll().length || S.saved.length)) return;
    localStorage.setItem("handed-persist", "1");
    navigator.storage.persist().catch(() => {});
  } catch(e){}
}
/* ---------- two tabs, one shelf ----------
   Each tab holds the whole shelf in memory, so the last to save used to win and the other's
   notes were gone. Now every save first looks at what's stored. If another tab has written since,
   the two are put together against the version both started from: what either one changed stands,
   and where both changed the same thing the newer note, or this tab's answer, is kept. What's on
   screen (the tab, the deck, the open card) stays each tab's own. */
const TAB_KEYS = ["view", "tab", "retView", "mode", "genre", "deck", "deckPos", "hunches", "likeId", "pileAt", "addFrom", "noteCtx",
  "dealt", "sinks", "dealCount", "tasteTitle", "sinceTitle", "hand", "ax", "swipes", "stash", "arrived", "lastVisit"];
const sameJ = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const isMap = x => !!x && typeof x === "object" && !Array.isArray(x);
function merge3(base, mine, theirs){
  if(sameJ(mine, base)) return theirs;
  if(sameJ(theirs, base) || sameJ(mine, theirs)) return mine;
  if(Array.isArray(mine) && Array.isArray(theirs)){
    const key = x => typeof x === "string" ? x : JSON.stringify(x), was = new Set((Array.isArray(base) ? base : []).map(key));
    const they = new Set(theirs.map(key)), out = mine.filter(x => !was.has(key(x)) || they.has(key(x))), have = new Set(out.map(key));
    theirs.forEach((x, i) => {   // what they added goes in beside the neighbour it had there
      if(was.has(key(x)) || have.has(key(x))) return;
      let j = i - 1; while(j >= 0 && !have.has(key(theirs[j]))) j--;
      out.splice(j < 0 ? 0 : out.findIndex(y => key(y) === key(theirs[j])) + 1, 0, x); have.add(key(x));
    });
    return out;
  }
  if(isMap(mine) && isMap(theirs)){
    if("text" in mine || "text" in theirs) return (theirs.d || 0) > (mine.d || 0) ? theirs : mine;   // a note is one thing: never half of each
    const b = isMap(base) ? base : {}, out = {};
    for(const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])){ const v = merge3(b[k], mine[k], theirs[k]); if(v !== undefined) out[k] = v; }
    return out;
  }
  return mine === undefined ? theirs : mine;
}
/* Where a book stands: one answer per book, however many tabs had a say. */
const placeIn = (s, id) => ["loved", "fine", "nope"].find(t => s.tiers?.[t]?.includes(id)) || (s.saved?.includes(id) ? "saved" : s.reading?.[id] ? "reading" : s.dnf?.includes(id) ? "dnf" : "");
function mergeShelves(base, mine, theirs){
  const out = merge3(base, mine, theirs);
  for(const k of TAB_KEYS) if(k in mine) out[k] = mine[k]; else delete out[k];
  out.pending = mine.view === "place" || sameJ(theirs.pending, base.pending) ? mine.pending : theirs.pending;
  if(out.lib && mine.lib) out.lib.at = mine.lib.at;
  const spots = {}, mark = (ids, at) => ids.forEach(id => (spots[id] ||= []).push(at));
  for(const t of ["loved", "fine", "nope"]) mark(out.tiers[t], t);
  mark(out.saved || [], "saved"); mark(Object.keys(out.reading || {}), "reading"); mark(out.dnf || [], "dnf");
  for(const [id, at] of Object.entries(spots)) if(at.length > 1){
    const m = placeIn(mine, id), keep = m !== placeIn(base, id) ? m : placeIn(theirs, id), stay = at.includes(keep) ? keep : at[0];
    for(const k of at) if(k !== stay){
      if(k in out.tiers) out.tiers[k] = out.tiers[k].filter(x => x !== id);
      else if(k === "reading") delete out.reading[id];
      else out[k] = out[k].filter(x => x !== id);
    }
  }
  return out;
}
/* Bring in what another tab has saved since this one last looked. True when the shelf itself changed. */
function takeTheirs(){
  let raw = null;
  try { raw = localStorage.getItem("folio-v1"); } catch(e){ return false; }
  if(raw === null || raw === LAST_RAW) return false;
  let theirs, base;
  try { theirs = JSON.parse(raw); base = LAST_RAW === null ? freshState() : JSON.parse(LAST_RAW); } catch(e){ return false; }
  if(!theirs || !theirs.tiers || !base || !base.tiers) return false;
  LAST_RAW = raw;
  const mine = JSON.parse(JSON.stringify(packState())), now = mergeShelves(base, mine, theirs);
  if(sameJ(now, mine)) return false;
  Object.values(now.extra || {}).forEach(b => { if(b && b.id) BY[b.id] ??= b; });
  (theirs.stash || []).forEach(b => { if(b && b.id && b.title && !BY[b.id]){ BY[b.id] = b; STASH.set(b.id, b); } });
  for(const k of Object.keys(now)) S[k] = now[k];
  if(S.pending && S.tiers[S.pending.tier]) S.pending.hi = Math.min(S.pending.hi, S.tiers[S.pending.tier].length), S.pending.lo = Math.min(S.pending.lo, S.pending.hi);
  rebuildProfile();
  const shelf = s => JSON.stringify([s.tiers, s.saved, s.reading, s.dnf, s.notes, s.piles, s.pileOf, s.lib, s.lifeNotes, s.lifeAns, s.owned, s.mutedAuthors]);
  return shelf(now) !== shelf(mine);
}
let THEIRS_DUE = false;   // the shelf moved in another tab and this screen hasn't said so yet
function showTheirs(){
  if(!THEIRS_DUE || document.hidden || S.view !== "main" || document.querySelector(".sheet, #app :focus:is(input, textarea)")) return;
  THEIRS_DUE = false; repaintHere();
}
addEventListener("storage", e => {
  if(e.key !== "folio-v1" || e.newValue === null || !BOOTED || SAVE_HALT) return;
  if(takeTheirs()) THEIRS_DUE = true;
  showTheirs();
});
document.addEventListener("visibilitychange", () => { if(!document.hidden && BOOTED && !SAVE_HALT){ if(takeTheirs()) THEIRS_DUE = true; showTheirs(); } });
/* Everything worth keeping: the two weight tables are always rebuilt from the rest. */
function packState(){ const { tagW, lifeW, ...keep } = S; return keep; }
function persist(){
  clearTimeout(saveT);
  saveT = setTimeout(saveNow, 250);
}
addEventListener("pagehide", () => { if(saveT) saveNow(); });   // a quick reload never loses the last tap
/* The books on screen right now, saved whole: most live on the lazy second shelf, and a
   reload has to be able to show the same card, duel or note before that shelf arrives. */
function stashBooks(){
  const p = S.pending, ids = [...S.deck.slice(S.deckPos, S.deckPos + 3), S.noteCtx?.id, ...readingIds().slice(0, 6),
    ...(p ? [p.id, ...S.tiers[p.tier].slice(p.lo, p.hi)] : [])];
  const on = ids.map(id => BY[id]).filter(b => b && !CURATED.has(b.id)), have = new Set(on.map(b => b.id));
  // and the reader's own shelf, without the jackets: a reason has to read the same after a reload,
  // and a day the second shelf can't be reached still shows every book by name
  const kin = [...new Set([...S.tiers.loved, ...S.saved, ...S.tiers.fine, ...Object.keys(S.reading), ...S.tiers.nope, ...(S.dnf || [])])].slice(0, 600).map(id => BY[id]).filter(b => b && !CURATED.has(b.id) && !S.extra[b.id] && !have.has(b.id));
  return [...on, ...kin.map(({ desc, ...b }) => b)];
}
function restore(){
  try {
    const raw = localStorage.getItem("folio-v1");
    if(!raw) return;
    LAST_RAW = raw;
    const r = JSON.parse(raw);
    if(r && r.tiers) S = soundState(Object.assign(freshState(), r));
    // the counter's notes grew from one line to many: carry the old single note over
    if(r && r.hintOver === undefined && (r.swipes || 0) >= HAND_SIZE) S.hintOver = true;   // long past their first hand
    if(r && r.noteTaught === undefined && Object.keys(S.notes || {}).length) S.noteTaught = true;
    if(r && r.piles === undefined && r.nsOrdered === true) S.pins = handOrder(S.saved, S.savedMeta);
    tidyPiles(S); tidyReading(S);
    if(!S.owned || typeof S.owned !== "object" || Array.isArray(S.owned)) S.owned = {};
    // an install from before visits were dated: its last hand is the best record of one
    if(r && r.lastVisit === undefined) S.lastVisit = (r.hand && r.hand.d) || todayKey();
    const wu = S.wordUse;
    S.wordUse = { notes: (wu && wu.notes) || {}, life: (wu && wu.life) || {} };
    if(S.lifeNote && !(S.lifeNotes || []).includes(S.lifeNote)){ S.lifeNotes = [...(S.lifeNotes || []), S.lifeNote]; S.lifeNote = ""; }
    mendNotes();
  } catch(e){
    // unreadable is not the same as empty: what was there is set aside before anything is written over it
    console.warn("[handed] the saved shelf couldn't be read:", e && e.message);
    try { const raw = localStorage.getItem("folio-v1"); if(raw) localStorage.setItem("handed-unread", raw); } catch(e2){}
    S = freshState(); SHELF_UNREAD = true;
  }
}
let SHELF_UNREAD = false;

/* ---------- helpers ---------- */
function hash32(s){ let h = 7; for(const c of String(s)) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0; return Math.abs(h); }
/* Phrasing varies by book AND by reader: a random id minted once per install seeds the
   template pick, so two people handed the same book read different sentences. */
function readerSalt(){
  if(!S.salt){ S.salt = Math.random().toString(36).slice(2, 10) + Date.now().toString(36); persist(); }
  return S.salt;
}
function pickI(n, id, kind){
  let h = hash32(id + "|" + kind + "|" + readerSalt());
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) % n;
}
const pickT = (T, id, kind) => T[pickI(T.length, id, kind)];
/* One book, many editions: ISBNs differ and titles grow subtitles ("Unbroken: A World
   War II Story…"). A fingerprint — subtitle-stripped title + author surname — is how
   every layer (adopt, deck, fresh merge, boot migration) decides two records are one book. */
/* Accents and ligatures fold too: "Bronte" finds Brontë, and an edition filed under either is one book. */
const LIGS = { "\u00f8":"o", "\u0142":"l", "\u00df":"ss", "\u00e6":"ae", "\u0153":"oe", "\u0111":"d", "\u00f0":"d", "\u00fe":"th", "\u0131":"i" };
function normT(s){ s = String(s ?? "").toLowerCase();
  if(/[^\x00-\x7f]/.test(s)) s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\u00f8\u0142\u00df\u00e6\u0153\u0111\u00f0\u00fe\u0131]/g, c => LIGS[c]);
  return s.replace(/[^a-z0-9]+/g, " ").trim(); }
function stripTitle(t){ return normT(String(t ?? "").split(":")[0].replace(/\s*\([^)]*\)\s*$/, "")); }
function fpOf(b){ return b._fp || (b._fp = stripTitle(b.title) + "|" + (normT(b.author).split(" ").pop() || "")); }
function stars(r){ const f = Math.round(r || 0); return "★".repeat(f) + "☆".repeat(5-f); }
const ratingsN = n => `${fmtCount(n)} rating${+n === 1 ? "" : "s"}`;
function fmtCount(n){ n = Math.max(0, +n || 0); return n >= 999500 ? (n/1e6).toFixed(1).replace(/\.0$/, "")+"M" : n >= 1e3 ? Math.round(n/1e3)+"K" : String(n || 0); }
const readFor = (msg, least, lead) => Math.max(least, lead + 55 * msg.length);
const sayAloud = msg => { const s = document.getElementById("aloud"); if(s) s.textContent = msg; };
function toast(msg){
  sayAloud(msg);
  document.querySelectorAll(".toast").forEach(t => t.remove());
  const t = document.createElement("div"); t.className = "toast"; t.innerHTML = "<span></span>";
  t.firstChild.textContent = msg;
  app.appendChild(t); seatToast(); setTimeout(() => t.remove(), readFor(msg, 2400, 1200));
}
const dropToast = () => app.querySelectorAll(":scope > .toast").forEach(t => t.remove());
/* A sheet opening is a new screen: whatever the last one was saying leaves with it. A toast
   that arrives in the same breath as the sheet belongs to the sheet, and stays. */
new MutationObserver(recs => {
  const fresh = new Set(recs.flatMap(r => [...r.addedNodes]));
  if([...fresh].some(n => n.isConnected && n.classList?.contains("sheet")))
    app.querySelectorAll(":scope > .toast").forEach(t => { if(!fresh.has(t)) t.remove(); });
}).observe(document.getElementById("app"), { childList: true });
/* ---------- every sheet is a dialog ----------
   Focus moves into it, what's behind it is out of reach, Escape closes it, and so does the phone's
   Back, which used to leave the app. One entry goes on the history while any sheet is up, and comes
   off again when the last one closes by other means. */
const SHEET = { up: false, from: null, entry: false, popping: false };
const topSheet = () => [...app.querySelectorAll(":scope > .sheet")].pop();
function shutTop(){
  const d = topSheet(); if(!d) return false;
  const x = d.querySelector(".sheetx") || d.previousElementSibling;
  if(x?.click) x.click();
  if(d.isConnected){ d.previousElementSibling?.matches(".sheetveil") && d.previousElementSibling.remove(); d.remove(); }
  return true;
}
function watchSheets(){
  const d = topSheet();
  app.querySelectorAll(":scope > .view").forEach(v => { v.inert = !!d; });
  if(d && !d.dataset.dialog){
    d.dataset.dialog = "1"; d.tabIndex = -1;
    if(!d.hasAttribute("role")) d.setAttribute("role", "dialog");
    d.setAttribute("aria-modal", "true");
    const h = d.querySelector("h1, h2, .head .t, h3"); if(h && !d.hasAttribute("aria-label")) d.setAttribute("aria-label", h.textContent.trim());
    if(!SHEET.up) SHEET.from = SHEET.last;
    if(!d.contains(document.activeElement)) d.focus({ preventScroll: true });
  }
  if(d && !SHEET.entry && !SHEET.popping){ try { history.pushState({ sheet: 1 }, ""); SHEET.entry = true; } catch(e){} }
  if(!d && SHEET.up){
    if(SHEET.from?.isConnected && !SHEET.from.matches("input, textarea") && document.activeElement === document.body) SHEET.from.focus({ preventScroll: true });
    SHEET.from = null;
    if(SHEET.entry){ SHEET.entry = false; SHEET.popping = true; history.back(); }
  }
  SHEET.up = !!d;
}
new MutationObserver(watchSheets).observe(app, { childList: true });
app.addEventListener("focusin", e => { if(!e.target.closest(".sheet")) SHEET.last = e.target; });
addEventListener("popstate", () => {
  if(SHEET.popping){ SHEET.popping = false; if(topSheet()) watchSheets(); return; }   // that was us, tidying up
  SHEET.entry = false;
  if(shutTop()) setTimeout(watchSheets);   // it may have handed over to the sheet it came from
});
document.addEventListener("keydown", e => {
  if(e.key !== "Escape" || e.defaultPrevented || e.isComposing || !topSheet()) return;
  e.preventDefault(); shutTop();
});
/* A toast never sits on a button: it rides just above whatever row of actions the screen
   ends in. Where the buttons live mid-screen (a sheet, a duel, the note card, adding books) it goes up top. */
function seatToast(){
  const t = document.querySelector(".toast");
  if(!t) return;
  const box = app.getBoundingClientRect(), last = q => [...app.querySelectorAll(q)].pop();
  // two lines hug their words: a wrapped box otherwise keeps the full width and an empty right side
  const say = t.querySelector("span"), rg = document.createRange();
  say.style.width = ""; rg.selectNodeContents(say);
  const lines = [...rg.getClientRects()];
  if(lines.length) say.style.width = Math.ceil(Math.max(...lines.map(l => l.right)) - Math.min(...lines.map(l => l.left))) + 1 + "px";
  let y = null;
  const shelfTab = S.view === "main" && S.tab !== "discover";   // Saved and Library: every row down there is a button, so it sits by the wordmark
  if(!last(".sheet") && !shelfTab){
    const card = last(".view.main .deck .card"), acts = card && card.querySelector(".cfront .acts");
    if(acts) y = card.closest(".deck").getBoundingClientRect().top + card.offsetTop + acts.offsetTop;   // layout, not paint: the card may be mid-swipe
    else if(!card && last(".view.duel")){   // a duel or the note card: under the last button if there's room, never over the question
      const end = last(".view.duel").lastElementChild.getBoundingClientRect().bottom, h = t.offsetHeight;
      if(box.bottom - end > h + 20) y = box.bottom - 4;
    }
    else if(!card){ const row = last(".view.main > .reasonstrip") || last(".view.main .tabbar"); if(row) y = row.getBoundingClientRect().top; }
  }
  t.classList.toggle("up", y === null);
  t.classList.toggle("bysheet", !!last(".sheet"));   // leaves the × its corner
  t.classList.toggle("bymark", shelfTab && !last(".sheet"));   // covers the wordmark whole rather than cutting it in half
  t.style.bottom = y === null ? "" : Math.round(box.bottom - y + 8) + "px";
}
/* one-level rewind for a wrong swipe: session-only, cleared on a fresh deal */
let LAST_SWIPE = null;
let SWIPED_SESSION = false;   // once the reader starts playing a hand, the big shelf won't rebuild it
function undoSwipe(){
  if(!LAST_SWIPE) return;
  const { id, dir, wasSaved, wasPassed, meta } = LAST_SWIPE; LAST_SWIPE = null;
  if(dir > 0 && !wasSaved){ unpile(id); S.saved = S.saved.filter(x => x !== id); delete S.savedMeta[id]; if(meta) S.savedMeta[id] = meta; }
  if(dir < 0 && !wasPassed){ S.passes = S.passes.filter(x => x !== id); if(S.exposure) delete S.exposure[id]; }
  S.deckPos = Math.max(0, S.deckPos - 1); FACED = id;   // it was good enough to face once
  S.swipes = Math.max(0, (S.swipes || 0) - 1);
  handBack();
  if(S.dealt.length && S.dealt[S.dealt.length - 1].id === id) S.dealt.pop();
  S.sinks = S.sinks.filter(x => x.id !== id);
  rebuildProfile(); persist(); render();
  toast(S.tab === "discover" ? "Back on top." : dir > 0 ? "Undone. It's back in your deck, not saved." : "Undone. It's back in your deck.");
}
function toastUndo(msg, onUndo){
  sayAloud(msg);
  document.querySelectorAll(".toast").forEach(t => t.remove());
  const t = document.createElement("div"); t.className = "toast";
  t.innerHTML = `<span></span><button class="undob">Undo</button>`;
  t.querySelector("span").textContent = msg;
  t.querySelector(".undob").onclick = () => { t.remove(); onUndo(); };
  app.appendChild(t); seatToast(); setTimeout(() => t.remove(), readFor(msg, 5200, 2600));
}
/* Taking a book back off the shelf or the saved list. The whole footprint goes —
   tiers, saved, seeded, queue, and every duel it took part in, so the why-engine
   never argues from a book that's been disowned. Undo restores all of it. */
function snapshotShelf(){
  return { tiers:{ loved:[...S.tiers.loved], fine:[...S.tiers.fine], nope:[...S.tiers.nope] },
    saved:[...S.saved], passes:[...S.passes], savedMeta:{...S.savedMeta}, pileOf:{...S.pileOf}, pins:{...S.pins}, up:{...S.up}, reading:{...S.reading}, seeded:{...S.seeded},
    piles:S.piles.map(p => ({ ...p })), libPiles:S.lib.piles.map(p => ({ ...p })), muted:[...(S.mutedAuthors || [])], grImported:S.grImported,
    dnf:[...(S.dnf || [])], faves:[...(S.faves || [])], owned:{...S.owned}, libOf:{...S.lib.of}, shelvedAt:{...S.shelvedAt}, handed:{...S.handed},
    compLog:S.compLog.map(p => [...p]), placeQueue:(S.placeQueue || []).map(e => ({...e})) };
}
function restoreShelf(sn){
  S.tiers = sn.tiers; S.saved = sn.saved; S.passes = sn.passes;
  S.savedMeta = sn.savedMeta; S.pileOf = sn.pileOf; S.pins = sn.pins; S.up = sn.up; S.reading = sn.reading; S.seeded = sn.seeded; S.dnf = sn.dnf || S.dnf; S.faves = sn.faves || S.faves; S.owned = sn.owned || S.owned;
  S.compLog = sn.compLog; S.placeQueue = sn.placeQueue; S.lib.of = sn.libOf; S.shelvedAt = sn.shelvedAt; S.handed = sn.handed;
  S.piles = sn.piles; S.lib.piles = sn.libPiles; S.mutedAuthors = sn.muted; S.grImported = sn.grImported;
  rebuildProfile(); refreshTasteTitle(); resortDeck(); persist();
}
/* One way back for every change of verdict and every re-rank. What the shelf knew about this one
   book is noted before the change (S.pending carries it through the duels, reloads too), and Undo
   puts that back: band, slot, settling, pile, pins, its duels as they were. Only this book moves,
   so anything else done in the meantime stands. */
function rankMemo(id){
  const at = l => (l || []).indexOf(id), q = (S.placeQueue || []).findIndex(e => e.id === id), tier = tierNow(id);
  return { id, tier, i: at(S.tiers[tier]), seeded: S.seeded[id], since: S.shelvedAt[id], q, entry: q < 0 ? null : { ...S.placeQueue[q] }, fave: at(S.faves),
    log: S.compLog.map((c, i) => [i, [...c]]).filter(([, c]) => c[0] === id || c[1] === id), of: { ...S.lib.of }, themes: [...(S.lib.themes || [])] };
}
function undoRank(m){
  const id = m.id, not = x => x !== id, back = (l, i) => { if(i >= 0) l.splice(i, 0, id); return l; };
  dropReasonStrip();
  for(const t of Object.keys(S.tiers)) S.tiers[t] = S.tiers[t].filter(not);
  back(S.tiers[m.tier], m.i);
  S.dnf = (S.dnf || []).filter(not); S.faves = back((S.faves || []).filter(not), m.fave);
  if(m.seeded) S.seeded[id] = m.seeded; else delete S.seeded[id];
  if(m.since) S.shelvedAt[id] = m.since; else delete S.shelvedAt[id];
  S.placeQueue = (S.placeQueue || []).filter(e => e.id !== id); if(m.entry) S.placeQueue.splice(m.q, 0, m.entry);
  S.compLog = S.compLog.filter(([w, l]) => w !== id && l !== id); m.log.forEach(([i, c]) => S.compLog.splice(i, 0, c));
  S.lib.of = { ...m.of }; S.lib.themes = [...m.themes];
  rebuildProfile(); refreshTasteTitle(); resortDeck();
  // the placement may have gone on to ask for a note: that question goes with it, unless it's being answered
  if(S.view === "note" && NOTE_CTX?.id === id && !document.querySelector("[data-notetext]")?.value.trim()){
    const ret = NOTE_CTX.ret; NOTE_CTX = S.noteCtx = null; S.view = ret === "build" ? "build" : "main"; render(); }
  else if(S.view !== "note") repaintHere();
  persist();
}
/* The way back for everything that only changes where a book is kept: take the picture first, say it
   after. A card that was facing when it was answered faces again. */
const shelfMemo = id => ({ ...snapshotShelf(), face: S.view === "main" && S.tab === "discover" && S.deck[S.deckPos] === id && !handDone() ? id : null, noted: S.noteCtx });
const sayUndo = (msg, sn) => toastUndo(msg, () => { const on = document.querySelector(".sheet[data-book]")?.dataset.book;
  restoreShelf(sn);
  if(sn.face && S.deck[S.deckPos] !== sn.face){ S.deck = S.deck.filter((x, i) => i < S.deckPos || x !== sn.face); S.deck.splice(S.deckPos, 0, sn.face); FACED = sn.face; handBack(); if(S.dealt[S.dealt.length - 1]?.id === sn.face) S.dealt.pop(); persist(); }
  repaintHere();
  if(on && BY[on]) openSheet(BY[on]); });
const sayRank = (msg, m) => m ? toastUndo(msg, () => undoRank(m)) : toast(msg);
function removeBook(id){
  const sn = snapshotShelf();
  for(const t of Object.keys(S.tiers)) S.tiers[t] = S.tiers[t].filter(x => x !== id);
  unpile(id); S.saved = S.saved.filter(x => x !== id);
  S.dnf = (S.dnf || []).filter(x => x !== id);
  delete S.savedMeta[id]; delete S.seeded[id]; delete S.owned[id]; delete S.reading[id]; delete S.shelvedAt[id]; delete S.handed[id];
  S.compLog = S.compLog.filter(([w, l]) => w !== id && l !== id);
  S.placeQueue = (S.placeQueue || []).filter(e => e.id !== id);
  if(S.pending?.id === id) S.pending = null;
  prunePins();
  rebuildProfile(); refreshTasteTitle(); resortDeck(); persist();   // the undealt deck re-argues without it
  return sn;
}
/* ---------- couldn't finish: the strongest quiet signal ----------
   A DNF is not a rank. The book leaves every shelf and queue, never duels, never
   deals again, and its tags take a hard negative. It keeps its own corner of the
   Library, because abandoning a book is something the counter should remember. */
function markDnf(id){
  keepLive(id); dropFromDeck(id);
  for(const t of Object.keys(S.tiers)) S.tiers[t] = S.tiers[t].filter(x => x !== id);
  leaveLists(id); delete S.seeded[id];
  S.placeQueue = (S.placeQueue || []).filter(e => e.id !== id);
  S.compLog = S.compLog.filter(([w, l]) => w !== id && l !== id);
  if(S.pending?.id === id) S.pending = null;
  if(!(S.dnf || []).includes(id)) S.dnf = [...(S.dnf || []), id];
  prunePins();
  S.shelvedAt[id] = S.shelvedAt[id] || Date.now();
  rebuildProfile(); refreshTasteTitle(); resortDeck(); persist();
}
function unDnf(id){
  S.dnf = (S.dnf || []).filter(x => x !== id);
  rebuildProfile(); refreshTasteTitle(); resortDeck(); persist();
}
/* Saved, passed, set-down and reading now are all things said about a book you haven't finished.
   Finishing it overrules every one of them. */
function leaveLists(id){
  unpile(id);
  for(const k of ["saved", "passes", "dnf"]) S[k] = (S[k] || []).filter(x => x !== id);
  delete S.savedMeta[id]; delete S.reading[id];
  if(LAST_SWIPE?.id === id) LAST_SWIPE = null;   // that swipe is history now: nothing left to undo
}
/* A book that just got an answer has no business still waiting in the undealt deck. */
function dropFromDeck(id){
  const i = S.deck.indexOf(id, S.deckPos);
  if(i >= 0) S.deck.splice(i, 1);
}
/* A bookplate pin only means something while its book is on the shelf. */
function prunePins(){ const on = readSet();
  S.faves = (S.faves || []).filter(id => on.has(id) || S.pending?.id === id); }   // mid-duel, a book is off the shelf for a moment
const SPINE_COLORS = [
  ["#1F4A38","#143327"],["#6E2B26","#4E1D1A"],["#2C3A58","#1E2A42"],["#7A5A1E","#5C4315"],
  ["#4A2E4D","#362039"],["#2A3439","#1C2428"],["#5B3A29","#42291D"],["#44503A","#303A29"],
];
/* Covers: Goodreads CDN (catalog) → Open Library by cover id → by ISBN → painted spine.
   The spine is always painted underneath, so a failed image just reveals it. */
function coverCandidates(b){
  const c = [];
  if(b.cover) c.push(b.cover);
  if(b.cover_m) c.push(b.cover_m);
  if(b.cover_i) c.push(`https://covers.openlibrary.org/b/id/${b.cover_i}-L.jpg`);
  const n = coverIsbn(b);
  if(n) c.push(`https://covers.openlibrary.org/b/isbn/${n}-L.jpg?default=false`);
  return c;
}
/* The title painted on a cover we have no art for. The subtitle stays off a small spine, and
   the type shrinks until the longest word fits, so "Karamazov" is never "Karamaz". */
const coverTitle = t => { const s = String(t || ""), head = s.split(":")[0].replace(/(\S)\s*\([^)]*\)\s*$/, "$1"); return s.length > 34 ? cutWords(head, 60) : s; };
const coverWord = t => Math.max(5, ...coverTitle(t).split(/[\s\u2013\u2014-]+/).map(w => w.length));
function cover(b, cls=""){
  const [c1, c2] = SPINE_COLORS[hash32(b.id) % SPINE_COLORS.length];
  const cands = coverCandidates(b);
  return `<span class="covw ${cls}" style="background:linear-gradient(165deg,${c1},${c2})">
    <span class="covt" style="--lw:${coverWord(b.title)}"><b>${esc(coverTitle(b.title))}</b><i>${esc(b.author)}</i></span>
    ${cands.length ? `<img class="covbg" src="${esc(cands[0])}" alt="" loading="lazy" aria-hidden="true">
    <img src="${esc(cands[0])}" data-ci="0" data-bid="${esc(b.id)}" alt="" loading="lazy">` : ""}</span>`;
}
document.addEventListener("error", e => {
  const t = e.target;
  if(!t || t.tagName !== "IMG" || !t.closest || !t.closest(".covw")) return;
  const b = BY[t.dataset.bid];
  const next = (+t.dataset.ci || 0) + 1;
  const cands = b ? coverCandidates(b) : [];
  if(window.caches) caches.open("handed-covers-v1").then(c => c.delete(t.src)).catch(() => {});   // a cover that failed isn't worth keeping
  if(next < cands.length){ t.dataset.ci = next; t.src = cands[next]; }
  else t.remove();
}, true);

/* ---------- live ratings (Open Library) ----------
   Books added after the 2017 snapshot carry no frozen rating; they name their Open
   Library work (olid) instead and the numbers are fetched live, cached 7 days.
   Honesty rules: under 20 ratings we show nothing, the histogram needs 50+, and
   every number is labeled "on Open Library" — a smaller crowd than Goodreads. */
const OLR_TTL = 7 * 24 * 3600 * 1000;
let OLR = {};
try { OLR = JSON.parse(localStorage.getItem("olr-v1") || "{}") || {}; } catch(e){}
function applyOLR(b, e){
  b.olr_done = true;
  if(!e || !e.c || e.c < 20) return;
  b.rating = e.a; b.ratings_count = e.c; b.rating_src = "ol";
  if(e.d && e.c >= 50) b.ol_dist = e.d;
}
const olrP = {};
function hydrateRatings(b){
  if(!b || !b.live_ratings || !b.olid || b.olr_done) return Promise.resolve(false);
  const hit = OLR[b.olid];
  if(hit && Date.now() - hit.t < OLR_TTL){ applyOLR(b, hit); return Promise.resolve(true); }
  return olrP[b.olid] ??= (async () => {
    try {
      const r = await fetch(`https://openlibrary.org/works/${b.olid}/ratings.json`);
      if(!r.ok) throw new Error("olr " + r.status);
      const j = await r.json();
      const e = { t: Date.now(),
        a: Math.round((j.summary?.average || 0) * 100) / 100,
        c: j.summary?.count || 0,
        d: j.counts ? [1,2,3,4,5].map(i => j.counts[i] || 0) : null };
      OLR[b.olid] = e;
      try { localStorage.setItem("olr-v1", JSON.stringify(OLR)); } catch(err){}
      applyOLR(b, e);
      return true;
    } catch(err){ return false; }
    finally { delete olrP[b.olid]; }
  })();
}
function ratedOn(b){ return b.rating_src === "ol" ? " on Open Library" : ""; }
function distOf(b){ return b.dist || b.ol_dist || null; }
function rateLineHtml(b){
  if(!b.rating) return "";
  return `<span class="stars" style="font-size:12.5px">★</span> <b>${b.rating.toFixed(2)}</b>${b.ratings_count ? ` · ${fmtCount(b.ratings_count)}${b.rating_src === "ol" ? " on Open Library" : +b.ratings_count === 1 ? " reader" : " readers"}` : ""}`;
}
function backRateHtml(b){
  if(!b.rating) return "";
  const d = distOf(b), total = (d || []).reduce((a, x) => a + x, 0) || 0;
  return `<span class="stars">${stars(b.rating)}</span> <b>${(b.rating || 0).toFixed(2)}</b> · ${ratingsN(b.ratings_count)}${esc(ratedOn(b))}${total ? ` · <span class="nw">${((d[4]/total)*100).toFixed(0)}% gave 5★</span>` : ""}`;
}

/* ---------- what readers tell us ----------
   Readers' notes in aggregate, for the day there's a shop floor behind this one. Nothing fills it
   yet: the file ships empty, and a book shows nothing until five readers have left a note on it.
   pooled-notes.json: { v: 1, books: { "<fpOf: title|surname>": { n: 12, q: ["a short quote", ...] } } }
   n is how many readers, q a few sentences picked by hand. Nothing in it says who. Whatever the
   file claims, every quote passes the shop's own rules on the way in (poolSafe): nothing about
   loss, illness or harm, nothing with a complaint in it, nobody's name or whereabouts. */
const POOL_MIN = 5, POOL_QUOTES = 3, POOL_FILE = "pooled-notes.json", POOL_KEY = "handed-pooled-v1", POOL_TTL = 12 * 3600 * 1000;
let POOL = new Map();
const WHO_RE = /@|#\w|https?:|www\.|<|>|\d{5,}|\bmy name\b|\b(?:my|our) (?:wife|husband|partner|boyfriend|girlfriend|son|daughter|kids?|children|mom|mum|mother|dad|father|sister|brother|boss|job|school|town|therapist|doctor)\b/i;
const SIGNED_RE = /(?:^|\s)[-\u2013\u2014]\s*\p{Lu}[\p{L}.]*(?:\s\p{Lu}[\p{L}.]*)?\s*$/u;
const poolSafe = q => typeof q === "string" && q.trim().length >= 12 && q.length <= QUOTE_MAX && !WHO_RE.test(q) && !SIGNED_RE.test(q) && !isTender(q) && !LOST_RE.test(q) && !isKnock(q) && CHEER.test(q);
function soundPool(j){
  const out = new Map();
  if(!j || j.v !== 1 || !isMap(j.books)) return out;
  for(const [k, e] of Object.entries(j.books)){
    if(!/^[^|]+\|[^|]*$/.test(k) || !isMap(e) || !Number.isInteger(e.n) || e.n < POOL_MIN || !Array.isArray(e.q)) continue;
    const q = [...new Set(e.q.filter(poolSafe).map(x => undash(x.trim())))].slice(0, POOL_QUOTES);
    if(q.length) out.set(k, { n: e.n, q });   // a count with nothing to say is not worth a heading
  }
  return out;
}
/* The copy on the phone answers at once and offline; the file is asked for twice a day at most. */
async function loadPool(){
  let at = 0;
  try { const c = JSON.parse(localStorage.getItem(POOL_KEY) || "null"); if(c){ POOL = soundPool(c); at = +c.t || 0; } } catch(e){}
  if(Date.now() - at < POOL_TTL) return;
  try {
    const r = await fetch(POOL_FILE, { cache: "no-cache" }); if(!r.ok) return;
    const j = await r.json(); if(j?.v !== 1) return;   // not a format we know: what we had stands
    POOL = soundPool(j);
    localStorage.setItem(POOL_KEY, JSON.stringify({ v: 1, t: Date.now(), books: Object.fromEntries(POOL) }));
  } catch(e){}
}
const poolHtml = b => { const e = POOL.get(fpOf(b)); return !e || e.n < POOL_MIN ? "" : `<h3>What readers tell us</h3>
    <div class="readersay"><p>${e.n} readers have left a note on this one.</p>${e.q.map(q => `<blockquote>\u201C${esc(q)}\u201D</blockquote>`).join("")}</div>`; };

/* Real store links. For books the ISBN-10 is Amazon's ASIN, so /dp/{isbn10} is a
   direct product page. AFF holds affiliate tags — fill in later, links work without. */
const AFF = { amazon: "" };   // e.g. "handed0a-20" once the affiliate account exists
const FEEDBACK_EMAIL = "";   // where Settings > "Tell us" writes to; while it's empty the row isn't shown
const AMAZON = "https://www.amazon.com";   // the one place the marketplace lives
/* An ISBN is only linked when we can vouch for it, because the snapshot's numbers often
   belong to some other book. Two ways to earn that: be on the hand-checked premium shelf
   (minus the numbers below), or have Open Library confirm the title for that very number. */
const CURATED = new Set();      // ids from books.json, filled at boot
const ISBN_FLAGGED = new Set(["the-hobbit"]);   // premium books whose number Open Library files under another work
const ISBN_OK_KEY = "handed-isbn-ok-v2", ISBN_OK_CAP = 600;
let ISBN_OK = new Set();        // isbn13s whose Open Library title matched the book
try { ISBN_OK = new Set(JSON.parse(localStorage.getItem(ISBN_OK_KEY)) || []); } catch(e){}
function vouchIsbn(i13){
  if(ISBN_OK.has(i13)) return;
  ISBN_OK.add(i13);
  if(ISBN_OK.size > ISBN_OK_CAP) ISBN_OK.delete(ISBN_OK.values().next().value);
  try { localStorage.setItem(ISBN_OK_KEY, JSON.stringify([...ISBN_OK])); } catch(e){}
}
function isbn10of(i13){
  if(!/^978\d{10}$/.test(i13 || "")) return null;
  const core = i13.slice(3, 12); let sum = 0;
  for(let i = 0; i < 9; i++) sum += (10 - i) * +core[i];
  const r = (11 - sum % 11) % 11;
  return core + (r === 10 ? "X" : r);
}
function isbn13of(i10){
  const core = "978" + i10.slice(0, 9); let sum = 0;
  for(let i = 0; i < 12; i++) sum += +core[i] * (i % 2 ? 3 : 1);
  return core + (10 - sum % 10) % 10;
}
/* The ISBN-13 we stand behind, or null. The two columns can disagree (the isbn13s were
   rounded in the snapshot): the premium shelf goes by its isbn10; everywhere else only
   the number that was itself checked counts, never its neighbor column. */
function trustedIsbn(b){
  if(b.live_ratings) return null;   // post-snapshot numbers are often a foreign edition's
  if(CURATED.has(b.id)) return ISBN_FLAGGED.has(b.id) ? null : b.isbn10 ? isbn13of(b.isbn10) : b.isbn13 || null;
  return b.isbn13 && ISBN_OK.has(b.isbn13) ? b.isbn13 : null;
}
/* Which number may fetch a cover. The snapshot's isbn13 column was rounded and lands on
   strangers; its isbn10 column wasn't. A book from an import or a search brought its own. */
function coverIsbn(b){
  if(b.gr || b.ol || b.src === "gb-new") return b.isbn13 || null;
  return trustedIsbn(b) || (!b.live_ratings && !ISBN_FLAGGED.has(b.id) && b.isbn10 ? isbn13of(b.isbn10) : null);
}
const urlq = s => encodeURIComponent(s).replace(/'/g, "%27");
/* Every Amazon link is built here. format: "paper" | "audio". A search can't land on the
   wrong book; post-snapshot books search too, since their edition may not be sold in the US. */
const AISLE = { paper:"stripbooks", ebook:"digital-text", audio:"audible" };   // a Kindle edition has a number of its own, never the ISBN: always a search
function amazonLink(b, format){
  const i10 = format === "paper" ? isbn10of(trustedIsbn(b)) : null;
  const url = i10 ? `${AMAZON}/dp/${i10}`
    : `${AMAZON}/s?k=${urlq(`${b.title} ${b.author || ""}`.trim())}&i=${AISLE[format]}`;
  return AFF.amazon ? url + (i10 ? "?" : "&") + "tag=" + urlq(AFF.amazon) : url;
}
function buyLinks(b){
  const i13 = trustedIsbn(b), q = urlq(`${b.title} ${b.author || ""}`.trim());
  return {
    paper: amazonLink(b, "paper"),
    ebook: amazonLink(b, "ebook"),
    audio: amazonLink(b, "audio"),
    bookshop: `https://bookshop.org/search?keywords=${i13 || q}`,
    used: [
      { name:"AbeBooks", url: i13 ? `https://www.abebooks.com/servlet/SearchResults?isbn=${i13}&sortby=17` : `https://www.abebooks.com/servlet/SearchResults?kn=${q}` },
      { name:"ThriftBooks", url:`https://www.thriftbooks.com/browse/?b.search=${i13 || q}` },
    ],
    lib: `https://search.worldcat.org/search?q=${q}`,
  };
}
function buyHtml(b){
  const links = buyLinks(b), have = ownedUnread(b.id) || !!S.owned[b.id] && !!S.reading[b.id];   // they own it on paper: the audiobook is the copy still worth getting
  const chip = (k, t, say) => `<a class="chip achip${have && k === "paper" ? " haveit" : ""}" data-fmt="${k}" target="_blank" rel="noopener" href="${esc(links[k])}" aria-label="${say}, at Amazon">${t}</a>`;
  const fmts = [chip("paper", "Paper", "On paper"), chip("ebook", "Ebook", "Ebook"), chip("audio", "Audio", "Audiobook")];
  return `<div class="prow hero">
        <span class="pn"><b>Amazon</b><small>${have ? "you have the paper copy" : "new · read or listen"}</small></span>
        <span class="fmts">${(have ? fmts.reverse() : fmts).join("")}</span>
      </div>
      <a class="prow" target="_blank" rel="noopener" href="${esc(links.bookshop)}">
        <span class="pn"><b>Bookshop.org</b><small>new · supports local bookshops</small></span><span class="go">Open →</span></a>
      <div class="prow usedrow">
        <span class="pn"><b>Used copies</b><small>usually cheapest</small></span>
        <span class="ulinks">${links.used.map(s => `<a target="_blank" rel="noopener" href="${esc(s.url)}">${esc(s.name)}</a>`).join("")}</span>
      </div>
      <a class="prow librow" target="_blank" rel="noopener" href="${esc(links.lib)}">
        <span class="pn"><b>Your library</b><small>or borrow it free</small></span><span class="go">Check →</span></a>`;
}
/* Cuts happen between words, and never leave a small word hanging: "The Girl with…" reads
   like a mistake, "The Girl…" reads like a title. n counts the ellipsis. */
const HANGERS = new Set("a an and the of in on at to for from with without by or but nor as is are was were be into onto over under about than that this these those who whose which when where while how why what if so not no my your his her its our their i you he she it we they & vs".split(" "));
function cutWords(t, n){
  const s = String(t || "").trim();
  if(s.length <= n) return s;
  const words = s.slice(0, n).split(/\s+/);
  words.pop();   // whatever the cut landed in, or on
  const bare = w => w.replace(/^[^\p{L}\p{N}&]+|[^\p{L}\p{N}&]+$/gu, "").toLowerCase(), all = words.slice();
  while(words.length > 1 && (!bare(words[words.length - 1]) || HANGERS.has(bare(words[words.length - 1])))) words.pop();
  const kept = (HANGERS.has(bare(words[0] || "")) && words.length === 1 ? all : words).join(" ").replace(/[\s,;:.!?&(\[\u2013\u2014-]+$/, "");
  return (kept || s.slice(0, n - 1)) + "…";
}
/* A title in a sentence: whole, less its subtitle and series note. The cut one is only for
   places with a fixed width (a chip, a toast, a spine), or a card with no line to spare. */
const fullT = t => String(t || "").split(":")[0].replace(/(\S)\s*\([^)]*\)\s*$/, "$1").trim();
const shortT = t => cutWords(fullT(t), 28);
/* On a card front a long title carries its short form along: fitCard() falls back to it. */
const lineT = t => { const f = fullT(t), c = shortT(t); return f === c ? esc(f) : `<span data-short="${esc(c)}">${esc(f)}</span>`; };
function modeLabel(){
  return S.mode === "surprise" ? "Surprise me"
    : S.mode === "fresh" ? "New"
    : S.mode === "like" && BY[S.likeId] ? `Like ${shortT(BY[S.likeId].title)}`
    : S.mode === "genre" && S.genre ? (GENRES.find(g => g[0] === S.genre)?.[1] || "the shelves")
    : "For you";
}

/* ---------- the stack rank ---------- */
const TIER_LABEL = { loved:"Loved", fine:"Fine" };
const VERDICTS = [["loved", "Loved it"], ["fine", "It was fine"], ["nope", "Not for me"]];
function rankAll(){ return [...S.tiers.loved, ...S.tiers.fine, ...S.tiers.nope]; }
/* Asked for thousands of times in one deal, so it's kept until a tier is replaced or changes length.
   Nothing may add to it or take from it. */
let READ_MEMO = { k: [], s: new Set() };
function readSet(){
  const { loved, fine, nope } = S.tiers, k = [loved, fine, nope, loved.length, fine.length, nope.length];
  if(!k.every((x, i) => x === READ_MEMO.k[i])) READ_MEMO = { k, s: new Set(rankAll()) };
  return READ_MEMO.s;
}
/* The all-time ranking: one list, loved into fine with no seam showing. Not for me is read, and not ranked. */
function ranked(){ return [...S.tiers.loved, ...S.tiers.fine]; }
function overallRank(id){ return ranked().indexOf(id) + 1; }   // 0: not in the ranking
const tierNow = id => Object.keys(S.tiers).find(t => S.tiers[t].includes(id));
/* "Already told us about it": such a book is never dealt. Not the same as read: a saved,
   passed or set-down book can still be marked read, so those surfaces ask readSet(). */
function known(id){ return readSet().has(id) || S.saved.includes(id) || S.passes.includes(id) || (S.dnf || []).includes(id) || !!S.reading[id]; }

/* ---------- today's hand: five cards a day ----------
   A ritual, not a leash: the For-you deal opens as a hand of five. After the fifth,
   a closing card says so — and "Keep browsing" is a first-class way out, not a wall.
   A missed day simply isn't mentioned; tomorrow deals a new hand. No streaks kept. */
const HAND_SIZE = 5;
function todayKey(){
  const d = new Date();   // local date on purpose: "today" is the reader's day
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function handState(){
  const t = todayKey();
  if(!S.hand || S.hand.d !== t) S.hand = { d: t, n: 0, free: false };
  return S.hand;
}
function inHand(){ const h = handState(); return S.mode === "foryou" && !h.free && h.n < HAND_SIZE; }
function handDone(){ const h = handState(); return S.mode === "foryou" && !h.free && h.n >= HAND_SIZE; }
function handTick(){ const h = handState(); if(S.mode === "foryou" && !h.free && h.n < HAND_SIZE){ h.n++; if(h.n >= HAND_SIZE) S.hintOver = true; persist(); } }
function firstHand(){
  if(S.hintOver || !inHand()) return false;
  S.hintDay ??= todayKey();
  S.hintOver = S.hintDay !== todayKey();   // a hand left unfinished yesterday was still the first
  return !S.hintOver;
}
function handBack(){ const h = S.hand; if(S.mode === "foryou" && h && h.d === todayKey() && !h.free && h.n > 0) h.n--; }

/* Author mute: "loved Sapiens, done with the later stuff." Muting only stops an author
   being DEALT — books already shelved or saved are untouched, and nothing is removed. */
function isMuted(b){
  if(!b || !b.author || !(S.mutedAuthors || []).length) return false;
  const k = normT(b.author);
  return S.mutedAuthors.some(a => normT(a) === k);
}
function muteAuthor(b){
  if(!b || !b.author || isMuted(b)) return;
  S.mutedAuthors.push(b.author);
  // scrub the author from the undealt deck, the card facing you included; everything shelved stays put
  S.deck = S.deck.filter((id, i) => i < S.deckPos || String(id).startsWith("ask:") || !isMuted(BY[id]));
  S.hunches = S.hunches.filter(id => !isMuted(BY[id]));
  extendDeck(); resortDeck(); persist();
  toastUndo(`No more ${b.author}.`, () => { unmuteAuthor(b.author); repaintHere(); });
}
function unmuteAuthor(name){
  S.mutedAuthors = (S.mutedAuthors || []).filter(a => a !== name);
  persist();
}

/* Batch-first flow: a tier pick just shelves the book (seeded). Duels run later,
   off the queue — during the rank interstitial or from the You tab. */
/* Saved off a card, as against searched for or brought in on a list: what modeLabel() writes. */
const DEALT_FROM = new RegExp(`^(?:For you|Surprise me|New|Like .+|the shelves|${GENRES.map(g => g[1]).join("|")})$`);
function markHanded(id){
  const m = S.saved.includes(id) ? S.savedMeta[id] : S.reading[id]?.m;
  if(DEALT_FROM.test(m?.m || "")) (S.handed = S.handed || {})[id] = 1;
}
function seedToTier(id, tier){
  markHanded(id);
  if(tier === "dnf"){ markDnf(id); return; }
  if(S.pending?.id === id) S.pending = null;
  keepLive(id); dropFromDeck(id); leaveLists(id);
  for(const t of Object.keys(S.tiers)) S.tiers[t] = S.tiers[t].filter(x => x !== id);
  if(tier === "nope") S.tiers.nope.unshift(id); else S.tiers[tier].push(id);
  S.shelvedAt[id] = S.shelvedAt[id] || Date.now();   // when it landed: the year review reads this
  if(tier === "nope") S.faves = (S.faves || []).filter(x => x !== id);
  S.placeQueue = (S.placeQueue || []).filter(e => e.id !== id);
  if(tier !== "nope" && S.tiers[tier].length > 1){ S.seeded[id] = true; S.placeQueue.push({ id, tier }); }
  else delete S.seeded[id];
  rebuildProfile(); refreshTasteTitle(); persist();
}
/* "I read it", wherever it's tapped. If that book is the card facing you, the hand moves
   on exactly as it does from the card's own button. */
function markRead(b, tier){
  const facing = S.view === "main" && S.tab === "discover" && S.deck[S.deckPos] === b.id && !handDone();
  if(facing) noteDealt(b, false);
  seedToTier(b.id, tier);
  if(facing){ extendDeck(); resortDeck(); handTick(); }
}
const inLine = e => !!BY[e.id] && e.tier !== "nope" && readSet().has(e.id);
function queueCount(){ return (S.placeQueue || []).filter(inLine).length; }
function runQueue(){
  S.placeQueue = (S.placeQueue || []).filter(inLine);
  const next = S.placeQueue.shift();
  if(!next){ S.view = "main"; render(); return; }
  beginPlace(next.id, next.tier, "queue");
}

/* A duel is sometimes an unfair fight — two books loved for different reasons. The
   strip after a pick lets the reader say so in one tap: the comparison then counts
   at half weight and the reason itself feeds the profile. Tapping nothing is the
   default, costs nothing, and the next pair never waits. */
let REASON_T = null;
function dropReasonStrip(){
  clearTimeout(REASON_T);
  document.querySelectorAll(".reasonstrip").forEach(x => x.remove());
}
/* Not inside the first two comparisons, and never the only thing asked: it waits out the
   pick, then shows only if the screen it belongs to is still the one up. */
function offerReason(entry){
  if(S.compLog.length <= 2) return;
  clearTimeout(REASON_T);
  REASON_T = setTimeout(() => showReasonStrip(entry), 700);
}
/* The strip takes its own room, never someone else's: a reserved lane under the duel, or a
   band between the Library and the tab bar. Anywhere else (the note card, the deck) it
   isn't shown: one question at a time. */
function showReasonStrip(entry){
  const w = BY[entry[0]];
  dropReasonStrip();
  if(!w || entry[2] || document.querySelector(".sheet")) return;
  const lane = S.view === "place" ? document.querySelector(".view.place .striplane") : null;
  const bar = S.view === "main" && S.tab === "you" ? document.querySelector(".view.main .tabbar") : null;
  if(!lane && !bar) return;
  const d = document.createElement("div");
  d.className = "reasonstrip";
  d.innerHTML = `<button class="rs-x" aria-label="Dismiss">×</button>
    <span class="rs-q">Picked <b>${esc(shortT(w.title))}</b>. Different reasons?</span>
    <span class="rs-chips">${[["story","story"],["characters","characters"],["writing","writing"],["taught","what I learned"]]
      .map(([k, t]) => `<button class="chip" data-r="${k}">${t}</button>`).join("")}</span>`;
  d.querySelector(".rs-x").onclick = dropReasonStrip;
  d.querySelectorAll("[data-r]").forEach(c => c.onclick = () => {
    entry[2] = c.dataset.r;
    rebuildProfile(); persist();
    dropReasonStrip();
  });
  if(lane) lane.appendChild(d); else bar.before(d);
  seatToast();
  REASON_T = setTimeout(dropReasonStrip, 6500);
}

/* Place a book in its tier with pairwise duels — binary insertion, log2(n) questions. */
/* A friend's link can open a sheet over a duel. Whatever that sheet starts, the book being
   placed keeps its spot so far, and its place in line. */
function parkPlacing(id){
  const p = S.pending; if(!p) return;
  S.pending = null;
  if(p.id === id || !BY[p.id] || readSet().has(p.id)) return;
  S.tiers[p.tier].splice((p.lo + p.hi) >> 1, 0, p.id);
  S.seeded[p.id] = true; S.placeQueue = [...(S.placeQueue || []).filter(e => e.id !== p.id), { id: p.id, tier: p.tier }];
}
/* re: a book that changed verdict. It gets RE_ASKS duels at most in its new band, not the whole search. */
const RE_ASKS = 2;
function beginPlace(id, tier, retView, re){
  parkPlacing(id); markHanded(id);
  const was = retView !== "queue" && tierNow(id) ? rankMemo(id) : null;   // already read: this is a change, and changes can be undone
  if(tier === "dnf"){ const sn = was ? null : shelfMemo(id); markDnf(id); S.view = "main"; render(); sn ? sayUndo("Noted. We won't deal it again.", sn) : sayRank("Noted. We won't deal it again.", was); return; }
  keepLive(id); dropFromDeck(id); leaveLists(id);
  for(const t of Object.keys(S.tiers)) S.tiers[t] = S.tiers[t].filter(x => x !== id);
  delete S.seeded[id];
  S.placeQueue = (S.placeQueue || []).filter(e => e.id !== id);
  const arr = S.tiers[tier];
  if(tier === "nope"){   // it isn't ranked, so there's nothing to duel
    arr.unshift(id); S.shelvedAt[id] = S.shelvedAt[id] || Date.now(); S.faves = (S.faves || []).filter(x => x !== id);
    S.pending = was ? { was } : null; afterPlace(id, retView, re); return;
  }
  S.pending = { id, tier, lo:0, hi:arr.length, asked:0, retView, ...(re ? { re: 1 } : {}), ...(was ? { was } : {}) };
  if(!arr.length){ arr.push(id); afterPlace(id, retView, re && "alone"); return; }
  setView("place");
}
/* A new verdict on a book already read. Into Loved or Fine it's placed by duels like any other;
   into Not for me it leaves the ranking, so there's nothing to duel. Its words stay with it. */
function reverdict(b, tier){
  const id = b.id;
  if(tierNow(id) === tier) return;
  if(tier !== "nope"){ beginPlace(id, tier, S.view === "build" ? "build" : "main", true); return; }
  const midDuel = S.view === "place";
  parkPlacing(id);
  const was = rankMemo(id);
  for(const t of Object.keys(S.tiers)) S.tiers[t] = S.tiers[t].filter(x => x !== id);
  S.tiers.nope.unshift(id);   // it was ranked until now: the mildest of these
  delete S.seeded[id];
  S.placeQueue = (S.placeQueue || []).filter(e => e.id !== id);
  S.faves = (S.faves || []).filter(x => x !== id);
  rebuildProfile(); refreshTasteTitle(); resortDeck(); persist();
  if(midDuel){ S.view = "main"; render(); } else repaintHere();
  sayRank("Moved to Not for me. It's out of your ranking.", was);
}
/* ---------- the note moment: thirty seconds in your own words, always skippable ----------
   Offered once per book, only after Loved/Fine placements. A long ranking session
   (3+ books in one queue run) gets ONE ask at the end, for its highest-placed book. */
let NOTE_CTX = null;      // {id, ret} while the note card is up (mirrored in S.noteCtx for a reload)
let queueRun = 0;         // placements finished in the current queue run
let queueRunIds = [];     // which books that run placed (for the one end-of-run ask)
function noteWanted(id){
  return !!BY[id] && (S.tiers.loved.includes(id) || S.tiers.fine.includes(id))
    && !(S.dnf || []).includes(id) && (!(S.notes || {})[id] || S.notes[id].mid) && !(S.noteAsked || {})[id];   // one jotted halfway still gets its last word
}
function openNoteCard(id, ret, msg, was){
  NOTE_CTX = S.noteCtx = { id, ret };   // asked only counts once it's answered: Keep or Skip
  dropReasonStrip();
  setView("note");
  if(msg) sayRank(msg, was);
}
/* re, after a change of verdict: "alone" in its new band, "rough" when the duels ran out first, or "set". */
function afterPlace(id, retView, re){
  const was = S.pending?.was;
  S.pending = null;
  delete S.seeded[id];
  if(re === "rough") S.seeded[id] = 2;   // Settle it reaches for these first
  rebuildProfile(); refreshTasteTitle(); persist();
  const r = overallRank(id), n = ranked().length, t = shortT(BY[id]?.title) || "It";
  const msg = !r ? `${t} goes under Not for me.`
    : re === "alone" ? `${t} is in at #${r} of ${n}. Your only ${S.tiers.loved.includes(id) ? "Loved" : "Fine"}, so no duel.`
    : `${t} lands at #${r} of ${n}.${re === "rough" ? " Settle it to fine\u2011tune." : ""}`;
  if(re){   // the deck follows the new verdict, and nobody is asked for a note twice
    resortDeck();
    if(retView === "build") setView("build"); else { S.view = "main"; render(); }
    sayRank(msg, was);
    return;
  }
  // render first, then toast — a render wipes the stage, toasts included
  if(retView === "queue"){
    queueRun++;
    queueRunIds.push(id);
    if(queueCount()){ runQueue(); toast(msg); return; }
    const ranThrough = queueRun, ranIds = queueRunIds;
    queueRun = 0; queueRunIds = [];
    const done = `${msg} Your shelf is in order.`;
    if(ranThrough < 3 && noteWanted(id)){ openNoteCard(id, "main", done); return; }
    // a long ranking session still earns ONE ask — for the book it placed highest,
    // so the session ends on the book most worth thirty seconds, never a gauntlet
    if(ranThrough >= 3){
      const best = ranIds.filter(noteWanted).sort((a, z) => overallRank(a) - overallRank(z))[0];
      if(best){ openNoteCard(best, "main", done); return; }
    }
    S.view = "main"; render(); toast(done);
    return;
  }
  if(noteWanted(id)){ openNoteCard(id, retView === "build" ? "build" : "main", msg, was); return; }
  if(retView === "build") setView("build");
  else { S.view = "main"; render(); }
  sayRank(msg, was);
}
/* raw: what the microphone heard, kept beside the tidied words and never shown unless asked for. */
function saveNote(id, text, raw){
  text = String(text || "").trim();
  if(!text) return false;
  raw = String(raw || "").trim();
  QUOTE_STEP.clear();
  const mid = !!S.reading[id];   // written halfway: it stays with the book, and the end is still worth asking about
  S.notes[id] = { text, d: Date.now(), ...(raw && raw !== text ? { raw } : {}), ...(mid ? { mid: 1 } : {}) };
  if(!mid) S.noteAsked[id] = true;
  S.noteTaught = true;
  rebuildProfile(); refreshTasteTitle();
  const ok = saveNow();
  if(ok) setDraft(id, "");   // not kept, not cleared
  return ok || SAVE_HALT;
}
/* Words typed and not yet kept. They wait here, outside the shelf, until they're kept or cleared:
   a tap outside the sheet, a reload or an update never costs anyone a sentence. */
function drafts(){ try { const d = JSON.parse(localStorage.getItem("handed-drafts") || "{}"); return isMap(d) ? d : {}; } catch(e){ return {}; } }
function setDraft(id, text, raw){
  const d = drafts(), kept = S.notes[id]?.text || "";
  if(text.trim() && text !== kept) d[id] = { text, ...(raw ? { raw } : {}) }; else delete d[id];
  try { Object.keys(d).length ? localStorage.setItem("handed-drafts", JSON.stringify(d)) : localStorage.removeItem("handed-drafts"); } catch(e){}
}
const draftLine = (id, dr) => dr ? `<p class="reviewline">${S.notes[id] ? "You were partway through changing this. Here it is as you left it." : "You started this earlier. Here it is as you left it."}</p>` : "";
const holdDraft = (id, field, stop) => field.addEventListener("input", () => setDraft(id, field.value, stop.raw()));
/* Undo for a deleted note: the words, and the count of where they were quoted. */
function dropNote(id){ const n = S.notes[id], used = S.wordUse.notes[id]; setDraft(id, ""); deleteNote(id);
  return () => { if(S.notes[id]) return; S.notes[id] = n; if(used) S.wordUse.notes[id] = used; QUOTE_STEP.clear(); rebuildProfile(); refreshTasteTitle(); persist(); }; }
function deleteNote(id){ QUOTE_STEP.clear(); delete S.notes[id]; delete S.wordUse.notes[id]; rebuildProfile(); persist(); }
const noteKept = id => isTender(S.notes[id]?.text) ? "Kept. It's yours, and we won't quote it back." : S.tiers.nope.includes(id) || (S.dnf || []).includes(id) ? "Kept with the book." : NOTE_KEPT;
const NOTE_KEPT = "Kept. It shapes your next hands.";
const REVIEW_LINE = "The microphone mishears now and then. Give it a quick read before you keep it.";
const TIDY_LINE = "Tidied for reading. Every word you meant is still here.";
const NOTE_MAX = 20000;   // room for an hour's talking; nothing is ever cut to fit
/* Until version 27 a note was cut at 600 characters, in the middle of a word if need be. Where the
   microphone's transcript was kept beside it, the lost end is still there: put it back. */
function mendNotes(){
  for(const n of Object.values(S.notes || {})){
    if(!n || n.text.length < 595 || !n.raw || n.mended) continue;
    const whole = tidyVoice(n.raw), same = t => normT(t).replace(/ /g, "");
    if(whole.length > n.text.length && same(whole).startsWith(same(n.text).slice(0, 300))){ n.text = whole; n.mended = 1; if(n.raw.length >= 1195) n.cut = 1; }
  }
}
/* ---------- tidying a voice note ----------
   Speech arrives without capitals or full stops and with every "um" intact. This fixes
   how it's set, never what it says: anything that could be a real word in its sentence
   stays. So "you know" only goes when it's plainly an aside, a doubled word only when
   the pair can't be grammar ("had had", "loved it it was" stay), and nothing is added
   but capitals and a last full stop. Other languages get only those: "um" is a word in German. */
const ABBREV = /(?:^|[\s(])(?:mr|mrs|ms|dr|st|vs|etc|no|vol|pp?|e\.g|i\.e)\.$/i;
const LINKS = /(?:^|\s)(?:is|was|are|were|be|been|and|but|so|or|because|like|just|the|an?|my|of|to|in|with|felt|feels|really|very|it['\u2019]s|that['\u2019]s|i['\u2019]m)$/i;
function tidyVoice(text, lang = navigator.language || "en"){
  const said = String(text || "").replace(/\s+/g, " ").trim();
  let t = said;
  if(/^en\b/i.test(lang)){
    // an aside leaves with its commas, unless one of them was holding two thoughts apart
    const lift = (m, at, all) => { const before = all.slice(0, at);
      return !before.trim() || /[.!?\u2026,;:]\s*$/.test(before) || LINKS.test(before) || !/,/.test(m) ? " " : ", "; };
    t = t.replace(/(?:\s*,)?(?<![\w'\u2019-])(?:\s*)(?:[Uu]+[Mm]+|[Uu]+[Hh]+[Mm]*|[Ee]rm+)(?![\w'\u2019-])(?:\s*(?:,|\.{3}|\u2026))?/g,
      (m, at, all) => /\bU[HM]+\b/.test(m) ? m : lift(m, at, all));   // UM is a university
    t = t.replace(/\s+/g, " ").trim();
    t = t.replace(/(^|[.!?]\s+)you know,\s+/gi, "$1");
    t = t.replace(/,\s*you know,\s*/gi, (m, at, all) => {
      const clause = all.slice(0, at).split(/[.!?;]/).pop().trim();
      if(/\bknow$/i.test(clause) || /^(?:if|once|when|whenever|after|before|by|until|till|then|because|as|since|while|unless)\b/i.test(clause)) return m;
      return lift(m, at, all);
    });
    t = t.replace(/\b((?:it|he|she|that|this|i) was|they were|it is|it['\u2019]s) you know (?=(?:really|very|so|pretty|quite|just|kind of|sort of|an?)\b)/gi, "$1 ");
    // mid-sentence, with no commas: only where what follows shows it was filler
    t = t.replace(/(?<!\b(?:if|do|did|don['\u2019]t|didn['\u2019]t|as|once|when|what|that|then|before|than|how|because|until|like|all|people|everyone|someone|anyone|and|or|let|now|since|while|whether)) you know(?= (?:kind of|sort of|i|it|it['\u2019]s|she|he|like a|really|pretty)\b)/gi, "");
    // a phrase the speaker restarted: "I loved I loved the ending"
    t = t.replace(/\b((?:i|it|he|she|they|we|you|the|a|this|that|there|and|but|my|in|of|to|with)(?:\s+(?!and\b|or\b)[\w'\u2019]+){1,3})(?:,?\s+\1\b)+/gi, (m, p) => /^you know$/i.test(p) ? m : p);
    t = t.replace(/(?<!\b(?:and|do|did|am|than|as|was|have|had|can|could|will|would) )\b(the|an?|i|i['\u2019]m|my|and|but|because)((?:,?\s+\1\b(?!['\u2019-]))+)/gi,
      (m, w, rest) => /^(?:i|i['\u2019]m)$/i.test(w) || !/[A-Z]/.test(rest) ? w : m);   // The The is a band
    t = t.replace(/\bi(?=$|[\s,.!?;:]|['\u2019](?:m|ve|ll|d)\b)(?!\.e\b)/g, "I");
  }
  t = t.replace(/\s+([,.!?;:])/g, "$1").replace(/,+(?=[.!?;:])/g, "").replace(/^[\s,;:]+/, "").replace(/[\s,;:]+$/, "").replace(/\s+/g, " ");
  if(!/[\p{L}\p{N}]/u.test(t)) return said;   // nothing left but noise: hand back what was heard
  const up = w => /\p{Lu}/u.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1);   // iPhone keeps its own shape
  t = t.replace(/^\S+/, up);
  t = t.replace(/([.!?])\s+(\p{Ll}\S*)/gu, (m, p, w, at, all) => {
    const before = all.slice(0, at + 1);
    return ABBREV.test(before) || /\.\.$/.test(before) ? m : p + " " + up(w);
  });
  return /[.!?\u2026]["'\u201D\u2019)]?$/.test(t) ? t : t + ".";
}
/* Voice first, honestly: the browser's own speech service, live transcript into the
   field, text as the always-there fallback. No audio is kept — only your words, tidied
   when the microphone stops. What was typed is never touched. Returns stop(); stop.raw()
   is the transcript as heard, or null when nothing in the field was spoken. */
function speechCtor(){ return window.SpeechRecognition || window.webkitSpeechRecognition || null; }
function wireMic(root, field, raw = null){
  const line = root.querySelector("[data-tidied]");
  let on = false, review = false;   // review: words just dictated, not yet read over
  const showLine = () => {
    review = review && !!raw && !on;
    if(line) line.hidden = !raw || on || review;   // one quiet line at a time
    const was = root.querySelector(".asheard"), ask = root.querySelector("[data-review]");
    if(was){ was.hidden = !raw || on; if(raw) was.querySelector("[data-rawtext]").textContent = raw; }
    if(ask){ ask.hidden = !review; ask.parentNode.classList.toggle("review", review); }
  };
  root.querySelector("[data-heard]")?.addEventListener("click", e => {
    const p = root.querySelector("[data-rawtext]"); p.hidden = !p.hidden;
    e.target.setAttribute("aria-expanded", String(!p.hidden));
    e.target.textContent = p.hidden ? "See it as spoken" : "Hide it";
  });
  // Once the words in the field are no longer the words that were spoken, it isn't a tidied
  // transcript any more: the line, and the transcript behind it, both go.
  const toks = t => normT(t).split(" ").filter(Boolean);
  const stillSpoken = () => { const now = toks(field.value), said = toks(raw), had = new Set(said);
    return now.length > 0 && now.filter(w => had.has(w)).length / Math.max(now.length, said.length * .5) >= .5; };
  field.addEventListener("input", () => { if(raw !== null && !on && !stillSpoken()) raw = null; review = false; showLine(); });   // any edit means it's been read
  showLine();
  const idle = () => {}; idle.raw = () => raw;
  const btn = root.querySelector("[data-mic]");
  if(!btn) return idle;
  const SRC = speechCtor();
  if(!SRC){ btn.closest(".micarea")?.remove(); return idle; }
  let rec = null, finish = null;
  const live = root.querySelector("[data-miclive]");
  const stop = () => {
    const was = on; on = false;
    if(was && finish) finish();
    btn.classList.remove("rec"); if(live) live.hidden = true;
    const r = rec; rec = null;
    try { r && r.stop(); } catch(e){}
  };
  stop.raw = () => raw;
  btn.onclick = () => {
    if(on){ stop(); return; }
    let mine;
    try { mine = rec = new SRC(); } catch(e){ return; }
    rec.lang = navigator.language || "en-US";
    rec.interimResults = true;
    rec.continuous = true;
    const base = field.value ? field.value.replace(/\s+$/, "") + " " : "";
    const rawBase = raw !== null ? raw + " " : base;
    let heard = "", put = null;
    const write = done => {
      raw = (rawBase + heard).replace(/\s+/g, " ").trim();
      let t = heard.trimStart();
      if(done && t){
        t = tidyVoice(t, rec?.lang || mine.lang);
        // carrying on mid-sentence from something typed: no capital in the middle of it
        if(base && !/[.!?\u2026]["'\u201D\u2019)]?\s*$/.test(base) && !/^(?:I\b|\p{Lu}{2})/u.test(t) && /^\p{Ll}/u.test(heard.trim())) t = t.charAt(0).toLowerCase() + t.slice(1);
      }
      put = field.value = (base + t).trimStart();
      field.dispatchEvent(new Event("input"));
    };
    /* The one moment a mishearing can be caught: the words are fresh, the cursor is in them.
       Nothing is guessed at; the reader is the only one who knows what was said. */
    const readOver = () => { review = true; showLine();
      field.focus({ preventScroll: true }); field.setSelectionRange(field.value.length, field.value.length); };
    finish = () => { if(heard.trim()){ write(true); readOver(); } };
    mine.onresult = ev => {
      if(rec !== mine && put !== null && field.value !== put) return;   // a late result never overwrites an edit
      let fin = "", inter = "";
      for(let i = 0; i < ev.results.length; i++){
        const r = ev.results[i];
        if(r.isFinal) fin += r[0].transcript; else inter += r[0].transcript;
      }
      heard = (fin + inter).replace(/\s+/g, " ");
      if(heard.trim()){ write(rec !== mine); if(rec !== mine && root.isConnected) readOver(); }
    };
    mine.onerror = mine.onend = () => { if(rec === mine) stop(); };
    try { rec.start(); on = true; btn.classList.add("rec"); if(live) live.hidden = false; }
    catch(e){ stop(); }
  };
  return stop;
}
/* The marginalia mark: a quill pen, drawn once. A bare pointed nib, a shaft that runs on up through
   the plume, and barbs stepped along one side only, so it never reads as a leaf. Both states share
   every path: outlined the shaft is drawn, inked in it's cut out of the fill. */
const QUILL = { nib: "M1 23L8.300 11.700L11.300 14.500Z", shaft: "M9.700 12.100L17.900 5L18.400 5.500L11 13.400Z",
  vane: "M22.500 1.500C15.500 2.300 10.200 5.800 9 12.300L10.700 13.900L15.700 13.100L14.600 11.200L19.200 9.900L18 8L21.400 6.200C22.100 4.700 22.400 3.100 22.500 1.500Z" };
const quill = (n, full) => `<svg class="${full ? "inked" : "hollow"}" viewBox="0 0 24 24" width="${n}" height="${n}" ${full ? `role="img" aria-label="Has your note"` : `aria-hidden="true"`}><path class="vane" d="${QUILL.vane}"/><path class="ink" d="${full ? QUILL.vane + QUILL.shaft : QUILL.shaft}"/><path class="ink" d="${QUILL.nib}"/></svg>`;
/* A title with its mark: inked in when there's a note, an outline to tap when one is wanted, in the
   same spot. The mark is held to the title's last word, so a wrap never leaves it on its own. */
const markTitle = (b, ask, stop = "") => { const t = b.title, has = !!S.notes[b.id];
  if(!has && !ask) return esc(t + stop);
  const [, head, last] = (t + stop).match(/^(.*[\s\u2013/-])?([^]*)$/);
  return `${esc(head || "")}<span class="glued">${esc(last)}${has ? `<span class="mark">${quill(16, true)}</span>`
    : `<button class="mark quill" data-quill aria-label="Add a note on ${esc(t)}">${quill(16)}</button>`}</span>`; };
const SETTINGS_SVG = `<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:1.8"><path d="M4 8h8.5M17.5 8H20M4 16h2.5M11.5 16H20"/><circle cx="15" cy="8" r="2.5"/><circle cx="9" cy="16" r="2.5"/></svg>`;
const CHEV = `<svg class="chev" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="m9.5 5.5 6.5 6.5-6.5 6.5"/></svg>`;
/* The note's telling sentence under its row: the best whole one that sits on a line there, or,
   when they all run longer, the best one whole over two. */
const rowNote = id => { const t = S.notes?.[id]?.text; if(!t) return "";
  // whole sentences only. With a complaint in it, it opens the way they opened it: nobody's "but" goes missing
  const ss = t.split(SENTS).map(x => x.trim()).filter(Boolean), mixed = isTender(t) || isKnock(t), one = Math.floor((Math.min(430, app.clientWidth || 390) - 150) / 6.4);
  const fit = n => (mixed ? ss.slice(0, 1) : [...ss].sort((a, z) => opinion(z) - opinion(a))).find(s => s.length <= n);
  const q = (t.trim().length <= 90 ? t.trim() : "") || fit(one) || fit(90) || "";
  return q ? `<div class="rownote">${esc(q)}</div>` : ""; };
const MOON_SVG = `<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:1.8"><path d="M20 14.2A8.3 8.3 0 0 1 9.8 4a8.3 8.3 0 1 0 10.2 10.2Z"/></svg>`;
const MIC_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v3"/></svg>`;
function noteFieldHtml(val){
  const sr = !!speechCtor();
  return `<div class="notewrap">
    ${sr ? `<div class="micarea"><button type="button" class="micbtn" data-mic aria-label="Record a voice note">${MIC_SVG}</button><span class="miclive" data-miclive hidden>listening\u2026</span></div>` : ""}
    <textarea data-notetext rows="${Math.min(9, Math.max(3, Math.ceil(String(val || "").length / 36) + 1))}" maxlength="${NOTE_MAX}" placeholder="${sr ? "or type it here\u2026" : "Type it here\u2026"}">${esc(val || "")}</textarea>
    <p class="reviewline" data-review role="status" hidden>${REVIEW_LINE}</p>
    <p class="tidynote" data-tidied hidden>${TIDY_LINE}</p>
    <div class="asheard" hidden><button type="button" class="morelink" data-heard aria-expanded="false">See it as spoken</button><p data-rawtext hidden></p></div>
    ${sr ? `<p class="micnote">Transcription runs through your browser\u2019s speech service.</p>` : ""}
  </div>`;
}
/* The first note, and only the first, says why it's worth the thirty seconds. */
/* Where a note can start: brass, with room around it, and one line on what it's good for. */
const noteCta = (id, why, head = "Add a note") => `<button class="notecta" id="${id}">${quill(26)}<span><b>${head}</b><small>${why}</small></span></button>`;
const teachNote = () => S.noteTaught ? "" : `<p class="noteteach"><b>Why we ask.</b> Stars say how much. Your words say why, and why is what finds the next one.</p>`;

/* ---------- taste engine ---------- */
/* Author affinity: a loved author's other books get a modest lift, a Fine one's a whisper,
   and a Not for me or an abandoned book leans the other way. The lift is whole for the first
   unread book and halves for each one after, so a deck never turns into a backlist; a book
   already saved or passed on holds its place in that line. The dealer's one-per-author
   window still has the last word. Rebuilt from the shelf, never stored. */
const AUTHOR_W = .3;
const AUTHOR = { lean: new Map(), line: new Map(), books: new Map(), n: -1, fresh: null };
const NOBODY = new Set(["", "anonymous", "unknown", "various", "various authors"]);
const AUTHOR_KEYS = new WeakMap();
function leanKey(b){
  let k = AUTHOR_KEYS.get(b);
  if(k === undefined){ k = authorKey(b); AUTHOR_KEYS.set(b, k = NOBODY.has(k) ? "" : k); }
  return k;
}
/* {loved, fine, nope, dnf, reading, prose: [books]} for one author, and what they add up to. A book
   they have open now is a whisper, as a Fine one is. */
function readAuthors(){
  const by = new Map(), at = b => { const k = leanKey(b); if(!k) return null;
    if(!by.has(k)) by.set(k, { name: b.author, loved:[], fine:[], nope:[], dnf:[], reading:[], prose:[], w: 0 }); return by.get(k); };
  [...["loved", "fine", "nope"].map(t => [t, S.tiers[t]]), ["dnf", S.dnf || []], ["reading", Object.keys(S.reading)]].forEach(([t, ids]) => ids.forEach(id => {
    const b = BY[id], a = b && at(b); if(!a) return;
    a[t].push(b);
    if((t === "loved" || t === "fine") && praisesProse(S.notes?.[id]?.text)) a.prose.push(b);
  }));
  const stack = (n, first, more) => n ? first + (n - 1) * more : 0;
  by.forEach(a => a.w = Math.max(-1.4, Math.min(1.5, Math.min(1.4, stack(a.loved.length, 1, .2)) + Math.min(.45, stack(a.fine.length + a.reading.length, .25, .1))
    - stack(a.nope.length, .8, .3) - stack(a.dnf.length, 1.2, .2) + (a.prose.length ? .35 : 0))));
  AUTHOR.lean = by; AUTHOR.line.clear();
}
/* Where a book stands among its author's unread ones: 0 is next up. */
function authorPlace(b, k){
  if(AUTHOR.n !== CATALOG.length || AUTHOR.fresh !== FRESH){
    AUTHOR.n = CATALOG.length; AUTHOR.fresh = FRESH; AUTHOR.books.clear(); AUTHOR.line.clear();
    [...CATALOG, ...FRESH].forEach(x => { const a = leanKey(x); if(a) AUTHOR.books.has(a) ? AUTHOR.books.get(a).push(x) : AUTHOR.books.set(a, [x]); });
  }
  let line = AUTHOR.line.get(k);
  if(!line){
    const done = new Set([...rankAll(), ...(S.dnf || [])].map(id => BY[id]).filter(Boolean).map(fpOf));
    const met = new Set([...S.saved, ...S.passes, ...Object.keys(S.reading)].map(id => BY[id]).filter(Boolean).map(fpOf));
    const fps = (AUTHOR.books.get(k) || []).filter(x => !done.has(fpOf(x)) && !heldOff(x))
      .map(x => [met.has(fpOf(x)) ? 1 : 0, tasteScore(x), fpOf(x)]).sort((a, z) => z[0] - a[0] || z[1] - a[1]).map(x => x[2]);
    AUTHOR.line.set(k, line = new Map([...new Set(fps)].map((f, i) => [f, i])));
  }
  return line.get(fpOf(b)) ?? line.size;
}
function authorBoost(b, wild){
  const k = AUTHOR.lean.size ? leanKey(b) : "", w = k && AUTHOR.lean.get(k)?.w || 0;
  if(w <= 0) return w * AUTHOR_W;
  return wild ? 0 : w * AUTHOR_W * .5 ** authorPlace(b, k);   // a surprise isn't more of the same
}
const LIFE_DOM = new Set();   // the life domains in play; a book truly about one gets the lift
let LIFE_PULL = .6;   // how far a life answer may lean a score; set with the profile
const onShelf = id => readSet().has(id) || (S.dnf || []).includes(id) || S.saved.includes(id) || !!S.reading[id];
const SAVED_W = .3, READING_W = .45;   // beside 1 to 1.7 for a loved book, and .2 to .6 for a fine one
function rebuildProfile(){
  THREADS.clear();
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
  // couldn't-finish: a hard, flat negative on the book's specific tags — stronger than
  // a nope, no axis pull. Abandoning a book outranks disliking one you finished.
  (S.dnf || []).forEach(id => { const b = BY[id]; if(!b) return;
    (b.tags || []).filter(t => !GENERIC_TAGS.has(t)).forEach(t => tw[t] = (tw[t]||0) - 1.2); });
  // a duel flagged "different reasons" moves the needle at half weight
  S.compLog.slice(-12).forEach(([w,l,r]) => { const f = r ? .5 : 1; add(BY[w], .35*f, .3*f); add(BY[l], -.1*f, 0); });
  // a saved book is one they haven't read: four or five say what one loved book does, one
  // dragged to the top of its pile a touch louder (our own order is no evidence of theirs). However many there are, together they never outweigh a third of
  // what's been read, so a whole shelf scanned in flavors the profile and doesn't replace it.
  const readMass = 1.35 * S.tiers.loved.length + .4 * S.tiers.fine.length;
  const mass = S.saved.length * SAVED_W + .3, hush = readMass ? Math.min(1, Math.max(1.2, readMass / 3) / mass) : 1;
  S.saved.forEach(id => { const w = (SAVED_W + ([.15, .1, .05][Math.min(S.pins[id] ?? 9, S.up[id] ?? 9)] || 0)) * hush; add(BY[id], w, w * .6); });
  // one they have open is more than a wish and not yet a verdict
  Object.keys(S.reading).forEach(id => add(BY[id], READING_W, READING_W * .6));
  S.passes.forEach(id => add(BY[id], -.5, 0));
  S.ax = n ? ax.map(v => Math.min(1, Math.max(0, v/n))) : [0.5,0.5,0.5,0.5];
  const lw = {}, shelfTop = Math.max(0, ...Object.values(tw)), shelved = rankAll().length + S.saved.length + Object.keys(S.reading).length > 0;
  LIFE_DOM.clear();
  const lifeAns = S.lifeAns.map(askNow);
  lifeAns.forEach(a => { (a.tags || []).forEach(t => lw[t] = (lw[t]||0) + .7); if(a.dom) LIFE_DOM.add(a.dom); });
  (S.lifeNotes || []).filter(n => !isTender(n)).forEach(n => NOTE_BRIDGE.forEach(([re, tags, dom]) => { if(re.test(n)){ tags.forEach(t => lw[t] = (lw[t]||0) + .7); LIFE_DOM.add(dom); } }));
  // an answer or a note leans the ranking; it never outvotes the books. Once there's a shelf,
  // no life tag weighs more than a third of what the shelf cares about most.
  const lifeCap = shelved ? Math.min(.7, Math.max(.2, shelfTop * .33)) : .7;
  Object.keys(lw).forEach(t => { lw[t] = Math.min(lifeCap, lw[t]); tw[t] = (tw[t]||0) + lw[t]; });
  LIFE_PULL = shelved ? .3 : .6;
  lifeAns.forEach(a => { if(a.ax) S.ax[a.ax[0]] = Math.min(1, Math.max(0, S.ax[a.ax[0]] + a.ax[1])); });
  // marginalia: your own words about books you've read, read back into the profile
  const noteAx = [0, 0, 0, 0];
  Object.entries(S.notes || {}).forEach(([id, note]) => {
    const nb = BY[id];
    if(!nb || !note || !note.text || !onShelf(id)) return;   // words about a book you removed are kept, not counted
    if(isTender(note.text)) return;                          // some notes are only to be kept
    const fineShelf = S.tiers.fine.includes(id), against = S.tiers.nope.includes(id) || (S.dnf || []).includes(id);
    const bits = note.text.split(/[.!?;\n]+|\b(?:but|though|although)\b/i);
    let hits = 0;
    for(const [re, r] of MARGIN_RULES){
      if(hits >= 3 || !re.test(note.text)) continue;
      if(r.fineOnly && !fineShelf) continue;
      // praise teaches only as praise: not "it isn't funny", and not about a book they turned down
      if(!r.fineOnly && (against || !bits.some(c => re.test(c) && !isKnock(c.replace(re, " "))))) continue;
      hits++;
      if(r.tags) (nb.tags || []).filter(t => !GENERIC_TAGS.has(t)).forEach(t => tw[t] = (tw[t]||0) + r.tags);
      if(r.plus) r.plus.forEach(t => tw[t] = (tw[t]||0) + (r.plusW || .4));
      if(r.ax) noteAx[r.ax[0]] += r.ax[1];
    }
  });
  noteAx.forEach((v, i) => { if(v) S.ax[i] = Math.min(1, Math.max(0, S.ax[i] + Math.max(-.12, Math.min(.12, v)))); });
  // duel reasons: "I picked it for the story / the writing" tilts the prose axis a
  // touch; "the characters / what it taught me" leans gently on the winner's own tags
  const rAx = [0, 0, 0, 0];
  S.compLog.slice(-20).forEach(([w, , r]) => {
    if(!r) return;
    if(r === "story") rAx[2] -= .02;
    else if(r === "writing") rAx[2] += .02;
    else { const b = BY[w]; if(b) (b.tags || []).filter(t => !GENERIC_TAGS.has(t)).slice(0, 4)
      .forEach(t => tw[t] = (tw[t]||0) + .2); }
  });
  rAx.forEach((v, i) => { if(v) S.ax[i] = Math.min(1, Math.max(0, S.ax[i] + Math.max(-.08, Math.min(.08, v)))); });
  S.lifeW = lw; S.tagW = tw;
  readAuthors(); orderPiles();
}
function score(b, opts){ return tasteScore(b, opts) + authorBoost(b, !!opts?.wild); }
function tasteScore(b, {wild=false, mood=null, recency=false} = {}){
  let target = S.ax;
  if(mood) target = [mood.heavy ?? S.ax[0], S.ax[1], S.ax[2], mood.slow ?? S.ax[3]];
  const axes = b.axes || [0.5,0.5,0.5,0.5];
  const sim = 1 - (Math.abs(axes[0]-target[0]) + Math.abs(axes[1]-target[1])*0.8 +
                   Math.abs(axes[2]-target[2]) + Math.abs(axes[3]-target[3])*0.6) / 3.4;
  const tagsHit = (b.tags||[]).reduce((a,t) => a + (S.tagW[t]||0), 0);
  const tagScore = Math.tanh(tagsHit / 3);
  const lifeHit = (b.tags||[]).reduce((a,t) => a + (S.lifeW?.[t]||0), 0)
    + (LIFE_DOM.has("training") && inDomain(b, "training") ? 1 : 0)   // these two have no tag of their own
    + (LIFE_DOM.has("food") && inDomain(b, "food") ? 1 : 0);
  const lifeScore = Math.tanh(lifeHit / 2) * LIFE_PULL;
  const prior = ((b.rating || 3.9) - 3.9) * 0.35;
  // a gentle lean toward recent books (<=3 years old, max +0.12, fading to 0):
  // a tiebreaker between near-equals, never enough to beat a real taste match
  let rec = 0;
  if(recency && +b.year){
    const age = new Date().getFullYear() - +b.year;
    if(age >= 0 && age <= 3) rec = 0.12 * (1 - age / 4);
  }
  // counter stock: hand-sold books carry a pitch, the thing the app exists for.
  // A small constant lean keeps them ahead of rating-inflated long-tail entries
  // (box sets, study bibles) on cold decks, while any real taste signal still outranks it.
  const counter = b.sell ? 0.15 : 0;
  return wild ? sim*1.45 - Math.max(0,tagScore)*1.1 + prior + lifeScore*0.5 + counter
              : sim*1.0 + tagScore*0.85 + prior + lifeScore + rec + counter;
}
function deckOpts(){ return { wild: S.mode === "surprise", recency: S.mode === "foryou" }; }
/* ---------- exposure memory: how soon a book may come back to the counter ---------- */
function cooledOut(id){
  const e = (S.exposure || {})[id];
  if(!e) return false;
  const deals = (S.dealCount || 0) - e.deal, age = Date.now() - e.t;
  if(S.passes.includes(id)) return deals < 15 && age < 14 * 864e5;   // passed: a long rest
  return deals < 3 && age < 24 * 36e5;                                // merely shown: a short one
}
function exposurePen(id){
  const e = (S.exposure || {})[id];
  return e ? Math.max(0, 0.3 - 0.02 * ((S.dealCount || 0) - e.deal)) : 0;   // fades deal by deal
}
function dealJitter(id){ return (hash32(id + ":" + (S.dealCount || 0)) % 100) / 100 * 0.08; }
function noteShown(id){
  if(id == null || String(id).startsWith("ask:")) return;
  S.exposure[id] = { deal: S.dealCount || 0, t: Date.now() };
}
function pruneExposure(){
  const cut = Date.now() - 60 * 864e5;
  let es = Object.entries(S.exposure || {}).filter(([, e]) => e && e.t >= cut);
  if(es.length > 500) es = es.sort((a, z) => z[1].t - a[1].t).slice(0, 500);
  S.exposure = Object.fromEntries(es);
}
/* Box sets, omnibuses, sheet music and mid-series volumes ride inflated averages through
   any rating prior. They stay searchable and addable, the counter just never deals them.
   Conservative on purpose: a plain "Complete" in a real title (The Complete Maus) doesn't
   match, and neither does a date (11/22/63) or a Volume 1, which is where you'd start. */
const COMPILATION_RE = new RegExp([
  String.raw`\bbox(?:ed)? ?set\b`, String.raw`\bomnibus\b`, String.raw`\bstudy bible\b`,
  String.raw`#\s?\d+\s?[-–—]\s?\d+`,                       // series ranges: (#1-3), #1–64
  String.raw`\bbooks?\s+\d+\s*[-–—&]\s*\d+\b`,             // "Books 1-13"
  String.raw`\bcollection\s+\d+\s*[-–—]\s*\d+\b`, String.raw`^harry potter collection$`,
  String.raw`\S\s/\s\S`,                                  // two novels in one title: "A / B"
  String.raw`[a-z]/[^/]*[a-z]/[a-z]`,                      // ...or three, set tight: "A/B/C"
  String.raw`\bcomplete\s+(?:series|collection|set|novels|boxed)\b`,
  String.raw`\btrilogy\b`, String.raw`\btreasury\b(?! of\b)`, String.raw`\b[\w-]+[- ](?:book|volume) (?:set|collection)\b`,
  String.raw`\bcompendium (?:two|three|[2-9])\b`, String.raw`: an? [^:]*\b(?:collection|treasury)$`, String.raw`^the divan$`,   // a strip's twelfth paperback, a poet's collected verse
  String.raw`^[^:]+ collection$`,                          // "Vampire Academy Collection"
  String.raw`\bvol(?:ume)?\b\.?\s*(?:0*(?:[2-9]|[1-9]\d+)|two|three|four|five|i[iv]+|v)\b`,
  String.raw`, book (?:two|three|four|five|[2-9])$`,
  String.raw`^a song of ice and fire$`,                    // a series wearing its own name
  String.raw`\bsheet music\b`, String.raw`\b(?:vocal|piano|choral|orchestral) (?:score|arrangements?|selections)\b`,
  String.raw`\bfor\b[^:]*\b(?:soprano|orchestra|choir|satb|string quartet)\b`,
].join("|"), "i");
/* "The Iliad/The Odyssey", but not "Magic Kingdom for Sale/Sold": the far side has to read
   like a title, so capitals count here. */
const TWO_NOVELS_RE = /[a-z]\/[A-Z][a-z]+ [A-Z]|[a-z]\/(?:The|A|An) [A-Z]/;
const ONE_BOOK = new Set(["the new york trilogy", "good faeries bad faeries", "howl and other poems", "the complete maus", "the complete persepolis"]);   // sold, read and written as one
/* Collected works, gift anthologies and picture-book retellings of films: reference shelves,
   not a place to start. "Interpreter of Maladies"-style story collections stay in play, and so
   does a debut called "X and Other Stories". */
const COLLECTED_RE = new RegExp([
  String.raw`^(?:the )?complete (?!me\b|maus\b|persepolis\b|guide\b)`, String.raw`^the complete guide to middle`,
  String.raw`\bcomplete works\b`, String.raw`: the complete (?:paintings|works|poems|stories|plays|tales|sonnets|letters)\b`,
  String.raw`\b(?:collected|selected|complete|essential|greatest|best)\b[^:]*\b(?:poems|poetry|stories|works|tales|fictions?|writings|plays|novels|verse|letters)\b`,
  String.raw`^the essential\b`, String.raw`^the best of h\.? ?p\.? lovecraft`, String.raw`\b(?:new and|and new) selected\b`,
  String.raw`\band other\b[^:]*\b(?:writings|works|poems|plays|favorites)\b`,
  String.raw`^(?:walt )?disney(?:'|\u2019)?s\b`, String.raw`\((?:a |walt )?disney\b(?! after)[^)]*\)`, String.raw`\blittle golden book\b`,
].join("|"), "i");
function isCompilation(b){
  const t = b?.title || "";
  if(/\bwatterson$/i.test(b?.author || "")) return normT(t) !== "calvin and hobbes";   // the later strip books carry no number: the first one is the way in
  return (COMPILATION_RE.test(t) || TWO_NOVELS_RE.test(t) || COLLECTED_RE.test(t)) && !ONE_BOOK.has(normT(t));
}
/* ---------- where a book sits in its series ----------
   The snapshot files it as "Name, #3", with cousins: "Name #3", "Name, #1-3", "Name, #0.5",
   and two series at once ("Mickey Haller, #1; Harry Bosch Universe, #16"). A live title may
   carry it in brackets. A book is a way in when any number on it is 1 or lower, or when it
   has no number at all. A span (#1-3) is a box set, except the few written as one work. */
const ONE_WORK = new Set(["the lord of the rings","the once and future king","the oresteia","the forsyte saga","a knight of the seven kingdoms",
  "the walking dead book one","all creatures great and small","beacon 23","crown duel","shadow claw","the world of winnie the pooh","books of blood"]);
const SPAN_RE = /#\s?\d+(?:\.\d+)?\s*(?:[-\u2013\u2014&+]|to)\s*#?\d/i;
const seriesText = b => String(b?.series || (String(b?.title || "").match(/[(\[]([^()\[\]]*(?:#\s?|\b(?:book|volume|vol\.?) )\d[^()\[\]]*)[)\]]/i) || [])[1] || "");
function seriesNums(b){
  return [...seriesText(b).matchAll(/(?:#\s?|\b(?:book|part|volume|vol\.?) )(\d+\/\d+|\d*\.?\d+)/gi)]
    .map(m => m[1].includes("/") ? 0.5 : parseFloat(m[1])).filter(n => !isNaN(n));
}
const SERIES_CACHE = new WeakMap();
function isLaterVolume(b){
  if(!b) return false;
  let v = SERIES_CACHE.get(b);
  if(v === undefined){
    const n = seriesNums(b), one = ONE_WORK.has(normT(String(b.title).split(/[:(]/)[0]));
    v = SPAN_RE.test(seriesText(b)) ? !one : n.length > 0 && Math.min(...n) > 1;
    SERIES_CACHE.set(b, v);
  }
  return v;
}
/* Scripture and devotionals carry a "history" tag in the snapshot. A short list of titles,
   never a tag rule: Zealot, The Gnostic Gospels and A History of God are history. */
const SCRIPTURE_RE = /^(?:the )?(?:holy )?bible\b|^(?:the )?book of mormon\b|\bstudy bible\b|^jesus the christ$|^jesus calling\b|^my utmost for his highest\b|^preach my gospel\b/i;
const isScripture = b => SCRIPTURE_RE.test(b?.title || "");
/* Companions, tie-ins and film guides wear a real novel's title and its readers' stars.
   Same deal as the box sets: searchable, addable, never dealt. The loose patterns
   ("art of", "making of", cookbooks, fan guides) only count on a fiction-tagged record,
   so The Art of War, The Making of the Atomic Bomb and Betty Crocker stay in play. */
const COMPANION_RE = new RegExp([
  String.raw`\b(?:visual|illustrated|movie|film) companion\b`, String.raw`\bphoto(?:graphic)? guide\b`,
  String.raw`\bofficial\b.*\bstory ?book\b`, String.raw`\b(?:movie|film|tv) story ?book\b`,
  String.raw`\b(?:movie|film|tv)[- ]tie[- ]?in\b`, String.raw`\bannotated screenplay\b`,
  String.raw`:[^:(]*\bcompanion\b(?! (?:novel|story))`,          // "X: The Official Companion"
  String.raw`\b(?:sticker|activity|colou?ring) book\b`, String.raw`\bposter (?:collection|book)\b`,
  String.raw`\bun(?:official|authorized)\b.*\bcookbook\b`, String.raw`(?<!un)\bofficial\b.*\bcookbook\b`,
  String.raw`^(?:bookrags|sparknotes|cliffsnotes)\b`, String.raw`\bteacher guide\b`,
  String.raw`: the play$`, String.raw`\bpop-up book\b`, String.raw`\bpage to screen\b`, String.raw`\bfilm wizardry\b`, String.raw`\(tv series\)`,
  String.raw`\bmaking of\b.*\b(?:movie|film|motion picture|tv series)\b`,
].join("|"), "i");
const COMPANION_FIC_RE = /\band philosophy\b|(?:^|: ?)the art of\b|\bmaking of\b|:.*\bcookbook\b|\b(?:ultimate|insider'?s|tribute|fan) guide\b|\bsketchbook\b/i;
/* "(Movie Tie-In Edition)" on the end is a jacket, not a genre: the novel inside is the novel */
const TIEIN_EDITION_RE = /\s*(?:[:(\[]|\s[-\u2013\u2014])\s*(?:the\s+)?(?:official\s+)?(?:(?:movie|film|tv|television|media|motion picture)[- ])?tie[- ]?in(?:\s+edition)?\s*[)\]]?\s*$/i;
const COMPANION_CACHE = new WeakMap();
function isCompanion(b){
  if(!b) return false;
  let c = COMPANION_CACHE.get(b);
  if(c === undefined){
    const t = (b.title || "").replace(TIEIN_EDITION_RE, "");
    c = COMPANION_RE.test(t) || has(b, "fantasy", "sci-fi", "YA") && COMPANION_FIC_RE.test(t)
      // "nonfiction" on a fantasy record is a book ABOUT the fantasy
      || has(b, "nonfiction") && has(b, "fantasy", "dystopia") && !has(b, "memoir", "biography", "history", "science", "true-crime", "faith", "psychology", "economics", "horror", "classic", "funny");
    COMPANION_CACHE.set(b, c);
  }
  return c;
}
/* Devotionals and Bible studies are for readers who came for them. They stay searchable, and
   join the deck once the reader's own shelf leans that way. */
const DEVOTION_RE = /\b(?:god(?:['’]s)?|jesus|christ(?:ian|ianity)?|lord|prayers?|pray(?:ing)?|faith|holy|holiness|gospel|grace|bible|church|disciple\w*|heaven|jabez|purity|theology|forgiveness|orthodoxy|miracles|purpose driven|love dare|love wins)\b/i;
const DEVOTION_BY = new Set(["max lucado","stormie omartian","joyce meyer","francis chan","john piper","j i packer","timothy j keller","timothy keller","john eldredge","john ortberg","joel osteen","rick warren","c s lewis","beth moore","nancy leigh demoss","bruce h wilkinson","bruce wilkinson",
  "a w tozer","dietrich bonhoeffer","r c sproul","philip yancey","brennan manning","richard j foster","henri j m nouwen","elisabeth elliot","joshua harris","elizabeth george","spencer w kimball","oswald chambers","rob bell","sarah young","mrs charles e cowman","thomas a kempis","thomas a kempis",
  "andy stanley","gordon b hinckley","david platt","shaunti feldhahn","emerson eggerichs","joanna weaver","james l ferrell","stephen e robinson","wayne a grudem","alex kendrick","stephen kendrick","bill hybels","brother lawrence","g k chesterton","donald miller"]);
const isDevotional = b => has(b, "faith", "spiritual") && has(b, "nonfiction") && !has(b, "history", "biography", "memoir", "science", "funny", "political", "economics")
  && (DEVOTION_BY.has(normT(b.author)) || DEVOTION_RE.test(b.title)) && !/anti-?christ|zen\b|tao\b/i.test(b.title);
const OFF_CACHE = new WeakMap();
const offDeck = b => { let v = OFF_CACHE.get(b); if(v === undefined) OFF_CACHE.set(b, v = isLaterVolume(b) || isCompilation(b) || isCompanion(b) || isScripture(b)); return v; };
const heldOff = b => !!b && offDeck(b)
  || isDevotional(b) && shelfW("faith") <= .5;
/* The snapshot's tags are readers' shelves: "nonfiction" also lands on fan guides, comics and
   the odd fairy tale. The Nonfiction tab wants the book itself to be fact. */
const isFact = b => has(b, "nonfiction") && !has(b, "poetry")
  && (!has(b, "fantasy", "fairy-tale", "magical-realism", "graphic-novel", "dystopia", "ghost") || has(b, "history", "memoir", "biography", "science", "true-crime"))
  && !(has(b, "fantasy", "sci-fi") && has(b, "YA"));
const inGenre = (b, g) => g === "nonfiction" ? isFact(b) : b.tags.includes(g);
function poolForMode(){
  const kf = knownFps();
  let pool = (S.mode === "fresh" ? FRESH : S.mode === "like" ? [...CATALOG, ...FRESH] : CATALOG)
    .filter(b => !known(b.id) && !kf.has(fpOf(b)) && !isMuted(b) && !heldOff(b));
  if(S.mode === "genre" && S.genre) pool = pool.filter(b => inGenre(b, S.genre));
  return pool;
}
/* ---------- the dealer: a reorder pass over the ranked candidates ----------
   Scores decide WHO is in the running; this decides the order they're handed over, so a
   hand reads like a person picked it. Within any five consecutive cards: one book per
   author, and no neighbor cited twice. When a card's best evidence is taken it argues
   from its next-best, or a card a few places down steps in. Scores are never touched. */
const DEAL_WINDOW = 5, DEAL_LOOK = 40;
const isAsk = id => String(id).startsWith("ask:");
const authorKey = b => normT(b && b.author);
const NOCOPY = new Map();   // id -> {t, n}: jacket copy that couldn't be fetched (offline, OL down), and how often we tried
const COPY_RETRY = 45e3;
addEventListener("online", () => NOCOPY.clear());
/* One failed fetch isn't a verdict: a book gets one more try later in the session. */
const mayAskCopy = b => (!b.sell || b.live && !b.olid && !b.rating) && b.desc === undefined   // one we pitch ourselves is still looked up once for its rating
  && (!NOCOPY.has(b.id) || NOCOPY.get(b.id).n < 2 && Date.now() - NOCOPY.get(b.id).t > COPY_RETRY);
const hasCopy = b => !!b.sell || typeof b.desc === "string";
const noCopy = b => !b.sell && (b.desc === null || (b.desc === undefined && NOCOPY.has(b.id)));
/* A line that only names a neighbor doesn't say what the book is. Without our pitch, a hook
   or jacket copy (or a real chance of it), a card steps back for one that has them. */
const isWordless = b => noCopy(b) && !b.hook;
/* The minimum card standard, everywhere a card is dealt: something about the book, plus a
   line on why it's here (the tie to this reader, or where we found it). A rating is extra. */
/* Homer was not published in "-720". */
/* A book from outside (a search, a live list, a backup) in the shape the shop draws from: text is
   text, numbers are numbers, addresses are https. Nothing else gets in. */
const txt = (x, n = 600) => typeof x === "string" ? x.slice(0, n) : "";
const num = x => Number.isFinite(+x) && x !== null && x !== "" ? +x : null;
function soundBook(b){
  if(!b || typeof b !== "object" || typeof b.id !== "string" || !b.id || typeof b.title !== "string" || !b.title) return null;
  b.author = txt(b.author) || "Unknown"; b.title = txt(b.title);
  if("year" in b) b.year = typeof b.year === "string" && !/^-?\d{0,5}$/.test(b.year) ? "" : b.year === "" ? "" : num(b.year) ?? "";
  if("rating" in b) b.rating = num(b.rating); if(b.rating !== undefined && b.rating !== null) b.rating = Math.min(5, Math.max(0, b.rating));
  if("ratings_count" in b) b.ratings_count = Math.max(0, num(b.ratings_count) || 0);
  for(const k of ["cover", "cover_m"]) if(b[k] && !/^https:\/\//.test(b[k])) delete b[k];
  if(b.cover_i && !Number.isInteger(+b.cover_i)) delete b.cover_i;
  for(const k of ["isbn10", "isbn13"]) if(b[k] && !/^[\dXx]{10,13}$/.test(b[k])) b[k] = null;
  b.tags = Array.isArray(b.tags) ? b.tags.filter(t => typeof t === "string").slice(0, 20) : [];
  if(b.axes && !(Array.isArray(b.axes) && b.axes.length === 4 && b.axes.every(x => Number.isFinite(x)))) b.axes = [.5, .5, .5, .5];
  for(const k of ["sell", "hook", "adjs", "desc", "series"]) if(k in b && typeof b[k] !== "string" && b[k] !== null) delete b[k];
  for(const k of ["dist", "ol_dist"]) if(k in b && b[k] && !(Array.isArray(b[k]) && b[k].every(x => Number.isFinite(x)))) delete b[k];
  return b;
}
/* The whole saved shelf, entry by entry. One bad value used to be enough to leave the page empty. */
function soundState(st){
  const ids = l => [...new Set((Array.isArray(l) ? l : []).filter(x => typeof x === "string" && x))], map = o => isMap(o) ? o : {};
  const keep = (o, ok) => Object.fromEntries(Object.entries(map(o)).filter(([, v]) => ok(v)));
  st.tiers = Object.fromEntries(["loved", "fine", "nope"].map(t => [t, ids(st.tiers?.[t])]));
  for(const k of ["saved", "passes", "dnf", "faves", "deck", "hunches", "askSeen", "encore"]) st[k] = ids(st[k]);
  st.extra = Object.fromEntries(Object.entries(map(st.extra)).map(([id, b]) => [id, soundBook(b)]).filter(([, b]) => b));
  if(st.stash !== undefined) st.stash = (Array.isArray(st.stash) ? st.stash : []).map(soundBook).filter(Boolean);
  st.notes = keep(st.notes, n => isMap(n) && typeof n.text === "string" && !!n.text.trim());
  for(const n of Object.values(st.notes)){ n.d = num(n.d) || 0; if(typeof n.raw !== "string") delete n.raw; }
  st.compLog = (Array.isArray(st.compLog) ? st.compLog : []).filter(c => Array.isArray(c) && typeof c[0] === "string" && typeof c[1] === "string");
  st.placeQueue = (Array.isArray(st.placeQueue) ? st.placeQueue : []).filter(e => isMap(e) && typeof e.id === "string" && e.tier in st.tiers);
  st.lifeAns = (Array.isArray(st.lifeAns) ? st.lifeAns : []).filter(x => isMap(x) && typeof x.label === "string");
  st.lifeNotes = ids(st.lifeNotes);
  st.savedMeta = keep(st.savedMeta, isMap); st.exposure = keep(st.exposure, isMap); st.reading = keep(st.reading, isMap);
  for(const k of ["seeded", "owned", "shelvedAt", "noteAsked", "handed"]) st[k] = keep(st[k], v => typeof v === "number" || typeof v === "boolean");
  st.wordUse = { notes: keep(st.wordUse?.notes, Array.isArray), life: keep(st.wordUse?.life, Array.isArray) };
  st.mutedAuthors = ids(st.mutedAuthors);
  st.ax = Array.isArray(st.ax) && st.ax.length === 4 && st.ax.every(x => Number.isFinite(x)) ? st.ax : [.5, .5, .5, .5];
  const p = st.pending;
  if(p && !(isMap(p) && typeof p.id === "string" && p.tier in st.tiers && Number.isInteger(p.lo) && Number.isInteger(p.hi))) st.pending = null;
  if(st.lost && !["dueled", "saved", "maybe"].every(k => Array.isArray(st.lost[k]))) delete st.lost;
  return st;
}
const yearN = y => +y < 0 ? `${-y} BC` : +y > 0 && +y < 1000 ? `AD ${+y}` : esc(String(y));
const aboutLine = b => b.hook || (b.tags || []).slice(0, 3).join(" · ");
const showsTie = (b, ev) => !!ev && !(ev.kind === "life" && (!hasCopy(b) || isDark(b)));   // a life line only ever rides along with real words
const meetsStandard = (b, ev) => hasCopy(b) || !!aboutLine(b) && showsTie(b, ev);
const dealtWindow = () => (S.dealt || []).slice(-(DEAL_WINDOW - 1));
/* In For you a card has to have its reason, so a named book that was just cited is a cost and
   not a bar: a reader with one loved book hears about that book more than once. Anywhere else
   the card simply goes without. */
function chooseEvidence(b, opts, recent){
  const ban = new Set(recent.flatMap(r => r.c)), must = S.mode === "foryou";
  let best = null, cost = Infinity, starved = false;
  for(const o of opts){
    const again = Math.max(0, ...o.cites.map(id => ban.has(id) ? recent.filter(r => r.c.includes(id)).length : 0));   // the more it's been said, the more it costs to say again
    if(again){ starved = true; if(!must) continue; }
    if(o.kind === "life" && recent.some(r => r.k === "life" || r.l)) continue;   // said once a hand, not every card
    let c = o.w + (o.kind === "note" ? 0 : .9 * recent.filter(r => r.k === o.kind).length) + 12 * again;
    if(!o.strong && noCopy(b)) c += 3;
    if(c < cost){ cost = c; best = o; }
  }
  return { ev: best, cost: best ? cost : 5, starved };
}
/* Our own pitch sometimes names a book too ("Into Thin Air energy"): to the reader that
   is the same neighbor again, so it counts. Short titles are skipped — "Wild" is a word. */
function sellCites(b){
  if(!b.sell) return [];
  return [...S.tiers.loved, ...S.saved.slice(0, 3)].filter(id => { const x = BY[id];
    if(!x || id === b.id) return false;
    const t = String(x.title).split(":")[0].trim();
    return t.length >= 8 && b.sell.includes(t); });
}
/* A card that is here mostly because of something the reader said about their week, and not
   because of their books. One in five is a nod; more than that and the note has the deck. */
const leansLife = b => LIFE_DOM.size > 0 && rankAll().length + S.saved.length > 0 && [...LIFE_DOM].some(d => inDomain(b, d))
  && Object.keys(S.lifeW || {}).some(t => (b.tags || []).includes(t) && shelfW(t) <= .5);
const dealMark = (b, ev) => ({ n: leansLife(b) ? 1 : 0, id: b.id, a: authorKey(b), c: [...new Set([...(ev ? ev.cites : []), ...sellCites(b)])], k: ev ? ev.kind : "", p: (ev && ev.tpl) || "" });
/* cands: ids, best first. slots: how many cards. pins: Map slot -> id (asks, hunches,
   the card already facing the reader). */
function arrange(cands, slots, pins = new Map()){
  const pool = cands.filter(id => BY[id]), opts = new Map();
  const optsOf = b => { let o = opts.get(b.id); if(!o) opts.set(b.id, o = leadOptions(b)); return o; };
  const recent = dealtWindow(), out = [];
  const lay = (b, ev) => { recent.push(dealMark(b, ev)); if(recent.length >= DEAL_WINDOW) recent.shift(); out.push(b.id); };
  for(let i = 0; i < slots; i++){
    if(pins.has(i)){
      const id = pins.get(i);
      if(isAsk(id)) out.push(id);
      else if(BY[id]) lay(BY[id], chooseEvidence(BY[id], optsOf(BY[id]), recent).ev);
      continue;
    }
    if(!pool.length) continue;
    const taken = new Set(recent.map(r => r.a)), crowd = recent.some(r => r.n);
    for(let j = i + 1; j <= i + DEAL_WINDOW; j++){ const p = pins.get(j); if(p && !isAsk(p) && BY[p]) taken.add(authorKey(BY[p])); }
    let at = 0, low = Infinity, pick = null;
    const must = S.mode === "foryou", look = must || S.mode === "surprise" ? pool.length : Math.min(pool.length, DEAL_LOOK);
    for(let k = 0; k < look && k < low + 90; k++){
      const b = BY[pool[k]], e = chooseEvidence(b, optsOf(b), recent);
      let c = k + 2.2 * e.cost + (e.starved ? 3 : 0);
      if(e.ev && e.ev.kind === "note") c -= 30;                            // your own words open the hand
      if(must && !e.ev) c += 1e7;                                            // nothing to say to this reader here
      if(crowd && leansLife(b)) c += 200;                                    // one life-note card in five
      if(taken.has(authorKey(b))) c += 1e5;                                  // outweighs everything below put together
      if(b.sell && sellCites(b).some(id => recent.some(r => r.c.includes(id)))) c += 300;
      if(isWordless(b)) c += meetsStandard(b, e.ev) ? 300 : 900;
      if(S.mode === "surprise" && i < 6 && !hasCopy(b)) c += 400;          // a surprise must come with words
      if(c < low){ low = c; at = k; pick = e.ev; }
    }
    if(must && !pick) break;                                                 // a short deck before a card with no reason
    lay(BY[pool.splice(at, 1)[0]], pick);
  }
  return out;
}
/* A pass says something about the cards still to come: whatever leaned on the same
   neighbor, or runs down the same narrow vein, sinks for the rest of this deal. */
let TAG_N = null, tagNFor = 0;
function isNiche(t){
  if(!TAG_N || tagNFor !== CATALOG.length){
    TAG_N = {}; tagNFor = CATALOG.length;
    CATALOG.forEach(b => (b.tags || []).forEach(x => TAG_N[x] = (TAG_N[x] || 0) + 1));
  }
  return !GENERIC_TAGS.has(t) && (TAG_N[t] || 0) < CATALOG.length * .05;
}
function sinkPen(b){
  if(!S.sinks.length) return 0;
  const lead = whysFor(b, false).find(o => o.cites.length);
  let p = 0;
  for(const s of S.sinks){
    if(lead && lead.cites.some(id => s.c.includes(id))) p += .18;
    const shared = specific(b.tags).filter(t => s.t.includes(t));
    if(shared.some(isNiche) || shared.length >= 2) p += .15;
  }
  return Math.min(.6, p);
}
function dealRank(b){
  const seed = S.mode === "like" ? BY[S.likeId] : null;
  if(seed) return likeScore(b, seed);
  return score(b, deckOpts()) + (S.mode === "surprise" && farFrom(b) ? .4 : 0) + dealJitter(b.id) - exposurePen(b.id) - sinkPen(b);
}
/* The best n of these books to deal. In For you a book is only in the running when there's a
   reason to give this reader for it, so the count is of books that have one. */
function topOf(books, n){
  const ranked = rankIds(books.map(b => b.id));
  if(S.mode !== "foryou") return ranked.slice(0, n);
  const out = [];
  for(const id of ranked){ if(hasWhy(BY[id])) out.push(id); if(out.length === n) break; }
  return out;
}
/* A reason can go: the book it named left the shelf, or passes wore the thread away. Then so
   does the card. Until every shelf is in we can't tell, so nothing is dropped before that. */
function weedDeck(){
  if(S.mode !== "foryou" || !SHELVED_ALL) return false;
  const keep = S.deck.filter((id, i) => i < S.deckPos || isAsk(id) || BY[id] && hasWhy(BY[id])), cut = keep.length < S.deck.length;
  if(cut){ S.deck = keep; S.hunches = S.hunches.filter(id => keep.includes(id)); extendDeck(); }
  return cut;
}
const rankIds = ids => ids.map(id => [dealRank(BY[id]), id]).sort((a, z) => z[0] - a[0]).map(x => x[1]);
/* ---------- the plan: which evidence each undealt card will lead with ----------
   Derived, never stored: the key covers everything a line can be built from, so the
   moment a book leaves the shelf no undealt card can still be citing it. */
const PLAN = { key: null, ev: new Map(), more: new Map() };
function ensurePlan(){
  const tail = S.deck.slice(S.deckPos);
  const key = JSON.stringify([S.mode, S.likeId, S.dealCount, tail, S.tiers, S.saved, Object.keys(S.reading), S.dnf, S.passes.length,
    S.compLog.length, S.notes, S.lifeAns.length, S.lifeNotes, S.hunches, S.dealt, S.salt,
    tail.filter(id => BY[id] && noCopy(BY[id])).length, tail.filter(id => BY[id] && !hasCopy(BY[id]) && (lifeAnsFor(BY[id]) || lifeNoteFor(BY[id]))).length]);   // a life line waits for the book's own words
  if(key === PLAN.key) return PLAN;
  PLAN.key = key; PLAN.ev.clear(); PLAN.more.clear();
  const recent = dealtWindow(), duels = new Set();
  for(const id of tail){
    const b = BY[id];
    if(!b) continue;
    const opts = leadOptions(b).filter(o => !duels.has(o.duel));   // a duel is argued from once a deal
    let { ev } = chooseEvidence(b, opts, recent);
    if(!ev && S.mode === "foryou") ev = chooseEvidence(b, opts, []).ev;   // crowded out of a fresh reason: a true one said again beats none
    if(ev) ev = phrase(b, ev, recent.map(r => r.p));
    if(ev?.duel) duels.add(ev.duel);
    PLAN.ev.set(id, ev);
    recent.push(dealMark(b, ev)); if(recent.length >= DEAL_WINDOW) recent.shift();
  }
  // what backs the lead up: nothing any card within a window of this one has named
  const books = [...PLAN.ev.keys()], past = S.dealt || [];
  books.forEach((id, i) => {
    const near = books.slice(Math.max(0, i - DEAL_WINDOW + 1), i + DEAL_WINDOW).filter(x => x !== id);
    const gone = past.slice(-Math.max(0, DEAL_WINDOW - 1 - i)).filter(() => i < DEAL_WINDOW - 1);
    const ban = new Set([...near.flatMap(x => [...(PLAN.ev.get(x)?.cites || []), ...sellCites(BY[x]), ...(PLAN.more.get(x) || []).flatMap(o => o.cites)]), ...gone.flatMap(r => r.c)]);
    const life = near.some(x => PLAN.ev.get(x)?.kind === "life" || PLAN.more.get(x)?.some(o => o.kind === "life")) || gone.some(r => r.k === "life" || r.l);
    PLAN.more.set(id, backing(BY[id], PLAN.ev.get(id), ban, life, duels));
  });
  return PLAN;
}
/* A card leaves the counter: remember who wrote it and what it cited. */
function noteDealt(b, passed){
  const P = ensurePlan(), m = dealMark(b, P.ev.get(b.id)), more = P.more.get(b.id) || [];
  m.c = [...new Set([...m.c, ...more.flatMap(o => o.cites)])];
  if(more.some(o => o.kind === "life")) m.l = 1;
  S.dealt = [...(S.dealt || []), m].slice(-8);
  if(passed) S.sinks = [...S.sinks, { id: b.id, c: P.ev.get(b.id)?.cites || [], t: specific(b.tags) }].slice(-6);
}
/* The stack never visibly ends while the shelves still hold books: when the
   remainder runs low, the next-best candidates quietly join the same hand. */
function extendDeck(){
  if(S.deck.length - S.deckPos > 5) return false;
  const have = new Set(S.deck.map(String));
  const cands = poolForMode().filter(b => !have.has(b.id) && !cooledOut(b.id));
  const ranked = topOf(cands, S.mode === "foryou" ? 90 : DEAL_LOOK);
  if(!ranked.length) return false;
  const tail = S.deck.slice(S.deckPos), n = Math.min(10, ranked.length);
  const pins = new Map(tail.map((id, i) => [i, id]));
  const askA = S.mode !== "genre" && S.mode !== "fresh" && n > 4
    ? ASKS.find(a => !S.askSeen.includes(a.id) && !have.has("ask:" + a.id)) : null;
  if(askA) pins.set(tail.length + 4, "ask:" + askA.id);
  S.deck = S.deck.slice(0, S.deckPos).concat(arrange(ranked, tail.length + n + (askA ? 1 : 0), pins));
  return true;
}
/* "More like this": similarity to ONE book — shared tags and axis proximity carry the
   deck; the reader's own profile is only a tiebreak. */
function likeScore(b, seed){
  const st = new Set(seed.tags || []);
  const shared = (b.tags || []).filter(t => st.has(t)).length;
  const union = new Set([...(b.tags || []), ...st]).size || 1;
  const sa = seed.axes || [.5,.5,.5,.5], ba = b.axes || [.5,.5,.5,.5];
  const prox = 1 - (Math.abs(ba[0]-sa[0]) + Math.abs(ba[1]-sa[1]) + Math.abs(ba[2]-sa[2]) + Math.abs(ba[3]-sa[3])) / 4;
  return shared * 1.1 + shared / union + prox * 1.4 + score(b) * 0.25;
}
function buildDeck(){
  LAST_SWIPE = null;
  rebuildProfile();
  resetWhyState();
  S.dealCount = (S.dealCount || 0) + 1;
  pruneExposure();
  const seed = S.mode === "like" ? BY[S.likeId] : null;
  if(S.mode === "like" && !seed){ S.mode = "foryou"; S.likeId = null; }
  const whole = poolForMode();
  let pool = whole.filter(b => !cooledOut(b.id));
  S.encore = [];
  const must = S.mode === "foryou" && !seed, inked = must ? topOf(pool, 120) : null, n0 = inked ? inked.length : pool.length;
  if(n0 < 24){
    // a thin niche runs dry honestly: the oldest-shown books come back first, and say so
    const back = whole.filter(b => cooledOut(b.id) && !S.passes.includes(b.id) && (!must || hasWhy(b)))
      .sort((a, z) => (S.exposure[a.id]?.t || 0) - (S.exposure[z.id]?.t || 0));
    const extra = back.slice(0, Math.max(0, 24 - n0));
    S.encore = extra.map(b => b.id);
    pool = pool.concat(extra);
  }
  warmDescs();
  S.sinks = [];
  if(seed){
    // seeded deck: nearest neighbors of the one book, nothing else spliced in
    const near = pool.filter(b => b.id !== seed.id)
      .map(b => [likeScore(b, seed), b.id]).sort((a, z) => z[0] - a[0]).slice(0, 60).map(x => x[1]);
    S.hunches = []; S.deck = near.slice(0, 24); S.deckPos = 0;
    S.deck = arrange(near, 24); persist();
    return;
  }
  const scored = must ? [...inked, ...S.encore] : rankIds(pool.map(b => b.id));
  let cands = scored.slice(0, must ? 120 : 60);
  if(S.mode === "surprise") cands = [...new Set([...cands, ...scored.filter(id => hasCopy(BY[id])).slice(0, 12)])];
  const pins = new Map();
  if(S.mode === "foryou" && FRESH.length){
    // when the fresh pool is warm, a few clearly scoreable new books join the deal
    const kf2 = knownFps(), top = new Set(cands.slice(0, 24));
    const inject = FRESH.filter(b => !known(b.id) && !kf2.has(fpOf(b)) && !isMuted(b) && !heldOff(b) && !cooledOut(b.id) && (b.tags || []).length && !top.has(b.id) && hasWhy(b))
      .map(b => [score(b), b]).sort((a, z) => z[0] - a[0]).slice(0, 3).map(x => x[1].id);
    inject.forEach((id, i) => { const pos = [3, 9, 17][i]; if(pos < cands.length) pins.set(pos, id); });
  }
  if(S.mode === "foryou" && cands.length > 2){
    const overlap = id => BY[id].tags.reduce((a,t) => a + Math.max(0, S.tagW[t]||0), 0);
    const i0 = cands.slice(0, 6).map((id,i) => [overlap(id), i]).sort((a,z) => z[0]-a[0])[0][1];
    if(i0 > 0){ const [lead] = cands.splice(i0, 1); cands.unshift(lead); }
  }
  S.hunches = [];
  if(S.mode !== "genre" && S.mode !== "fresh" && cands.length > 8){
    // a hunch asks for trust, so it never comes without words: our sell or real jacket copy
    const near = b => (b.axes||[0.5,0.5,0.5,0.5]).reduce((a,v,i) => a + Math.abs(v - S.ax[i]), 0) <= 0.75
      && (b.tags||[]).some(t => (S.tagW[t]||0) > 0);
    const worded = pool.filter(hasCopy), wpool = worded.filter(near);
    const pinned = new Set(pins.values()), lead = new Set(cands.slice(0, 4));
    const wilds = (wpool.length > 6 ? wpool : worded).filter(b => !isGrave(b)).map(b => [score(b,{wild:true}), b]).sort((a,z) => z[0]-a[0]).map(x => x[1]);
    [4, 13].forEach(pos => {
      const w = wilds.find(b => (!must || hasWhy(b)) && !lead.has(b.id) && !pinned.has(b.id) && !S.hunches.includes(b.id)
        && !S.hunches.some(h => authorKey(BY[h]) === authorKey(b)) && ![...pinned].some(p => authorKey(BY[p]) === authorKey(b)));
      if(w && pos < cands.length){ pins.set(pos, w.id); S.hunches.push(w.id); }
    });
  }
  cands = cands.filter(id => ![...pins.values()].includes(id));
  const ask = S.mode !== "genre" && S.mode !== "fresh" && cands.length > 7 ? ASKS.find(a => !S.askSeen.includes(a.id)) : null;
  if(ask) pins.set(6, "ask:" + ask.id);
  S.deck = cands.slice(0, 24); S.deckPos = 0; whyState.noteCard = undefined;   // the quote picker reads the deck: show it this deal's, not the last one's
  S.deck = arrange(cands, 24 + pins.size - S.hunches.length, pins);
  if(whyState.noteCard && !S.deck.includes(whyState.noteCard)) whyState.noteCard = undefined;
  persist();
}
/* Visible learning: after every swipe and every library change the undealt remainder is
   re-scored against the fresh profile and dealt out again. The card facing the reader
   stays put (no jank mid-hand); ask cards and hunch slots keep their positions. Returns
   true when the next three cards actually changed. */
function resortDeck(){
  if(S.mode !== "mood" && S.mode !== "like") weedDeck();
  if(S.mode === "mood" || S.mode === "like" || S.deck.length - S.deckPos < 4) return false;
  const tail = S.deck.slice(S.deckPos), pins = new Map(), movable = [];
  tail.forEach((id, i) => {
    if(i === 0 || isAsk(id) || S.hunches.includes(id) || !BY[id]) pins.set(i, id);
    else movable.push(id);
  });
  if(movable.length < 2) return false;
  const out = arrange(rankIds(movable), tail.length, pins);
  if(out.length < tail.length) out.push(...tail.filter(id => !out.includes(id)));   // couldn't be given a fresh reason in this order: last, not lost
  const moved = out.slice(1, 4).join("|") !== tail.slice(1, 4).join("|");
  S.deck = S.deck.slice(0, S.deckPos).concat(out);
  persist();
  return moved;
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
  return `${adj} ${noun} with ${/^[aeiou]/i.test(fl) ? "an" : "a"} ${fl} streak`;
}
function refreshTasteTitle(){
  rebuildProfile();
  S.tasteTitle = rankAll().length || S.saved.length || Object.keys(S.reading).length || S.lifeAns.length ? localTasteTitle() : "";
  document.querySelectorAll("[data-tastetitle]").forEach(el => {
    if(el.textContent === S.tasteTitle) return;
    el.style.opacity = "0";
    setTimeout(() => { el.textContent = S.tasteTitle || "still reading you…"; el.style.opacity = "1"; }, 260);
  });
}
function nudgeTitle(){ S.sinceTitle++; if(S.sinceTitle >= 5){ S.sinceTitle = 0; refreshTasteTitle(); } }

/* ---------- why you: one builder for every surface ----------
   whysFor() lists every reason this reader has for a book, strongest first, each one naming a
   book of theirs, their own words, an author they love or something they told us. The card
   front, its back, the sheet and the piles all speak from that list. A book with an empty
   list has no "why", and nothing else ever stands in for one. */
const whyState = { noteCard: undefined, moved: false };
function resetWhyState(){ whyState.noteCard = undefined; PLAN.key = null; }
/* ---------- quoting you back: the top evidence tier ----------
   Your own words about a book you read, verbatim, on a candidate that shares the same
   specific thread. At most ONE card per deal carries a self-quote (front and back of
   that same card), decided once per deal so repaints don't shuffle it; rotates among
   your noted books deal by deal. Never paraphrased, never invented. */
const QUOTE_MIN = 12;   // "x" is not a quote
const VIVID = /gorgeous|beautiful|funny|hilarious|devastat|wreck|fascinat|gripping|wild|tender|smart|brilliant|couldn.?t put|haunt|cried|loved/gi;
/* How much opinion a fragment carries: what gets quoted back, and what a preview shows. */
const opinion = s => (s.match(VIVID) || []).length + MARGIN_RULES.filter(([re]) => re.test(s)).length;
const mostSaid = list => list.reduce((a, s) => a !== undefined && opinion(a) >= opinion(s) ? a : s, undefined);
/* The complete thoughts in a note, the most telling first. A sentence is one. A sentence too
   long to quote gives up the clauses in it that stand by themselves. Nothing here is ever cut
   off, so a quote is shorter or it is absent; it never trails away. */
const QUOTE_MAX = 150;
const DANGLES = /(?:^|\s)(?:the|an?|and|or|but|so|because|of|to|with|my|your|his|its|their|our|as|than|if|when|that|which|who|very|really|just|like|from|into|about|for|at|by)$/i;
const DEPENDS = /^(?:when|while|because|if|although|though|since|as|which|who|whose|whom|that|where|until|unless|after|before|than|both|either|neither|not only|and|or|but|so|with|without|for|of|to)\b/i;
const SUBJECT = /^(?:i|it|he|she|they|we|you|there|this|that)(?:['\u2019]\w+)?\s+\S+/i;
const HAS_VERB = /\b(?:is|are|was|were|has|had|have|made|makes|make|felt|feels|kept|keeps|did|does|do|got|gets|went|stays|stayed|loved|love|hated|wrecked|broke|\w{3,}ed|\w+n['\u2019]t)\b/i;
const bareEnd = q => q.replace(/(?:\.{2,}|\u2026|[.,;:\s\u2013\u2014-])+$/, "").trim();
const stopped = q => /[!?]["\u201D\u2019)]*$/.test(q) ? q : q + ".";
function noteQuotes(text, max = QUOTE_MAX){
  const out = [], seen = new Set();
  const take = (q, i, whole) => { q = bareEnd(q.replace(/\s+/g, " "));
    if(q.length < QUOTE_MIN || q.length > max || DANGLES.test(q) || seen.has(q)) return;
    seen.add(q); out.push({ q: stopped(q), i, whole, op: opinion(q) }); };
  String(text || "").split(/(?<=[.!?]["\u201D\u2019)]?)\s+|\u2026\s*|\.{3,}\s*|\n+/).map(x => x.trim()).filter(Boolean).forEach((x, i) => {
    take(x, i, 1);
    const parts = x.split(/\s*[;:\u2013\u2014]\s*|,?\s+(?:and|but|so|because|although|though|then)\s+(?=(?:i|it|he|she|they|we|you|there)\b(?!\s+(?:and|or)\b))/i);
    if(parts.length > 1) parts.forEach(p => { if(!DEPENDS.test(p) && (SUBJECT.test(p) || HAS_VERB.test(p))) take(p, i, 0); });
    const bits = x.split(/,\s+/);   // around a comma only a piece with its own subject and verb is a thought
    if(bits.length > 1) bits.map(p => p.replace(/^(?:and|but|so|yet)\s+/i, "")).forEach(p => { if(!DEPENDS.test(p) && HAS_VERB.test(p) && SUBJECT.test(p)) take(p, i, 0); });
  });
  // the most opinion first; between equals a whole sentence, then the order they were said in
  return out.sort((a, z) => z.op - a.op || z.whole - a.whole || a.i - z.i).map(x => x.q);
}
const noteSnippet = text => noteQuotes(text)[0] || "";
/* A long note previews as the sentence that says the most; the whole note is a tap away. */
function notePreview(text){
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if(s.length <= 110) return s;
  const ss = s.split(SENTS).filter(Boolean);
  return isTender(s) || isKnock(s) ? ss[0] : [...ss].sort((a, z) => opinion(z) - opinion(a)).find(x => x.length <= 110) || ss[0];
}
/* "You called N …" only reads right around a clause. A quote that opens like a sentence, or
   runs long, gets the colon instead: You said of N: "…". */
function quoteFits(q){
  return /^[^A-Z]/.test(q) && q.length <= 41 && !/^(?:i|i['\u2019]\w+|it|it['\u2019]?s|this|that|the|he|she|they|you|we|there|my)\b/i.test(q);
}
/* One quote opens one deal per session: the next tab leads with another of the reader's
   notes, or with other evidence. book id -> the deal its quote was shown in. */
const QUOTED = new Map();
/* How far down a note's quotes a card has had to go to find one that fits it. Past the last
   one there is no quote, and the card argues from something else. */
const QUOTE_STEP = new Map();
const lifeQuote = n => noteQuotes(/[.!?]\s*$/.test(n) || String(n).trim().length >= QUOTE_MIN ? n : "", 90)[0] || "";
function spendQuote(b){ const q = b && noteQuoteFor(b); if(q) QUOTED.set(q.cites[0], S.dealCount || 0); }
function noteQuoteFor(b){
  if(isGrave(b)) return null;
  const bt = new Set(specific(b.tags)), read = readSet();   // only a book still on the shelf gets quoted
  const noted = Object.entries(S.notes || {})
    .map(([id, n]) => ({ nb: BY[id], snip: noteQuotes(warmText(id))[QUOTE_STEP.get(b.id + "|" + id) || 0], prose: praisesProse(n && n.text) }))
    .filter(x => x.nb && x.snip && x.nb.id !== b.id && read.has(x.nb.id)
      && (!QUOTED.has(x.nb.id) || QUOTED.get(x.nb.id) === (S.dealCount || 0))
      && specific(x.nb.tags).some(t => bt.has(t) && (S.tagW[t] || 0) > .5)
      && kinship(x.nb, b) >= 1.3                                   // the same kind of book, with a real case for it
      && !(x.prose && (b.axes || [])[2] < .45));                  // praise for the sentences never lands on a book that isn't about them
  if(!noted.length) return null;
  const { nb, snip } = noted[(S.dealCount || 0) % noted.length];
  const n = esc(fullT(nb.title)), q = `\u201C${esc(snip)}\u201D`, t = esc(fullT(b.title)), fits = quoteFits(snip);
  return {
    cites: [nb.id],
    tease: (fits ? `You called <b>${lineT(nb.title)}</b> ${q} ` : `You said of <b>${lineT(nb.title)}</b>: ${q} `) + pickT(["Same vein.", "This runs close to it.",
      "We took you at your word.", "That's why this one's here."], b.id, "note"),
  };
}
function noteQuoteCard(){
  const cur = whyState.noteCard;
  // a quote whose book has since left the shelf frees the slot for another card
  if(cur !== undefined && (cur === null || (BY[cur] && noteQuoteFor(BY[cur])))) return cur;
  whyState.noteCard = null;
  for(const id of S.deck.slice(S.deckPos)){
    const c = BY[id];
    if(c && !readSet().has(id) && noteQuoteFor(c)){ whyState.noteCard = id; break; }
  }
  return whyState.noteCard;
}
/* The hand-sell: two written sentences per catalog book — what it is, then why people
   press it into hands. Bolding comes from **markers** in the data, applied after
   escaping. Books without one (live/imported) fall back to the honest frames below. */
function sellHtml(s){ return esc(s).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>"); }
/* A tag in a sentence reads as words, not as a slug. */
const tagName = t => /^(?:sci-fi|post-apocalyptic)$/.test(t) ? t : String(t ?? "").replace(/-/g, " ");
/* A duel may be cited only when we can NAME the bridge between that duel and this
   candidate — the shared taste the winner and the candidate carry and the loser
   doesn't, said in plain words. No nameable bridge, no citation. */
const BRIDGE_TAGS = {
  history:"the past brought back to life", historical:"the past brought back to life",
  nonfiction:"true stories told like novels", science:"how-things-work curiosity",
  literary:"sentence-first writing", adventure:"the expedition", psychology:"the inner workings of people",
  biography:"a life examined", memoir:"a life told first-hand", war:"the front lines",
  thriller:"the tightening grip", mystery:"a puzzle worth solving", fantasy:"a world built from scratch",
  "sci-fi":"ideas pushed past the horizon", horror:"the long shiver", romance:"the heart of it",
  classic:"books that outlast their critics", funny:"wit doing the heavy lifting",
  "big-ideas":"big ideas made usable", economics:"how the world actually runs",
  nature:"the wild up close", survival:"people at the edge of what they can bear",
  epic:"the long haul", "family-saga":"family across generations",
  heartwarming:"warmth without the sugar", philosophical:"questions that don't let go",
  dystopia:"the warning dressed as a story", "true-crime":"the dark corners of real life",
  quiet:"the quiet book that stays", contemporary:"the here and now, written sharply",
};
const BRIDGE_AXES = [
  ["the lighter touch","the book that leaves a mark"],
  ["the grounded telling","the stranger road"],
  ["the ride over the prose","the writing over the ride"],
  ["the quick hit","the slow burn"],
];
function duelBridge(W, L, C){
  if(kindOf(W) !== kindOf(C)) return null;
  const ct = new Set(C.tags || []);
  let tag = null, tw = 0;
  for(const t of W.tags || []){
    if(!ct.has(t) || !BRIDGE_TAGS[t] || (S.tagW[t] || 0) < 1) continue;
    if((L.tags || []).includes(t)) continue;   // the loser has it too: no contrast, no story
    if((S.tagW[t] || 0) > tw){ tw = S.tagW[t]; tag = t; }
  }
  if(tag) return BRIDGE_TAGS[tag];
  const wa = W.axes || [], la = L.axes || [], ca = C.axes || [];
  let best = null, gap = 0.25;
  for(let i = 0; i < 4; i++){
    const d = (wa[i] ?? .5) - (la[i] ?? .5);
    if(Math.abs(d) <= gap) continue;
    const mid = ((wa[i] ?? .5) + (la[i] ?? .5)) / 2;
    if(((ca[i] ?? .5) - mid) * d <= 0.05) continue;   // the candidate must clearly sit on the winner's side
    gap = Math.abs(d); best = BRIDGE_AXES[i][d > 0 ? 1 : 0];
  }
  return best;
}
/* The loved books that let a card name its author. Who wrote it is never the whole case: the
   card must also say something about the book, and an author who has since let this reader
   down isn't quoted as a reason. */
function authorKin(b){
  const k = leanKey(b);
  if(!k || !(hasCopy(b) || b.hook || (b.tags || []).length) || isMuted(b) || !(AUTHOR.lean.get(k)?.w > 0)) return [];
  return S.tiers.loved.map(id => BY[id]).filter(x => x && x.id !== b.id && leanKey(x) === k);
}
/* "A different key" is for a different book, not for the next one in the same series. */
function ownRoad(b, x){
  const [, name, n] = String(b.series || "").match(/^(.+?),? #([\d.]+)/) || [];
  return !name || +n <= 1 && !String(x.series || "").startsWith(name);
}
/* Shelved books on the same hard history: the only thing a grave book may be set beside. */
const graveKin = b => [...rankAll(), ...S.saved.slice(0, 3)].map(id => BY[id]).filter(x => x && x.id !== b.id && graveOf(x) === graveOf(b) && graveOf(b) !== "other" && kindOf(x) === kindOf(b));
/* Name the subject two books share before the tone they share. */
const leadTag = on => on.find(t => !TONE_TAGS.has(t)) || on[0];
/* umbrella tags say nothing in a tie line — a bridge must name a specific thread.
   "Same memoir vein as X" sells nothing and is wrong often enough to cost trust
   (shelf-derived tags call a commencement speech a memoir); the broad genre
   umbrellas joined the list when the second shelf made that failure common. */
const GENERIC_TAGS = new Set(["nonfiction", "fiction", "classic", "classics", "contemporary", "memoir", "biography"]);
const specific = tags => (tags || []).filter(t => !GENERIC_TAGS.has(t));
/* weight the reader's SHELF puts on a tag: a life answer leans the ranking but is not a
   book they own, so it never backs a "your shelf" sentence */
const shelfW = t => (S.tagW[t] || 0) - (S.lifeW?.[t] || 0);
/* Whether a thread is really theirs. A book they loved is a fact about them: passing on ten
   mountaineering books today says "not now", and doesn't unsay Into Thin Air. Only books they
   read and didn't like can, by outnumbering the ones they did. */
const THREADS = new Map();
function ownThread(t){
  let v = THREADS.get(t);
  if(v === undefined){
    const n = ids => ids.filter(id => (BY[id]?.tags || []).includes(t)).length;
    const bad = n(S.tiers.nope) + n(S.dnf || []), liked = n(S.tiers.loved);
    THREADS.set(t, v = { loved: liked > bad || shelfW(t) > .5, any: liked + n(S.saved) + n(Object.keys(S.reading)) > bad || shelfW(t) >= .2 });
  }
  return v;
}
/* Everything true this app could say on the front of a card, each with the books it
   cites. `w` orders them (lower speaks first); `strong` marks a line specific enough to
   carry a card on its own. Choosing between them is the dealer's job. */
/* "Nowhere near your usual section" is a claim about distance, so it is measured: there has
   to be a shelf, and nothing the book is about may be something that shelf leans on. */
function farFrom(b){
  if(rankAll().length + S.saved.length < 3) return false;
  return !(b.tags || []).some(t => !["nonfiction","contemporary","fiction"].includes(t) && shelfW(t) > .3);
}
/* What a shared thread comes to in the reading, when both books sit at the same end of a scale. */
const FEEL = [["light touch", "darker side"], ["feet on the ground", "strange streak"], ["forward pull", "care with a sentence"], ["quick pace", "slow burn"]];
function feelOf(a, b){
  const x = a.axes || [], y = b.axes || [];
  let best = "", how = .14;
  for(let i = 0; i < 4; i++){
    const u = (x[i] ?? .5) - .5, v = (y[i] ?? .5) - .5;
    if(u * v > 0 && Math.min(Math.abs(u), Math.abs(v)) > how){ how = Math.min(Math.abs(u), Math.abs(v)); best = FEEL[i][u > 0 ? 1 : 0]; }
  }
  return best;
}
const ORD = ["", "", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
/* "Your third Bryson." One given name and one surname is safe to shorten; any other name is
   said whole, because we'd get some of them wrong. */
const calledBy = a => { const w = String(a || "").trim().split(/\s+/); return w.length === 2 && !/^(?:jr|sr|i+v?)\.?$/i.test(w[1]) ? w[1] : w.join(" "); };
function nthBy(b){
  const k = leanKey(b), n = k ? rankAll().filter(id => id !== b.id && BY[id] && leanKey(BY[id]) === k).length : 0;
  return ORD[n + 1] || "";
}
/* The reader's books that b keeps real company with, closest first: loved ones, then the one
   they have open, then saved ones. on: the threads they share. rank: who speaks first. */
function kinOf(b){
  const mine = specific(b.tags), shared = mine.filter(t => ownThread(t).loved), wanted = mine.filter(t => ownThread(t).any);
  if(!wanted.length) return [];
  const of = (ids, from, ts) => ids.map((id, i) => { const x = BY[id];
    if(!x || x.id === b.id || isGrave(x)) return null;
    // what the two have in common has to be near the heart of both: a vampire romance with a
    // little sci-fi in it isn't "the same sci-fi" as a book that is mostly that
    const xs = specific(x.tags), at = t => mine.indexOf(t) + xs.indexOf(t);
    const on = ts.filter(t => xs.includes(t)).sort((a, z) => at(a) - at(z));
    if(!on.some(t => !TONE_TAGS.has(t) && mine.indexOf(t) < 2 && xs.indexOf(t) < 2)) return null;
    return { x, from, i, on, near: kinship(b, x) };
  }).filter(k => k && k.near > 0 && (from !== "saved" || k.on.length > 1 || k.i < 3));   // one shared word with a book they haven't read is thin, unless it's at the top of the pile
  const SAID = { loved: 0, open: 1, saved: 1 };
  return [...of(S.tiers.loved, "loved", shared), ...of(Object.keys(S.reading), "open", wanted), ...of(S.saved, "saved", wanted)]
    .sort((a, z) => (z.on.length - SAID[z.from]) - (a.on.length - SAID[a.from]) || SAID[a.from] - SAID[z.from] || z.near - a.near || a.i - z.i);   // of two alike, the one they've read speaks
}
/* Every reason this reader has for this book, each with the books it cites. w orders them
   (lower speaks first); say is how it leads, also how it backs another up, short how it reads
   on a pile. */
function whysFor(b, quote = true){
  const out = [], A = esc(b.author);
  if(isGrave(b)){
    graveKin(b).slice(0, 4).forEach((x, i) => { const n = `<b>${lineT(x.title)}</b>`; out.push({ kind:"grave", cites:[x.id], strong:true, w:1 + i * .12, say: ["grave", [
      `Some of the same history as ${n}, on your shelf.`,
      `Another account to set beside ${n}.`,
      `${n} is on your shelf. This covers some of the same history.`,
      `It belongs beside ${n}, which you already have.`]] }); });
    return out;
  }
  if(quote && noteQuoteCard() === b.id){
    const nq = noteQuoteFor(b);
    if(nq) out.push({ kind:"note", cites:nq.cites, strong:true, w:0, say: ["note", [nq.tease]] });
  }
  // an author you loved is the most specific tie there is
  const nth = nthBy(b), by = authorKin(b).slice(0, 3);
  by.forEach((x, i) => {
    const n = `<b>${lineT(x.title)}</b>`, N = esc(calledBy(b.author));
    out.push({ kind:"author", cites:[x.id], strong:true, w:.5 + i * .1, say: ["author", [
      ...(nth ? [`Your ${nth} ${N}. You loved ${n}.`, `You loved ${n}. This would be your ${nth} ${N}.`] : []),
      ...(nth && nth !== "second" ? [`Time for your ${nth} ${N}. You loved ${n}.`, `Your ${nth} ${N}, because ${n} made your Loved shelf.`]
      : [`More ${A}. You loved ${n}.`, `You loved ${n}. Here's more from the same hand.`, `From the hand that wrote ${n}, which you loved.`, `${A} again, because ${n} made your Loved shelf.`,
      ...(ownRoad(b, x) ? [`You loved ${n}. Same hands, new ${has(b, "nonfiction") ? "subject" : "story"}.`, `You loved ${n}. This is ${A} again, in a different key.`] : [])])]],
      also: [nth ? `It would also be your ${nth} ${N}, and you loved ${n}.` : `It's also by the author of ${n}, which you loved.`],
      short: `By the author of ${esc(fullT(x.title))}, which you loved.` });
  });
  const kin = kinOf(b);
  kin.slice(0, 8).forEach((k, i) => {
    const t = `<b>${esc(tagName(leadTag(k.on)))}</b>`, n = `<b>${lineT(k.x.title)}</b>`, f = feelOf(b, k.x);
    const tail = f ? `, and the same ${f}` : "", its = f ? ` and its ${f}` : "", two = leadTag(k.on);
    const at = k.from === "loved" ? overallRank(k.x.id) : 0, top = at > 0 && at <= 3 && rankAll().length >= 5 && !S.seeded[k.x.id];
    out.push({ kind:"neighbor", cites:[k.x.id], strong:true, w:1 + i * .12 + (k.from === "loved" ? 0 : .6), tag: two, from: k.from, say: k.from === "open" ? ["open", [
      `You have ${n} open now. This has the same ${t} thread${tail}.`,
      `You're in the middle of ${n}. Here's the same ${t} thread${tail}.`,
      `One for after ${n}: the same ${t} thread${tail}.`,
      `If ${n} is treating you well, this has its ${t} side${its}.`]]
    : k.from === "saved" ? ["queue", [
      `You saved ${n}. This has the same ${t} thread${tail}.`,
      `${n} is on your saved list. This shares its ${t} side${its}.`,
      `It would sit well beside ${n}, which you saved: the same ${t} thread${tail}.`,
      `If ${n} caught your eye, this has its ${t} side${its}.`]]
    : !i ? ["nearest", [
      `Closest to what you loved in ${n}: the same ${t} thread${tail}.`,
      `Of everything you've loved, this sits nearest ${n}. The same ${t} thread${tail}.`,
      `We went looking for more of what you loved in ${n}. This has its ${t} side${its}.`,
      `For the part of you that loved ${n}: the same ${t} thread${tail}.`,
      ...(top ? [`${n} is number ${NUM[at]} on your shelf. This is where we'd go from there: the same ${t} thread${tail}.`] : [])]]
    : ["neighbor", [
      `You loved ${n}. This has the same ${t} thread${tail}.`,
      `You loved ${n}. This picks up its ${t} side${its}.`,
      `${n} is on your Loved shelf. This keeps its ${t} thread going${tail}.`,
      `Cut from the same ${t} cloth as ${n}, which you loved.`]],
      also: k.from === "loved" ? [`It sits close to ${n} on your Loved shelf, too, on the ${t} side.`, `${n}, which you loved, has the same ${t} side.`, `You loved ${n} as well, and this shares its ${t} thread.`]
        : k.from === "open" ? [`And it has the ${t} side of ${n}, which you have open now.`]
        : [`It has the ${t} side of ${n}, which is on your saved list.`, `You saved ${n}, and this shares its ${t} side.`],
      short: `You loved ${esc(fullT(k.x.title))}. This has the same ${esc(tagName(two))} streak.` });
  });
  // a duel, when we can say what tipped it and this book is that
  const won = new Set(S.tiers.loved);
  let duels = 0;
  for(const [w, l] of S.compLog.slice(-10).reverse()){
    const W = BY[w], L = BY[l];
    if(duels === 2 || !W || !L || w === b.id || l === b.id || !won.has(w)) continue;
    const bridge = duelBridge(W, L, b);
    if(!bridge || !kinship(W, b)) continue;   // a duel we can't explain, or won by a book this one is nothing like, isn't cited
    const duel = `<b>${lineT(W.title)}</b> above <b>${lineT(L.title)}</b>`, br = `<b>${esc(bridge)}</b>`;
    out.push({ kind:"rank", duel: w + "|" + l, cites:[w, l], strong:true, w: 1.25 + .2 * duels++, say: ["rank", [
      `You put ${duel}. We took that as a vote for ${br}, and so is this.`,
      `Given the choice, you put ${duel}. This leans the same way: ${br}.`,
      `You told us something when you put ${duel}. Call it ${br}. This has it too.`,
      `You put ${duel}. By our reading that was ${br}, which is what this does.`]],
      also: [`You also put ${duel}, a vote for ${br}.`] });
  }
  // something they told us about their week. It asks for a book with words of its own to carry it
  const ans = lifeAnsFor(b), said = ans ? null : lifeNoteFor(b), q = said && lifeQuote(said);
  if(ans || q){
    const line = ans ? `<b>${esc(ans.line)}</b>` : `\u201C${esc(q)}\u201D`;
    const o = { kind:"life", cites:[], w:4, say: ["life", ans ? [
      `Fits that ${line}.`, `We remembered that ${line}.`,
      `Picked with this in mind: ${line}.`, `Here because ${line}.`] : [
      `You told us: ${line} This is about that.`, `You left us a note: ${line} This answers it.`,
      `It's here because of your note: ${line}`, `From the counter's notes on you: ${line} This is about that.`]],
      also: [ans ? `It also suits something you told us: ${line}.` : `It squares with your note, too: ${line}`] };
    if(showsTie(b, o)) out.push(o);
  }
  return out;
}
const hasWhy = b => whysFor(b, false).length > 0;   // whether there's a case at all never hangs on who holds the deal's one quote
const isWhy = ev => !!ev && WHY_KINDS.has(ev.kind);
const WHY_KINDS = new Set(["note", "author", "neighbor", "rank", "grave", "life"]);
/* A true word about the reader that names nothing of theirs: it can back a reason up, and it
   can say a little on the browsing shelves. It never stands as the reason itself. */
function leanOptions(b){
  const out = [];
  if(isGrave(b)) return out;
  // only when the reader has a real lean (polarized axis) and the book sits on the same end
  const ax = b.axes || [.5, .5, .5, .5], leans = [];
  const WORDS = [["lighter", "darker"], ["grounded", "stranger"], ["plot-driven", "prose-forward"], ["quick", "slow-burning"]];
  for(let i = 0; i < 4; i++){
    if(S.ax[i] <= .35 && ax[i] <= .4) leans.push(WORDS[i][0]);
    else if(S.ax[i] >= .65 && ax[i] >= .6) leans.push(WORDS[i][1]);
  }
  if(leans.length >= 2){
    const [l, m] = leans;
    out.push({ kind:"axes", cites:[], w:2.2, say: ["axes", [
      `On the <b>${l}, ${m}</b> end of your shelf, right where you keep landing.`,
      `Sits in your <b>${l}, ${m}</b> corner of the shelves.`,
      `Your lean is <b>${l}</b> and <b>${m}</b>; so is this one's.`,
      `You tend toward <b>${l}</b> and <b>${m}</b>. This does too.`]] });
  }
  const shared = specific(b.tags).filter(t => shelfW(t) > .5);
  // second-shelf cards have no pitch of ours to lean on: there the vein line is filler
  if(b.sell && shared.length){
    const v = `<b>${esc(shared.slice(0, 2).map(tagName).join(" and "))}</b>`;
    out.push({ kind:"vein", cites:[], w:3, say: ["vein", [
      `Runs in the ${v} vein your shelf leans into.`, `Your shelf leans ${v}. So does this.`,
      `More of the ${v} you keep making room for.`, `There's ${v} all along your shelf. This adds to it.`]] });
  }
  return out;
}
/* What a card can lead with in the mode it's dealt in. For you deals reasons and nothing else.
   A surprise, a hunch and "more like this" say what they are. The browsing shelves lead with a
   reason where there is one, then with where we found the book. */
function evidenceOptions(b, { hunch = S.hunches.includes(b.id) } = {}){
  if(S.mode === "foryou") return whysFor(b);
  if(hunch) return [{ kind:"hunch", cites:[], w:0, say: !farFrom(b) ? ["hunchnear", [
    `<b>A hunch from the counter.</b>`,
    `<b>Call it a hunch</b>: we think you two would get along.`,
    `<b>A hunch</b>, and we'll own it.`]] : ["hunch", [
    `<b>A sideways bet</b>, on purpose.`,
    `<b>A sideways bet</b>: your shelf didn't ask for this. We did.`,
    `<b>Off your usual path</b>, and we'd still press it on you.`,
    `<b>Call it a hunch</b>: a step to the side of what you normally pick.`]] }];
  if(S.mode === "surprise") return [{ kind:"surprise", cites:[], w:0, say: !rankAll().length && !S.saved.length ? ["surprisecold", [
    `<b>A wild card.</b> We don't know your shelf yet.`,
    `<b>A wild card</b>, until you tell us what you've loved.`,
    `<b>Picked blind.</b> Name a book you loved and we'll aim.`]] : !farFrom(b) ? ["surprisenear", [
    `<b>A wild card</b>, picked on instinct.`,
    `<b>You asked to be surprised.</b> Here's one.`,
    `<b>You said surprise me.</b> We'd put this in your hands.`]] : ["surprise", [
    `<b>A wild card</b>, far from your usual shelf.`,
    `<b>From the far shelves.</b> You asked to be surprised.`,
    `<b>A wild card</b>, from where you don't usually browse.`,
    `<b>You said surprise me.</b> This is nowhere near your usual section.`]] }];
  if(S.mode === "like" && BY[S.likeId] && S.likeId !== b.id){
    const seed = BY[S.likeId], st = new Set(seed.tags || []), n = `<b>${lineT(seed.title)}</b>`;
    const t = !isGrave(b) && kinship(b, seed) ? leadTag(specific(b.tags).filter(x => st.has(x))) : null, tg = `<b>${esc(tagName(t))}</b>`;
    return [t ? { kind:"like", cites:[], strong:true, w:0, say: ["like", [
      `Shares the ${tg} thread with ${n}.`, `${tg} is what it has in common with ${n}.`,
      `There's some of the ${tg} side of ${n} in this one.`, `You wanted more like ${n}. This keeps its ${tg} side.`]] }
    : { kind:"near", cites:[], w:0, say: ["near", [
      `A close neighbor of ${n} on our shelves.`, `We'd shelve it a few spines from ${n}.`,
      `Similar in feel to ${n}, by our reckoning.`, `Not far from ${n}, as our shelves run.`]] }];
  }
  // a live book says where we found it: true, and more to go on than silence
  const found = { apple: [`On <b>Apple Books\u2019 charts</b> this week${b.apRank ? `, at #${b.apRank}` : ""}.`,
      `Selling fast right now: <b>${b.apRank ? `#${b.apRank} ` : ""}on Apple Books</b>.`],
    "ol-trend": [`<b>Trending on Open Library</b> right now.`, `Readers on <b>Open Library</b> keep opening this one.`],
    "gb-new": [`<b>Newly published</b>.`, `Just out: <b>a new release</b>.`] }[b.src];
  return [...whysFor(b), editorialTie(b), found && !isGrave(b) && { kind:"source", cites:[], w:2.6, say: ["source", found] }, ...leanOptions(b)].filter(Boolean);
}
const leadOptions = b => evidenceOptions(b);
/* Up to two more reasons behind the one a card leads with, in different words and about
   different books. ban: who the cards around it have already named. */
function backing(b, lead, ban = new Set(), life = false, duels = new Set()){
  if(!isWhy(lead)) return [];
  const used = new Set([...ban, ...lead.cites]), out = [];
  for(const o of [...whysFor(b).sort((a, z) => a.w - z.w), editorialTie(b), ...leanOptions(b)]){
    if(out.length === 2) break;
    if(!o || o.cites.some(id => used.has(id)) || o.kind === "note" || o.duel && duels.has(o.duel)) continue;
    if(o.kind === "life" && (life || lead.kind === "life") || o.kind === "author" && lead.kind === "author") continue;
    if(out.some(x => x.kind === o.kind) || o.kind === "vein" && (lead.kind === "neighbor" || out.some(x => x.kind === "neighbor"))) continue;   // the thread has been named already
    o.cites.forEach(id => used.add(id));
    out.push({ kind: o.kind, cites: o.cites, line: oneStop(o.also ? pickT(o.also, b.id, o.kind + "-also") : pickT(o.say[1], b.id, o.kind + "-also")) });
  }
  return out;
}
/* The whole case for one book: the line it leads with and what backs it up, or null when this
   reader has given us no reason. A card in the deck keeps the lines it was dealt with. */
function whyCase(b){
  const P = ensurePlan(), planned = P.ev.get(b.id);
  if(isWhy(planned)) return { lead: planned, more: P.more.get(b.id) || [] };
  const { ev } = chooseEvidence(b, whysFor(b), []);
  return ev && { lead: phrase(b, ev), more: backing(b, ev) };
}
const caseHtml = c => `<p class="whylead">${c.lead.line}</p>${c.more.map(o => `<p class="whymore">${o.line}</p>`).join("")}`;
/* The back of a card. A reason where there is one; otherwise the card says how it came to be
   here, and says nothing when there's nothing to say. {html, mine}: mine when it's about them. */
function whyBack(b, { hunch = false, surprise = false } = {}){
  rebuildProfile();
  if(readSet().has(b.id)) return { html: "", mine: false };
  const enc = (S.encore || []).includes(b.id) ? `<b>Back on the counter.</b> It kept fitting you. ` : "";
  const c = S.mode === "foryou" || !hunch && !surprise && S.mode !== "like" ? whyCase(b) : null;
  if(c) return { html: (enc ? `<p class="whymore">${enc.trim()}</p>` : "") + caseHtml(c), mine: true };
  let t = "";
  if(hunch) t = pickT(!farFrom(b) ? [
      `<b>A hunch from the counter.</b> It's near enough to your shelf to trust, and we'd still call it a bet.`,
      `<b>Call it a hunch</b>, and we'll own it. We think you two would get along.`] : [
      `<b>A sideways bet from the counter.</b> Not your usual lane, which is exactly why we're handing it to you.`,
      `<b>A sideways bet from the counter.</b> Your shelf wouldn't predict this one. We would.`,
      `<b>A hunch</b>, and we'll own it: this sits off to the side of what you usually take home.`,
      `<b>We're going off your map here</b>, on purpose, and only now and then.`], b.id, "hunch-back");
  else if(surprise) t = !rankAll().length && !S.saved.length ? `<b>A wild card.</b> We don't know your shelf yet. Tell us a book you loved and the picks start to mean something.`
    : pickT(!farFrom(b) ? [
      `<b>A wild card.</b> You asked to be surprised, and we went by instinct.`,
      `<b>You asked to be surprised.</b> This one is ours to vouch for.`] : [
      `<b>A wild card, far from your usual shelf.</b> That's the point of it.`,
      `<b>You asked to be surprised.</b> We walked past your usual section and kept going.`,
      `<b>A wild card</b>, picked for how far it sits from your habits.`,
      `<b>You said surprise me</b>, and we took that seriously.`], b.id, "surprise-back");
  else if(S.mode === "like" && BY[S.likeId] && S.likeId !== b.id){
    const seed = BY[S.likeId], st = new Set(seed.tags || []);
    const t0 = !isGrave(b) && kinship(b, seed) && leadTag(specific(b.tags).filter(x => st.has(x))), tg = t0 && tagName(t0);
    t = `<b>You wanted more like ${esc(fullT(seed.title))}</b>: ${tg ? pickT([`the same <b>${esc(tg)}</b> thread runs through this one`,
      `this one shares its <b>${esc(tg)}</b> side`, `<b>${esc(tg)}</b> is what they have in common`, `we followed the <b>${esc(tg)}</b> thread from there to here`], b.id, "like-back")
      : pickT([`this is one of its closest neighbors on our shelves`, `this sits close by on our shelves`,
        `we'd shelve this a few spines along`, `this has a similar feel, by our reckoning`], b.id, "near-back")}.`;
  }
  return { html: enc + t, mine: false };
}
/* The sheet's box: the reader's own reasons or no box at all. */
function whyHtml(b){
  rebuildProfile();
  if(readSet().has(b.id) || (S.dnf || []).includes(b.id)) return "";   // they've made the call on this one
  const c = whyCase(b);
  return c ? caseHtml(c) : "";
}
/* Where an editor's pick came from, as a sentence whichever way the label is worded. */
function editorialTie(b){
  if(b.src !== "editorial" || !b.ed || !b.ed.label) return null;
  const L = String(b.ed.label), low = L.charAt(0).toLowerCase() + L.slice(1), on = /^on\b/i.test(L), one = /^one of\b/i.test(L);
  const bare = esc(L.replace(/^on\s+/i, ""));
  return { kind:"editorial", cites:[], w:1.9, say: ["editorial", on ? [
    `It's on <b>${bare}</b>.`, `We spotted it on <b>${bare}</b>.`, `It came to us from <b>${bare}</b>.`]
    : one ? [`It's <b>${esc(low)}</b>.`, `It came to us as <b>${esc(low)}</b>.`]
    : [`Why it's here: <b>${esc(low)}</b>.`]] };
}
/* A title that ends a sentence may have stopped it already: "The Girl…", "Electric Sheep?". */
const oneStop = s => s.replace(/([…?!])((?:<\/(?:[bi]|span)>)*)\.(?!\.)/g, "$1$2");
/* One evidence, several honest phrasings: this reader's pick for this book, stepping
   past any the last few cards already used. */
function phrase(b, ev, used = []){
  const [kind, list] = ev.say;
  let i = pickI(list.length, b.id, kind);
  for(let n = 1; n < list.length && used.includes(kind + i); n++) i = (i + 1) % list.length;
  return { ...ev, line: oneStop(list[i]), tpl: kind + i };
}
/* The line a card leads with: the dealer's plan for a card in the deck, the plain best
   for any other book. */
function evidenceFor(b, { hunch = false } = {}){
  const P = ensurePlan();
  if(P.ev.has(b.id) && hunch === S.hunches.includes(b.id)) return P.ev.get(b.id);
  const { ev } = chooseEvidence(b, evidenceOptions(b, { hunch }), []);
  return ev && phrase(b, ev);
}
function frontTeaser(b, opts){
  const ev = evidenceFor(b, opts);
  return showsTie(b, ev) ? ev.line : "";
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
    title: undash(doc.title), author: (doc.author_name || ["Unknown"])[0],
    year: doc.first_publish_year || "", cover_i: doc.cover_i || null, isbn13,
    rating: doc.ratings_average ? Math.round(doc.ratings_average * 100) / 100 : null,
    ratings_count: doc.ratings_count || 0, tags, axes, ol: true,
  };
}
/* Books made out of other people's books. Open Library files them right under the real one.
   A house that prints nothing else is out of the results altogether. A title that only looks
   like one ("Summary of …", "Conversations on … by …") goes to the bottom, and only when it
   wraps a book by somebody else: a writer's own workbook stays where it is. */
const MILL_RE = /^(?:the )?(?:book ?buddy|daily ?books?|book ?rags|spark ?notes?|cliffs? ?notes|summary station|insta ?reads?|blinkist|super ?summary|shmoop|lit ?charts|grade ?saver|quick ?reads? summar\w*|read ?trepreneur|book ?habits|get ?abstract|bright ?summaries|worth books|swift reads|irb media|milkyway media|book ?caps|quicklet)(?: (?:editors?|team|staff|publishing|press|summaries|com|inc|llc))*$/;
const MILL_TITLE_RE = /^(?:bookrags|spark ?notes|cliffs ?notes)\b/i;
const WRAP_RE = /^(?:(?:an? |the )?(?:(?:\d+[- ]minute|quick|chapter by chapter|complete|detailed|extended|executive|unofficial) )*(?:summary(?:,? (?:and|&) (?:analysis|review|discussion))?|analysis|study guide|workbook|companion workbook|reading guide|discussion guide|trivia|key takeaways|takeaways|lessons|sidekick|conversation starters|quicklet))\b(?: (?:of|for|on|to|from|about|and analysis of))*[:,]?\s+(.+)$|^conversations? (?:on|about)\s+(.+)$/i;
const WRAP_END_RE = /^(.+?)\s*[:(,\u2013-]\s*(?:an? |the )?(?:(?:\d+[- ]minute|unofficial|complete) )*(?:summary|study guide|workbook|reading guide|discussion guide|sidekick|key takeaways|conversation starters|trivia)\b.*$/i;
const byNames = x => (x.author_name || [x.author]).map(n => plain(n)).filter(Boolean);
function knockoff(x, others){
  const mine = byNames(x), title = String(x.title || "").trim();
  if(MILL_RE.test(mine[0] || "") || MILL_TITLE_RE.test(title)) return 2;
  const inner = (m => m && (m[1] || m[2]))(WRAP_RE.exec(title)) || WRAP_END_RE.exec(title)?.[1];
  if(!inner) return 0;
  const last = n => n.split(" ").pop(), own = n => mine.some(m => last(m) === last(plain(n)));
  // it names the writer it's about: "… by Graeme Simsion", "Graeme Simsion's …"
  const by = /\bby ((?:[A-Z][\w.'\u2019-]*\s?){2,4})/u.exec(inner)?.[1] || /^((?:[A-Z][\w.-]*\s){1,3}[A-Z][\w-]*)['\u2019]s\s/u.exec(inner)?.[1];
  if(by) return own(by.trim()) ? 0 : 1;
  // or it carries the whole title of a book we can see, by someone else
  const core = plain(inner.split(/[:(]/)[0]);
  return !/^lessons\b/i.test(title) && core.length >= 4 && others.some(o => o !== x && plain(String(o.title).split(":")[0]) === core && !byNames(o).some(n => own(n))) ? 1 : 0;
}
/* The same list without the worst of them, and the doubtful ones last. */
function realFirst(list, more = []){
  const all = [...list, ...more], at = list.map(x => [x, knockoff(x, all)]).filter(([, k]) => k < 2);
  return [...at.filter(([, k]) => !k), ...at.filter(([, k]) => k)].map(([x]) => x);
}
/* The most likely edition first: strong title match, then sheer popularity. */
function rankResults(books, q){
  const ql = q.toLowerCase().trim();
  const sc = b => {
    const t = (b.title || "").toLowerCase();
    const m = t === ql ? 4 : t.startsWith(ql) ? 3 : t.includes(ql) ? 1.5 : t.length > 5 && ql.startsWith(t + " ") ? 2.5 : 0;   // the last: a title with its author typed after
    return m + Math.log10((b.ratings_count || 0) + 1) * 0.8;
  };
  return books.map(b => [sc(b) - (b.knock ? 100 : 0), b]).sort((a, z) => z[0] - a[0]).slice(0, 8).map(([, b]) => { const { knock, ...x } = b; return x; });
}
/* The shelf we already hold answers first — instantly, offline included; Open Library
   then appends the editions we don't carry. */
function localSearch(q){
  const ql = normT(q);
  if(!ql) return [];
  if(ql.length < 3) return CATALOG.filter(b => normT(b.title) === ql).slice(0, 6);   // "It" and "We" are whole titles; two letters of anything else are not
  const hits = [];
  for(const b of CATALOG){
    const t = normT(b.title);
    const m = t === ql ? 5 : t.startsWith(ql) ? 4 : t.includes(ql) ? 2
            : normT(b.author).includes(ql) ? 1.2 : 0;
    if(m) hits.push([m + Math.log10((b.ratings_count || 0) + 1) * 0.25, b]);
  }
  return realFirst(hits.sort((a, z) => z[0] - a[0]).slice(0, 12).map(x => x[1])).slice(0, 6);
}
/* ---------- jacket copy (Open Library) ----------
   The 233 premium books carry a written hand-sell; the second shelf doesn't, so a
   book's detail sheet lazily asks Open Library for its real description — the
   jacket's own words, trimmed to a taste, cached in localStorage, silently absent
   when the shelves don't have it. */
const DESC_KEY = "old-desc-v4", DESC_CAP = 150;   // v4: copy is kept to the end of a sentence; v3 stopped wherever 300 characters fell
/* The snapshot's ISBNs are noisy: about a quarter point at some other book on Open
   Library. Copy is only believed when the record's own title is this book's title. */
const plain = s => normT(String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, " and "));
function sameTitle(b, t){
  const a = plain(String(b.title).split(":")[0].replace(/\s*\([^)]*\)\s*$/, "")), c = plain(t);
  return !!a && !!c && (` ${a} `.includes(` ${c} `) || ` ${c} `.includes(` ${a} `));
}
/* Copy can live with a loose match; a buy link can't ("Dune" is inside "Dune Messiah").
   Same title once series note and leading article are off; when both sides carry a
   subtitle those must agree too ("Star Wars: This" is not "Star Wars: That"). */
function exactTitle(b, t, sub){
  const cut = s => {
    const [head, ...rest] = String(s ?? "").replace(/\s*\([^)]*\)\s*$/, "").split(":");
    return [plain(head).replace(/^(?:the|an?) /, ""), plain(rest.join(" "))];
  };
  const [h1, s1] = cut(b.title), [h2, s2] = cut(sub ? `${t}: ${sub}` : t);
  return !!h1 && h1 === h2 && (!s1 || !s2 || s1.includes(s2) || s2.includes(s1));
}
/* 404 is an answer ("we don't have it"); anything else that isn't ok is a miss worth retrying. */
async function olJson(url){
  const r = await fetch(url);
  if(r.status === 404) return {};
  if(!r.ok) throw new Error("ol " + r.status);
  return (await r.json()) || {};
}
async function findWork(b){
  const last = plain(b.author).split(" ").pop() || "";
  const j = await olJson(`https://openlibrary.org/search.json?title=${encodeURIComponent(plain(String(b.title).split(":")[0].replace(/\s*\([^)]*\)\s*$/, "")))}&author=${encodeURIComponent(last)}&fields=key,title,author_name,cover_i,first_publish_year,ratings_average,ratings_count&limit=5`);
  const own = (j.docs || []).filter(d => sameTitle(b, d.title) && (d.author_name || []).some(n => ` ${plain(n)} `.includes(` ${last} `)));
  const hit = own.find(d => exactTitle(b, d.title)) || own[0];
  if(!hit) return null;
  // the new shelf arrives thin: fill what its feed left out, never overwrite what it said
  if((b.live || b.fresh) && exactTitle(b, hit.title)){
    if(!b.year && hit.first_publish_year) b.year = hit.first_publish_year;
    if(!b.cover && !b.cover_i && hit.cover_i) b.cover_i = hit.cover_i;
    if(!b.rating && hit.ratings_average && (hit.ratings_count || 0) >= 20){
      b.rating = Math.round(hit.ratings_average * 100) / 100; b.ratings_count = hit.ratings_count; b.rating_src = "ol";
    }
    saveFresh();
  }
  return hit.key;
}

function descOf(j){ const d = j && j.description; return d ? (typeof d === "string" ? d : d.value) : null; }
/* Where a book's copy is filed: by its number, its Open Library work, or its name. */
const descKey = b => b.isbn13 ? "i" + b.isbn13 : b.olid ? "w" + b.olid : "t" + fpOf(b);
const COPY_MAX = 900;
function trimCopy(txt){
  if(!txt) return null;
  txt = String(txt).split(/\n----|\n\n[A-Z ]+:|(?:^|\n)Source:/)[0]           // OL footers and source notes
    .replace(/<[^>]+>/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\(?\[(?:source|\d+)\]\)?/gi, "")  // markdown links, footnote refs
    .replace(/https?:\/\/\S+/g, "").replace(/[*_]{1,2}([^*_]*)[*_]{1,2}/g, "$1")
    .replace(/\s+/g, " ").trim();
  if((txt.match(/\s--\s|;/g) || []).length >= 6) return null;   // a contents list, not a description
  if(txt.length > COPY_MAX){   // whole sentences up to the limit; how many a card shows is the card's business
    let keep = "";
    for(const x of sentences(txt)){ if((keep + " " + x).length > COPY_MAX) break; keep = (keep + " " + x).trim(); }
    txt = keep;
  }
  return txt.length < 40 || !jacketSents(txt).length ? null : txt;   // a stub ("1st ed.") isn't jacket copy
}
/* copy fetched on an earlier visit is knowledge we already have: put it on the books */
function warmDescs(){
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(DESC_KEY)) || {}; } catch(e){}
  for(const k in cache){
    const b = k[0] === "i" ? CAT_ISBN.get(k.slice(1)) : k[0] === "t" ? CAT_FP.get(k.slice(1)) : null;
    if(b && b.desc === undefined) b.desc = cache[k];
  }
  FRESH.forEach(b => { if(b.desc === undefined && descKey(b) in cache) b.desc = cache[descKey(b)]; });
}
const descP = new Map();   // lookups in flight, so a card and its sheet share one
function jacketLine(b){
  if(b.desc !== undefined) return Promise.resolve(b.desc);
  const key = descKey(b);
  if(!descP.has(key)) descP.set(key, fetchJacket(b, key).finally(() => descP.delete(key)));
  return descP.get(key).then(d => { if(b.desc === undefined && !NOCOPY.has(b.id)) b.desc = d; return d; });
}
async function fetchJacket(b, key){
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(DESC_KEY)) || {}; } catch(e){}
  if(key in cache) return (b.desc = cache[key]);
  let txt = null;
  try {
    let work = b.olid ? "/works/" + b.olid : null;
    if(!work && b.isbn13){
      const ed = await olJson(`https://openlibrary.org/isbn/${b.isbn13}.json`);
      if(ed.title && exactTitle(b, ed.title, ed.subtitle)) vouchIsbn(b.isbn13);
      if(ed.title ? !sameTitle(b, ed.title) : !ed.works?.length) work = await findWork(b);   // someone else's number, or nobody's: look the book up by name
      else {
        txt = descOf(ed);
        work = ed.works && ed.works[0] && ed.works[0].key;
      }
    }
    else if(!work) work = await findWork(b);   // no number at all: title and author are enough
    if(!txt && work) txt = descOf(await olJson(`https://openlibrary.org${work}.json`));
  } catch(e){   // offline or OL down: don't cache the miss, try another time
    NOCOPY.set(b.id, { t: Date.now(), n: (NOCOPY.get(b.id)?.n || 0) + 1 });
    return null;
  }
  NOCOPY.delete(b.id);
  b.desc = trimCopy(txt);
  if(!b.desc && (b.live || b.fresh)) return null;   // a new book's page may still be filled in: ask again next visit
  const keys = Object.keys(cache);
  if(keys.length >= DESC_CAP) keys.slice(0, keys.length - DESC_CAP + 1).forEach(k => delete cache[k]);
  cache[key] = b.desc;
  try { localStorage.setItem(DESC_KEY, JSON.stringify(cache)); } catch(e){}
  return b.desc;
}
/* One request that always ends: an answer, a failure, or ms gone by. The clock is raced as well
   as the fetch aborted, because a phone's fetch has been known to ignore the abort. */
async function olAsk(url, ms, signal){
  const c = new AbortController(); let t, off;
  const ends = new Promise((_, no) => {
    t = setTimeout(() => { no(new Error("no answer in time")); c.abort(); }, ms);
    off = () => { no(new DOMException("stopped", "AbortError")); c.abort(); };
    if(signal?.aborted) off(); else signal?.addEventListener("abort", off);
  });
  const go = async () => { const r = await fetch(url, { signal: c.signal }); if(!r.ok) throw new Error("search " + r.status); return r.json(); };
  try { return await Promise.race([go(), ends]); }
  finally { clearTimeout(t); signal?.removeEventListener("abort", off); }
}
/* A batch of questions for Open Library: a few at a time, the pressing ones first, and the same
   question asked once. get() gives the answer or throws; stop() ends whatever is still out.
   When nothing has answered for a while the rest fail at once, so nobody waits on a dead line. */
const OL_LANES = 4, OL_WAIT = 6000, OL_DRY = 8;
function olRun(){
  const seen = new Map(), line = [], ctl = new AbortController(), n = { asked: 0, ok: 0, dead: 0 };
  let out = 0, dry = 0, armed = false;
  const pump = () => {
    while(out < OL_LANES && line.length){
      const job = line.splice(line.reduce((b, j, i) => j.rank < line[b].rank ? i : b, 0), 1)[0];
      if(ctl.signal.aborted || dry >= OL_DRY || navigator.onLine === false){ n.dead++; job.no(new Error("not asked")); continue; }
      out++; n.asked++;
      olAsk(job.url, OL_WAIT, ctl.signal).then(j => { dry = 0; n.ok++; job.ok(j); }, e => {
        dry++;
        if(!job.again && dry < OL_DRY / 2 && !ctl.signal.aborted){ job.again = true; job.rank += 3; line.push(job); }   // once more, after the others
        else { n.dead++; job.no(e); }
      }).finally(() => { out--; pump(); });
    }
  };
  return {
    n, signal: ctl.signal,
    get(url, rank = 0){
      const old = seen.get(url);
      if(old){ old.job.rank = Math.min(old.job.rank, rank); return old.p; }
      const job = { url, rank }, p = new Promise((ok, no) => Object.assign(job, { ok, no }));
      seen.set(url, { job, p });
      p.catch(() => { if(!armed) seen.delete(url); });   // missed while the photo was still being read: worth asking again
      line.push(job); pump();
      return p;
    },
    arm(){ armed = true; dry = 0; },
    stop(){ ctl.abort(); pump(); },
  };
}
let searchCtl = null;
/* run: part of a batch, which has its own limits; otherwise a new search replaces the last one. */
async function olSearch(q, {limit = 20, rank = true, run = null} = {}){
  const u = `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&fields=${OL_FIELDS}&limit=${limit}`;
  if(!run){ if(searchCtl) searchCtl.abort(); searchCtl = new AbortController(); }
  const j = await (run ? run.get(u) : olAsk(u, 15000, searchCtl.signal));
  const docs = (j.docs || []).filter(d => d.title && d.author_name), shelf = localSearch(q);
  const books = realFirst(docs, shelf).map(d => { const b = olToBook(d); if(rank && knockoff(d, [...docs, ...shelf])) b.knock = true; return b; });
  return rank ? rankResults(books, q) : books;
}
function adopt(b){
  // prefer our catalog copy when it's the same book (richer data) — editions differ in
  // ISBN and carry subtitles, so match on fingerprint, then on stripped-title prefix
  const fp = fpOf(b), st = stripTitle(b.title), sn = normT(b.author).split(" ").pop() || "";
  // an isbn join must also look like the same book: isbn columns in the wild are noisy
  // enough to hand one work another's number (seen in the snapshot data itself)
  const iHit = b.isbn13 && CAT_ISBN.get(b.isbn13);
  const iOk = iHit && (fpOf(iHit) === fp ||
    (stripTitle(iHit.title).startsWith(st) || st.startsWith(stripTitle(iHit.title))) && st.length >= 4);
  const hitC = (iOk ? iHit : null) || CAT_FP.get(fp) || CATALOG.find(c => {
    if(!sn || (c._sn ?? (c._sn = normT(c.author).split(" ").pop() || "")) !== sn) return false;
    const cs = stripTitle(c.title);
    return cs.length >= 4 && st.length >= 4 && (cs.startsWith(st) || st.startsWith(cs));
  });
  if(hitC) return hitC.id;
  if(!BY[b.id]){ S.extra[b.id] = b; BY[b.id] = b; }
  return b.id;
}
/* Fingerprints of everything the reader has already told us about, whatever id it
   lives under — the deck must never deal a twin of a book they've read or saved. */
function knownFps(){
  const s = new Set();
  [...rankAll(), ...S.saved, ...S.passes, ...Object.keys(S.reading)].forEach(id => { const b = BY[id]; if(b) s.add(fpOf(b)); });
  return s;
}
/* One-time repair at boot: an imported copy (gr…/ol…) that fingerprints to a catalog
   book gets remapped onto the catalog id everywhere, and the duplicate is dropped. */
/* Nothing the app does on its own may cost the reader their shelf. Any automatic clean-up runs
   inside this: if it would take more than a fifth of the ranked books, it's undone and logged. */
function shelfSafe(what, go){
  const held = () => new Set(rankAll().map(id => BY[id] ? fpOf(BY[id]) : id)), before = held();
  const keep = JSON.stringify(packState()), extra = { ...S.extra };
  go();
  const after = held(), lost = [...before].filter(x => !after.has(x)).length;
  if(lost <= before.size * .2) return true;
  COPY_TRIPPED = true;
  console.warn(`[handed] refused: ${what} would have taken ${lost} of ${before.size} ranked books off the shelf`);
  Object.assign(S, JSON.parse(keep));
  Object.values(extra).forEach(b => { if(b && b.id) BY[b.id] = S.extra[b.id] = b; });
  return false;
}
const migrateDupes = () => shelfSafe("joining double entries", joinDupes);
function joinDupes(){
  const catByFp = {};
  CATALOG.forEach(c => { const f = fpOf(c); if(!(f in catByFp)) catByFp[f] = c.id; });
  const remap = {};
  for(const b of Object.values(S.extra || {})){
    if(!b || !b.id) continue;
    const cid = catByFp[fpOf(b)];
    if(cid && cid !== b.id) remap[b.id] = cid;
  }
  if(!Object.keys(remap).length) return;
  const seen = new Set();
  const mapU = arr => arr.map(id => remap[id] || id).filter(id => !seen.has(id) && (seen.add(id), true));
  for(const t of ["loved","fine","nope"]) S.tiers[t] = mapU(S.tiers[t]);
  S.saved = mapU(S.saved);
  S.passes = mapU(S.passes);
  const map1 = arr => [...new Set((arr || []).map(id => remap[id] || id))];
  S.faves = map1(S.faves); S.dnf = map1(S.dnf);
  S.compLog = S.compLog.map(([w, l]) => [remap[w] || w, remap[l] || l]).filter(([w, l]) => w !== l);
  for(const [from, to] of Object.entries(remap)){
    for(const k of ["pileOf", "pins", "up", "reading"]) if(from in S[k]){ S[k][to] ??= S[k][from]; delete S[k][from]; }
    if(S.seeded[from]){ S.seeded[to] = S.seeded[from]; delete S.seeded[from]; }
    if(from in S.lib.of){ S.lib.of[to] ??= S.lib.of[from]; delete S.lib.of[from]; }
    if(S.savedMeta[from]){ S.savedMeta[to] ??= S.savedMeta[from]; delete S.savedMeta[from]; }
    for(const k of ["notes", "noteAsked", "shelvedAt", "owned"]) if(S[k]?.[from]){ S[k][to] ??= S[k][from]; delete S[k][from]; }
    if(S.wordUse.notes[from]){ S.wordUse.notes[to] ??= S.wordUse.notes[from]; delete S.wordUse.notes[from]; }
    if(S.noteCtx?.id === from) S.noteCtx.id = to;
    delete S.extra[from]; delete BY[from];
  }
  S.placeQueue = (S.placeQueue || []).map(e => ({ ...e, id: remap[e.id] || e.id }));
  const qseen = new Set();
  S.placeQueue = S.placeQueue.filter(e => !qseen.has(e.id) && (qseen.add(e.id), true));
  S.deck = (S.deck || []).map(id => remap[id] || id)
    .filter(id => String(id).startsWith("ask:") || !known(id));
  S.hunches = (S.hunches || []).map(id => remap[id] || id);
  if(S.pending && remap[S.pending.id]) S.pending = null;
  if(Object.keys(remap).length) delete S.pending?.was;   // its undo names books by their old ids
  persist();
}

/* ---------- the fresh pool: what's new, from live sources ----------
   Open Library trending + Google Books new releases + Apple Books top charts, with
   reader pastes their own free API key. Fetched client-side, merged, deduped
   against the catalog, cached 12h. One source down never empties the shelf. */
const FRESH_TTL = 12 * 3600 * 1000;
const FRESH_KEY = "fresh-v2";   // v2: v1 holds catalog twins with their old, wrong numbers
let FRESH = [], freshAt = 0, freshP = null;
function normKey(t, a){
  const n = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return n(t) + "|" + (n(a).split(" ").pop() || "");
}
/* New & notable is NEW: a rolling 12-month publication window, enforced per source.
   A date we cannot parse keeps a book out — honestly — rather than letting a
   perpetual seller pose as news. Year-only dates count as July 1 of that year. */
const FRESH_WINDOW = 365 * 864e5;
function pubTime(b){
  if(b && b.pubDate){ const t = Date.parse(b.pubDate); if(!isNaN(t)) return t; }
  if(b && +b.year) return Date.UTC(+b.year, 6, 1);
  return NaN;
}
function inFreshWindow(b){ const t = pubTime(b); return !isNaN(t) && Date.now() - t < FRESH_WINDOW; }
async function fetchOLTrending(){
  const r = await fetch("https://openlibrary.org/trending/daily.json?limit=40");
  if(!r.ok) throw new Error("ol " + r.status);
  const j = await r.json();
  const out = (j.works || []).map(w => ({
    title: w.title, author: (w.author_name || [])[0] || "",
    year: w.first_publish_year || "", cover_i: w.cover_i || null,
    isbn13: null, tags: [], src: "ol-trend", _key: w.key || null,
    ...(/^\/works\/OL\w+$/.test(w.key || "") ? { olid: w.key.slice(7), live_ratings: true } : {}),
  })).filter(b => b.title && b.author && inFreshWindow(b));
  // enrich the top of the list with the work's subjects, so trending books carry
  // tags and can be scored (and injected into For-you) instead of sitting tagless
  await Promise.all(out.slice(0, 10).map(async b => {
    if(!b._key) return;
    try {
      const r2 = await fetch(`https://openlibrary.org${b._key}.json`);
      if(!r2.ok) return;
      const w2 = await r2.json();
      const d = trimCopy(descOf(w2)); if(d) b.desc = d;
      const subs = (w2.subjects || []).slice(0, 40).map(s => String(s).toLowerCase());
      b.tags = [...new Set(SUBJ2TAG.filter(([k]) => subs.some(s => s.includes(k))).map(x => x[1]))].slice(0, 5);
    } catch(e){}
  }));
  out.forEach(b => delete b._key);
  return out;
}
const GB2TAG = [["science fiction","sci-fi"],["fantasy","fantasy"],["mystery","mystery"],["detective","mystery"],
  ["thriller","thriller"],["suspense","thriller"],["romance","romance"],["historical","historical"],
  ["biography","biography"],["autobiography","memoir"],["history","history"],["horror","horror"],
  ["humor","funny"],["business","economics"],["economics","economics"],["self-help","big-ideas"],
  ["psychology","psychology"],["science","science"],["nature","nature"],["travel","adventure"],
  ["poetry","literary"],["literary","literary"],["philosophy","philosophical"],["fiction","contemporary"]];
function gbToBook(v){
  const vi = v.volumeInfo || {};
  const cats = (vi.categories || []).join(" / ").toLowerCase();
  if(/juvenile|comics|study aids/.test(cats)) return null;
  const tags = [...new Set(GB2TAG.filter(([k]) => cats.includes(k)).map(x => x[1]))].slice(0, 4);
  const isbn13 = (vi.industryIdentifiers || []).find(x => x.type === "ISBN_13")?.identifier || null;
  let img = vi.imageLinks?.thumbnail || vi.imageLinks?.smallThumbnail || null;
  if(img) img = img.replace(/^http:/, "https:").replace(/&edge=curl/, "");
  if(!isbn13 && !img) return null;   // too thin to shelve
  const desc = trimCopy(vi.description);
  return { title: vi.title, author: (vi.authors || [])[0] || "", ...(desc ? { desc } : {}),
    year: +String(vi.publishedDate || "").slice(0, 4) || "", pubDate: vi.publishedDate || "", isbn13, cover: img, tags,
    rating: vi.averageRating || null, ratings_count: vi.ratingsCount || 0, src: "gb-new" };
}
/* What's new in the genres this reader's shelf leans to: two or three genre words and nothing else.
   They come from the books alone. What someone told the counter about their life never goes out.
   Settings > Your data says all this (WHERE_LINE): change one, change both. */
const TAG2GB = { "sci-fi":'subject:"science fiction"', fantasy:"subject:fantasy", mystery:"subject:mystery", thriller:"subject:thrillers", romance:"subject:romance",
  historical:'subject:"historical fiction"', history:"subject:history", memoir:'subject:"biography & autobiography"', biography:'subject:"biography & autobiography"', horror:"subject:horror",
  science:"subject:science", psychology:"subject:psychology", economics:"subject:business", "big-ideas":"subject:self-help", literary:'subject:"literary fiction"', adventure:"subject:adventure", nonfiction:"subject:nonfiction" };
function genreAsks(){
  const top = Object.keys(TAG2GB).filter(t => shelfW(t) > 0).sort((a, z) => shelfW(z) - shelfW(a)).map(t => TAG2GB[t]), asks = [...new Set(top)].slice(0, 3);
  return asks.length > 1 ? asks : [...new Set([...asks, "subject:fiction", 'subject:"literary fiction"'])];   // hardly a shelf yet: plain fiction
}
async function fetchGoogleNew(){
  const out = [];
  for(const q of genreAsks()){
    try {
      const r = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&orderBy=newest&printType=books&langRestrict=en&maxResults=20`);
      if(!r.ok) continue;
      const j = await r.json();
      (j.items || []).forEach(v => { const b = gbToBook(v); if(b && b.title && b.author && inFreshWindow(b)) out.push(b); });
    } catch(e){}
  }
  return out;
}
/* Apple Books top charts: free, keyless JSON feeds with real release dates.
   (The NYT Books API closed to the public in Dec 2026; its keys die Jan 2027.) */
const APPLE2TAG = { "Fiction & Literature":"contemporary", "Literary Fiction":"literary",
  "Mysteries & Thrillers":"thriller", "Mystery":"mystery", "Sci-Fi & Fantasy":"fantasy",
  "Science Fiction":"sci-fi", "Romance":"romance", "Biographies & Memoirs":"memoir",
  "History":"history", "Nonfiction":"nonfiction", "Self-Development":"self-help",
  "Business & Personal Finance":"business", "Health, Mind & Body":"self-help",
  "Science & Nature":"science", "Historical Fiction":"historical", "Horror":"horror",
  "Politics & Current Events":"politics", "True Crime":"true-crime" };
async function fetchAppleCharts(){
  const r = await fetch("https://rss.applemarketingtools.com/api/v2/us/books/top-paid/50/books.json");
  if(!r.ok) throw new Error("apple " + r.status);
  const j = await r.json();
  const out = [];
  for(const e of (j.feed?.results || [])){
    if(!e || e.kind !== "books" || !e.name || !e.artistName) continue;
    const d = Date.parse(e.releaseDate || "");
    if(!d || Date.now() - d > 366 * 864e5) continue;   // the 12-month rule, on real dates
    const tags = [...new Set((e.genres || []).map(g => APPLE2TAG[g.name]).filter(Boolean))];
    out.push({ title: e.name, author: e.artistName,
      year: new Date(d).getFullYear(), isbn13: null,
      cover: e.artworkUrl100 ? e.artworkUrl100.replace(/100x100bb\.(jpg|png)$/, "600x0w.$1") : null,
      tags: tags.length ? tags : ["contemporary"],
      apRank: out.length + 1, src: "apple" });
    if(out.length >= 30) break;
  }
  return out;
}
function mergeFresh(lists){
  /* A live or editorial book that matches a catalog book keeps the catalog copy
     (richer data, stable id) instead of being dropped — dropping them is what
     used to empty this shelf, since the catalog carries recent bestsellers too. */
  const seen = new Set(), out = [], cat = new Map();
  CATALOG.forEach(c => { cat.set(normKey(c.title, c.author), c); cat.set(fpOf(c), c); if(c.isbn13) cat.set(c.isbn13, c); });
  for(const b of lists.flat()){
    if(!b || !b.title || !b.author) continue;
    b.title = undash(b.title);
    const k = normKey(b.title, b.author), f = fpOf(b);
    if(seen.has(k) || seen.has(f) || (b.isbn13 && seen.has(b.isbn13))) continue;
    seen.add(k); seen.add(f); if(b.isbn13) seen.add(b.isbn13);
    const twin = cat.get(k) || cat.get(f) || (b.isbn13 && cat.get(b.isbn13)) || null;
    if(twin){
      if((b.src === "editorial" || inFreshWindow(twin)) && !out.some(x => x.id === twin.id))
        out.push({ ...twin, fresh: true, src: b.src, apRank: b.apRank, ed: b.ed });
      continue;
    }
    const axes = [0.5, 0.5, 0.5, 0.5];
    (b.tags || []).forEach(t => { const m = TAG2AX[t]; if(m) axes[m[0]] = Math.min(1, Math.max(0, axes[m[0]] + m[1])); });
    out.push({ ...b, id: "lv" + hash32(b.src !== "editorial" && b.isbn13 || k),   // an editor's pick keeps its id when we learn its number
      live: true, fresh: true, axes });
    if(out.length >= 72) break;
  }
  return out;
}
/* editorial.json: real, attributed year-end and editor lists, shipped with the
   app and refreshed at deploy time. An editor's pick of an older book is honest
   novelty — the source line carries the weight — so it skips the 12-month rule. */
let EDITORIAL = [], edTried = false;
async function loadEditorial(){
  if(edTried) return EDITORIAL;
  edTried = true;
  try {
    const r = await fetch("editorial.json");
    if(r.ok){
      const j = await r.json();
      if(Array.isArray(j)) EDITORIAL = j.filter(e => e && e.title && e.author && e.ed)
        .map(e => ({ ...e, src: "editorial", tags: e.tags || [] }));
    }
  } catch(e){}
  return EDITORIAL;
}
function loadFreshCache(){
  try {
    const c = JSON.parse(localStorage.getItem(FRESH_KEY) || "null");
    if(c && Array.isArray(c.books)){
      FRESH = c.books.map(soundBook).filter(Boolean);
      freshAt = c.t || 0;
      FRESH.forEach(b => { if(!BY[b.id]) BY[b.id] = b; });
    }
  } catch(e){}
}
function saveFresh(){
  if(!FRESH.length) return;
  // a "no copy" answer isn't kept: a new book's page may be filled in by the next visit
  try { localStorage.setItem(FRESH_KEY, JSON.stringify({ t: freshAt, books: FRESH.map(b => b.desc === null ? { ...b, desc: undefined } : b) })); } catch(e){}
}
function ensureFresh(){
  if(FRESH.length && Date.now() - freshAt < FRESH_TTL) return Promise.resolve(FRESH);
  return freshP ??= (async () => {
    const settle = p => p.then(v => v).catch(() => []);
    const [ed, ap, gb, ol] = await Promise.all([settle(loadEditorial()), settle(fetchAppleCharts()), settle(fetchGoogleNew()), settle(fetchOLTrending())]);
    const merged = mergeFresh([ed, ap, gb, ol]);
    if(merged.length){
      FRESH = merged; freshAt = Date.now();
      FRESH.forEach(b => { BY[b.id] = b; });
      saveFresh();
    }
    freshP = null;
    return FRESH;
  })();
}
function dropFreshCache(){
  FRESH = []; freshAt = 0; freshP = null;
  try { localStorage.removeItem(FRESH_KEY); } catch(e){}
}
/* A live book someone acts on has to survive reloads: copy it into S.extra. */
function keepLive(id){
  const b = BY[id];
  if(b && b.live && !S.extra[id]) S.extra[id] = b;
}
function srcNote(b){
  if(!b || !(b.live || b.fresh || b.src)) return "";
  if(b.src === "editorial") return !b.ed || !b.ed.label ? "" : /^(?:on|one of)\b/i.test(b.ed.label) ? `It's ${b.ed.label.charAt(0).toLowerCase() + b.ed.label.slice(1)}.` : `${b.ed.label}.`;
  if(b.src === "apple") return `On Apple Books\u2019 top charts this week${b.apRank ? `, at #${b.apRank}` : ""}.`;
  if(b.src === "ol-trend") return "Trending on Open Library today.";
  if(b.src === "gb-new") return b.year && b.year >= new Date().getFullYear() - 1
    ? "Newly published." : "From the new-releases shelf.";
  return "";
}

/* ---------- Goodreads CSV import ---------- */
function parseCSV(text){
  text = String(text || "").replace(/^\uFEFF/, "");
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
/* Reads the export into rows for the sorting sheet; nothing is shelved yet. Throws when
   nothing in the file reads like a Goodreads row, so no one is told "0 shelved" was a success. */
const NOT_CSV = "That file didn't parse. Is it the Goodreads export CSV?";
function readGoodreads(text){
  const recs = parseCSV(text).filter(r => r["Title"] && r["Author"]);
  if(!recs.length) throw new Error("no Goodreads rows");
  const groups = { read:[], "currently-reading":[], "to-read":[] }, shelved = readSet(), at = new Map();
  recs.forEach(r => {
    const title = r["Title"], author = r["Author"];
    const my = parseInt(r["My Rating"]) || 0;
    const avg = parseFloat(r["Average Rating"]) || null;
    const isbn13 = (r["ISBN13"] || "").replace(/[="]/g, "") || null;
    const shelf = (r["Exclusive Shelf"] || "read").trim();
    if(!groups[shelf]) return;
    const { id, fresh } = adoptNew({ id: "gr" + (r["Book Id"] || hash32(title+author)), title: title.replace(/\s*\(.*?\)\s*$/, ""),
      author, year: r["Original Publication Year"] || r["Year Published"] || "", cover_i: null, isbn13,
      rating: avg, ratings_count: 0, tags: [], axes: [0.5,0.5,0.5,0.5], gr: true });
    if(shelved.has(id)) return;
    if(shelf === "currently-reading" ? S.reading[id] : shelf === "to-read" && known(id)) return;   // already where it's going
    const old = at.get(id);   // two editions of one book are one book, and having read either is having read it
    if(old && (old.shelf === "read" || shelf !== "read")) return;
    if(old) groups[old.shelf].splice(groups[old.shelf].indexOf(old), 1);
    const it = { id, fresh: fresh || !!old?.fresh, shelf, my, avg: avg || 0, dest: shelf === "read" ? "read" : "want",
      note: my ? `You gave it ${my} star${my > 1 ? "s" : ""}` : "" };
    at.set(id, it); groups[shelf].push(it);
  });
  // halfway through is not a verdict: those go to Reading now
  return [...groups.read, ...groups["currently-reading"], ...groups["to-read"]];
}
/* The stars set the first order, so these skip the duel queue: a whole library would bury it. */
function shelveByStars(items){
  const tierOf = my => my >= 4 ? "loved" : my === 3 || my === 0 ? "fine" : "nope";
  [...items].sort((a, z) => z.my - a.my || z.avg - a.avg).forEach(({ id, my }) => {
    leaveLists(id); dropFromDeck(id);
    S.tiers[tierOf(my)].push(id); S.seeded[id] = true; S.shelvedAt[id] = S.shelvedAt[id] || Date.now();
  });
}

/* ---------- drop any list (.txt / .csv) ---------- */
/* Only what is clearly a bullet comes off: "1. ", "2) ", "- ", "• ". A title may start with a
   number (1984, 11/22/63, 84, Charing Cross Road) and keeps it. */
const BULLET_RE = /^(?:[-*\u2013\u2014]\s+|[•·▪◦]\s*|\d{1,3}[.)]\s+)/;
/* A header row is nothing but column names. "Book Lovers" is not a header. */
const HEADER_RE = /^(?:(?:book |my )?(?:titles?|authors?|books?|names?|ratings?|isbn(?:13)?|years?|date read|reading list)(?: name)?\s*(?:[,;|\t\/&]\s*|$))+$/i;
let AUTHOR_N = 0, AUTHOR_SET = new Set();
function isAuthor(name){
  if(AUTHOR_N !== CATALOG.length){ AUTHOR_N = CATALOG.length; AUTHOR_SET = new Set(CATALOG.map(authorKey)); }
  return AUTHOR_SET.has(normT(name));
}
/* "Dune by Frank Herbert" has an author in it; "Stand by Me" doesn't. The right side has to
   look like a name: up to four capitalized words, and a single word only if it's an author we know. */
function nameIn(right, line){
  const r = right.replace(/\s*[(\[].*$/, "").split(/\s*(?:,|;|&|\band\b|\bwith\b)\s*/i)[0].trim(), words = r.split(/\s+/);
  if(!r || words.length > 4 || /\d/.test(r) || /^(?:the|an?|my|your|his|her|our|their|its|me|any|some|no|one|this|that)\b/i.test(r)) return null;
  if(words.length === 1) return isAuthor(r) ? r : null;
  const lower = line === line.toLowerCase();
  return words.every(w => lower || /^\p{Lu}/u.test(w) || /^(?:de|del|della|der|den|di|du|da|la|le|van|von|ten|ter|al|el|bin|ibn|y)$/.test(w)) ? r : null;
}
const LIST_MAX = 400;
function parseTitleLines(text, max = LIST_MAX){
  return text.split(/\r?\n/).map(l => l.trim())
    .filter(l => l.length > 2 && !HEADER_RE.test(l))
    .slice(0, max)
    .map(l => {
      const line = l.replace(BULLET_RE, "").trim();
      const m = localMatch(line) ? null : line.match(/^(.*\S)\s+by\s+(\S.*)$/i);   // the last "by" is the author's
      const author = m && nameIn(m[2], line);
      return author ? { title: m[1], author } : { title: line, author: "" };
    })
    .filter(x => x.title);
}
/* A listed title we already hold, by its name alone or with its author's. */
function localMatch(title, author){
  const bare = t => normT(t).replace(/^(?:the|an?) /, ""), q = bare(title), an = normT(author).split(" ").pop();
  if(!q) return null;
  let best = null, top = -1;
  for(const b of CATALOG){
    if(an && !` ${normT(b.author)} `.includes(` ${an} `)) continue;
    const full = bare(b.title), short = bare(String(b.title).split(":")[0].replace(/\s*\([^)]*\)\s*$/, ""));
    if(q !== full && q !== short) continue;
    const s = (q === full ? 2 : 0) + (isCompilation(b) || isCompanion(b) ? -3 : 0) + Math.log10((b.ratings_count || 0) + 1) / 10;
    if(s > top || !best){ top = s; best = b; }
  }
  return best;
}
function editDist(a, b){
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for(let i = 1; i <= a.length; i++){
    const next = [i];
    for(let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
/* Is this search result the book that was on the list? The title has to agree, give or take a
   slip of the thumb, and so does the author when the list names one. */
function isAsked(b, title, author){
  const bare = t => plain(t).replace(/^(?:the|an?) /, ""), q = bare(title), qs = bare(String(title).split(":")[0]);
  const full = bare(b.title), short = bare(String(b.title).split(":")[0].replace(/\s*\([^)]*\)\s*$/, ""));
  if(!q || !short) return false;
  const last = plain(b.author).split(" ").pop() || "", by = plain(author);
  if(by && last && !by.split(" ").some(w => w.length > 1 && (w === last || w.length > 4 && editDist(w, last) <= 1))) return false;
  const near = (x, y) => x === y || Math.min(x.length, y.length) >= 6 && editDist(x, y) <= Math.max(1, Math.floor(x.length * .12));
  return near(q, full) || near(q, short) || near(qs, short)
    || q.split(" ").length >= 3 && full.startsWith(q + " ")
    || !by && last.length > 2 && short.length > 2 && q.startsWith(short + " ") && ` ${q} `.includes(` ${last} `);   // "Whale Fall Elizabeth O'Connor"
}
async function dropListFlow(file, afterApply){
  if(file.type.startsWith("image/")) return photoFlow(file, afterApply);
  const text = await file.text();
  if(/Exclusive Shelf|My Rating/i.test(text)){
    try { goodreadsFlow(text, afterApply); } catch(e){ toast(NOT_CSV); }
    return;
  }
  const lines = parseTitleLines(text);
  if(!lines.length){ toast("Couldn't find any titles in that file."); return; }
  confirmList(lines, afterApply);
}

/* ---------- the sorting sheet: read it, want it, own it ----------
   Every bulk import ends here. A shelf is mostly books someone means to read and a list could
   be either, so nothing is shelved as read until the reader (or their Goodreads) says so. */
/* adopt(), and whether the book was new to the app: a row that's skipped leaves nothing behind. */
function adoptNew(b){
  const before = !!BY[b.id], id = adopt(b);
  return { id, fresh: !before && id === b.id };
}
const HOME_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Z"/></svg>`;
const OPEN_SVG = `<svg class="openbook" viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M12 7.200C10 5.700 7 5.200 3.500 5.500v12.500c3.500-.3 6.500.2 8.500 1.700 2-1.500 5-2 8.500-1.700V5.500C17 5.200 14 5.700 12 7.200Zm0 0v12.300"/></svg>`;
const DEST = [["read", "Read it"], ["now", "Reading"], ["want", "Save it"], ["skip", "Skip"]];
/* opts: kicker, title, from (what the saved list remembers), own (photos: these are books on a
   real shelf), stars (Goodreads: order by rating), after({read, want}). */
function triageSheet(opts){
  document.querySelectorAll(".sheet,.sheetveil").forEach(x => x.remove());
  const veil = document.createElement("div"); veil.className = "sheetveil";   // inert: a stray tap shouldn't lose the sorting
  const d = document.createElement("div"); d.className = "sheet triage"; d.style.top = "7%";
  d.innerHTML = `<div class="grab"></div><button class="sheetx" aria-label="Close">×</button>
    <div class="inner"><span class="kicker">${esc(opts.kicker)}</span>
      <h2 class="h-display">${esc(opts.title)}</h2>
      <div class="ocrbar lookbar" aria-hidden="true" hidden><i></i></div>
      <p class="muted" id="seenline" role="status"></p>
      <p class="muted triagesay" hidden>What is each one to you? Skip any we got wrong.</p>
      <div class="markall" hidden><span>Mark all</span>
        <button class="chip" id="readall" aria-pressed="false">Read it</button><button class="chip" id="wantall" aria-pressed="false">Save it</button></div>
      <div class="rows" id="found"></div>
      <p class="muted" id="missline"></p>
      <div id="morephoto"></div>
      <p class="muted ranline" id="ranline"></p>
    </div>
    <div class="sheetfoot" hidden><p class="muted" id="applyhint"></p><button class="btn" id="applyb"></button></div>`;
  const items = [], $ = q => d.querySelector(q), found = $("#found");
  let looking = false, added = 0;   // more may still come in; books already added from this sheet
  const settled = it => it.already;   // read already: only the ownership is still a question
  const drop = its => its.forEach(it => { if(it.fresh && !known(it.id) && !S.owned[it.id]){ delete S.extra[it.id]; delete BY[it.id]; } });
  const shut = () => { veil.remove(); d.remove(); };
  const left = () => items.filter(it => !it.done);
  /* Closing is never a question, but it always says what came of it. */
  $(".sheetx").onclick = () => {
    const n = open().filter(it => it.dest !== "skip").length, said = added ? n && `Only the first ${added === 1 ? "one was" : added + " were"} added.` : (items.length || looking) && "Nothing added.";
    shut(); drop(left());
    if(said) toast(said);
  };
  app.append(veil, d);
  const open = () => left().filter(it => !settled(it));
  const changes = it => settled(it) ? it.own !== !!S.owned[it.id] : it.dest !== "skip";
  const sync = () => {
    for(const it of left()){
      it.row.classList.toggle("off", !settled(it) && it.dest === "skip");
      it.row.querySelectorAll("[data-d]").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.d === it.dest)));
      it.row.querySelector(".owntog").setAttribute("aria-pressed", String(it.own));
    }
    const live = open().filter(it => it.dest !== "skip"), n = live.length, rest = live.filter(it => it.dest !== "now");
    for(const [k, q] of [["read", "#readall"], ["want", "#wantall"]]) $(q).setAttribute("aria-pressed", String(rest.length > 0 && rest.every(it => it.dest === k)));
    $("#applyb").textContent = n ? `Add ${n} ${added ? "more" : n > 1 ? "books" : "book"}` : "Done";
    $("#applyhint").textContent = looking || added && n ? [added && n ? `${n} more found.` : "", looking ? "Still looking\u2026" : ""].filter(Boolean).join(" ") : !live.some(it => it.dest === "read") ? "" : opts.stars ? "Your stars set the first order." : "Read books join as Fine. Duels sort them after.";
  };
  // a row someone skipped was skipped for a reason, and a book that's open is neither read nor wanted: "all" leaves both alone
  const foot = () => { $(".sheetfoot").hidden = !added && !left().some(changes) && !open().length; };
  const sorting = () => { if(open().length){ $(".triagesay").hidden = false; $(".markall").hidden = open().length < 2; } else if(added) $(".triagesay").hidden = $(".markall").hidden = true; };
  const markAll = k => { open().forEach(it => { if(it.dest !== "skip" && it.dest !== "now") it.dest = k; }); sync(); };
  $("#readall").onclick = () => markAll("read");
  $("#wantall").onclick = () => markAll("want");
  $("#applyb").onclick = () => {
    const live = open().filter(it => !readSet().has(it.id)), read = live.filter(it => it.dest === "read"), later = live.filter(it => it.dest === "want"), now = live.filter(it => it.dest === "now");
    const sn = snapshotShelf(), coming = read.length + later.length + now.length;
    if(coming && !added) keepCopy("before", savedText(), { why: opts.from });   // the saved text, read before the first book goes in
    if(opts.stars) shelveByStars(read);
    else read.forEach(it => seedToTier(it.id, "fine"));
    now.forEach(({ id, shelf }) => { if(!S.reading[id]) startReading(id, shelf === "currently-reading" ? 0 : Date.now()); });   // their export doesn't say since when
    later.forEach(({ id }) => {
      keepLive(id); dropFromDeck(id);
      if(S.saved.includes(id)) return;
      leaveLists(id); S.saved.push(id); S.savedMeta[id] = { d: Date.now(), m: opts.from };
    });
    const stay = looking && live.some(it => it.dest !== "skip");   // more on the way: these go in now, and the list stays up for the rest
    left().forEach(it => {
      if(!settled(it) && it.dest === "skip") return;
      setOwned(it.id, it.own);
      if(stay && !settled(it)){
        it.done = true; it.row.classList.add("done");
        it.row.querySelector(".seg").outerHTML = `<div class="sub offnote">${{ read: "On your shelf", now: "In Reading", want: "Saved" }[it.dest]} \u2713</div>`;
        it.row.querySelector(".owntog").remove();
      }
    });
    const before = added; added += read.length + later.length + now.length;
    if(!stay) drop(left());
    if(opts.stars) S.grImported = true;
    rebuildProfile(); refreshTasteTitle(); persist(); if(stay){ sorting(); sync(); } else shut();
    if(coming) copyToday();
    const said = [read.length && `${read.length} on your shelf`, later.length && `${later.length} saved`, now.length && `${now.length} in Reading`].filter(Boolean).join(", ");
    opts.after?.({ read: read.length, want: later.length, now: now.length });
    if(said) toastUndo(said + ".", () => { restoreShelf(sn); copyToday({ trust: true }); repaintHere(); opts.after?.({ read: 0, want: 0, now: 0, undone: true }); }); else if(!before) toast("Nothing added.");   // after the repaint, which clears toasts
  };
  return {
    d, get live(){ return d.isConnected; }, has: id => items.some(it => it.id === id), count: () => items.length, titles: () => items.map(it => BY[it.id].title),
    title: t => { $("h2").textContent = t; },
    miss: t => { $("#missline").textContent = t; },
    seen: t => { $("#seenline").textContent = t; },
    ran: t => { $("#ranline").textContent = t; },
    /* While books are still coming in, the button is there from the first one. */
    look(on){ looking = on; if(items.length) this.ready(); },
    bar(p){ const b = $(".lookbar"); b.hidden = p === null; b.firstElementChild.style.width = Math.round((p || 0) * 100) + "%"; },
    /* One that turned out to be another book. Once the reader has touched it, it's theirs. */
    take(id){
      const i = items.findIndex(it => it.id === id), it = items[i];
      if(!it || it.done || it.touched) return false;
      items.splice(i, 1); it.row.remove(); drop([it]); if(looking) this.ready();
      return true;
    },
    more: (got, label = "Add another photo") => { const at = $("#morephoto"); at.innerHTML = ""; if(got) photoPick(at, label, "ghost", got); },
    add(it){
      const b = BY[it.id];
      if(!b || this.has(it.id)) return;
      if(items.some(x => fpOf(BY[x.id]) === fpOf(b))){ drop([it]); return; }   // the same book under another record
      const read = readSet().has(it.id), dn = !read && (S.dnf || []).includes(it.id);
      it.already = read ? "You've read this one." : "";
      it.own = !!S.owned[it.id] || !!opts.own;
      it.dest = it.shelf === "currently-reading" || S.reading[it.id] ? "now" : it.dest || (dn ? "skip" : "want");
      const row = it.row = document.createElement("div");
      row.className = "rowb trow"; row.dataset.id = it.id;
      const note = it.already || it.note || (dn ? "You set this one down" : S.saved.includes(it.id) ? "On your saved list" : "");
      row.innerHTML = `${cover(b)}<div class="ri"><div class="t">${esc(b.title)}</div>
        <div class="sub nw">${esc(b.author)}${b.year ? " · " + yearN(b.year) : ""}</div>
        ${note ? `<div class="sub offnote">${esc(note)}</div>` : ""}
        ${it.already ? "" : `<div class="seg" role="group" aria-label="${esc(b.title)}">${DEST.map(([k, t]) => `<button data-d="${k}">${t}</button>`).join("")}</div>`}
        <button class="owntog">${HOME_SVG}<span>On your shelf at home</span></button></div>`;
      row.querySelectorAll("[data-d]").forEach(x => x.onclick = () => { it.dest = x.dataset.d; it.touched = true; sync(); });
      row.querySelector(".owntog").onclick = () => { it.own = !it.own; it.touched = true; sync(); };
      items.push(it); found.appendChild(row); if(looking) this.ready(); else sync();
    },
    ready(){
      if(!items.length){ $(".sheetfoot").hidden = $(".triagesay").hidden = $(".markall").hidden = true; return; }
      sorting(); foot(); sync();
    },
  };
}
/* The three things a book can be to someone, always in this order. On a sheet they're one slim bar
   that states where the book stands; beside a search result they fan out of Add. The middle label
   has a short form for the narrowest phones. */
const DID_SVG = { read: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="m5 12.8 4.6 4.7L19.3 7"/></svg>`,
  now: OPEN_SVG.replace(' class="openbook"', "").replace('width="17" height="17"', 'width="18" height="18"'),
  want: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 4.5h10a.8.8 0 0 1 .8.8v14.4l-5.8-4-5.8 4V5.3a.8.8 0 0 1 .8-.8Z"/></svg>` };
const addBtn = (k, label, attr, on = false, slim = "") => `<button ${attr} aria-pressed="${on}">${DID_SVG[k]}${slim ? `<span class="lg">${label}</span><span class="sm">${slim}</span>` : `<span>${label}</span>`}</button>`;
/* Add, opened: the three swing out of the button's far edge along an arc, one just behind another,
   and settle as a half moon to its left. Closing plays it backwards. */
const FAN_PITCH = 48, FAN_OUT = 300;
function openFan(row, acts, buttons, title){
  const but = acts.querySelector(".addone"), list = row.closest(".scroll");
  const f = document.createElement("div");
  f.className = "fan"; f.setAttribute("role", "group"); f.setAttribute("aria-label", title); f.innerHTML = buttons;
  const r = but.offsetWidth + 10, a = Math.asin(Math.min(.85, FAN_PITCH / r));
  f.style.setProperty("--r", r + "px"); f.style.setProperty("--a", a + "rad");
  row.classList.add("adding"); but.setAttribute("aria-expanded", "true"); acts.append(f);
  // it opens level with the button, and slides up or down when the list's edge would cut it
  const box = list.getBoundingClientRect(), half = Math.min(FAN_PITCH + 24, box.height / 2), at = but.getBoundingClientRect(), mid = at.top + at.height / 2;
  if(mid > box.bottom - 24) list.scrollTop += mid - box.bottom + 24; else if(mid < box.top + 24) list.scrollTop -= box.top + 24 - mid;
  const now = but.getBoundingClientRect(), y = now.top + now.height / 2;
  const dy = Math.round(Math.max(box.top + half, Math.min(box.bottom - half, y)) - y);
  f.style.setProperty("--dy", dy + "px");
  f.style.setProperty("--dx", -Math.round(Math.min(1, Math.abs(dy) / 8) * r * (1 - Math.cos(a))) + "px");   // no longer level with it, the outer two stand clear of the button
  f.offsetWidth;   // laid out folded, so that there's something to open from
  f.classList.add("open");
  return f;
}
function closeFan(row, acts){
  const f = acts.querySelector(".fan"); row.classList.remove("adding");
  acts.querySelector(".addone")?.setAttribute("aria-expanded", "false");
  if(!f) return;
  f.classList.remove("open"); f.inert = true;
  if(matchMedia("(prefers-reduced-motion:reduce)").matches) f.remove(); else setTimeout(() => f.remove(), FAN_OUT);
}
/* Saving from a sheet or a search result; tapped again it changes nothing. */
function saveBook(b, from){
  if(S.saved.includes(b.id)) return false;
  keepLive(b.id); leaveLists(b.id);
  if(S.deck[S.deckPos] !== b.id) dropFromDeck(b.id);   // the card they're looking at stays put
  S.saved.unshift(b.id); S.savedMeta[b.id] = { d: Date.now(), m: from };
  rebuildProfile(); refreshTasteTitle(); persist();
  return true;
}
/* ---------- books on the reader's own shelf at home ---------- */
function setOwned(id, on){ if(on) S.owned[id] = S.owned[id] || Date.now(); else delete S.owned[id]; }
const ownedUnread = id => !!S.owned[id] && !readSet().has(id) && !S.passes.includes(id) && !(S.dnf || []).includes(id) && !S.reading[id];

/* ---------- piles: the saved list, sorted the way a bookshop would ----------
   A book is kept in one pile. The reader's hand comes first: S.pileOf names the pile they put it
   in, theirs or one of ours, and nothing moves it from there. The rest, once there are enough to
   need sorting, we group by what they are (sortShelf), and what fits nowhere is odds and ends.
   Up next is not a pile then but a view: the best few from all of them, to start with. A short
   list needs none of that, and Up next simply holds whatever isn't in a pile.
   We order each by what we know of the reader; a book they drag is pinned at that place and we
   order the rest around it. */
const NEXT = "next", REST = "rest", OURS = "our:", OWN_NUDGE = .15;   // on the shelf at home: they could start it now
const SORT_AT = 8, PILE_MIN = 3, PILE_MAX = 5, UP_N = 5;
const PIN_SVG = `<svg class="pinmark" viewBox="0 0 24 24" width="15" height="15" role="img" aria-label="Your call"><path d="M8.9 3.7c2.100-.3 4.300-.3 6.300.1l-.9 5.500c1.700.8 2.900 2 3.500 3.700-3.900.5-7.800.5-11.700-.1.600-1.700 1.800-2.900 3.500-3.600Z"/><path d="M12 13.300c.1 2.500 0 5-.4 7.500"/></svg>`;
let SORT = { piles: [], of: {}, ids: {} };   // what sortShelf and orderPiles last worked out; never stored
const sorted = () => S.saved.length >= SORT_AT;
const piles = () => [{ id: NEXT, name: "Up next" }, ...S.piles, ...SORT.piles];
const homeOf = id => S.pileOf[id] || (sorted() ? SORT.of[id] || REST : NEXT);
const pileIds = p => SORT.ids[p] || [];
const shownPile = () => { const l = piles(); return l.find(p => p.id === S.pileAt) || l[0]; };
/* A book's hand-picked place in one pile, or undefined. Past the end of a short Up next it waits. */
const pinOf = (id, p) => p !== NEXT ? S.pileOf[id] === p ? S.pins[id] : undefined
  : (n => sorted() && n >= UP_N ? undefined : n)(S.pileOf[id] ? S.up[id] : S.pins[id]);
const pileScore = id => score(BY[id]) + (ownedUnread(id) ? OWN_NUDGE : 0);

/* ---------- our own sorting ----------
   Each theme says how well a book fits it, 0 to 1: how near the front of its tags the theme
   stands (tags run most-shelved first), times how much the name promises. A narrow name that
   fits beats a broad one. The names are ours, in the shop's voice; the plain ones at the end
   catch what has no better name. Every name has to be true of every book under it. */
const standing = (b, ...ts) => { const i = specific(b.tags).findIndex(t => ts.includes(t)); return i < 0 ? 0 : [1, .8, .6][i] || .4; };
const fic = b => (b.tags || []).length > 0 && kindOf(b) === "fiction", fact = b => kindOf(b) === "fact";
const aLife = b => has(b, "memoir", "biography"), axOf = (b, i) => (b.axes || [])[i] ?? .5;
const GENRED = ["fantasy", "sci-fi", "mystery", "thriller", "horror", "suspense", "espionage", "YA"];
const WORKS_RE = /\b(?:habits?|how to|success\w*|willpower|grit|productiv\w*|getting things done|influence people|rules for|(?:48|immutable) laws|four agreements|motivat\w*|start-?ups?|entrepreneur\w*|leadership|leaders eat|good to great|built to last|workweek|negotiat\w*|rich dad|millionaire|financial|money|highly effective|lean in|getting to yes|think and grow|start with why|purple cow|first things first|mindset|management|manager|investor|investing|one thing|deep work|essentialism|body language|love languages|who moved my cheese|what color is your parachute)\b/i;
const THEMES = [
  // fiction
  ["quiet", "Fiction, the quiet kind", b => fic(b) && !has(b, ...GENRED, "war", "violent", "heavy") && axOf(b, 0) < .85 && (has(b, "quiet") ? 1 : axOf(b, 3) >= .6 && axOf(b, 2) >= .7 ? standing(b, "literary") : 0)],
  ["tilted", "Fiction, slightly tilted", b => fic(b) && !isGrave(b) && !has(b, ...GENRED) && (.97 * standing(b, "surreal", "magical-realism", "strange", "experimental") || (axOf(b, 1) >= .7 ? .95 * standing(b, "literary") : 0))],
  ["literary", "Novels worth slowing for", b => fic(b) && .86 * standing(b, "literary")],
  ["times", "Other times", b => fic(b) && .92 * standing(b, "historical")],
  ["myth", "Old stories, retold", b => fic(b) && .96 * standing(b, "mythology", "fairy-tale")],
  ["worlds", "Other worlds", b => fic(b) && .9 * standing(b, "fantasy", "sci-fi")],
  ["magic", "A little magic", b => fic(b) && !has(b, "sci-fi") && .94 * standing(b, "fantasy")],
  ["tomorrow", "Tomorrow, more or less", b => fic(b) && !has(b, "fantasy") && .94 * standing(b, "sci-fi")],
  ["wrong", "Worlds gone wrong", b => fic(b) && .96 * standing(b, "dystopia", "post-apocalyptic")],
  ["who", "Someone knows something", b => fic(b) && !isGrave(b) && .95 * standing(b, "mystery", "noir")],
  ["chapter", "One more chapter", b => fic(b) && !isGrave(b) && .95 * standing(b, "thriller", "suspense", "espionage", "heist")],
  ["grip", "Hard to put down", b => fic(b) && !isGrave(b) && .9 * standing(b, "mystery", "thriller", "suspense", "espionage")],
  ["bump", "Things that go bump", b => fic(b) && !isGrave(b) && !has(b, "literary") && .96 * Math.max(standing(b, "horror"), .8 * standing(b, "ghost", "gothic"))],
  ["heart", "For the heart", b => fic(b) && !isGrave(b) && !has(b, "horror", "thriller", "dystopia", "war", "tragedy", "violent", "dark") && axOf(b, 0) < .7 && .95 * standing(b, "romance", "heartwarming", "charming")],
  ["family", "All in the family", b => fic(b) && !isGrave(b) && !has(b, "thriller", "horror") && .88 * standing(b, "family-saga", "family", "motherhood", "sisters")],
  ["growing", "Growing up", b => fic(b) && .88 * standing(b, "coming-of-age", "childhood")],
  ["young", "Young at heart", b => fic(b) && !isGrave(b) && .7 * standing(b, "YA")],
  ["far", "Far from home", b => fic(b) && !isGrave(b) && !has(b, "fantasy", "sci-fi") && .85 * standing(b, "adventure", "survival", "western")],
  ["lasted", "The ones that lasted", b => fic(b) && has(b, "classic") ? b.tags[0] === "classic" ? .9 : .6 : 0],
  ["now", "Here and now", b => fic(b) && has(b, "contemporary") && !has(b, "fantasy", "sci-fi", "historical", "classic") ? b.tags[0] === "contemporary" ? .8 : .55 : 0],
  ["laugh", "Good for a laugh", b => !isDark(b) && !["comic", "verse"].includes(kindOf(b)) && .88 * standing(b, "funny", "comedy", "satire")],
  ["pictures", "Told in pictures", b => kindOf(b) === "comic" ? .95 : 0],
  // fact
  ["lives", "Lives retold", b => fact(b) && aLife(b) ? .95 : 0],
  ["practical", "The practical shelf", b => fact(b) && !aLife(b) && !has(b, "history", "science", "true-crime") && WORKS_RE.test(b.title) ? 1 : 0],
  ["ideas", "Big ideas", b => fact(b) && !aLife(b) && !has(b, "true-crime", "faith") && .93 * standing(b, "big-ideas", "science", "philosophical", "psychology", "economics")],
  ["works", "How it all works", b => fact(b) && !aLife(b) && .94 * standing(b, "science")],
  ["minds", "What makes us tick", b => fact(b) && !aLife(b) && .94 * standing(b, "psychology")],
  ["sky", "Under open sky", b => fact(b) && !isGrave(b) && !has(b, "war", "history") && .95 * standing(b, "nature", "adventure")],
  ["spirit", "Matters of the spirit", b => fact(b) && .92 * standing(b, "faith", "spiritual")],
  // the plain ones
  ["history", "History", b => fact(b) && !aLife(b) && .92 * standing(b, "history", "war")],
  ["food", "Food and cooking", b => fact(b) && !has(b, "political", "economics") && FOOD_RE.test(b.title) ? .98 : 0],
  ["art", "Art and music", b => fact(b) && .88 * standing(b, "art", "music")],
  ["crime", "True crime", b => fact(b) && .94 * standing(b, "true-crime")],
  ["money", "Economics", b => fact(b) && .9 * standing(b, "economics")],
  ["politics", "Politics", b => fact(b) && .85 * standing(b, "political")],
  ["medicine", "Medicine", b => fact(b) && .85 * standing(b, "medicine")],
  ["war", "War stories", b => fic(b) && .93 * standing(b, "war", "military")],
  ["poems", "Poetry", b => kindOf(b) === "verse" ? .95 : 0],
  ["fiction", "Fiction, all sorts", b => fic(b) ? .4 : 0],
  ["fact", "Nonfiction, all sorts", b => fact(b) ? .4 : 0],
];
const THEME_AT = new Map(THEMES.map(([k], i) => [OURS + k, i])), FITS = new WeakMap(), FIT_MIN = .35;
const isOurs = p => p === REST || THEME_AT.has(p);
function fitsOf(b){
  let f = FITS.get(b);
  if(!f || f.tags !== b.tags) FITS.set(b, f = { tags: b.tags, v: THEMES.map(([,, fit]) => +fit(b) || 0) });
  return f.v;
}
/* Which of our piles stand, and who is in each. Themes are taken greedily, the one that speaks
   best for the most unsorted books first; past six books a pile stops earning, so a big one
   makes room for two narrower ones. Then each book goes where it fits best. One standing already
   has the edge over a newcomer, and one the reader has put a book in stays. */
const CATCH_ALL = new Set(["fiction", "fact"]);
function clusterShelf({ ids, put, own, was: before, first, many }){
  const was = new Set(before), stuck = new Set(ids.map(id => put[id]).filter(p => THEME_AT.has(p)).map(p => THEME_AT.get(p)));
  const of = {}, taken = new Set([first, ...own.map(p => p.name.trim().toLowerCase())]);
  let on = [...stuck];
  if(many){
    const loose = ids.filter(id => !put[id] && BY[id]).map(id => ({ id, f: fitsOf(BY[id]) }));
    const best = x => on.reduce((a, i) => x.f[i] >= FIT_MIN && (a < 0 || x.f[i] > x.f[a]) ? i : a, -1);
    const shut = new Set(THEMES.map((_, i) => i).filter(i => taken.has(THEMES[i][1].toLowerCase()) && !stuck.has(i)));
    for(let again = true; again;){
      again = false;
      while(on.length < PILE_MAX){
        // "More fiction" and "More nonfiction" fit everything a little: one that stands only because a book was
        // put there by hand doesn't get to swallow the rest of the shelf
        const left = loose.filter(x => { const i = best(x); return i < 0 || stuck.has(i) && CATCH_ALL.has(THEMES[i][0]); });
        let top = -1, worth = 0;
        THEMES.forEach(([k], i) => {
          if(shut.has(i) || on.includes(i)) return;
          const f = left.map(x => x.f[i]).filter(v => v >= FIT_MIN).sort((a, z) => z - a);
          if(f.length < PILE_MIN) return;
          const w = Math.round(f.slice(0, 6).reduce((a, v) => a + v * v, 0) * (was.has(k) ? 1.2 : 1) * 1e6) / 1e6;
          if(w > worth){ worth = w; top = i; }
        });
        if(top < 0) break;
        on.push(top);
      }
      on.sort((a, z) => a - z);
      const n = new Map(on.map(i => [i, 0]));
      loose.forEach(x => { const i = best(x); if(i >= 0) n.set(i, n.get(i) + 1); });
      const thin = on.filter(i => !stuck.has(i) && n.get(i) < PILE_MIN).sort((a, z) => n.get(a) - n.get(z))[0];   // its books fit another better: let it go and look again
      if(thin !== undefined){ on = on.filter(i => i !== thin); shut.add(thin); again = true; }
    }
    loose.forEach(x => { const i = best(x); if(i >= 0) of[x.id] = OURS + THEMES[i][0]; });
  }
  const home = id => put[id] || of[id] || REST, size = i => ids.filter(id => home(id) === OURS + THEMES[i][0]).length;
  const piles = on.map(i => ({ id: OURS + THEMES[i][0], name: THEMES[i][1], ours: true, n: size(i) })).sort((a, z) => z.n - a.n || THEME_AT.get(a.id) - THEME_AT.get(z.id));
  if(many && ids.some(id => home(id) === REST)) piles.push({ id: REST, name: ["Odds and ends", "Everything else", "And the rest"].find(x => !taken.has(x.toLowerCase())) || "Not sorted yet", ours: true });
  return { of, piles, themes: many && ids.every(id => BY[id]) ? on.map(i => THEMES[i][0]) : before };   // half a catalog is no time to decide
}
function sortShelf(){
  const c = clusterShelf({ ids: S.saved, put: S.pileOf, own: S.piles, was: S.themes, first: "up next", many: sorted() });
  SORT.of = c.of; SORT.piles = c.piles; S.themes = c.themes;
}
/* A pile of ours never stands beside one of theirs by the same name: the book goes to theirs. */
function joinTwins(put, own){
  const twin = new Map(own.map(p => [p.name.trim().toLowerCase(), p.id]));
  for(const [id, p] of Object.entries(put)) if(THEME_AT.has(p)) put[id] = twin.get(THEMES[THEME_AT.get(p)][1].toLowerCase()) || p;
}
/* Only well-formed piles come in from storage or a backup. */
const plainObj = o => o && typeof o === "object" && !Array.isArray(o) ? o : {};
function tidyPiles(st){
  const ownOf = (l, seen) => (Array.isArray(l) ? l : []).filter(p => p && typeof p.id === "string" && typeof p.name === "string" && p.name.trim() && !isOurs(p.id) && !seen.has(p.id) && seen.add(p.id));
  const putOf = (o, seen, first) => Object.fromEntries(Object.entries(plainObj(o)).filter(([, p]) => p !== first && (seen.has(p) || isOurs(p))));
  const themesOf = l => (Array.isArray(l) ? l : []).filter(k => THEME_AT.has(OURS + k));
  const seen = new Set([NEXT]), places = o => Object.fromEntries(Object.entries(plainObj(o)).filter(([, n]) => Number.isInteger(n) && n >= 0));
  st.piles = ownOf(st.piles, seen);
  st.pileOf = putOf(st.pileOf, seen, NEXT);
  st.pins = places(st.pins); st.up = places(st.up);
  st.themes = themesOf(st.themes);
  if(!seen.has(st.pileAt) && !isOurs(st.pileAt)) st.pileAt = NEXT;
  const L = plainObj(st.lib), had = new Set([ALL]), own = ownOf(L.piles, had);
  st.lib = { piles: own, of: putOf(L.of, had, ALL), themes: themesOf(L.themes), at: had.has(L.at) || isOurs(L.at) ? L.at : ALL };
}
/* Before piles, a drag left no record, but it shows: a swipe or the shop put a book on top and
   an import put it at the bottom, so a book out of its place by date was moved by hand. Then
   the whole order is theirs, and every place in it is kept. */
const NIGHTSTAND_AT = Date.UTC(2026, 11, 30);   // saves older than the draggable list went on in another order
function handOrder(ids, meta){
  const at = ids.map(id => (meta || {})[id]).map(m => m && +m.d ? { d: +m.d, top: m.m === "the shop" || DEALT_FROM.test(m.m || "") } : null);
  const moved = at.some((a, i) => a && at.some((b, j) => {   // a sits above b
    if(!b || j <= i || Math.abs(a.d - b.d) < 1000 || Math.max(a.d, b.d) < NIGHTSTAND_AT) return false;
    return a.d > b.d ? !a.top : b.top;
  }));
  return moved ? Object.fromEntries(ids.map((id, i) => [id, i])) : {};
}
/* Every pile in its order, pins first come first placed, and S.saved as the reader sees it. */
function orderPiles(){
  const on = new Set(S.saved), have = new Set(S.piles.map(p => p.id));
  for(const id of Object.keys(S.pileOf)){ const p = S.pileOf[id]; if(!on.has(id) || p === REST && !sorted() || !have.has(p) && !isOurs(p)) setFree(id); }
  joinTwins(S.pileOf, S.piles);
  for(const k of ["pins", "up"]) for(const id of Object.keys(S[k])) if(!on.has(id)) delete S[k][id];
  sortShelf();
  // a book whose shelf hasn't loaded yet can't be weighed: it waits at the end
  const worth = new Map(S.saved.map(id => [id, BY[id] ? pileScore(id) : -Infinity]));
  const lay = (ids, p, n = ids.length) => {
    const held = ids.filter(id => pinOf(id, p) !== undefined).sort((a, z) => pinOf(a, p) - pinOf(z, p)), kept = new Set(held);
    const rest = ids.filter(id => !kept.has(id)).sort((a, z) => worth.get(z) - worth.get(a) || 0);
    return Array.from({ length: Math.min(n, ids.length) }, (_, i) => held.length && (pinOf(held[0], p) <= i || !rest.length) ? held.shift() : rest.shift());
  };
  const at = new Map();
  S.saved.forEach(id => { const h = homeOf(id); at.has(h) ? at.get(h).push(id) : at.set(h, [id]); });
  SORT.ids = Object.fromEntries(piles().map(p => [p.id, p.id === NEXT && sorted() ? lay(S.saved, NEXT, UP_N) : lay(at.get(p.id) || [], p.id)]));
  S.saved = [...new Set(piles().flatMap(p => SORT.ids[p.id]))];
}
const pinned = (id, p = shownPile().id) => pinOf(id, p) !== undefined;
const setPin = (id, p, n) => { S[p === NEXT && S.pileOf[id] ? "up" : "pins"][id] = n; };
/* The reader has put this book here: from now on it stays. A place in Up next comes along. */
function keepIn(id, p){
  if(S.pileOf[id] === p) return;
  if(!S.pileOf[id] && sorted() && S.pins[id] !== undefined) S.up[id] = S.pins[id];
  delete S.pins[id]; S.pileOf[id] = p;
}
/* No longer in any pile by hand. */
function setFree(id){
  delete S.pileOf[id]; delete S.pins[id];
  if(S.up[id] !== undefined){ S.pins[id] = S.up[id]; delete S.up[id]; }
}
/* A book leaves pile p, and the pins under it close up. */
function closeUp(id, p){
  if(p === NEXT && sorted()){   // one that was waiting past the end steps up
    const i = pileIds(NEXT).indexOf(id);
    if(i >= 0) S.saved.forEach(x => { const at = S[S.pileOf[x] ? "up" : "pins"]; if(at[x] > i) at[x]--; });
    return;
  }
  const ids = pileIds(p), i = ids.indexOf(id);
  if(i >= 0) ids.forEach((x, j) => { const n = pinOf(x, p); if(j > i && n > 0) setPin(x, p, n - 1); });
}
/* A book leaves the saved list altogether. */
function unpile(id){
  if(S.saved.includes(id)) new Set([NEXT, homeOf(id)]).forEach(p => closeUp(id, p));
  delete S.pins[id]; delete S.up[id]; delete S.pileOf[id];
}
function moveToPile(id, p){
  if(p === NEXT && sorted()){ pinAt(id, pileIds(NEXT)[0], NEXT); return; }   // to the front of the view; its own pile keeps it
  closeUp(id, homeOf(id));
  if(p === NEXT || !sorted()) delete S.up[id];
  if(p === NEXT) setFree(id); else keepIn(id, p);
  rebuildProfile(); persist();
}
/* Back to us to place. */
function letUsSort(id){ closeUp(id, homeOf(id)); setFree(id); rebuildProfile(); persist(); }
/* Dropped on another book's place: the pile is as they see it, and this one stays put. */
function pinAt(id, onto, p){
  const ids = pileIds(p).filter(x => x !== id), to = Math.max(0, pileIds(p).indexOf(onto));
  ids.splice(to, 0, id);
  if(p !== NEXT) keepIn(id, p);
  const held = ids.map(x => x === id || pinned(x, p));
  ids.forEach((x, i) => { if(held[i]) setPin(x, p, i); });
  rebuildProfile(); refreshTasteTitle(); persist();
}
/* Our order again. In a pile of ours, a book that was only dragged about is ours to keep sorting;
   one they brought in from somewhere else stays. */
function unpinPile(p){
  if(p === NEXT) S.saved.forEach(id => { delete S[S.pileOf[id] ? "up" : "pins"][id]; });
  else for(const id of pileIds(p).filter(id => pinOf(id, p) !== undefined)){
    delete S.pins[id];
    if(isOurs(p)){ setFree(id); sortShelf(); if(homeOf(id) !== p) keepIn(id, p); }
  }
  rebuildProfile(); persist();
}
/* A pile of ours they have named is theirs: who is in it stops being our call. */
function claimPile(p, name){
  const id = newPileId(), ids = pileIds(p);
  ids.forEach(x => { const n = pinOf(x, p); keepIn(x, id); if(n !== undefined) S.pins[x] = n; });
  S.piles.push({ id, name }); S.pileAt = id;
  rebuildProfile(); persist();
}
const newPileId = () => "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
/* Why the top book is on top, from whatever really put it there, or nothing. A book the reader
   put there needs no reason from us. Up next is measured against everything saved. */
function pileWhy(ids, p = shownPile().id){
  const b = BY[ids[0]];
  if(!b || pinned(b.id, p)) return null;
  const all = p === NEXT && sorted() ? S.saved : ids;
  const next = ids.slice(1).find(id => BY[id] && !pinned(id, p)), own = ownedUnread(b.id);
  const home = own ? { own, say: "On your shelf at home, ready when you are." } : null;
  if(home && (!next || pileScore(b.id) - OWN_NUDGE < pileScore(next))) return home;
  const say = next && tasteWhy(b, BY[next], all);
  return say ? { say } : home;
}
function tasteWhy(b, next, ids){
  // their books, not their life answers or a good rating, have to be what set it ahead
  const pull = x => Math.tanh((x.tags || []).reduce((a, t) => a + shelfW(t), 0) / 3) * .85 + authorBoost(x);
  if(isGrave(b) || pull(b) <= Math.max(.1, pull(next))) return "";
  const whys = whysFor(b), by = authorBoost(b) > .1 && whys.find(o => o.kind === "author");
  if(by) return by.short;
  const loved = S.tiers.loved.map(id => BY[id]).filter(x => x && !isGrave(x));
  const near = x => loved.reduce((a, l) => a + (l.id === x.id ? 0 : kinship(x, l)), 0);
  const kin = kinOf(b).filter(k => k.from === "loved").sort((a, z) => z.near - a.near);
  if(!kin.length) return "";
  const mine = near(b);
  if(ids.every(id => id === b.id || !BY[id] || near(BY[id]) < mine)){
    const two = kin.slice(0, 2).map(k => k.x);   // one line of it: a second title only when both are short
    return `Closest to what you loved in ${titlesOf(two.map(x => fullT(x.title)).join("").length > 24 ? [two[0]] : two, 2)}.`;
  }
  return whys.find(o => o.cites[0] === kin[0].x.id && o.kind === "neighbor")?.short || "";
}
/* ---------- the Library's piles ----------
   The same piles over what's been read, by the same sorting. All time is the whole ranking; a
   pile is a slice of it, in rank order and never ours, so there is nothing to drag or explain.
   Not for me and Couldn't finish aren't ranked, and go in no pile. */
const ALL = "all";
let LSORT = { piles: [], of: {}, ids: {} };   // what sortLib last worked out; never stored
const libMany = () => ranked().length >= SORT_AT;
const libPiles = () => [{ id: ALL, name: "All time" }, ...S.lib.piles, ...LSORT.piles];
const libHome = id => S.lib.of[id] || (libMany() ? LSORT.of[id] || REST : ALL);
const libIds = p => LSORT.ids[p] || [];
const libShown = () => { const l = libPiles(); return l.find(p => p.id === S.lib.at) || l[0]; };
function sortLib(){
  const L = S.lib, ids = ranked(), on = new Set(ids), have = new Set(L.piles.map(p => p.id)), many = libMany();
  if(S.pending) on.add(S.pending.id);   // off the shelf for the length of a duel, not out of its pile
  for(const [id, p] of Object.entries(L.of)) if(!on.has(id) || p === REST && !many || !have.has(p) && !isOurs(p)) delete L.of[id];
  joinTwins(L.of, L.piles);
  const c = clusterShelf({ ids, put: L.of, own: L.piles, was: L.themes, first: "all time", many });
  L.themes = c.themes; LSORT = { of: c.of, piles: c.piles, ids: {} };
  for(const p of libPiles()) LSORT.ids[p.id] = p.id === ALL ? ids : ids.filter(id => libHome(id) === p.id);
}
/* What the naming sheet needs to know about the shelf it was opened from. */
const ON_SAVED = { list: piles, ids: pileIds, own: () => S.piles, many: sorted, claim: claimPile,
  drop(p){ pileIds(p).forEach(setFree); S.piles = S.piles.filter(x => x.id !== p); S.pileAt = NEXT; },
  stays: "saved", home: (n, late) => late ? `${n === 1 ? "Its book is" : "Its books are"} in Up next.` : `Its ${n === 1 ? "book goes" : n + " books go"} back to Up next.` };
const ON_LIB = { list: libPiles, ids: libIds, own: () => S.lib.piles, many: libMany,
  claim(p, name){ const id = newPileId(); libIds(p).forEach(x => { S.lib.of[x] = id; }); S.lib.piles.push({ id, name }); S.lib.at = id; persist(); },
  drop(p){ libIds(p).forEach(x => { delete S.lib.of[x]; }); S.lib.piles = S.lib.piles.filter(x => x.id !== p); S.lib.at = ALL; },
  stays: "ranked", home: (n, late) => late ? `${n === 1 ? "Its book is" : "Its books are"} still in All time.` : `Its ${n === 1 ? "book stays" : n + " books stay"} in All time.` };
function libMoveSheet(b){
  sortLib();
  const at = libHome(b.id), many = libMany();
  const { d, close } = smallSheet("movesheet", `<h2 class="h-display">Move ${esc(fullT(b.title))}</h2>
    <p class="muted pilehow">Its rank stays as it is.</p>
    <div class="pilelist">${libPiles().filter(p => p.id === ALL ? !many && at !== ALL : p.id !== REST || at === REST).map(p => `<button data-to="${esc(p.id)}" ${p.id === at ? "disabled" : ""}><b>${p.id === ALL ? "No pile" : esc(p.name)}</b><small>${p.id === at ? "It's here now" : p.id === ALL ? "Only in All time" : p.ours ? "Sorted by Handed" : ""}</small></button>`).join("")}
      <button class="newpile" data-to="">+ New pile</button>
      ${many && S.lib.of[b.id] ? `<button class="newpile" data-ussort>Let Handed sort it</button>` : ""}</div>`);
  const go = (p, sn = snapshotShelf()) => {
    if(!p || p === ALL) delete S.lib.of[b.id]; else S.lib.of[b.id] = p;
    sortLib(); persist(); paintSaved();
    const to = libHome(b.id), name = libPiles().find(x => x.id === to).name;
    toastUndo(p === ALL ? "Out of its pile. Still in All time." : p ? `Moved to ${name}.` : `Sorted into ${name}.`, () => { restoreShelf(sn); paintSaved(); });
  };
  d.querySelectorAll("[data-to]").forEach(x => x.onclick = () => { close(); x.dataset.to ? go(x.dataset.to) : pileSheet(null, go, ON_LIB); });
  d.querySelector("[data-ussort]")?.addEventListener("click", () => { close(); go(null); });
}
/* The strip over either shelf. */
const stripHtml = (list, at, ids) => `<div class="pilebar"><div class="piles" role="group" aria-label="Your piles">${list.map(p => { const n = ids(p.id).length;
  return `<button data-pile="${esc(p.id)}" aria-pressed="${p.id === at}" aria-label="${esc(p.name)}, ${n || "no"} book${n === 1 ? "" : "s"}${p.ours ? ", sorted by Handed" : ""}">${esc(p.name)}${p.ours ? `<i class="bydot" aria-hidden="true"></i>` : ""}${n ? `<small>${n}</small>` : ""}</button>`; }).join("")}
  <button class="newpile" id="newpile">+ New pile</button></div></div>`;
const BY_US = `<span class="byus"><i class="bydot"></i>Sorted by Handed.</span>`;
function wireStrip(w, show, sh){
  const strip = w.querySelector(".piles"); if(!strip) return;
  strip.querySelectorAll("[data-pile]").forEach(x => x.onclick = () => { dropToast(); show(x.dataset.pile); });
  w.querySelector("#newpile").onclick = () => pileSheet(null, show, sh);
  const seat = () => { const on = strip.querySelector('[aria-pressed="true"]'); if(strip.isConnected) strip.scrollLeft = on.offsetLeft + on.offsetWidth / 2 - strip.clientWidth / 2; };
  seat(); requestAnimationFrame(seat);
}
function paintSaved(fromTop){
  const v = document.querySelector(".view.main"); if(!v) return;
  if(fromTop) v.querySelector("#tabwrap").dataset.showing = "";
  paintTab(v);
}
function smallSheet(cls, html){
  document.querySelectorAll(".sheet,.sheetveil").forEach(x => x.remove());
  const veil = document.createElement("div"); veil.className = "sheetveil";
  const d = document.createElement("div"); d.className = "sheet " + cls; d.style.top = "auto";
  d.innerHTML = `<div class="grab"></div><button class="sheetx" aria-label="Close">×</button><div class="inner">${html}</div>`;
  const close = () => { veil.remove(); d.remove(); };
  veil.onclick = d.querySelector(".sheetx").onclick = d.querySelector(".grab").onclick = close;
  app.append(veil, d);
  return { d, close };
}
/* Name a new pile, or rename or clear away an old one. done(id) once a new one exists. */
function pileSheet(p, done, sh = ON_SAVED){
  const ours = p?.ours;
  const { d, close } = smallSheet("pilesheet", `<h2 class="h-display">${ours ? "Make it yours" : p ? "Edit this pile" : "New pile"}</h2>
    ${ours ? `<p class="muted pilehow">Handed sorted this one. Name it, and the books in it stay as they are. We stop adding and taking away.</p>` : ""}
    <input class="searchin" data-pilename maxlength="24" placeholder="Name the pile" aria-label="Name the pile" autocomplete="off" enterkeyhint="done" value="${esc(p ? p.name : "")}">
    <p class="muted pilesay" aria-live="polite"></p>
    <button class="btn" data-keeppile>${ours ? "Keep this pile" : p ? "Save the name" : "Start the pile"}</button>
    ${p && !ours ? `<div class="quietacts"><button class="morelink" data-delpile>Delete this pile</button></div>` : ""}`);
  const field = d.querySelector("[data-pilename]"), keep = d.querySelector("[data-keeppile]"), say = d.querySelector(".pilesay");
  const name = () => field.value.replace(/\s+/g, " ").trim();
  const sync = () => {
    const twin = sh.list().find(x => x.id !== p?.id && x.name.toLowerCase() === name().toLowerCase());
    say.textContent = twin ? `There's already a pile called ${twin.name}.` : "";
    keep.disabled = !name() || !!twin;
  };
  field.oninput = sync; sync();
  field.onkeydown = e => { if(e.key === "Enter" && !e.isComposing && !keep.disabled) keep.click(); };
  keep.onclick = () => {
    close();
    if(ours){ sh.claim(p.id, name()); paintSaved(); toast(`${name()} is yours now.`); return; }
    if(p){ sh.own().find(x => x.id === p.id).name = name(); rebuildProfile(); persist(); paintSaved(); return; }
    const id = newPileId(), sn = snapshotShelf();   // from before the pile: Undo takes back both
    sh.own().push({ id, name: name() }); rebuildProfile(); persist(); done(id, sn);
  };
  d.querySelector("[data-delpile]")?.addEventListener("click", () => {
    const n = sh.ids(p.id).length, us = sh.many();
    d.querySelector(".inner").innerHTML = `<h2 class="h-display">Delete ${esc(p.name)}?</h2>
      <p class="muted">${!n ? "It's empty, so nothing else changes." : us ? `Its ${n === 1 ? "book stays" : n + " books stay"} ${sh.stays}, and Handed sorts ${n === 1 ? "it" : "them"}.` : sh.home(n)}</p>
      <div class="actions"><button class="btn ghost" data-no>Keep it</button><button class="btn" data-yes>Delete it</button></div>`;
    d.querySelector("[data-no]").onclick = close;
    d.querySelector("[data-yes]").onclick = () => {
      const sn = snapshotShelf(); close(); sh.drop(p.id);
      rebuildProfile(); persist(); paintSaved(true);
      sayUndo(!n ? `${p.name} is gone.` : us ? `${p.name} is gone. Handed sorted its ${n === 1 ? "book" : "books"}.` : `${p.name} is gone. ${sh.home(n, true)}`, sn);
    };
  });
  field.focus({ preventScroll: true });
}
const pileName = p => piles().find(x => x.id === p)?.name || "Up next";
function moveSheet(b){
  const at = homeOf(b.id), many = sorted(), here = p => p === at || p === NEXT && many && pinned(b.id, NEXT);
  const note = p => here(p.id) ? "It's here now" : p.id === NEXT && many ? "Keep it at the front" : p.ours ? "Sorted by Handed" : "";
  const { d, close } = smallSheet("movesheet", `<h2 class="h-display">Move ${esc(fullT(b.title))}</h2>
    <div class="pilelist">${piles().filter(p => p.id !== REST || at === REST).map(p => `<button data-to="${esc(p.id)}" ${here(p.id) ? "disabled" : ""}><b>${esc(p.name)}</b><small>${note(p)}</small></button>`).join("")}
      <button class="newpile" data-to="">+ New pile</button>
      ${many && S.pileOf[b.id] ? `<button class="newpile" data-ussort>Let Handed sort it</button>` : ""}</div>`);
  const done = (sn, msg) => { paintSaved(); toastUndo(msg, () => { restoreShelf(sn); paintSaved(); }); };
  const go = (p, sn = snapshotShelf()) => {
    moveToPile(b.id, p);
    done(sn, p === NEXT && many ? `At the front of Up next, and still in ${pileName(homeOf(b.id))}.` : `Moved to ${pileName(p)}.`);
  };
  d.querySelectorAll("[data-to]").forEach(x => x.onclick = () => { close(); x.dataset.to ? go(x.dataset.to) : pileSheet(null, go); });
  d.querySelector("[data-ussort]")?.addEventListener("click", () => {
    const sn = snapshotShelf(); close(); letUsSort(b.id); done(sn, `Sorted into ${pileName(homeOf(b.id))}.`);
  });
}

/* ---------- reading now: open books, neither saved nor read ----------
   A book leaves the saved list when it's started and remembers the pile it came off. It leaves
   here finished (ranked, like any read book), set down, or back to that pile with no verdict. */
const readingIds = () => Object.keys(S.reading).filter(id => BY[id]).sort((a, z) => S.reading[z].d - S.reading[a].d);
function tidyReading(st){
  const done = new Set([...Object.values(st.tiers).flat(), ...(st.dnf || [])]), out = {};
  for(const [id, r] of Object.entries(plainObj(st.reading))) if(r && typeof r === "object" && !done.has(id))
    out[id] = { d: +r.d > 0 ? +r.d : 0, ...(typeof r.p === "string" ? { p: r.p } : {}), ...(r.m && typeof r.m === "object" ? { m: r.m } : {}) };
  // Goodreads' currently-reading used to lead the saved list
  for(const id of [...(st.saved || [])]) if(st.savedMeta?.[id]?.now && !done.has(id)) out[id] = { d: 0 };
  st.reading = out;
  st.saved = (st.saved || []).filter(id => !out[id]);
  for(const id of Object.keys(out)) for(const k of ["savedMeta", "pileOf", "pins", "up"]) delete st[k]?.[id];
}
/* at: when they started, or 0 when that was before we knew. */
function startReading(id, at = Date.now()){
  const facing = S.view === "main" && S.tab === "discover" && S.deck[S.deckPos] === id && !handDone();   // as with "I read it": the hand moves on
  if(facing) noteDealt(BY[id], false);
  const p = S.pileOf[id], m = S.savedMeta[id];
  keepLive(id); dropFromDeck(id); leaveLists(id);
  if(S.pending?.id === id) S.pending = null;
  S.reading[id] = { d: at, ...(p ? { p } : {}), ...(m ? { m } : {}) };
  rebuildProfile(); refreshTasteTitle();
  if(facing) extendDeck();
  resortDeck();
  if(facing) handTick();
  persist();
}
/* No verdict: saved again, in the pile it came off if that one still stands. */
function backToPile(id){
  const r = S.reading[id]; if(!r) return;
  leaveLists(id);
  S.saved.unshift(id); S.savedMeta[id] = r.m || { d: Date.now(), m: "reading now" };
  if(r.p && (isOurs(r.p) || S.piles.some(p => p.id === r.p))) S.pileOf[id] = r.p;
  rebuildProfile(); refreshTasteTitle(); resortDeck(); persist();
}
const sinceLine = id => { const d = S.reading[id]?.d; if(!d) return "Already underway";
  const t = new Date(d), far = t.getFullYear() !== new Date().getFullYear();
  return `Since ${t.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(far ? { year: "numeric" } : {}) })}`; };
/* The sheet or row that started it closes first. */
function readNow(b){
  const sn = shelfMemo(b.id);
  startReading(b.id); repaintHere();
  sayUndo("Enjoy it. It's in your Reading tab.", sn);
}
const finishReading = b => tierSheet(b, tier => beginPlace(b.id, tier, "main"));
function setDown(b){
  const sn = snapshotShelf();
  markDnf(b.id); repaintHere();
  toastUndo("Noted. We won't deal it again.", () => { restoreShelf(sn); repaintHere(); });
}
function shelveAgain(b){
  const sn = snapshotShelf();
  backToPile(b.id); repaintHere();
  toastUndo(`Back in ${pileName(homeOf(b.id))}.`, () => { restoreShelf(sn); repaintHere(); });
}
/* A read book that's being read again, or wanted again. Its verdict, place and duels go with it;
   the note stays, and Undo puts everything back. */
function takeBack(b, to){
  const own = S.owned[b.id], sn = removeBook(b.id);
  if(own) S.owned[b.id] = own;   // still on the shelf at home
  if(to === "now") startReading(b.id); else saveBook(b, "your shelf");
  repaintHere();
  toastUndo(to === "now" ? "Enjoy it again. It's in your Reading tab." : "Back on your saved list.", () => { restoreShelf(sn); repaintHere(); });
}
const FRESH_NOTE = "A note while it's fresh";
function nowHtml(ids){
  return `<section class="nowread" aria-label="Reading">
    ${ids.map(id => { const b = BY[id], said = rowNote(id), t = esc(b.title);
      return `<div class="nowrow" data-now="${esc(id)}"><button class="nowcov" data-n="open" aria-label="Open ${t}">${cover(b)}</button>
        <div class="ri"><button class="nowt" data-n="open"><span class="t">${esc(fullT(b.title))}</span><span class="sub">${esc(b.author)}</span><span class="sub since">${sinceLine(id)}</span></button>
          <button class="nownote" data-n="note" aria-label="${said ? "Your note on" : FRESH_NOTE + ", on"} ${t}">${quill(17, !!said)}${said || `<span>${FRESH_NOTE}</span>`}</button></div>
        <div class="nowacts"><button data-n="done" aria-label="Finished ${t}">Finished it</button><button data-n="down" aria-label="Set ${t} down">Set it down</button><button data-n="back" aria-label="Put ${t} back in its pile">Back to the pile</button></div></div>`; }).join("")}</section>`;
}
function wireNow(w){
  w.querySelectorAll("[data-now]").forEach(r => { const b = BY[r.dataset.now];
    const act = { open: () => openSheet(b), note: () => noteSheet(b), done: () => finishReading(b), down: () => setDown(b), back: () => shelveAgain(b) };
    r.querySelectorAll("[data-n]").forEach(x => x.onclick = () => act[x.dataset.n]()); });
}

function goodreadsFlow(text, afterApply){
  const items = readGoodreads(text), n = items.length;
  if(!n){ toast("Nothing new in that file. Your shelves already have it all."); return; }
  const t = triageSheet({ kicker:"From Goodreads", title:`${n} book${n > 1 ? "s" : ""} to sort`, from:"your Goodreads list", stars:true, after: afterApply });
  items.forEach(it => t.add(it));
  t.ready();
}
/* One listed line, matched. Our own shelves answer first, offline included; Open Library only
   sees what we don't carry. A search engine always answers with something, so only a result
   that is this title counts. */
async function matchLine(ln, run = olRun()){
  const own = localMatch(ln.title, ln.author);
  if(own) return { id: own.id, fresh: false };
  const hit = (await olSearch(ln.title + (ln.author ? " " + ln.author : ""), { limit: 6, run })).find(x => isAsked(x, ln.title, ln.author));
  return hit ? adoptNew(hit) : null;
}
/* A list runs on the same rules as a photo: what we hold answers at once, the rest is asked for a few
   at a time, books can be sorted and added while it looks, and the clock ends it whatever Open Library does. */
const LIST_LANES = 4, LIST_MS = 20000, LIST_EACH = 900, LIST_LONGEST = 120000;
async function confirmList(lines, afterApply){
  const n = lines.length, LOOK = `Checking ${n} title${n > 1 ? "s" : ""} against the stacks\u2026`;
  const t = triageSheet({ kicker:"Your list", title: LOOK, from:"your list", after: afterApply });
  const misses = [], run = olRun(), t0 = Date.now(), slow = []; let got = 0, cut = false, over = false, halt;
  const halted = new Promise(r => halt = r);
  const put = it => { if(over || !t.live) return; t.add(it); got++; if(got < n) t.title(`Matched ${got} of ${n} so far\u2026`); };
  t.look(true); t.bar(0); run.arm();
  for(const ln of lines){ const own = localMatch(ln.title, ln.author); if(own) put({ id: own.id, fresh: false }); else slow.push(ln); }
  const end = t0 + Math.min(LIST_LONGEST, LIST_MS + slow.length * LIST_EACH);
  const clock = setInterval(() => { if(t.live && Date.now() < end){ t.bar((Date.now() - t0) / (end - t0)); return; } clearInterval(clock); cut = true; run.stop(); halt(); }, 200);
  const line = [...slow], lane = async () => { while(line.length && t.live && !cut){ const ln = line.shift(); let it = null; try { it = await matchLine(ln, run); } catch(e){} if(it) put(it); else misses.push(ln.title); } };
  await Promise.race([Promise.all(Array.from({ length: LIST_LANES }, lane)), halted]);
  over = true; clearInterval(clock); run.stop();
  if(!t.live) return;
  const deaf = run.n.dead > 0 && !run.n.ok, missed = lines.filter(ln => misses.includes(ln.title) || line.includes(ln)).length || n - got;
  t.bar(null); t.look(false);
  t.title(t.count() ? `We matched ${got} of ${n}.` : "Couldn't match those against the stacks.");
  const named = [...misses, ...line.map(l => l.title)];
  t.miss([missed && named.length ? `No luck with: ${named.slice(0, 4).join(", ")}${named.length > 4 ? ` and ${named.length - 4} more` : ""}.` : "",
    deaf ? "Open Library isn't answering, so this is only what we carry." : cut || run.n.dead > 2 ? "Open Library was slow, so the same list may find more on a second try." : ""].filter(Boolean).join(" "));
  t.ready();
}

/* ---------- shelf photo / screenshot import: on-device OCR (vendored tesseract.js) ----------
   A picture is either flat (a screenshot, a cover, a pile) and read as it is, or a bookcase,
   and then every spine is found, stood up straight and read by itself. What comes back is a
   cloud of words with places, not lines of text: books are found by asking which titles have
   all their words sitting together. */
let tessP = null;
function loadTesseract(){
  return tessP ??= new Promise((res, rej) => {
    if(window.Tesseract) return res(window.Tesseract);
    const s = document.createElement("script");
    s.src = "vendor/tesseract.min.js";
    s.onload = () => res(window.Tesseract);
    s.onerror = () => { tessP = null; rej(new Error("ocr runtime failed to load")); };
    document.head.appendChild(s);
  });
}
const PHOTO_W = 1600;   // long side for the first look at the whole picture
const SHELF_W = 2600;   // and for reading spines: small type has to keep its pixels
async function loadPhoto(file){
  const url = URL.createObjectURL(file);
  try { const im = new Image(); im.src = url; await im.decode(); return im; }
  finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
const breath = () => new Promise(r => setTimeout(r));   // let the sheet paint between the heavy steps
/* A phone gives a page only so much canvas, and past that it hands back blank ones without a
   word. So every canvas is on a list, their sizes are added up before a new one is made, and
   sweep() empties all but the ones still needed: waiting for the garbage collector is too late. */
const PX_MAX = 13e6, PHOTO_PX = 5.5e6, PX = { now: 0, peak: 0, live: new Set() };
function blank(w, h, paint){
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  if(PX.now + w * h > PX_MAX) throw new Error("no room for the canvas");
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  PX.live.add(c); PX.now += w * h; PX.peak = Math.max(PX.peak, PX.now);
  const g = c.getContext("2d", { willReadFrequently: true }); g.imageSmoothingQuality = "high";
  if(paint){ g.fillStyle = paint; g.fillRect(0, 0, c.width, c.height); }
  return [c, g];
}
function free(c){ if(PX.live.delete(c)){ PX.now -= c.width * c.height; c.width = c.height = 0; } }
const sweep = (...keep) => PX.live.forEach(c => { if(!keep.includes(c)) free(c); });
/* A picture was drawn here. Nothing but clear pixels means the phone didn't really do it. */
function drawn(c, g){
  for(const y of [.2, .5, .8]) for(const x of [.2, .5, .8]) if(g.getImageData(Math.floor(c.width * x), Math.floor(c.height * y), 1, 1).data[3]) return c;
  throw new Error("the canvas came back empty");
}
function fitted(im, side, area = PHOTO_PX){
  const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, k = Math.min(1, side / Math.max(w, h), Math.sqrt(area / (w * h)));
  const [c, g] = blank(w * k, h * k); g.drawImage(im, 0, 0, c.width, c.height);
  return drawn(c, g);
}
const SMALLER = [1, .7, .5];   // what didn't fit is tried again at these sizes
/* The same picture in one color of light. Red on black and white on orange vanish in gray and stand out here. */
function oneColor(c, ch){
  const [o, g] = blank(c.width, c.height), px = c.getContext("2d").getImageData(0, 0, c.width, c.height), a = px.data;
  for(let i = 0; i < a.length; i += 4) a[i] = a[i + 1] = a[i + 2] = a[i + ch];
  g.putImageData(px, 0, 0);
  return o;
}

/* ---- finding the spines ---- A shelf is photographed from where someone stands: two or three
   rows in the frame, every spine at its own slant. So: find the rows, measure which way the
   books lean along each one, stand them all up straight, and cut between them. Each spine is
   then read on its own, at full size. */
const LEAN = 30;   // degrees either way
/* A small gray copy to measure on. */
function survey(c){
  const s = fitted(c, 1100), w = s.width, h = s.height, a = s.getContext("2d").getImageData(0, 0, w, h).data, G = new Float32Array(w * h);
  for(let i = 0; i < G.length; i++) G[i] = .3 * a[4 * i] + .59 * a[4 * i + 1] + .11 * a[4 * i + 2];
  free(s);
  return { G, w, h, k: w / c.width };
}
/* Rows of books are full of upright edges; the boards and gaps between them have next to none. */
function shelfRows({ G, w, h }){
  const row = new Float32Array(h);
  for(let y = 1; y < h - 1; y++){
    let n = 0;
    for(let x = 1; x < w - 1; x++){ const i = y * w + x, d = Math.abs(G[i + 1] - G[i - 1]); if(d > 24 && d > .9 * Math.abs(G[i + w] - G[i - w])) n++; }
    row[y] = n / w;
  }
  const R = Math.round(h / 60), busy = row.map((_, y) => { const l = row.subarray(Math.max(0, y - R), y + R + 1); return l.reduce((s, v) => s + v, 0) / l.length; });
  const cut = [...busy].sort((a, b) => b - a)[Math.round(h * .1)] * .4, out = [];
  if(cut < .012) return [];   // a wall, a table, a blurred shot
  for(let y = 0, from = -1; y <= h; y++){
    const on = y < h && busy[y] > cut;
    if(on && from < 0) from = y;
    if(!on && from >= 0){ if(y - from > h * .15){ const pad = (y - from) * .1; out.push([Math.max(0, from - pad), Math.min(h, y + pad)]); } from = -1; }
  }
  return out;
}
/* Degrees of lean at points along a row. Every edge votes for the line it would belong to; at
   the true slant the votes pile up. Neighbors lean nearly alike, which settles the doubtful ones. */
function leanAlong({ G, w, h }, y0, y1){
  const yc = (y0 + y1) / 2, NB = 2 * LEAN + 1, tan = Array.from({ length: NB }, (_, t) => Math.tan((t - LEAN) * Math.PI / 180)), H = tan.map(() => new Float32Array(w));
  for(let y = Math.max(1, Math.round(y0)); y < Math.min(h - 1, y1); y++) for(let x = 1; x < w - 1; x++){
    const i = y * w + x, gx = G[i + 1] - G[i - 1], gy = G[i + w] - G[i - w], m = Math.hypot(gx, gy);
    if(m < 20 || Math.abs(gy) > Math.abs(gx) * .7) continue;
    const c = Math.round(-Math.atan(gy / gx) * 180 / Math.PI) + LEAN;
    for(let t = Math.max(0, c - 4); t <= Math.min(NB - 1, c + 4); t++){ const u = Math.round(x - (y - yc) * tan[t]); if(u >= 0 && u < w) H[t][u] += Math.min(m, 80); }
  }
  const N = 28, win = w / 14, fit = Array.from({ length: N + 1 }, (_, j) => {
    const r = H.map(l => l.subarray(Math.max(0, j * w / N - win), j * w / N + win).reduce((s, v) => s + v * v, 0)), top = Math.max(...r) || 1;
    return r.map(v => v / top);
  });
  let cost = fit[0]; const from = [];
  for(let j = 1; j <= N; j++){
    const now = [], via = [];
    for(let t = 0; t < NB; t++){
      let b = t, v = -1e9;
      for(let q = Math.max(0, t - 7); q <= Math.min(NB - 1, t + 7); q++){ const s = cost[q] - .045 * Math.abs(q - t); if(s > v){ v = s; b = q; } }
      now.push(v + fit[j][t]); via.push(b);
    }
    cost = now; from.push(via);
  }
  const path = [cost.indexOf(Math.max(...cost))];
  for(let j = N; j > 0; j--) path.unshift(from[j - 1][path[0]]);
  return path.map(t => t - LEAN);
}
/* One row of the photo with every book stood upright. */
function straighten(c, y0, y1, lean){
  const w = c.width, [o, g] = blank(w, y1 - y0), H = o.height, px = new ImageData(w, H), d = px.data, N = lean.length - 1, yc = (y0 + y1) / 2;
  const top = Math.max(0, Math.round(y0)), a = c.getContext("2d").getImageData(0, top, w, Math.min(H, c.height - top)).data, rows = a.length / 4 / w;
  const tan = Float32Array.from({ length: w }, (_, x) => { const p = x / w * N, i = Math.min(N - 1, Math.floor(p)); return Math.tan((lean[i] + (lean[i + 1] - lean[i]) * (p - i)) * Math.PI / 180); });
  for(let y = 0; y < H; y++) for(let x = 0; x < w; x++){
    const q = (y * w + x) * 4, sx = x + (y + y0 - yc) * tan[x], ix = Math.floor(sx), f = sx - ix, p = (Math.min(y, rows - 1) * w + ix) * 4, out = ix < 0 || ix >= w - 1;
    for(let k = 0; k < 3; k++) d[q + k] = out ? 255 : a[p + k] * (1 - f) + a[p + 4 + k] * f;
    d[q + 3] = 255;
  }
  g.putImageData(px, 0, 0);
  return o;
}
/* Where one book stops and the next starts: the light changes the same way for most of the
   height. Letters change it back and forth, so they don't count. */
function spineStrips(row){
  const s = fitted(row, 1300), w = s.width, h = s.height, a = s.getContext("2d").getImageData(0, 0, w, h).data, B = new Float32Array(w), BLOCKS = 14;
  for(let j = 0; j < BLOCKS; j++){
    const y0 = Math.round(j * h / BLOCKS), n = Math.round((j + 1) * h / BLOCKS) - y0;
    for(let ch = 0; ch < 3; ch++) for(let x = 2; x < w - 2; x++){
      let t = 0, all = 0;
      for(let y = y0; y < y0 + n; y++){ const i = (y * w + x) * 4 + ch, d = (a[i + 4] + a[i + 8] - a[i - 4] - a[i - 8]) / 2; t += Math.max(-40, Math.min(40, d)); all += Math.abs(d); }
      t = Math.abs(t) / n; if(t > 7 && t > .6 * all / n) B[x] += Math.min(1, t / 14) / BLOCKS / 3;
    }
  }
  free(s);
  const sum = B.map((v, x) => v + .6 * ((B[x - 1] || 0) + (B[x + 1] || 0))), R = Math.max(4, Math.round(w * .006)), slim = w * .013, edges = [];
  for(let x = 2; x < w - 2; x++){
    if(sum[x] <= .5 || sum.subarray(Math.max(0, x - R), x + R + 1).some((v, j) => v > sum[x])) continue;
    const last = edges[edges.length - 1];
    if(last !== undefined && x - last < slim){ if(sum[x] > sum[last]) edges[edges.length - 1] = x; } else edges.push(x);
  }
  const xs = [0, ...edges, w].map(x => x / (w / row.width));
  return xs.slice(1).map((b, i) => [xs[i], b]).filter(([a, b]) => b - a >= slim / (w / row.width));
}
/* One spine laid on its side, top edge at the left, about STRIP_H tall. */
const STRIP_H = 100;
function layFlat(row, [a, b], size = 1){
  const p = Math.min(8, (b - a) * .06); a = Math.max(0, a - p); b = Math.min(row.width, b + p);
  const k = Math.min(2, STRIP_H / (b - a)) * size, [c, g] = blank(row.height * k, (b - a) * k);
  g.setTransform(0, -k, k, 0, 0, b * k); g.drawImage(row, 0, 0);
  return { c: drawn(c, g), k, b };
}
/* Just the letters, dark on white, whatever colors they were printed in: how far each pixel is
   from the color of the spine around it, minus every piece that can't be a letter (the edges of
   the book, shadows, specks). n says how many pieces are left. */
function inkOf(c){
  const W = c.width, H = c.height, px = c.getContext("2d").getImageData(0, 0, W, H), d = px.data, D = new Float32Array(W * H), cell = Math.max(8, Math.round(H * .16)), rad = .55 * H;
  const in0 = Math.round(H * .1), in1 = Math.round(H * .9);
  for(let x0 = 0; x0 < W; x0 += cell){
    const x1 = Math.min(W, x0 + cell), a = Math.max(0, Math.round((x0 + x1) / 2 - rad)), b = Math.min(W, (x0 + x1) / 2 + rad), hist = [0, 1, 2].map(() => new Uint32Array(64)), far = new Uint32Array(128);
    let n = 0;
    for(let y = in0; y < in1; y += 2) for(let x = a; x < b; x += 2){ const i = (y * W + x) * 4; for(let k = 0; k < 3; k++) hist[k][d[i + k] >> 2]++; n++; }
    const [mr, mg, mb] = hist.map(l => { let s = 0, i = 0; while(i < 63 && (s += l[i]) * 2 < n) i++; return i * 4 + 2; });
    const off = i => { const r = d[i] - mr, g = d[i + 1] - mg, b = d[i + 2] - mb; return Math.sqrt((r * r + g * g + b * b) / 3 + Math.max(r * r, g * g, b * b) / 2); };
    for(let y = in0; y < in1; y += 2) for(let x = a; x < b; x += 2) far[Math.min(127, off((y * W + x) * 4) >> 1)]++;
    let s = 0, i = 127; while(i > 0 && (s += far[i]) <= n * .05) i--;
    const ref = Math.max(34, i * 2);
    for(let y = 0; y < H; y++) for(let x = x0; x < x1; x++) D[y * W + x] = Math.min(1, off((y * W + x) * 4) / ref);
  }
  const on = Uint8Array.from(D, v => v > .42 ? 1 : 0), q = new Int32Array(W * H), near = new Uint8Array(W * H);   // on: 1 unseen, 2 a letter, 3 not one
  let letters = 0;
  for(let s = 0; s < on.length; s++){
    if(on[s] !== 1) continue;
    let n = 1, x0 = W, x1 = 0, y0 = H, y1 = 0; q[0] = s; on[s] = 2;
    for(let i = 0; i < n; i++){
      const x = q[i] % W, y = (q[i] - x) / W;
      if(x < x0) x0 = x; if(x > x1) x1 = x; if(y < y0) y0 = y; if(y > y1) y1 = y;
      for(let Y = Math.max(0, y - 1); Y <= Math.min(H - 1, y + 1); Y++) for(let X = Math.max(0, x - 1); X <= Math.min(W - 1, x + 1); X++) if(on[Y * W + X] === 1){ on[Y * W + X] = 2; q[n++] = Y * W + X; }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1, edge = y0 <= 1 || y1 >= H - 2;
    if(n < H * .06 || h > H * .93 || h < H * .03 || w > H * 2.6 || w > h * 14 || edge && (w > H * .5 || h < H * .25)) for(let i = 0; i < n; i++) on[q[i]] = 3;
    else {
      if(h > H * .07) letters++;
      for(let i = 0; i < n; i++){ const x = q[i] % W, y = (q[i] - x) / W; for(let Y = Math.max(0, y - 2); Y <= Math.min(H - 1, y + 2); Y++) for(let X = Math.max(0, x - 2); X <= Math.min(W - 1, x + 2); X++) near[Y * W + X] = 1; }
    }
  }
  for(let i = 0; i < on.length; i++) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = near[i] && on[i] !== 3 ? 255 - 255 * Math.max(0, Math.min(1, (D[i] - .2) / .5)) : 255;
  const [o, g] = blank(W, H); g.putImageData(px, 0, 0);
  return { c: o, n: letters };
}
/* What's left of the slant: lines that still climb, and letters that lean. Both show as the
   angle where the ink falls into the sharpest rows and columns. */
function squareUp(ink){
  const W = ink.width, H = ink.height, d = ink.getContext("2d").getImageData(0, 0, W, H).data, xs = [], ys = [];
  for(let y = 0; y < H; y += 2) for(let x = 0; x < W; x++) if(d[(y * W + x) * 4] < 110){ xs.push(x); ys.push(y); }
  const best = (list, span, at) => {
    let top = -1, pick = 0;
    for(const v of list){
      const h = new Uint32Array(span); for(let i = 0; i < xs.length; i++) h[Math.max(0, Math.min(span - 1, Math.round(at(xs[i], ys[i], v))))]++;
      const s = h.reduce((t, n) => t + n * n, 0) * (1 - Math.abs(v) * .2); if(s > top){ top = s; pick = v; }
    }
    return pick;
  };
  const steps = (n, by) => Array.from({ length: 2 * n + 1 }, (_, i) => (i - n) * by);
  const rise = best(steps(10, .01), 2 * H, (x, y, v) => y - v * (x - W / 2) + H / 2);
  const slant = best(steps(10, .05), W + 2 * H, (x, y, v) => x + v * (y - rise * (x - W / 2) - H / 2) + H);
  return { rise, slant };
}
function squared(c, { rise, slant }){
  const W = c.width, H = c.height, m = Math.round(H * .12), mx = m + Math.ceil(Math.abs(slant) * H / 2), [o, g] = blank(W + 2 * mx, H + 2 * m, "#fff");
  g.setTransform(1 - slant * rise, -rise, slant, 1, mx + slant * (rise * W / 2 - H / 2), m + rise * W / 2); g.drawImage(c, 0, 0);
  /* back from a point in the squared picture to one on the strip */
  const back = (x, y) => { const Y = y - m, X = x - mx - slant * (Y - H / 2); return [X, Y + rise * (X - W / 2)]; };
  return { c: o, back };
}
function quarterTurn(c, deg, k = 1){
  const side = deg % 180, w = c.width * k, h = c.height * k, [o, g] = blank(side ? h : w, side ? w : h, "#fff");
  g.translate(o.width / 2, o.height / 2); g.rotate(deg * Math.PI / 180); g.drawImage(c, -w / 2, -h / 2, w, h);
  return o;
}
const halfTurn = c => quarterTurn(c, 180);
/* Every word on our own shelves, titles and authors: what tells reading from noise. */
let LEX_N = 0, LEX = new Set(), LEX_NAMES = new Set();
function lexicon(){
  if(LEX_N !== CATALOG.length){
    LEX_N = CATALOG.length;
    LEX_NAMES = new Set(CATALOG.flatMap(b => plain(b.author).split(" ")));
    LEX = new Set([...CATALOG.flatMap(b => plain(b.title).split(" ")), ...LEX_NAMES]);
  }
  return LEX;
}
/* One pass's words: {n, raw, c, x0, x1, y, h, line}. Anything the reader was unsure of goes here. */
let LINE_NO = 0, STRIP_NO = 0;
function passWords(data){
  const out = [];
  for(const b of data.blocks || []) for(const p of b.paragraphs) for(const l of p.lines){
    LINE_NO++;
    for(const w of l.words){
      const { x0, x1, y0, y1 } = w.bbox;
      if(w.confidence < 20 || x1 - x0 < 4) continue;
      plain(w.text.replace(UNQUOTE, "")).split(" ").forEach(n => { if(n.length > 1 || /\d/.test(n)) out.push({ n, raw: w.text, c: w.confidence, x0, x1, y: (y0 + y1) / 2, h: y1 - y0, line: LINE_NO }); });
    }
  }
  return out;
}
const FLAT_WORTH = 30;   // letters of real words, surely read, before a picture counts as upright
/* After the clean ink at its own size: bigger, then as photographed in red light and green. [color or -1 for the ink, page model, threshold, zoom] */
const SPINE_LOOKS = [[-1, "11", "0", 1.5], [0, "6", "2"], [1, "11", "0"]];
const wordWorth = ws => ws.reduce((s, w) => s + (w.c >= 75 && w.n.length > 2 && lexicon().has(w.n) ? w.n.length : 0), 0);
const surely = ws => wordWorth(ws) + ws.reduce((s, w) => s + (w.c >= 75 && w.n.length > 3 ? w.n.length * w.c / 300 : 0), 0);   // names and odd titles count too, for which way is up
const MORE_LOOKS = [[1, "11", "2"], [-1, "11", "0"], [-1, "6", "0"]];   // [color or -1 for all, page model, threshold]
const READ_MS = 45000, LOAD_MS = 120000;   // one piece, and the reader itself (11 MB the first time)
/* The photo's words, as one list per way of holding it that turned out to say something:
   {deg, words}. Upright is the picture as it is, a screenshot or a cover; 270 is a row of spines
   read top to bottom, 90 bottom to top, each in the row's own measure (x along the spine, y
   across the shelf). One photo, one worker, one piece at a time, so a phone keeps breathing.
   The list also carries .seen, how many books stand there as far as we can tell (0: can't say),
   and .ran, what the phone managed: pieces read, the widest picture, pieces redone smaller and lost. */
let OCR_TURN = Promise.resolve();
function ocrPhoto(...a){ const p = OCR_TURN.then(() => ocrOne(...a)); OCR_TURN = p.catch(() => {}); return p; }
async function ocrOne(im, onStep, live = () => true, onSpine = () => {}){
  const ran = { tiles: 0, px: 0, small: 0, lost: 0 }, V = new URL("vendor", location.href).href;
  const closed = new Error("closed"), slow = new Error("the reader stopped answering");
  /* whatever the reader is asked, this ends: with the answer, out of time, or when the sheet closes */
  const ends = (p, ms) => new Promise((ok, no) => {
    const t0 = Date.now(), t = setInterval(() => { if(!live()) no(closed); else if(Date.now() - t0 > ms) no(slow); }, 200);
    p.then(ok, no).finally(() => clearInterval(t));
  });
  let worker = null, redo = 0;
  const hire = async () => {
    try { worker = await ends(loadTesseract().then(T => T.createWorker("eng", 1, { workerPath: V + "/worker.min.js", corePath: V, langPath: V + "/lang" })), LOAD_MS); }
    catch(e){ if(e !== closed) e.reader = true; throw e; }
  };
  let done = 0, todo = 1, shown = 0;
  const step = p => { shown = Math.max(shown, Math.min(1, p)); onStep(shown); }, tick = () => step(++done / todo);
  const read = async (c, psm, how) => {
    try {
      const png = await ends(new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("the canvas came back empty")), "image/png")), READ_MS);
      if(!worker) await hire();
      await ends(worker.setParameters({ tessedit_pageseg_mode: psm, thresholding_method: how, debug_file: "/dev/null" }), READ_MS);
      return passWords((await ends(worker.recognize(png, {}, { text: false, blocks: true }), READ_MS)).data);
    } catch(e){
      if(e === slow){ worker?.terminate(); worker = null; if(++redo > 2) e.reader = true; }   // a reader that ran out of memory never says so: start over with a new one
      throw e;
    }
  };
  /* Do it, and if the phone can't, do it smaller. null when even that didn't work. */
  const fit = async (job, ...keep) => {
    for(const size of SMALLER){
      try { const got = await job(size); if(size < 1) ran.small++; return got; }
      catch(e){ if(e === closed || e.reader) throw e; await breath(); }
      finally { sweep(...keep); }
    }
    ran.lost++; return null;
  };
  /* the whole picture, turned, in the looks asked for */
  const flat = (deg, looks) => fit(async size => {
    const w = fitted(im, PHOTO_W * size), c = deg ? quarterTurn(w, deg) : w, words = [], side = Math.max(c.width, c.height);
    if(deg) free(w);
    for(const [ch, psm, how] of looks){ const o = ch < 0 ? c : oneColor(c, ch); words.push(...await read(o, psm, how)); if(o !== c) free(o); tick(); }
    ran.tiles++; ran.px = Math.max(ran.px, side);
    return words;
  }).then(words => ({ deg, flat: true, words: words || [] }));
  const FIRST = [[-1, "11", "2"]];   // sparse text, local threshold: print of every color
  const more = async way => { way.words.push(...(await flat(way.deg, MORE_LOOKS)).words); return way; };
  /* One spine, read every way it takes. */
  const spine = async (row, strip, size) => {
    const { c, k, b } = layFlat(row, strip, size), ink = inkOf(c);
    if(ink.n < 4) return { words: [] };
    const sq = squareUp(ink.c), clean = squared(ink.c, sq), W = clean.c.width, H = clean.c.height, id = ++STRIP_NO, words = [];
    free(ink.c);
    // words come back in the strip's measure; put them where they are in the row
    const place = (ws, turned) => ws.map(w => {
      const mid = (w.x0 + w.x1) / 2, [x, y] = clean.back(turned ? W - mid : mid, turned ? H - w.y : w.y), half = (w.x1 - w.x0) / 2, X = (turned ? -x : x) / k, U = b - y / k;
      return { ...w, x0: X - half / k, x1: X + half / k, y: turned ? U : -U, h: w.h / k, strip: id };
    });
    const over = halfTurn(clean.c), a = await read(clean.c, "11", "0"), z = await read(over, "11", "0"), turned = surely(z) > surely(a);
    words.push(...place(turned ? z : a, turned));
    const real = squared(c, sq).c, seen = turned ? halfTurn(real) : real, sharp = turned ? over : clean.c;
    const mute = ![...a, ...z].some(w => w.c >= 60 && w.n.length > 2);   // not a word either way up: one more try, in color, and on
    for(const [ch, psm, how, zoom = 1] of mute ? SPINE_LOOKS.slice(1, 2) : SPINE_LOOKS){
      const src = ch < 0 ? sharp : oneColor(seen, ch), big = zoom === 1 ? src : quarterTurn(src, 0, zoom), ws = await read(big, psm, how);
      if(big !== sharp) free(big);
      words.push(...place(ws.map(w => ({ ...w, x0: w.x0 / zoom, x1: w.x1 / zoom, y: w.y / zoom, h: w.h / zoom })), turned));
    }
    // a thick book may carry a name straight across its spine
    if(b - strip[0] > row.width * .03){
      const over = await read(quarterTurn(c, 90, 1.5), "6", "2");
      words.push(...over.filter(w => w.c >= 60).map(w => { const x = w.y / 1.5 / k, h = w.h / 1.5 / k, X = turned ? -x : x, U = strip[0] + (w.x0 + w.x1) / 3 / k; return { ...w, x0: X - h / 2, x1: X + h / 2, y: turned ? U : -U, h, strip: id, across: true }; }));
    }
    return { words, turned };
  };
  const all = async () => {
    todo = 40;   // a guess, until the spines are counted
    const ways = [], up = await flat(0, FIRST), straight = wordWorth(up.words);
    let sides = 0;
    if(straight >= 12) for(const deg of [270, 90]) sides += wordWorth((await flat(deg, FIRST)).words);
    if(straight >= FLAT_WORTH && sides < straight * .4){ todo = done + MORE_LOOKS.length; return [await more(up)]; }   // a list, a cover or a pile: nothing here stands on a shelf
    if(straight >= 12 && straight >= sides * .4) ways.push(await more(up));
    /* the big copy of the photo; a smaller one each time the phone refuses */
    let photo = null, map = null, tries = 0, seen = 0;
    const open = () => { while(tries < SMALLER.length){ sweep(); try { photo = fitted(im, SHELF_W * SMALLER[tries++]); map = survey(photo); return true; } catch(e){} } return false; };
    const rows = open() ? shelfRows(map) : [], from = shown;
    for(let r = 0; r < rows.length; r++){
      await breath();
      let row = null, strips = [];
      do try { sweep(photo); row = straighten(photo, rows[r][0] / map.k, rows[r][1] / map.k, leanAlong(map, ...rows[r])); strips = spineStrips(row); break; } catch(e){ row = null; } while(open());
      if(!row) break;
      ran.px = Math.max(ran.px, photo.width, photo.height);
      const down = { deg: 270, words: [] }, rise = { deg: 90, words: [] };
      for(let i = 0; i < strips.length; i++){
        await breath();
        if(!live()) throw closed;
        let got = null;
        try { got = await fit(size => spine(row, strips[i], size), photo, row); }
        catch(e){ if(e === closed || !e.reader || !(ways.length + down.words.length + rise.words.length)) throw e; r = rows.length; break; }   // the reader gave out: keep what it read
        if(got?.words.length){ (got.turned ? rise : down).words.push(...got.words); onSpine(got.words); }
        if(got && "turned" in got) ran.tiles++;
        if(got?.words.some(SPINE_SAID)) seen++;
        step(from + (1 - from) * (r + (i + 1) / strips.length) / rows.length);
      }
      for(const w of [down, rise]) if(wordWorth(w.words) >= 6) ways.push(w);
    }
    if(tries > 1) ran.small++;
    const stood = ways.some(w => !w.flat);
    if(!ways.length) for(const deg of [270, 90, 180]){ const w = await flat(deg, FIRST); if(wordWorth(w.words) >= 6) ways.push(await more(w)); }   // no shelf we could find: the whole picture, every way up
    if(!ways.length && straight >= 6) ways.push(await more(up));
    ways.sort((a, z) => wordWorth(z.words) - wordWorth(a.words));
    return Object.assign(ways, { seen: stood ? seen : 0 });
  };
  try { return Object.assign(await all(), { ran }); }
  catch(e){ if(e === closed) return Object.assign([], { ran }); e.ran = ran; throw e; }
  finally { sweep(); worker?.terminate(); }
}
/* A strip counts as a book when it says something: gaps between books and bits of board don't. */
const SPINE_SAID = w => w.c >= 60 && w.n.length > 2;

/* ---- from words to books ---- */
const SMALL_WORDS = new Set(["the","a","an","of","and","or","to","in","on","for","as","at","is","it","by","with","from","not"]);
const NOT_THE_BOOK = /\b(?:summary|summaries|summarized|workbook|study guide|analysis|conversation starters|key takeaways|book review|trivia|sparknotes|penguin readers)\b/i;
const PUBLISHER_RE = /\b(?:press|publish\w*|penguin|portfolio|doubleday|vintage|classics|harper\w*|random house|simon|schuster|little brown|bestseller\w*|paperbacks?|essentials|reading group|guide|edition)\b/i;
/* The same word, allowing for a letter or two the camera lost. Short words get no slack. */
function alike(t, n){
  if(t === n) return true;
  const slack = t.length >= 8 ? 2 : t.length >= 5 ? 1 : 0;
  return slack > 0 && Math.abs(t.length - n.length) <= slack && editDist(t, n) <= slack;
}
const UNQUOTE = /['\u2019](?=\p{L})/gu;   // "don't" is one word on both sides of the match
const spineTitle = t => plain(String(t).split(":")[0].replace(/\s*\([^)]*\)\s*$/, "").replace(UNQUOTE, "")).split(" ").filter(Boolean);
const level = (a, b, k) => Math.abs(a.y - b.y) <= k * Math.max(a.h, b.h);
const beside = (a, b, k) => a.strip && a.strip === b.strip || level(a, b, k);   // a strip is one spine, or nearly always
const overlaps = (a, b) => a === b || Math.abs(a.y - b.y) < (a.h + b.h) / 3 && a.x0 < b.x1 && b.x0 < a.x1;
/* Several looks at one line of print are one row: gives every word its .row. */
function findRows(words){
  const lines = new Map(), strips = new Map();
  words.forEach(w => lines.set(w.line, [...(lines.get(w.line) || []), w]));
  for(const l of lines.values()){
    if(!l[0].strip || l[0].across){ l.forEach(w => { w.row = "l" + w.line; }); continue; }
    const mid = a => [...a].sort((x, z) => x - z)[a.length >> 1], y = mid(l.map(w => w.y)), h = mid(l.map(w => w.h)), on = strips.get(l[0].strip) || [];
    let r = on.find(r => Math.abs(r.y - y) < .45 * Math.min(r.h, h) + .1 * Math.max(r.h, h));
    if(!r) on.push(r = { id: "r" + l[0].line, y, h });
    l.forEach(w => { w.row = r.id; }); strips.set(l[0].strip, on);
  }
  return words;
}
const sameSpot = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > .35 * Math.min(a.x1 - a.x0, b.x1 - b.x0);
/* Each row once: its best reading, with what the other looks saw in the gaps. */
function bestRows(words){
  const by = new Map(), worth = l => l.reduce((s, w) => s + (w.c >= 60 ? w.c * w.n.length * (lexicon().has(w.n) ? 1 : .4) : 0), 0);
  words.forEach(w => { const r = by.get(w.row) || new Map(); r.set(w.line, [...(r.get(w.line) || []), w]); by.set(w.row, r); });
  return [...by.values()].map(r => {
    const won = [];
    for(const l of [...r.values()].sort((a, z) => worth(z) - worth(a))) won.push(...l.filter(w => !won.some(x => sameSpot(x, w))));
    return won.sort((a, z) => a.x0 - z.x0);
  });
}
/* Are this book's words here, together, on one spine? The words of the title have to sit side
   by side in about one size, with the author's surname next to them. One word of the title may
   be lost if the author's whole name is there. A title without its author only counts when it's
   all there, on its own, and says something: "The Body" is several books. */
function spineMatch(book, words, find = t => words.filter(w => alike(t, w.n))){
  const T = spineTitle(book.title), at = T.map((t, i) => i).filter(i => !SMALL_WORDS.has(T[i])), C = at.map(i => T[i]);
  if(!C.length) return null;
  const run = (...l) => { const t = l.join(""); return l.every(Boolean) && t.length > 4 ? find(t).filter(w => Math.abs(w.n.length - t.length) < 2) : []; };   // two words read as one: the gap got lost
  const part = t => t.length > 8 ? words.filter(w => w.strip && w.n.length > 6 && t.startsWith(w.n)) : [];   // the rest is behind a band or a neighbor
  if(plain(book.author).split(" ").every(x => T.includes(x))) return null;   // a record with the title for an author
  const occ = at.map(i => { const l = find(T[i]); return l.length ? l : [...run(T[i - 1], T[i]), ...run(T[i], T[i + 1]), ...part(T[i])]; });
  const may = C.length > 2 ? Math.max(1, Math.floor(C.length / 3)) : 0;   // how many words may be lost, if the author is plain to see
  if(occ.filter(o => !o.length).length > may) return null;
  const by = plain(book.author).split(" ").filter(x => !/^(?:jr|sr|phd|md|ii|iii)$/.test(x)), last = by[by.length - 1] || "", first = by.length > 1 ? by[0] : "";
  const names = last.length > 1 ? [...last.length > 2 ? find(last) : [], ...run(first, last)] : [];
  const seen = occ.filter(o => o.length).sort((a, z) => a.length - z.length), size = C.join("").length;
  const spells = (w, loose) => T.some((t, i) => w.n === t || w.n === t + T[i + 1] || loose && alike(t, w.n));
  let best = null;
  for(const lead of seen.slice(0, may ? 2 : 1)) for(const a of lead){
    const hits = [a];
    let gone = C.length - seen.length, end = occ[occ.length - 1] === lead;
    for(const o of seen){
      if(o === lead) continue;
      const w = o.filter(x => (x === a || !hits.some(h => overlaps(h, x))) && beside(x, a, 1.9) && (x.row && x.row === a.row || Math.max(x.h, a.h) < 2.3 * Math.min(x.h, a.h)))
        .sort((x, z) => (x.row === a.row && z.row === a.row ? 0 : Math.abs(x.y - a.y) - Math.abs(z.y - a.y)) || z.c - x.c)[0];
      if(w){ hits.push(w); if(o === occ[occ.length - 1]) end = true; } else if(++gone > may) break;
    }
    if(gone > may || gone && !end) continue;   // a title that stops short is usually another title
    const named = w => first.length > 1 && (w.n.length > last.length + 2 || find(first).some(f => f !== w && beside(f, w, 1.9)));
    if(C.length === 1 && last && alike(C[0], last)) return null;   // a name on its own is the writer, not the book
    const near = names.filter(w => !hits.some(h => overlaps(h, w) || h.row && h.row === w.row && sameSpot(h, w)) && hits.some(h => beside(h, w, 2.4)) && (last.length > 4 || C.length > 1 || named(w)) && (C.length > 1 || w.strip === a.strip));
    const who = near.find(named) || near[0] || (!gone && C.length > 1 && last.length > 4 && C.includes(last) ? hits.find(h => alike(last, h.n)) : undefined);   // a title with its writer's name in it says whose it is
    if(gone && !(who && named(who) && hits.reduce((s, h) => s + h.n.length, 0) > 8)) continue;
    if(!who){
      if(C.length < 2 || new Set(hits.map(h => h.row)).size > 1) continue;
      const row = words.filter(w => w.row === a.row), long = C.length > 2 && hits.filter(h => C.includes(h.n)).length > 1 && size > 13;   // long enough to forgive a letter
      const half = size > 10 && first.length > 3 && (find(first).some(f => beside(f, a, 2.4)) || row.some(w => w.n.startsWith(first)));   // the first name made it, the surname didn't
      if(!T.every((t, i) => hits.some(h => h.n === t) || row.some(w => w.n === t || w.n === t + T[i + 1] || w.n === T[i - 1] + t || (long || SMALL_WORDS.has(t) && t.length > 2) && (alike(t, w.n) || w.n.length > 1 && editDist(t, w.n) < 2)))) continue;
      if(!hits.every(h => spells(h, long)) || hits.some(h => h.c < (long ? 40 : half ? 60 : 75)) || hits.reduce((s, h) => s + h.c, 0) < 70 * hits.length) continue;
      if(!half && row.some(w => w.c >= 60 && w.n.length > 2 && !spells(w, long) && !SMALL_WORDS.has(w.n) && !hits.some(h => sameSpot(h, w)))) continue;
    }
    const score = (C.length - gone) * 2 - gone * 1.5 + (who ? 3 : 0) + (T.length - C.length) * .1 + hits.reduce((s, h) => s + h.c, 0) / hits.length / 200;
    if(!best || score > best.score) best = { hits, who, gone, score };
  }
  return best;
}
const onSpineOf = (w, m) => m.hits.some(h => level(h, w, 1.3)) || !!m.who && overlaps(m.who, w);
/* Best evidence first, and one book to a spine: two titles can't both own the same words. */
function settleSpines(cands, taken = []){
  const won = [];
  cands.sort((a, z) => z.m.score - a.m.score || (z.b.ratings_count || 0) - (a.b.ratings_count || 0));
  for(const c of cands){
    if([...taken, ...won].some(t => t.m.hits.some(h => c.m.hits.some(x => overlaps(h, x))))) continue;
    won.push(c);
  }
  return won;
}
function spinesHere(words){
  findRows(words);
  const memo = new Map(), find = t => { let v = memo.get(t); if(!v) memo.set(t, v = words.filter(w => alike(t, w.n))); return v; };
  const cands = [], shared = new Map();
  for(const b of CATALOG){
    const m = spineMatch(b, words, find);
    if(!m || isCompanion(b)) continue;
    if(isCompilation(b)) m.score -= 3;
    const c = { b, m }; cands.push(c);
    if(!m.who){ const k = spineTitle(b.title).join(" "); shared.set(k, [...(shared.get(k) || []), c]); }
  }
  // two books by that name and no author to choose between them: say nothing
  const torn = new Set([...shared.values()].filter(l => new Set(l.map(c => authorKey(c.b))).size > 1).flat());
  return settleSpines(cands.filter(c => !torn.has(c)));
}
/* Words side by side on one line that the reader was sure of: {ws, text}. */
function spineRuns(words, sure, one = "line"){
  const by = new Map();
  words.forEach(w => by.set(w[one], [...(by.get(w[one]) || []), w]));
  const runs = [];
  for(const l of by.values()){
    let run = [];
    const cut = () => { if(run.length) runs.push(run); run = []; };
    for(const w of l) if(w.c >= sure && !/\d/.test(w.n)) run.push(w); else cut();
    cut();
  }
  return runs;
}
/* Who might have written the books still unnamed: authors we carry, then any two words that
   could be a first name and a last. */
function spineNames(words, taken){
  const out = [], push = (a, b, rank) => {
    if(b.n.length < 3 || taken.some(t => [...t.m.hits, t.m.who].some(h => h && (overlaps(h, a) || overlaps(h, b))))) return;
    const name = a.n + " " + b.n, old = out.find(x => x.name === name);
    if(old){ old.rank = Math.max(old.rank, rank); old.at.push(b, a); } else out.push({ name, rank, at: [b, a] });
  };
  lexicon();
  const known = new Set(CATALOG.map(b => { const p = plain(b.author).split(" "); return p[0] + " " + p[p.length - 1]; })), firsts = new Set([...known].map(x => x.split(" ")[0]));
  const ok = w => w.c >= 60 && w.n.length > 1 && !SMALL_WORDS.has(w.n) && !/\d/.test(w.n);
  const rank = (a, b) => known.has(a.n + " " + b.n) ? 9 : (firsts.has(a.n) ? 4 : 0) + (LEX_NAMES.has(b.n) ? 1 : 0) + (LEX.has(b.n) && !LEX_NAMES.has(b.n) ? -2 : 0) + (a.c + b.c) / 200;
  const rows = spineRuns(bestRows(findRows(words)).flat(), 60, "row");
  for(const run of rows){
    const pairs = run.slice(1).map((w, i) => [run[i], w]).filter(p => p.every(ok));
    pairs.forEach(([a, b], i) => { const r = rank(a, b); if(r >= 4 || i === 0 || i === pairs.length - 1) push(a, b, r + (run.length === 2 ? 1 : 0)); });
  }
  // a name set in two lines: "BILL" over "BRYSON"
  const solo = rows.filter(r => r.length < 3).flat().filter(ok);
  for(const a of solo) for(const b of solo)
    if(b.y > a.y + a.h * .5 && beside(a, b, 1.9) && a.x0 < b.x1 && b.x0 < a.x1 && Math.max(a.h, b.h) < 1.6 * Math.min(a.h, b.h)) push(a, b, rank(a, b));
  return out.filter(x => x.rank > .5).sort((a, z) => z.rank - a.rank);
}
const OL_LIGHT = "key,title,author_name,ratings_count,first_publish_year,cover_i";   // enough to match a book and to show it
const OL_NAMES = OL_LIGHT + ",editions,editions.title";   // and the name of the edition it found: Open Library takes seconds over these, so only for a few
const olUrl = (q, fields, limit) => `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&fields=${fields}&limit=${limit}`;
const realDocs = j => { const docs = (j.docs || []).filter(x => x.title && x.author_name); return docs.filter(x => !knockoff(x, docs)); };   // a guide to the book is not the book on the shelf
/* Open Library, asked quietly: no shared abort, three tries, and a throw only if it never answered. */
async function olDocs(q, fields = OL_LIGHT, limit = 100){
  for(let go = 0; ; go++){
    try { return realDocs(await olAsk(olUrl(q, fields, limit), OL_WAIT)); }
    catch(e){ if(go > 1 || navigator.onLine === false) throw e; }
  }
}
const docBook = (x, author) => ({ title: x.title, author, ratings_count: x.ratings_count || 0, doc: x });
const theBookItself = b => !NOT_THE_BOOK.test(b.title) && !isCompanion(b) && !isCompilation(b);
/* The names a record goes by: the work's own, and that of the edition the search landed on
   (a translation is filed under its first language). */
const docTitles = x => [...new Set([x.title, x.editions?.docs?.[0]?.title].filter(Boolean))];
/* A record's best case against these words: whichever of its authors the spine names, the
   first-billed one if it names several. */
function docMatch(x, words){
  let best = null;
  for(const title of docTitles(x)) for(const author of x.author_name.slice(0, 6)){
    const b = docBook({ ...x, title }, author), m = theBookItself(b) && spineMatch(b, words);
    if(m && m.who && (!best || m.score > best.m.score + .5)) best = { b, m };
  }
  return best;
}
/* A title read whole, with no author we could make out: only if one writer has a book by that
   name, or if it's a long title and next to nobody has heard of the others. */
async function soleBook(docs, words, get){
  const all = docs.flatMap(x => docTitles(x).map(title => docBook({ ...x, title }, x.author_name[0]))).filter(b => !NOT_THE_BOOK.test(b.title)), name = b => spineTitle(b.title).join(" ");
  const top = all.filter(theBookItself).map(b => ({ b, m: spineMatch(b, words) })).filter(c => c.m && !c.m.who).sort((a, z) => z.b.ratings_count - a.b.ratings_count)[0];
  if(!top) return null;
  const long = spineTitle(top.b.title).filter(w => !SMALL_WORDS.has(w)).length > 2, rivals = all.filter(b => name(b) === name(top.b) && !b.doc.author_name.some(a => authorKey({ author: a }) === authorKey(top.b)));
  if(rivals.length && !(long && top.b.ratings_count >= 20 && rivals.every(b => b.ratings_count * 20 < top.b.ratings_count))) return null;
  if(!long && name(top.b).split(" ").length === 2 && (await get(`author:"${name(top.b)}"`, 100))?.length !== 0) return null;   // two words on their own may be the writer's name
  return top;
}
/* What to ask about the spines still unnamed: each row's own words, then everything on the
   spine that was read for sure. */
function spineAsks(words, taken){
  const spots = new Map(), solid = w => !SMALL_WORDS.has(w.n) && !/\d/.test(w.n), known = w => lexicon().has(w.n) || w.n.length > 9 && w.c > 85;
  const who = new Set(spineNames(words, taken).filter(x => x.rank >= 5).flatMap(x => x.at));
  for(const r of spineRuns(bestRows(words).flat(), 60, "row")){
    if(r.some(w => taken.some(t => onSpineOf(w, t.m)))) continue;
    const key = r[0].strip || "l" + r[0].line, l = spots.get(key) || { runs: [], all: [] };
    l.all.push(...r.filter(w => solid(w) && w.c >= (known(w) ? 65 : 90) && w.n.length > 2 && !l.all.some(x => x.n === w.n)));
    const parts = [r], cut = at => { let now = []; for(const w of [...r, null]){ if(now.length && (!w || at(w, now[now.length - 1]))){ if(now.length < r.length) parts.push(now); now = []; } if(w && !who.has(w)) now.push(w); } };
    cut(w => who.has(w));                                                  // the stretches that aren't somebody's name
    if(r[0].strip) cut((w, last) => w.x0 - last.x1 > 1.2 * Math.min(w.h, last.h));   // and the ones set apart by a wide space
    for(const p of parts){
      while(p.length && /^(?:and|or|by|with)$/.test(p[p.length - 1].n)) p.pop();
      const say = p.filter(solid), text = p.map(w => w.n).join(" "), worth = say.reduce((s, w) => s + (known(w) ? 1 : .25) * w.n.length * w.c / 100, 0);
      if(worth >= 5 && say.some(w => w.n.length > 3) && p.length < 10 && !PUBLISHER_RE.test(text)) l.runs.push({ text, worth: worth * (p === r ? 1 : 1.2) });
    }
    spots.set(key, l);
  }
  return [...spots.values()].map(l => {
    const runs = l.runs.sort((a, z) => z.worth - a.worth), all = l.all.filter(w => !PUBLISHER_RE.test(w.n)).slice(0, 6).map(w => w.n);
    return { worth: runs[0]?.worth || all.join("").length / 2, asks: [...new Set([...runs.slice(0, 1).map(r => r.text), ...all.length > 1 ? [all.join(" ")] : [], ...runs.slice(1, 4).map(r => r.text)])] };
  }).filter(x => x.asks.length && x.worth > 4).sort((a, z) => z.worth - a.worth).map(x => x.asks);
}
const ASK_SPINES = 30, ASK_NAMES = 16;
/* A batch's answers as records to match against. null when it never answered, so that "nobody
   has heard of it" and "nobody picked up" stay two different things. */
const docsFrom = run => async (q, n, rank, fields = OL_LIGHT) => { try { return realDocs(await run.get(olUrl(q, fields, n), rank)); } catch(e){ return null; } };
/* One spine's questions, best first, until an answer fits. Every spine's first question goes
   out before anybody's second. */
async function askSpine(qs, words, get, live, found, sole = () => {}){
  const near = []; let whole = false;   // a title read whole, if not its writer
  const fits = async (docs, rank) => {
    const named = docs.map(x => docMatch(x, words)).filter(Boolean);
    if(named.length) found(named);
    if(named.some(c => !c.m.gone)) return true;
    const one = await soleBook(docs, words, (q, n) => get(q, n, rank)); if(one){ sole(one); whole = true; }
    return false;
  };
  for(let i = 0; i < qs.length && i < 5; i++){
    if(!live()) return;
    const docs = await get(qs[i], 40, i), l = qs[i].split(" ");
    if(!docs) continue;
    if(!docs.length && l.length > 2 && i < 2) qs.push(l.slice(0, -1).join(" "), l.slice(1).join(" "));   // one misread word at either end finds nothing
    if(await fits(docs, i)) return;
    if(docs.length) near.push([qs[i], docs]);
  }
  /* A translation is filed under its first language, and only the edition has the name on the spine. */
  for(const [q, docs] of near.slice(0, 2)){
    if(whole || !live()) return;
    const more = await get(q, 10, 7, OL_NAMES);
    if(more?.some(x => docTitles(x).length > 1) && await fits([...more, ...docs.filter(x => !more.some(y => y.key === x.key))], 7)) return;
  }
}
/* What our own shelves couldn't name. First each spine's own words are asked for, and every
   answer is checked against the photo. Then the authors: going through a writer's books survives
   a misread title, where searching for the misreading finds nothing. land() hears of the sure
   ones as they come; what's returned is the last word. */
async function spinesAfar(words, taken, live, get, land = () => {}){
  findRows(words);
  const cands = [], alone = [], best = () => settleSpines(untied(cands), taken);
  const found = l => { cands.push(...l); land(best().filter(c => c.m.who && !c.m.gone)); };
  await Promise.all(spineAsks(words, taken).slice(0, ASK_SPINES).map(qs => askSpine(qs, words, get, live, found, x => alone.push(x))));
  if(live()) await Promise.all(spineNames(words, [...taken, ...best()]).slice(0, ASK_NAMES).map(async ({ name }) => {
    const l = [];
    for(const x of await get(`author:"${name}"`, 100, 5) || []){
      const author = x.author_name.find(a => alike(plain(a).split(" ").pop(), name.split(" ")[1]));
      const c = author && docMatch({ ...x, author_name: [...new Set([author, ...x.author_name])] }, words);
      if(c) l.push(c);
    }
    if(l.length) found(l);
  }));
  const won = best();
  won.push(...settleSpines(alone, [...taken, ...won]));
  return won;
}
const lightBook = c => olToBook({ ...c.b.doc, title: c.b.title, author_name: [c.b.author] });
/* While the rest of the photo is still being read, a finished spine's questions can already go
   out. Only the answers are kept (the batch remembers them): the matching itself waits for all
   the words. */
function scout(strip, run, live){
  const words = strip.map(w => ({ ...w }));
  findRows(words);
  for(const qs of spineAsks(words, spinesHere(words))) askSpine(qs, words, (q, n, i, f) => docsFrom(run)(q, n, 9 + i, f), live, () => {}).catch(() => {});
}
/* The records behind books that came in on a light answer: subjects, ratings, a number. One
   question for all of them, asked once the list is up; without it they're simply plainer. */
async function dress(ids, keys){
  const all = ids.filter(id => S.extra[id] && keys.has(id)).slice(0, 40);
  if(!all.length) return;
  try {
    for(const x of await olDocs(`key:(${all.map(id => keys.get(id)).join(" OR ")})`, OL_FIELDS, all.length)){
      const id = all.find(id => keys.get(id) === x.key), b = S.extra[id];
      if(b){ const { title, author } = b; Object.assign(b, olToBook({ ...x, title, author_name: [author] }), { id }); }
    }
    if(all.some(id => known(id))){ rebuildProfile(); persist(); }
  } catch(e){}
}
/* Two of a writer's books that each fit with a word missing: no telling which, so neither. */
function untied(cands){
  return cands.filter(c => !c.m.gone || !cands.some(o => o !== c && o.m.gone && Math.abs(o.m.score - c.m.score) < 1 && spineTitle(o.b.title).join(" ") !== spineTitle(c.b.title).join(" ") && o.m.hits.some(h => c.m.hits.some(x => overlaps(h, x)))));
}

/* ---- a front cover ---- One book, lying flat, its name in the biggest type on the page. What
   else is printed there (subtitle, edition, the writer's other books) is smaller, and doesn't
   get a say. */
function coverType(words){
  const sure = words.filter(w => w.c >= 60 && !/\d/.test(w.n) && (lexicon().has(w.n) && w.n.length > 2 || SMALL_WORDS.has(w.n) || w.c >= 85 && w.n.length > 4));   // wood grain reads as "sss"
  if(sure.length < 2) return null;
  const hs = sure.filter(w => w.n.length > 2).map(w => w.h).sort((a, b) => b - a), top = hs[1] || hs[0], big = [];
  for(const w of sure.filter(w => w.h > top * .7 && w.h < top * 1.5).sort((a, z) => a.y - z.y || a.x0 - z.x0)) if(!big.some(b => overlaps(b, w))) big.push(w);
  const ys = words.map(w => w.y), tall = Math.max(...ys) - Math.min(...ys) + top;
  const rest = hs[Math.floor(hs.length / 2)];
  return big.length && big.length <= 9 && top > tall * .035 && (top > rest * 1.4 || sure.length < 14) ? { top, big } : null;
}
function coverMatch(book, words, { top, big }){
  const T = spineTitle(book.title), by = plain(book.author).split(" "), last = by[by.length - 1];
  const at = t => words.filter(w => alike(t, w.n) && w.c >= 40).sort((a, z) => z.h - a.h)[0];
  const say = T.filter(t => !SMALL_WORDS.has(t)), hits = say.map(at);
  if(!say.length || hits.some(h => !h) || hits.reduce((s, h) => s + h.h, 0) / hits.length < top * .45) return 0;
  if(last.length < 3 || !words.some(w => alike(last, w.n) && !hits.includes(w))) return 0;
  if(!big.every(w => SMALL_WORDS.has(w.n) || [...T, ...by].some(t => alike(t, w.n)))) return 0;   // the loudest words have to belong to it
  return say.length * 2 + hits.filter((h, i) => h.n === say[i]).length;
}
/* {id, fresh} for the one book on the cover, or null. */
async function coverBook(words, get){
  const type = coverType(words); if(!type) return null;
  const best = l => l.map(b => ({ b, s: coverMatch(b, words, type) })).filter(x => x.s).sort((a, z) => z.s - a.s || (z.b.ratings_count || 0) - (a.b.ratings_count || 0))[0]?.b;
  const own = best(CATALOG.filter(b => !isCompanion(b) && !isCompilation(b)));
  if(own) return { id: own.id, fresh: false };
  const say = type.big.filter(w => !SMALL_WORDS.has(w.n)).map(w => w.n);
  const names = spineNames(words, []).sort((a, z) => Math.max(...z.at.map(w => w.h)) - Math.max(...a.at.map(w => w.h))).slice(0, 4);
  for(const q of [...new Set([say.join(" "), ...names.map(n => `author:"${n.name}"`)])].filter(q => q.length > 3)){
    const hit = best((await get(q, 100) || []).flatMap(x => x.author_name.slice(0, 4).map(a => docBook(x, a))).filter(theBookItself));
    if(!hit) continue;
    return { ...adoptNew(olToBook({ ...hit.doc, author_name: [hit.author] })), key: hit.doc.key };
  }
  return null;
}
/* What we read but couldn't place, fit to show: whole words our shelves know, never noise. */
function spineScraps(words, taken){
  const nice = r => r.map(w => w.raw.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "")).map(x => x === x.toUpperCase() && x.length > 1 ? x.charAt(0) + x.slice(1).toLowerCase() : x).join(" ");
  const clean = w => /^[^\p{L}]*(?:\p{Lu}+|\p{Lu}?\p{Ll}+)[^\p{L}]*$/u.test(w.raw) && (SMALL_WORDS.has(w.n) || w.n.length > 3 && lexicon().has(w.n));
  const out = [];
  for(const r of spineRuns(words, 80)){
    while(r.length && /^(?:of|and|or|by|with|from|to|in|on|at|for|as)$/.test(r[0].n)) r.shift();
    if(r.length < 2 || !r.every(clean) || r.filter(w => !SMALL_WORDS.has(w.n)).length < 2 || SMALL_WORDS.has(r[r.length - 1].n)) continue;
    if(r.some(w => taken.some(t => onSpineOf(w, t.m)))) continue;
    const t = nice(r);
    if(!PUBLISHER_RE.test(t) && !out.some(x => x.toLowerCase().includes(t.toLowerCase()))) out.push(t);
  }
  return out.slice(0, 3);
}
/* An upright picture is as likely a screenshot of a list: its loose lines are read as titles. */
function uprightLines(words, taken){
  const lines = new Map();
  words.filter(w => !taken.some(t => onSpineOf(w, t.m))).forEach(w => lines.set(w.line, [...(lines.get(w.line) || []), w]));
  const seen = new Set();
  const texts = [...lines.values()].filter(l => l.reduce((s, w) => s + w.c, 0) / l.length >= 70
      && l.filter(w => w.n.length > 2 && lexicon().has(w.n)).length * 2 >= l.length)
    .map(l => [...new Set(l.map(w => w.raw))].join(" ").replace(/[|_~=\\]+/g, " ").replace(/\s{2,}/g, " ").trim())
    .filter(x => x.length > 3 && x.length <= 80 && /\s/.test(x) && (x.match(/\p{L}/gu) || []).length / x.length >= .6
      && !/[$€£]|\b\d+[.,]\d{2}\b|\bstars?\b|\brating/i.test(x))   // prices and ratings rows
    .filter(x => { const k = plain(x); return !seen.has(k) && seen.add(k); });
  return parseTitleLines(texts.slice(0, 20).join("\n"), 30);
}
const SHELF_SAY = "One shelf at a time, straight on, close enough that you could read the spines in the photo.";
const CLOSER = "A closer photo finds more: one shelf at a time, straight on.";
const NO_SPINES = "We couldn't read any spines in this shot.";
/* A button that opens the phone's photo picker and hands the file over. */
function photoPick(at, label, cls, got, id = ""){
  at.insertAdjacentHTML("beforeend", `<label class="btn photopick ${cls}">${label}<input type="file"${id ? ` id="${id}"` : ""} accept="image/*" hidden></label>`);
  at.lastElementChild.firstElementChild.onchange = e => { const f = e.target.files[0]; e.target.value = ""; if(f) got(f); };
}
function offerPhoto(at, afterApply){ photoPick(at, "Try another photo", "ghost", f => photoFlow(f, afterApply)); }
function photoSheet(inner){
  document.querySelectorAll(".sheet,.sheetveil").forEach(x => x.remove());
  const veil = document.createElement("div"); veil.className = "sheetveil";
  const d = document.createElement("div"); d.className = "sheet photosheet"; d.style.top = "auto";
  d.innerHTML = `<div class="grab"></div><button class="sheetx" aria-label="Close">×</button><div class="inner">${inner}</div>`;
  const shut = () => { veil.remove(); d.remove(); };
  d.querySelector(".sheetx").onclick = shut;
  app.append(veil, d);
  return { d, veil, shut };
}
/* Before the picker: how to take one we can read. */
function shelfSheet(afterApply){
  const { d, veil, shut } = photoSheet(`<span class="kicker">Photo of a shelf</span>
    <h2 class="h-display">Show us your books.</h2>
    <p class="muted" id="shelfsay">${SHELF_SAY}</p>
    <p class="muted">Add as many photos as you like. A front cover works too.</p>`);
  veil.onclick = shut;
  photoPick(d.querySelector(".inner"), "Choose a photo", "", f => photoFlow(f, afterApply), "shelffile");
}
const OCR_BAR = `<div class="ocrbar" aria-hidden="true"><i></i></div>`;
/* A photo's words, with a bar under .ocrbar filling as they come. Throws if it isn't a picture. */
async function readPhoto(file, d, live, run){
  const im = await loadPhoto(file);
  for(let i = 0; i < 40 && !SHELVED_ALL; i++) await new Promise(r => setTimeout(r, 150));   // our own shelves answer first, so they have to be up
  return ocrPhoto(im, p => { const bar = d.querySelector(".ocrbar:not(.lookbar) i"); if(bar) bar.style.width = Math.round(p * 100) + "%"; }, live, ws => scout(ws, run, live));
}
/* What the phone managed with the last photo, in one plain line. It's the only report a reader
   can send us from a phone, so it's kept for About as well. */
const RAN_KEY = "handed-photo-v1";
function ranLine(ran, n){
  if(!ran) return "";
  const t = [ran.tiles || ran.lost ? `Read ${ran.tiles} tile${ran.tiles === 1 ? "" : "s"} at up to ${Math.round(ran.px)}px${ran.small ? `, ${ran.small} made smaller` : ""}${ran.lost ? `, ${ran.lost} lost` : ""}.` : "Read no tiles.",
    n?.asked ? `${n.asked} search${n.asked === 1 ? "" : "es"}${n.asked > n.ok ? `, ${n.asked - n.ok} unanswered` : ""}.` : ""].filter(Boolean).join(" ");
  try { localStorage.setItem(RAN_KEY, t); } catch(e){}
  return t;
}
const lastRan = () => { try { return localStorage.getItem(RAN_KEY) || ""; } catch(e){ return ""; } };
const NO_READER = ["The reader didn't start on this device.", "Check your connection, close a few other apps, and try the photo again."];
/* The reading sheet. It becomes the "nothing there" page when that's how it went. */
async function photoFlow(file, afterApply){
  const { d, shut } = photoSheet(`<span class="kicker">Reading your photo</span>
    <h2 class="h-display">One sec. This runs on your device.</h2>
    <p class="muted">The photo stays on your phone. Words we read from it are looked up on Open Library. A full shelf can take a minute.</p>${OCR_BAR}`);
  const run = olRun(), live = () => d.isConnected;
  const nothing = (h, p, ran) => {
    run.stop();
    if(!live()) return;
    d.querySelector(".inner").innerHTML = `<h2 class="h-display">${h}</h2> <p class="muted">${p}</p>`;
    offerPhoto(d.querySelector(".inner"), afterApply);
    d.querySelector(".inner").insertAdjacentHTML("beforeend", `<p class="muted ranline">${ranLine(ran, run.n)}</p>`);
  };
  let ways;
  try { ways = await readPhoto(file, d, live, run); }
  catch(e){ nothing(...e.reader ? NO_READER : ["Couldn't open that image on this device.", "A photo or a screenshot works best."], e.ran); return; }
  if(!live()){ run.stop(); return; }   // closed while it read
  const NONE = [NO_SPINES, "Straight-on, good light, and close helps."];
  if(!ways.length){ nothing(...NONE, ways.ran); return; }
  shut();
  await matchPhoto(ways, afterApply, NONE, null, null, run);
}
/* The next photo of the same bookcase: its finds join the list that's already up, and whatever
   has been sorted so far stays sorted. */
async function nextPhoto(file, t, afterApply){
  t.more(null); t.title("Reading the next photo\u2026"); t.miss(""); t.seen(""); t.ran(""); t.d.querySelector(".kicker").textContent = "From your photos";
  const at = t.d.querySelector("#morephoto"), run = olRun();
  t.look(true);   // what's here can go in already; this photo's books will follow
  at.innerHTML = `<p class="muted">Reading the next photo\u2026</p>${OCR_BAR}`; showIn(at, "end");
  let ways = [], broken = null;
  try { ways = await readPhoto(file, t.d, () => t.live, run); }
  catch(e){ broken = e.reader ? NO_READER.join(" ") : "We couldn't open that image on this device."; ways.ran = e.ran; }
  if(!t.live){ run.stop(); return; }
  at.innerHTML = "";
  await matchPhoto(ways, afterApply, [NO_SPINES, CLOSER], t, broken, run);
}
/* A count of spines, said the way a person would after a glance. */
const about = n => n < 10 ? n : n < 20 ? n - n % 2 : n - n % 5;
const MATCH_MS = 20000, LANDED_MS = 5000, MATCH_MAX = 35000;   // for the whole of the matching; a find near the end buys a little more
/* From words to books, on the sheet. It has two states, looking and finished, and the clock
   sees to it that the first always turns into the second, whatever Open Library does. */
async function matchPhoto(ways, afterApply, none, t = null, broken = null, run = olRun()){
  const again = !!t, LOOK = "Matching what we read\u2026";
  t ??= triageSheet({ kicker:"From your photo", title: LOOK, from:"your shelf photo", own: true, after: afterApply });
  t.title(LOOK); t.look(true); run.arm();
  const before = t.count(), hits = new Set(), keys = new Map(), scraps = [], strips = new Set(), get = docsFrom(run), t0 = Date.now();
  let end = t0 + MATCH_MS, cut = false, over = false, cover = false, halt;
  const halted = new Promise(r => halt = r), live = () => t.live && !over && !cut;
  const say = () => t.title(hits.size ? `Matched ${hits.size} so far\u2026` : LOOK);
  const tick = () => {
    if(t.live && Date.now() < end){ t.bar((Date.now() - t0) / (end - t0)); return; }
    clearInterval(clock); cut = true; run.stop(); halt();
  };
  const clock = setInterval(tick, 200); t.bar(0);
  const put = (it, afar) => {
    if(over || !t.live) return;
    const n = t.count(); t.add(it); hits.add(it.id); say();
    if(afar && !cut && t.count() > n) end = Math.max(end, Math.min(Date.now() + LANDED_MS, t0 + MATCH_MAX));
  };
  const bring = c => { const it = adoptNew(lightBook(c)); keys.set(it.id, c.b.doc.key); put(it, true); return it.id; };
  const work = async () => {
    await breath();
    if(ways.length && ways.every(w => w.flat)) for(const { words } of ways){
      const type = coverType(words); if(!type) continue;
      const book = await coverBook(words, (q, n) => get(q, n));
      if(book){ if(book.key) keys.set(book.id, book.key); put(book); cover = true; return; }   // one book, face up
    }
    // our own shelves know some of them at once; the rest are asked for
    const jobs = [];
    for(const way of ways){
      if(way.flat && ways.every(w => w.flat) && coverType(way.words)) continue;   // a cover we can't place: its small print names other books
      way.words.forEach(w => { if(w.strip && w.c >= 75 && w.n.length > 3) strips.add(w.strip); });
      const mine = spinesHere(way.words), along = way.deg === 270 ? -1 : 1;   // left to right along the shelf, top to bottom down a pile
      mine.sort((a, z) => along * (a.m.hits[0].y - z.m.hits[0].y)).forEach(({ b }) => put({ id: b.id }));
      jobs.push({ ...way, mine, along });
      await breath();
    }
    await Promise.all(jobs.map(async ({ deg, words, mine, along }) => {
      const came = new Map();   // fingerprint of a book that came in early, and its row
      const far = await spinesAfar(words, mine, live, get, list => list.forEach(c => { const f = fpOf({ title: c.b.title, author: c.b.author }); if(live() && !came.has(f)) came.set(f, bring(c)); }));
      if(over) return;
      const last = new Set(far.map(c => fpOf({ title: c.b.title, author: c.b.author })));
      came.forEach((id, f) => { if(!last.has(f) && t.take(id)){ hits.delete(id); say(); } });   // a better fit for that spine turned up
      far.sort((a, z) => along * (a.m.hits[0].y - z.m.hits[0].y)).forEach(c => { if(!came.has(fpOf({ title: c.b.title, author: c.b.author }))) bring(c); });
      const taken = [...mine, ...far];
      if(!deg && !words.some(w => w.strip)) await Promise.all(uprightLines(words, taken).map(async ln => { let got = null; try { got = await matchLine(ln, run); } catch(e){} if(got) put(got, true); }));
      scraps.push(...spineScraps(words, taken));
    }));
  };
  try { await Promise.race([work(), halted.then(() => new Promise(r => setTimeout(r, 1500)))]); }   // stopped, it has a moment to hand over what it has
  catch(e){}
  over = true; clearInterval(clock); run.stop();
  const ids = [...hits];
  if(!t.live){ dress(ids.filter(known), keys); return; }   // closed while it looked: nothing more to say
  const n = t.count(), got = n - before, m = hits.size, deaf = run.n.dead > 0 && !run.n.ok, short = !deaf && (cut || run.n.dead > 2);
  const has = t.titles().map(plain), miss = [...new Set(scraps)].filter(x => !has.some(y => y.includes(plain(x)) || plain(x).includes(y))).slice(0, 3);
  const N = !cover && ways.seen >= Math.max(3, m) ? Math.max(m, about(ways.seen)) : 0, gap = N ? N - m >= 2 && m < N * .85 : m < 3 && !cover || strips.size > 2 * m;
  t.bar(null); t.look(false);
  t.title(!n ? miss.length || N || deaf || short ? "We couldn't place any of these." : none[0] : again ? got ? `${got} more. That makes ${n}.` : "Nothing new in that one." : `We found ${n} book${n > 1 ? "s" : ""}.`);
  t.seen(N ? `We can see about ${N} spines. We matched ${m || "none"}.${gap && n ? " " + CLOSER : ""}` : "");
  t.miss([miss.length ? `No luck with: ${miss.join(", ")}.` : m && (gap || short) ? "No luck with the others this time." : "",
    deaf ? "Open Library isn't answering, so this is only what we carry." : short ? "Open Library was slow, so the same photo may find more on a second try." : "",
    broken || (!n ? none[1] : gap && !N ? CLOSER : "")].filter(Boolean).join(" "));
  t.ran(ranLine(ways.ran, run.n));
  if(!n){ t.d.style.top = "auto"; t.more(f => photoFlow(f, afterApply), "Try another photo"); }
  else t.more(f => nextPhoto(f, t, afterApply));
  t.ready();
  if(again) showIn(got ? t.d.querySelectorAll(".trow")[before] : t.d.querySelector("#missline"), "center");
  dress(ids, keys);
}

/* ---------- barcode scan ----------
   Two halves that don't know about each other: decodeFrame() turns any picture into an ISBN,
   and scanFlow() points a camera at it. Phones with a barcode reader of their own use that;
   the rest get the vendored zxing-wasm (about 1 MB, fetched on first use). */
let zxingP = null, nativeP = null;
function loadZxing(){
  return zxingP ??= new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "vendor/zxing/zxing-reader.js";
    s.onload = () => {
      const V = new URL("vendor/zxing/", location.href).href;
      ZXingWASM.prepareZXingModule({ overrides: { locateFile: f => V + f }, fireImmediately: true })
        .then(() => res(ZXingWASM)).catch(rej);
    };
    s.onerror = () => rej(new Error("barcode runtime failed to load"));
    document.head.appendChild(s);
  }).catch(e => { zxingP = null; throw e; });
}
const nativeReader = () => nativeP ??= (async () => {
  try { return "BarcodeDetector" in window && (await BarcodeDetector.getSupportedFormats()).includes("ean_13") ? new BarcodeDetector({ formats: ["ean_13"] }) : null; }
  catch(e){ return null; }
})();
/* A book's barcode: thirteen digits, 978 or 979, and a check digit that adds up. */
function isbnFrom(code){
  const v = String(code || "").replace(/\D/g, "");
  return /^97[89]\d{10}$/.test(v) && [...v].reduce((s, c, i) => s + +c * (i % 2 ? 3 : 1), 0) % 10 === 0 ? v : null;
}
const FRAME_W = 1280;
/* A video, canvas or image in; an isbn13 or null out. Throws only if no reader could be loaded. */
async function decodeFrame(src){
  const w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height;
  if(!w || !h) return null;
  const nat = await nativeReader();
  if(nat){
    try { return (await nat.detect(src)).map(c => isbnFrom(c.rawValue)).find(Boolean) || null; }
    catch(e){ nativeP = Promise.resolve(null); }   // some phones promise a reader and don't have one
  }
  const Z = await loadZxing(), k = Math.min(1, FRAME_W / Math.max(w, h));
  const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(src, 0, 0, c.width, c.height);
  const got = await Z.readBarcodes(g.getImageData(0, 0, c.width, c.height), { formats: ["EAN13"], tryHarder: true, maxNumberOfSymbols: 4 });
  return got.filter(x => x.isValid !== false).map(x => isbnFrom(x.text)).find(Boolean) || null;
}
/* {id, fresh} for an ISBN, null when nobody knows it. Throws when Open Library can't be asked. */
async function bookByIsbn(isbn){
  const own = CAT_ISBN.get(isbn);
  if(own) return { id: own.id, fresh: false };
  const doc = (await olDocs("isbn:" + isbn, OL_FIELDS, 1))[0];
  return doc ? adoptNew({ ...olToBook(doc), isbn13: isbn }) : null;   // the copy in their hand, not whichever edition came first
}
const SCAN_SAY = "Hold the barcode on the back cover inside the frame.";
const SCAN_HINT = "Nothing yet. Move a little closer, find some light, and hold it steady.";
const SCAN_HINT_MS = 8000;
/* The sheet stays up after a find: the real job is a whole shelf, one book after another. */
async function scanFlow(){
  document.querySelectorAll(".sheet,.sheetveil").forEach(x => x.remove());
  const veil = document.createElement("div"); veil.className = "sheetveil";
  const d = document.createElement("div"); d.className = "sheet scansheet"; d.style.top = "7%";
  d.innerHTML = `<div class="grab"></div><button class="sheetx" aria-label="Close">×</button>
    <div class="inner"><span class="kicker">Scan a barcode</span>
      <div class="finder"><video class="scanvid" autoplay playsinline muted></video><i aria-hidden="true"></i></div>
      <p class="muted" id="scansay" role="status">${SCAN_SAY}</p>
      <div id="scanhit"></div>
      <p class="muted" id="scancount"></p>
    </div>`;
  let stream = null, busy = false, added = 0, since = Date.now(), last = "";
  const $ = q => d.querySelector(q), say = t => { $("#scansay").textContent = t; };
  const stop = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; };
  const close = () => { stop(); veil.remove(); d.remove(); };
  veil.onclick = close; $(".sheetx").onclick = close;
  app.append(veil, d);
  const noCamera = why => {
    stop(); d.classList.add("nocam"); say(why);
    $("#scanhit").innerHTML = `<p class="muted" id="shelfsay">${SHELF_SAY}</p>`;
    photoPick($("#scanhit"), "Use a shelf photo", "ghost", f => { close(); photoFlow(f, repaintHere); });
  };
  const next = () => { $("#scanhit").innerHTML = ""; d.classList.remove("hit"); say(added ? "Ready for the next one." : SCAN_SAY); since = Date.now(); busy = false; };
  const show = ({ id, fresh }) => {
    const b = BY[id], read = readSet().has(id), saved = S.saved.includes(id), down = (S.dnf || []).includes(id);
    let own = true;
    d.classList.add("hit"); say("Is this the one?");
    $("#scanhit").innerHTML = `<div class="rowb trow">${cover(b)}<div class="ri"><div class="t">${esc(b.title)}</div>
        <div class="sub nw">${esc(b.author)}${b.year ? " · " + yearN(b.year) : ""}</div>
        ${read || saved || S.reading[id] || down ? `<div class="sub offnote">${read ? "You've read this one." : saved ? "On your saved list." : S.reading[id] ? "You're reading this one." : "You set this one down."}</div>` : ""}
        <button class="owntog" aria-pressed="true">${HOME_SVG}<span>On your shelf at home</span></button></div></div>
      <div class="scanacts">${read ? `<button class="btn" data-k="own">Got it</button>`
        : `<div class="slimbar" role="group" aria-label="What is it to you?">${addBtn("read", "Read it", `data-k="read"`)}${addBtn("now", "Reading it", `data-k="now"`, !!S.reading[id])}${addBtn("want", saved ? "Saved" : "Save it", `data-k="want"`, saved)}</div>`}
        <button class="btn quiet" data-k="skip">Not this one</button></div>`;
    const sn = shelfMemo(id), done = msg => {
      setOwned(id, own); persist(); added++;
      $("#scancount").textContent = `${added} book${added > 1 ? "s" : ""} scanned.`;
      next(); repaintHere(); sayUndo(msg, sn);
    };
    $(".owntog").onclick = e => { own = !own; e.currentTarget.setAttribute("aria-pressed", String(own)); };
    $("#scanhit").querySelectorAll("[data-k]").forEach(x => x.onclick = () => {
      if(x.dataset.k === "skip"){ if(fresh && !known(id)){ delete S.extra[id]; delete BY[id]; } next(); }
      else if(x.dataset.k === "own") done(`${shortT(b.title)}: noted.`);
      else if(x.dataset.k === "now"){
        if(!S.reading[id]) startReading(id);
        done(`${shortT(b.title)} is in Reading.`);
      }
      else if(x.dataset.k === "want"){
        dropFromDeck(id); keepLive(id);
        if(!saved && !S.reading[id]){ leaveLists(id); S.saved.push(id); S.savedMeta[id] = { d: Date.now(), m: "a barcode" }; rebuildProfile(); }
        done(`${shortT(b.title)} is saved.`);
      }
      else {
        say("How was it?");
        $(".scanacts").innerHTML = Object.entries({ loved:"Loved it", fine:"It was fine", nope:"Not for me", dnf:"Couldn't finish it" })
          .map(([k, t]) => `<button class="btn ${k === "dnf" ? "quiet" : "ghost"}" data-t="${k}">${t}</button>`).join("");
        $(".scanacts").querySelectorAll("[data-t]").forEach(y => y.onclick = () => {
          markRead(b, y.dataset.t);
          done(y.dataset.t === "dnf" ? "Noted. We won't deal it again." : `${shortT(b.title)} is on your shelf.`);
        });
      }
    });
  };
  /* A printing nobody has catalogued yet: the book itself is known, so ask for it by name.
     The camera waits; whatever they pick goes through the same Read it / Save it. */
  const byTitle = () => {
    d.classList.add("hit"); say("Nobody we know has this barcode. What's on the cover?");
    $("#scanhit").innerHTML = `<input id="scanq" type="text" enterkeyhint="search" autocomplete="off" class="searchin" aria-label="Title or author" placeholder="Title, author or both">
      <div class="rows" id="scanres"></div><button class="btn quiet" id="scanon">Back to scanning</button>`;
    const q = $("#scanq"), res = $("#scanres"); let t = null, turn = 0;
    $("#scanon").onclick = () => { turn++; clearTimeout(t); next(); };
    const row = (b, take) => {
      const r = document.createElement("button"); r.className = "rowb"; r.type = "button";
      r.innerHTML = `${cover(b)}<span class="ri"><span class="t">${esc(b.title)}</span><span class="sub">${esc(b.author)}${b.year ? " · " + yearN(b.year) : ""}</span></span>`;
      r.onclick = () => { turn++; clearTimeout(t); q.blur(); show(take()); };
      res.appendChild(r);
    };
    q.oninput = () => {
      clearTimeout(t); const v = q.value.trim(), mine = ++turn;
      if(v.length < 3){ res.innerHTML = ""; return; }
      t = setTimeout(async () => {
        res.innerHTML = "";
        const shown = new Set();
        localSearch(v).slice(0, 4).forEach(b => { shown.add(fpOf(b)); row(b, () => ({ id: b.id, fresh: false })); });
        const wait = document.createElement("p"); wait.className = "muted"; wait.textContent = "Checking the wider stacks…"; res.appendChild(wait);
        let books = null;
        try { books = await olSearch(v); } catch(e){ if(e.name === "AbortError") return; }
        if(mine !== turn || !res.isConnected) return;
        wait.remove();
        (books || []).filter(b => !shown.has(fpOf(b)) && shown.add(fpOf(b))).slice(0, 5).forEach(b => row(b, () => adoptNew(b)));
        if(!res.children.length){ const p = document.createElement("p"); p.className = "muted"; p.textContent = books ? "Nobody we know has that one either. Check the spelling, or keep scanning." : "Open Library isn't answering. Try it again in a moment."; res.appendChild(p); }
      }, 350);
    };
    q.focus({ preventScroll: true });
  };
  const found = async isbn => {
    busy = true; last = isbn; say("Got it. Looking it up…");
    let hit = null;
    try { hit = await bookByIsbn(isbn); }
    catch(e){ if(d.isConnected){ last = ""; next(); say("Read the barcode, but Open Library isn't answering. Try it again in a moment."); } return; }
    if(!d.isConnected) return;
    if(hit) show(hit);
    else byTitle();
  };
  if(!navigator.mediaDevices?.getUserMedia){ noCamera("This browser won't share its camera. A photo of the shelf works too."); return; }
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false }); }
  catch(e){
    if(d.isConnected) noCamera(e?.name === "NotAllowedError" ? "The camera is switched off for Handed. You can allow it in your browser's settings, or use a photo of the shelf."
      : "We couldn't open a camera here. A photo of the shelf works too.");
    return;
  }
  if(!d.isConnected){ stop(); return; }
  const video = $("video"); video.srcObject = stream; video.play?.().catch(() => {});
  since = Date.now();
  while(d.isConnected && stream){
    if(!busy){
      let isbn = null;
      try { isbn = await decodeFrame(video); }
      catch(e){ if(d.isConnected) noCamera("The barcode reader didn't load. Check your connection, or use a photo of the shelf."); return; }
      if(!isbn && !busy && Date.now() - since > 1500) last = "";   // the last book has left the frame: the same one may come back
      if(isbn && isbn !== last && d.isConnected && !busy) found(isbn);
      else if(isbn) since = Math.max(since, Date.now() - 1000);
      else if(!busy && Date.now() - since > SCAN_HINT_MS) say(SCAN_HINT);
    }
    await new Promise(r => setTimeout(r, 220));
  }
  stop();   // the sheet went away under us: let go of the camera
}

/* ---------- say your shelf ----------
   The fourth door: a reader says their titles out loud, one after another, and we write them down.
   hearShelf() is the whole of the understanding and touches nothing: words in, books out. It's run
   again over everything heard each time a word comes in, so a better hearing of a phrase replaces
   the worse one. "|" in the words is a pause. Only a book we're sure of is written down; anything
   less is asked about ("did you mean"), and what we can't place is shown and never dropped. */
const ONES = ["zero","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve","thirteen","fourteen","fifteen","sixteen","seventeen","eighteen","nineteen"];
const TENS = ["","","twenty","thirty","forty","fifty","sixty","seventy","eighty","ninety"];
/* A number the way it's said: 1984 and "nineteen eighty four" have to meet somewhere. */
function saidNum(d){
  const n = +d, two = n => n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : "");
  if(d.length > 1 && d[0] === "0" || n >= 1e6) return d;
  if(n < 100) return two(n);
  if(n % 1000 === 0) return saidNum(String(n / 1000)) + " thousand";
  if(n >= 2000 && n < 2010) return "two thousand " + two(n % 100);
  const h = Math.floor(n / 100), r = n % 100;
  return n >= 1e4 ? d : r ? `${two(h)} ${r < 10 ? "oh " : ""}${two(r)}` : two(h) + " hundred";
}
const ear = s => normT(String(s ?? "").replace(/['\u2019]/g, "").replace(/&/g, " and ").replace(/(\d),(?=\d{3})/g, "$1")).replace(/\b\d+\b/g, saidNum);
/* The same word as it might be heard from someone who says "ze" for "the" and "wery" for "very". */
const asSaid = s => s.replace(/ /g, "").replace(/th|d/g, "t").replace(/ph/g, "f").replace(/c(?=[eiy])/g, "s").replace(/ck|c|q/g, "k").replace(/z/g, "s").replace(/w/g, "v").replace(/[ae][iy]/g, "e").replace(/y/g, "i")
  .replace(/(?!^)h/g, "").replace(/(.)\1+/g, "$1").replace(/(?!^)e$/, "");
const bareEar = t => t.replace(/^(?:the|an?) (?=.)/, "");
/* Talk that isn't titles. */
const CHAT = new Set(("um umm uh uhm er erm ah oh hmm mm okay ok so well yeah yes no right then next also plus after before that this these those there theres heres here i ive im id me my mine you your we us he she they them read reading reads loved love liked like enjoyed finished " +
  "have had has got get own do did does done dont didnt cant couldnt remember think thought know mean maybe probably guess say said see let lets look looking another other more one ones first second third last book books title titles called name named author written series really very quite pretty just " +
  "some few lot lots all both again what whats was were which who when where how about because but if be been would could should will can now still already too actually basically anyway wait hang sorry thinking heard bought started thing things stuff bunch couple favorite favourite great good shelf can please") .split(" "));
const meat = t => t.filter(w => !SMALL_WORDS.has(w) && !CHAT.has(w));   // the words that carry a title
const SEPS = new Set(["then", "next", "also", "plus"]);
const fame = b => b.ratings_count || (CURATED.has(b.id) ? 5e5 : 0);   // a premium book with no count is newer than the snapshot, not unknown
let EARS = null;
function earIndex(){
  if(EARS && EARS.n === CATALOG.length) return EARS;
  const by = new Map(), all = [];
  for(const b of CATALOG){
    if(isCompilation(b) || isCompanion(b)) continue;
    const forms = new Set([b.title, String(b.title).replace(/\s*\([^)]*\)\s*$/, ""), String(b.title).split(":")[0].replace(/\s*\([^)]*\)\s*$/, "")].map(t => bareEar(ear(t))).filter(Boolean));
    for(const f of forms){ (by.get(f) || by.set(f, []).get(f)).push(b); const raw = f.replace(/ /g, ""); all.push({ f, raw, ph: asSaid(f), b }); }
  }
  for(const l of by.values()) l.sort((a, z) => fame(z) - fame(a));
  return EARS = { n: CATALOG.length, by, all, near: new Map() };
}
const closeness = (a, b) => { const m = Math.max(a.length, b.length); return m ? 1 - editDist(a, b) / m : 0; };
/* Is this how that name was said? Any one of the spoken words may be the surname. */
const nameHeard = (said, author) => { const last = ear(author).split(" ").pop() || ""; return last.length > 1 && said.some(w => w === last || w.length > 2 && Math.max(closeness(w, last), closeness(asSaid(w), asSaid(last))) >= .7); };
/* Everything a phrase could be, best first: [{b, s}], one entry a book. */
function soundsLike(seg){
  const { all, near } = earIndex(), q = bareEar(seg), had = near.get(q); if(had) return had;
  const raw = q.replace(/ /g, ""), ph = asSaid(q), best = new Map(), words = q.split(" "), core = meat(words);
  for(const e of all){
    const gap = Math.abs(e.raw.length - raw.length) / Math.max(e.raw.length, raw.length);
    let s = 0;
    if(gap <= .38){
      s = closeness(raw, e.raw); if(s > .3 && s < 1) s = Math.max(s, closeness(ph, e.ph) - .01);
      // a long title can agree nearly everywhere and differ in the one word that matters
      if(s < .93 && s > .6 && meat(e.f.split(" ")).some(w => !words.some(x => Math.max(closeness(x, w), closeness(asSaid(x), asSaid(w))) >= .5) && !raw.includes(w))) s = Math.min(s, .7);
    }
    if(s < .7 && core.length > 1 && e.f.startsWith(q + " ")) s = .7;   // "harry potter": the start of several
    if(s >= .62 && s > (best.get(e.b)?.s || 0)) best.set(e.b, { b: e.b, s });
  }
  const out = [...best.values()].sort((a, z) => z.s - a.s || fame(z.b) - fame(a.b)).slice(0, 8);
  if(near.size > 800) near.clear();
  near.set(q, out); return out;
}
/* A phrase that only describes: "the one about the man on Mars", "the Ishiguro one". */
function recalled(words){
  const w = meat(words).filter(x => x.length > 2); if(!w.length) return [];
  const root = x => x.replace(/(?:ies|es|s|ing|ed)$/, ""), ask = [...new Set(w.map(root))], out = [], ix = earIndex();
  ix.about ||= CATALOG.filter(b => !isCompilation(b) && !isCompanion(b)).map(b => ({ b, title: new Set(ear(b.title).split(" ").map(root)), rest: new Set(ear([b.hook, b.sell, ...(b.tags || [])].filter(Boolean).join(" ")).split(" ").map(root)) }));
  const rare = new Map(ask.map(x => [x, Math.log10(ix.about.length / (1 + ix.about.filter(t => t.title.has(x) || t.rest.has(x)).length))]));   // "man" is in half the shop, "circus" isn't
  for(const t of ix.about){
    const byHim = nameHeard(w, t.b.author), hits = ask.filter(x => t.title.has(x) || t.rest.has(x));
    if(byHim || hits.length > 1 && hits.length >= ask.length * .6 && hits.reduce((a, x) => a + rare.get(x), 0) >= 4.5) out.push([(byHim ? 6 : 0) + hits.reduce((a, x) => a + rare.get(x) * (t.title.has(x) ? 1.5 : 1), 0) + Math.log10(fame(t.b) + 1) * .1, t.b]);
  }
  return out.sort((a, z) => z[0] - a[0]).slice(0, 2).map(x => x[1]);
}
const MORE_TO_COME = new Set(["of", "in", "on", "for", "to", "at", "from", "with", "as"]);   // a title that runs on into one of these isn't over
const DESCRIBES = /\b(?:the |that )?(?:one|book) (?:about|with|where)\b|\b(?:the|that) \w+(?: \w+)? one$/;
/* Which of several books under one title: the famous one if it's well ahead, otherwise we ask. */
const pickOne = l => { const other = l.find(b => normT(b.author) !== normT(l[0].author)); return !other || fame(l[0]) >= 5 * Math.max(1, fame(other)) ? { b: l[0] } : { maybe: l.slice(0, 3) }; };
/* One phrase, on its own merits. */
function hearPhrase(words){
  const clean = w => { let a = 0, z = w.length; while(a < z && (CHAT.has(w[a]) || w[a] === "and" || w[a] === "by")) a++; while(z > a && (CHAT.has(w[z - 1]) || w[z - 1] === "and")) z--; return w.slice(a, z); };
  const core = clean(words), say = core.join(" ");
  if(!meat(core).length) return null;   // only talk
  if(DESCRIBES.test(words.join(" "))) return { say: words.join(" "), maybe: recalled(words), told: true };
  const at = core.indexOf("by"), name = at > 0 && at < core.length - 1 ? core.slice(at + 1) : null;
  const tries = [words, core, ...(name ? [core.slice(0, at)] : [])].filter(t => meat(t).length).map(t => [t, soundsLike(t.join(" "))]);
  let [said, l] = tries.reduce((a, t) => (t[1][0]?.s || 0) > (a[1][0]?.s || 0) ? t : a);
  const withName = name && said.length < core.length ? name : null;
  if(withName){ const his = l.filter(x => nameHeard(withName, x.b.author)); if(!his.length) return { say, title: said.join(" "), by: withName.join(" "), maybe: l.filter(x => x.s >= .8).slice(0, 2).map(x => x.b) }; l = his; }
  const [one, two] = l, size = bareEar(said.join(" ")).replace(/ /g, "").length;
  if(one && one.s >= (withName ? .76 : size < 11 ? .9 : .84) && (size >= 5 || withName)){
    const same = l.filter(x => one.s - x.s < .05 && x.b !== one.b && stripTitle(x.b.title) === stripTitle(one.b.title)), rival = l.find(x => one.s - x.s < .05 && stripTitle(x.b.title) !== stripTitle(one.b.title));
    if(!rival && (size >= 8 || withName || one.s === 1)){ const p = pickOne([one.b, ...same.map(x => x.b)].sort((a, z) => fame(z) - fame(a))); return p.b ? { say, b: p.b, s: one.s } : { say, maybe: p.maybe }; }
  }
  return { say, title: said.join(" "), by: withName ? withName.join(" ") : "", maybe: l.filter(x => x.s >= .66 && one.s - x.s < .12).slice(0, 3).map(x => x.b), s: one?.s || 0 };
}
/* text: everything heard, "|" for a pause, "~" where the words still being spoken begin.
   Returns what was said, in order: {say, b} a book we're sure of, {say, maybe} some it might be
   (none, if the phrase is a stranger to us). Nothing under "~" is judged until it's been said out. */
function hearShelf(text){
  const { by } = earIndex(), T = [];
  for(const part of String(text || "").replace(/[.,;:!?\n]+/g, " | ").split(/([|~])/)) part === "|" || part === "~" ? T.push(part) : T.push(...ear(part).split(" ").filter(Boolean));
  const open = T.indexOf("~"), edge = open < 0 ? Infinity : open; if(open >= 0) T.splice(open, 1);
  const out = [], run = [];   // run: words no title has claimed yet
  const wall = i => i < 0 || i >= T.length || T[i] === "|";
  const settle = () => {
    const parts = []; let cur = [];
    run.forEach(w => { if(w === "|"){ parts.push(cur); cur = []; } else cur.push(w); }); parts.push(cur); run.length = 0;
    const phrases = parts.filter(p => p.length);
    for(let i = 0; i < phrases.length; i++){
      const one = hearPhrase(phrases[i]);
      if(!one?.b && phrases[i + 1]){   // a breath in the middle of a title
        const two = hearPhrase([...phrases[i], ...phrases[i + 1]]);
        if(two?.b && !hearPhrase(phrases[i + 1])?.b){ out.push(two); i++; continue; }
      }
      if(!one) continue;
      if(one.b || one.told){ out.push(one); continue; }
      // not one title, then: perhaps several, run together
      const cut = (w, at) => { const l = [[]]; w.forEach(x => at(x) ? l.push([]) : l[l.length - 1].push(x)); return l.filter(x => x.length).map(hearPhrase).filter(Boolean); };
      const seps = cut(phrases[i], w => SEPS.has(w)), ands = cut(phrases[i], w => SEPS.has(w) || w === "and");
      if(ands.length > 1 && ands.every(x => x.b)) out.push(...ands); else if(seps.length > 1) out.push(...seps); else out.push(one);
    }
  };
  for(let i = 0; i < T.length;){
    if(T[i] === "|"){ run.push("|"); i++; continue; }
    let hit = null;
    for(let n = Math.min(16, T.length - i); n > 0 && !hit; n--){
      const w = T.slice(i, i + n), br = w.indexOf("|"), end = i + n;
      if(w[n - 1] === "|" || br !== w.lastIndexOf("|") || i < edge && end > edge && end > T.length - 3 || i >= edge && end > T.length - 3) continue;
      const words = br < 0 ? w : w.filter(x => x !== "|"), form = bareEar(words.join(" ")), l = by.get(form);
      if(!l) continue;
      const m = meat(form.split(" "));
      if(br >= 0 && (m.length < 2 || by.has(bareEar(w.slice(0, br).join(" "))) && by.has(bareEar(w.slice(br + 1).join(" "))))) continue;
      const before = i - 1, lead = run.slice(run.lastIndexOf("|") + 1), mere = /^(?:is|was)$/.test(T[before]) && /^(?:it|this|that|he|she|which)$/.test(T[before - 1]) && T[before - 2] !== "after";
      const free = (!meat(lead).length || /^(?:read|finished|loved)$/.test(T[before])) && !mere;   // nothing but talk in front of it: "pass me the salt" isn't a book, and "it was wild" isn't either
      if(MORE_TO_COME.has(T[end]) && ![2, 3, 4, 5, 6].some(k => by.has(bareEar(T.slice(end, end + k).join(" ")))) || MORE_TO_COME.has(T[before]) && run.length > 1 && meat([run[run.length - 2]]).length) continue;
      const after = wall(end) || T[end] === "and" || T[end] === "by" || SEPS.has(T[end]) || CHAT.has(T[end]);
      if(m.length < 2){
        if(i >= edge) continue;
        if(m.length === 0){   // "It", "You", "Next": only when that's all that was said, and then we ask
          if(wall(before) && wall(end) && br < 0) hit = { n, l, ask: true };
          continue;
        }
        const leads = T[before] === "and" || SEPS.has(T[before]) || T[before] === "called" || /^(?:is|was)$/.test(T[before]) && !mere;   // "the next one is Beloved"
        const named = nameHeard(T.slice(end, end + 3).filter(x => x !== "|"), l[0].author);
        if(!named && !((free || leads) && after && (wall(before) || wall(end) || leads || SEPS.has(T[end]) || T[end] === "and" || T[end] === "by"))) continue;
      }
      hit = { n, l };
    }
    if(!hit){ run.push(T[i++]); continue; }
    settle();
    const say = T.slice(i, i + hit.n).filter(x => x !== "|").join(" "); i += hit.n;
    // and who wrote it, if they said
    let j = i, his = null; const by2 = T[j] === "by"; if(by2) j++;
    if(!by2 && T[j] === "|"){   // the writer, after a breath
      const nx = T.indexOf("|", j + 1), only = T.slice(j + 1, nx < 0 ? T.length : nx).filter(x => x !== "by"), l = only.length && only.length < 5 && j < edge ? hit.l.filter(b => ear(b.author) === only.join(" ")) : [];
      if(l.length){ out.push({ say, b: l[0], s: 1 }); i = nx < 0 ? T.length : nx; continue; }
    }
    const names = []; while(j + names.length < T.length && names.length < 4 && T[j + names.length] !== "|" && !SEPS.has(T[j + names.length]) && T[j + names.length] !== "and") names.push(T[j + names.length]);
    for(let k = 1; k <= names.length && !his; k++){ const l = hit.l.filter(b => by2 ? nameHeard([names[k - 1]], b.author) : ear(b.author).split(" ").pop() === names[k - 1] && (k === 1 || ear(b.author).split(" ").includes(names[0]))); if(l.length) his = { l, k }; }
    if(his){ out.push({ say, b: his.l[0], s: 1 }); i = j + his.k; }
    else if(by2 && names.length && i < edge){ out.push({ say: `${say} by ${names.join(" ")}`, title: say, by: names.join(" "), maybe: hit.l.slice(0, 2) }); i = j + names.length; }
    else { const p = pickOne(hit.l); out.push(p.b && !hit.ask ? { say, b: p.b, s: 1 } : { say, maybe: p.maybe || [p.b] }); }
  }
  if(edge === Infinity) settle();
  else { const cut = run.lastIndexOf("|"); run.length = Math.max(0, cut); settle(); }
  const seen = new Set();
  return out.filter(x => { const k = x.b ? x.b.id : "?" + x.say; if(seen.has(k)) return false; seen.add(k); return true; });
}
/* A phrase we don't carry, asked of Open Library. Sure only when the writer was named and agrees, or
   the title is near enough exact and plenty of people have read it. */
async function askVoice(x, run){
  const title = x.title || x.say, words = title.split(" ");
  if(x.told || words.length > 8 || !meat(words).length) return null;
  const got = (await olSearch(title + (x.by ? " " + x.by : ""), { limit: 6, run })).filter(b => !b.knock && !NOT_THE_BOOK.test(b.title));
  const fit = got.filter(b => isAsked(b, title, ""));
  const named = x.by && fit.find(b => nameHeard(x.by.split(" "), b.author)); if(named) return { b: named };
  const known = !x.by && meat(words).length > 1 && fit.find(b => bareEar(ear(b.title.split(":")[0])) === bareEar(title) && (b.ratings_count || 0) >= 20); if(known) return { b: known };
  const near = [...fit, ...got.filter(b => closeness(asSaid(bareEar(ear(b.title.split(":")[0]))), asSaid(bareEar(title))) >= .6)];
  return near.length ? { maybe: [...new Set(near)].slice(0, 2) } : null;
}

const VOICE_SAY = "Your browser does the listening, and most send the sound to their maker, usually Apple or Google, to turn it into words. We never get the recording.";
const VOICE_CUT = 900, VOICE_LATE = 1500, VOICE_MS = 20000, VOICE_HINT = 9000;
/* The browser's listener, kept going. It stops by itself after a silence, so it's started again until
   we say; when it can't be, the reader is told. on.text(words), on.state("on"|"paused"|"denied", why). */
function listener(on){
  const SRC = speechCtor();
  let rec = null, want = false, past = "", now = "", quick = 0, born = 0, got = false, cutT = null;
  const tell = () => on.text([past, now].filter(Boolean).join(" | "));
  const keep = () => { const n = now.replace(/~/g, "|").trim(); if(n) past = [past, n].filter(Boolean).join(" | "); now = ""; };
  const halt = (state, why) => { want = false; clearTimeout(cutT); const r = rec; rec = null; try { r?.stop(); } catch(e){} keep(); tell(); on.state(state, why); };
  function begin(){
    let mine; try { mine = rec = new SRC(); } catch(e){ halt("denied"); return; }
    mine.lang = "en-US"; mine.continuous = true; mine.interimResults = true; mine.maxAlternatives = 1;
    const cuts = new Map(); let wrong = "", last = null; born = Date.now(); got = false;
    const write = () => {
      const fin = []; let inter = "", at = -1;
      for(let i = 0; last && i < last.length; i++){
        const r = last[i], t = (r[0]?.transcript || "").trim(); if(!t) continue;
        const w = t.split(/\s+/), c = (cuts.get(i) || []).filter(n => n < w.length), piece = w.map((x, k) => c.includes(k) ? "| " + x : x).join(" ");
        if(r.isFinal){
          const prev = fin[fin.length - 1];   // Android hands over the same words again, a little longer each time
          if(prev && prev.sure === 0 && t.toLowerCase().startsWith(prev.t.toLowerCase())) fin.pop();
          fin.push({ t, piece, sure: r[0].confidence });
        } else { inter += (inter ? " " : "") + piece; at = i; }
      }
      const cut = inter.lastIndexOf("|"), done = cuts.get(at)?.at(-1) === inter.replace(/\| /g, "").split(/\s+/).length;
      now = [...fin.map(f => f.piece), inter && (done ? inter : cut >= 0 ? inter.slice(0, cut) + "| ~ " + inter.slice(cut + 1).trim() : "~ " + inter)].filter(Boolean).join(" | ");
      tell();
    };
    mine.onresult = ev => {
      if(rec !== mine && !mine.flushing) return;
      last = ev.results; got = true; quick = 0; write(); clearTimeout(cutT);
      cutT = setTimeout(() => {   // a phone can hold one long unfinished line for a whole minute: a silence ends a title there too
        const i = last.length - 1, r = last[i]; if(!r || r.isFinal || rec !== mine) return;
        const n = (r[0]?.transcript || "").trim().split(/\s+/).length, c = cuts.get(i) || []; if(!c.includes(n)) cuts.set(i, [...c, n]); write();
      }, VOICE_CUT);
    };
    mine.onerror = e => { wrong = e.error || "other"; };
    mine.onend = () => {
      if(mine.flushing){ mine.flushing(); return; }
      if(rec !== mine) return;
      rec = null; clearTimeout(cutT); keep(); tell(); if(!want) return;
      if(/not-allowed|service-not-allowed/.test(wrong)){ want = false; on.state("denied", "off"); return; }
      if(/audio-capture/.test(wrong)){ want = false; on.state("denied", "nomic"); return; }
      if(wrong === "network"){ want = false; on.state("paused", navigator.onLine === false ? "You're offline, and listening needs a connection." : "We lost the connection that does the listening."); return; }
      quick = Date.now() - born < 1500 && !got ? quick + 1 : 0;
      if(quick >= 3){ want = false; on.state("paused", "The listening stopped by itself."); return; }
      setTimeout(() => { if(want && !rec) begin(); }, quick ? 300 : 0);
    };
    try { mine.start(); } catch(e){ rec = null; want = false; on.state("paused", "The listening didn't start."); }
  }
  return {
    get on(){ return want; },
    start(){ if(want) return; want = true; quick = 0; on.state("on"); begin(); },
    pause: why => { if(want) halt("paused", why); },
    /* Stop, and wait a moment for the last words: they often come after the microphone is off. */
    async finish(){
      want = false; clearTimeout(cutT); const r = rec; if(!r){ on.state("done"); return; }
      await new Promise(ok => { const t = setTimeout(ok, VOICE_LATE); r.flushing = () => { clearTimeout(t); ok(); }; try { r.stop(); } catch(e){ ok(); } });
      r.flushing = null; r.onresult = null; rec = null; clearTimeout(cutT); keep(); tell(); on.state("done");
    },
    drop(){ want = false; clearTimeout(cutT); const r = rec; rec = null; try { r?.abort ? r.abort() : r?.stop(); } catch(e){} },
  };
}
/* The other three ways in, for when this one is shut. */
function otherDoors(at, shut, afterApply, lead = ""){
  at.insertAdjacentHTML("beforeend", `${lead}<div class="doorchips"><button class="chip achip" data-vphoto>Photo of a shelf</button>
    <label class="chip achip">Goodreads or a list<input type="file" data-vlist accept=".csv,.txt,text/csv,text/plain,image/*" hidden></label>
    <button class="chip achip" data-vsearch>Search by title</button></div>`);
  at.querySelector("[data-vphoto]").onclick = () => shelfSheet(afterApply);
  at.querySelector("[data-vlist]").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if(f){ shut(); dropListFlow(f, afterApply); } };
  at.querySelector("[data-vsearch]").onclick = () => { shut(); if(S.view !== "build"){ S.addFrom = S.tab; setView("build"); } document.getElementById("q")?.focus(); };
}
const NO_EARS = { none: ["We can't listen in this browser.", "Nothing's lost. These three work just as well:"],
  off: ["We can't hear you.", "The microphone is switched off for Handed. You can allow it in your browser's settings, or come in another way:"],
  nomic: ["We can't find a microphone.", "No matter. These three work without one:"] };
function voiceShut(kind, afterApply){
  const [h, p] = NO_EARS[kind] || NO_EARS.off, { d, veil, shut } = photoSheet(`<span class="kicker">Say your shelf</span><h2 class="h-display">${h}</h2><p class="muted">${p}</p>`);
  d.classList.add("voicesheet"); veil.onclick = shut;
  otherDoors(d.querySelector(".inner"), shut, afterApply);
}
function voiceSheet(afterApply){
  if(!speechCtor()){ voiceShut("none", afterApply); return; }
  const { d, veil, shut } = photoSheet(`<span class="kicker">Say your shelf</span>
    <h2 class="h-display">Read us your titles.</h2>
    <p class="muted">Say them one after another, with a breath in between. The author helps, if you know it.</p>
    <button class="btn" data-vgo>${MIC_SVG}<span>Start talking</span></button>
    <p class="muted micsay" data-micsay>${VOICE_SAY}</p>`);
  d.classList.add("voicesheet"); veil.onclick = shut;
  d.querySelector("[data-vgo]").onclick = () => voiceFlow(afterApply);
}
/* Phrases without a book: a question when we have a guess, and always a search of their own. */
function voiceRow(x, on){
  const row = document.createElement("div"); row.className = "vask"; row.dataset.say = x.say;
  const ask = x.maybe?.length, shown = ask ? x.maybe.slice(0, 3) : [];
  row.innerHTML = `<div class="vhead"><span>${ask ? `Did you mean <small>for \u201C${esc(x.say)}\u201D</small>` : `\u201C${esc(x.say)}\u201D`}</span><button class="vx" aria-label="Take off: ${esc(x.say)}">×</button></div>
    ${shown.map((b, i) => `<button class="vguess" data-vg="${i}">${cover(b)}<span><b>${esc(b.title)}</b><small>${esc(b.author)}</small></span><em>Yes</em></button>`).join("")}
    <button class="morelink" data-vfind>${ask ? "None of these, search for it" : "Search for it"}</button><div class="vfind" hidden></div>`;
  row.querySelectorAll("[data-vg]").forEach(g => g.onclick = () => on.take(x, shown[+g.dataset.vg]));
  row.querySelector(".vx").onclick = () => on.drop(x);
  row.querySelector("[data-vfind]").onclick = e => {
    const box = row.querySelector(".vfind"); e.currentTarget.hidden = true; box.hidden = false; row.dataset.busy = "1";
    box.innerHTML = `<input type="search" class="searchin" aria-label="Search by title or author" autocomplete="off" value="${esc(x.title || x.say)}"><div class="vres" role="status"></div>`;
    const f = box.firstElementChild, res = box.lastElementChild; let t = null, turn = 0;
    const draw = (l, say) => { res.innerHTML = l.map((b, i) => `<button class="vguess" data-vr="${i}">${cover(b)}<span><b>${esc(b.title)}</b><small>${esc(b.author)}</small></span><em>Add</em></button>`).join("") + (say ? `<p class="muted">${say}</p>` : "");
      res.querySelectorAll("[data-vr]").forEach(g => g.onclick = () => on.take(x, l[+g.dataset.vr])); };
    const look = now => {
      const q = f.value.trim(), me = ++turn; clearTimeout(t); if(!q){ draw([]); return; }
      const own = localSearch(q).slice(0, 4); draw(own, "Looking\u2026");
      t = setTimeout(async () => {
        try { const far = await olSearch(q, { limit: 8 }), had = new Set(own.map(fpOf)), l = [...own, ...far.filter(b => !had.has(fpOf(b)) && had.add(fpOf(b)))].slice(0, 5);
          if(me === turn && row.isConnected) draw(l, l.length ? "" : "Nothing by that name. Try the author, or a shorter title.");
        } catch(e){ if(e.name !== "AbortError" && me === turn && row.isConnected) draw(own, own.length ? "That's what we carry. Open Library isn't answering." : "Open Library isn't answering. Try again in a moment."); }
      }, now ? 0 : 350);
    };
    f.oninput = () => look(); f.select(); f.focus({ preventScroll: true }); look(true); row.scrollIntoView({ block: "start" });   // room below it for what's found
  };
  return row;
}
function voiceFlow(afterApply){
  const { d, shut } = photoSheet(`<div class="rows" data-vrows></div><div data-vasks></div>`);
  d.querySelector(".inner").insertAdjacentHTML("beforebegin", `<div class="vtop"><span class="kicker">Say your shelf</span>
    <h2 class="h-display" data-vtitle>We're listening.</h2>
    <p class="vheard" data-vheard aria-hidden="true"></p>
    <p class="muted" data-vsay role="status"></p></div>`);   // the words being heard stay in sight while the list grows under them
  d.classList.add("voicesheet", "vlive");
  d.insertAdjacentHTML("beforeend", `<div class="sheetfoot"><span class="vmic" aria-hidden="true">${MIC_SVG}</span><button class="btn quiet" data-vagain hidden>Keep talking</button><button class="btn" data-vdone>Done</button></div>`);
  const $ = q => d.querySelector(q), run = olRun(), asked = new Map(), gone = new Set(), taken = new Map(); run.arm();
  let text = "", list = [], ended = false, since = Date.now(), drawn = "";
  const key = x => x.b ? "b:" + fpOf(x.b) : "s:" + x.say;
  /* What we have now: the phrases as heard, with the reader's answers and Open Library's laid over them. */
  const gather = () => {
    const seen = new Set();
    return hearShelf(text).map(x => {
      const k = "s:" + x.say;
      if(taken.has(k)) return { say: x.say, b: taken.get(k), from: k };
      if(x.b) return x;
      const far = asked.get(x.say);
      if(far?.b) return { say: x.say, b: far.b, from: k };
      return far?.maybe && !x.maybe?.length ? { ...x, maybe: far.maybe } : x;
    }).filter(x => { const k = key(x); if(gone.has(k) || gone.has("s:" + x.say) || seen.has(k)) return false; seen.add(k); return true; });
  };
  const wonder = () => { for(const x of list) if(!x.b && !asked.has(x.say) && !(x.maybe?.length && x.s >= .75)){
    asked.set(x.say, null); askVoice(x, run).then(r => { asked.set(x.say, r); if(d.isConnected) draw(); }, () => {}).finally(() => { pending.delete(x.say); }); pending.add(x.say); } };
  const pending = new Set();
  const on = { take: (x, b) => { taken.set("s:" + x.say, b); draw(); }, drop: x => { gone.add("s:" + x.say); draw(); } };
  const draw = () => {
    list = gather(); if(!ended) wonder();
    const hits = list.filter(x => x.b), asks = list.filter(x => !x.b), sig = JSON.stringify([hits.map(key), asks.map(x => [x.say, (x.maybe || []).map(b => b.id)])]);
    if(ended || sig === drawn) return; drawn = sig;
    const rows = $("[data-vrows]"), had = new Map([...rows.children].map(r => [r.dataset.k, r])), here = new Set(hits.map(key)), first = had.size;
    had.forEach((r, k) => { if(!here.has(k)) r.remove(); });
    hits.forEach((x, i) => { const k = key(x); let r = had.get(k);
      if(!r){ r = document.createElement("div"); r.className = "rowb vrow"; r.dataset.k = k;
        r.innerHTML = `${cover(x.b)}<div class="ri"><div class="t">${esc(x.b.title)}</div><div class="sub nw">${esc(x.b.author)}</div></div><button class="vx" aria-label="Take off ${esc(x.b.title)}">×</button>`;
        r.querySelector(".vx").onclick = () => { gone.add(k); if(x.from) gone.add(x.from); draw(); }; }
      if(rows.children[i] !== r) rows.insertBefore(r, rows.children[i] || null); });
    const box = $("[data-vasks]"), busy = new Map([...box.querySelectorAll('.vask[data-busy]')].map(r => [r.dataset.say, r]));
    const some = asks.filter(x => x.maybe?.length), none = asks.filter(x => !x.maybe?.length), row = x => busy.get(x.say) || voiceRow(x, on), at = document.activeElement;
    box.replaceChildren(...some.map(row), ...(none.length ? [Object.assign(document.createElement("h3"), { textContent: "We could not place these" }), ...none.map(row)] : []));
    if(at && at !== document.activeElement && at.isConnected) at.focus({ preventScroll: true });
    $("[data-vtitle]").textContent = hits.length ? `${hits.length} book${hits.length === 1 ? "" : "s"} so far.` : "We're listening.";
    if(here.size > first && ![...box.querySelectorAll("input")].includes(document.activeElement)) rows.lastElementChild?.scrollIntoView({ block: "nearest" });
  };
  const say = t => { if($("[data-vsay]").textContent !== t) $("[data-vsay]").textContent = t; };
  const ears = listener({
    text: t => { if(t !== text) since = Date.now(); text = t; if(!d.isConnected) return; $("[data-vheard]").textContent = t.replace(/[|~]/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(-14).join(" "); if(t) say(""); draw(); },
    state: (s, why) => {
      if(!d.isConnected) return;
      if(s === "denied" && !text){ run.stop(); voiceShut(why || "off", afterApply); return; }
      const live = s === "on"; d.classList.toggle("vlive", live); $("[data-vagain]").hidden = live || s === "done";
      if(live){ since = Date.now(); say("Say a title, then the next one."); } else if(s === "done") say(""); else say(`${s === "denied" ? "The microphone is off now." : why || "Paused."} What you've said is still here.`);
    } });
  const away = () => { if(document.hidden) ears.pause("We stopped listening while you were away."); };
  document.addEventListener("visibilitychange", away);
  const watch = setInterval(() => {
    if(!d.isConnected){ clearInterval(watch); document.removeEventListener("visibilitychange", away); if(!ended){ ears.drop(); run.stop(); } return; }
    if(ears.on && Date.now() - since > VOICE_HINT) say(text ? "Still listening. Tap Done when that's all of them." : "Nothing heard yet. Try a little closer to the phone.");
  }, 250);
  $(".sheetx").onclick = () => { shut(); if(list.length) toast("Nothing added."); };
  $("[data-vagain]").onclick = () => ears.start();
  $("[data-vdone]").onclick = async () => {
    if(ended) return; $("[data-vdone]").disabled = true; $("[data-vagain]").hidden = true; d.classList.remove("vlive"); $("[data-vtitle]").textContent = "One moment.";
    await ears.finish(); if(!d.isConnected){ run.stop(); return; }
    list = gather(); wonder(); ended = true;
    if(!text.trim() || !list.length && !gone.size){ run.stop(); noneHeard(afterApply, !!text.trim()); return; }
    if(!list.length){ run.stop(); shut(); toast("Nothing added."); return; }
    voiceSort({ gather, asked, pending, run, on, taken, gone }, afterApply);
  };
  ears.start();
}
function noneHeard(afterApply, spoke){
  const { d, veil, shut } = photoSheet(`<span class="kicker">Say your shelf</span><h2 class="h-display">We didn't catch any titles.</h2>
    <p class="muted">${spoke ? "We heard you, but nothing that sounded like a book." : "Nothing reached us. Somewhere quieter, or closer to the phone, often helps."}</p><button class="btn" data-vgo>Try again</button>`);
  d.classList.add("voicesheet"); veil.onclick = shut;
  d.querySelector("[data-vgo]").onclick = () => voiceFlow(afterApply);
  otherDoors(d.querySelector(".inner"), shut, afterApply, `<p class="muted">Or come in another way:</p>`);
}
/* Done talking: the same sorting sheet every import ends on. Saying a title means having read it far
   more often than not, so that's where each one starts, unless the shelf already says otherwise. */
async function voiceSort(v, afterApply){
  const t = triageSheet({ kicker: "Said out loud", title: "Writing them down\u2026", from: "the titles you said", after: afterApply });
  const t0 = Date.now(), put = new Map();
  const box = document.createElement("div"); box.className = "vleft"; t.d.querySelector("#missline").after(box);
  const add = x => { if(put.has(x.say)) return; const it = adoptNew({ ...x.b }); put.set(x.say, it.id); t.add({ ...it, dest: S.saved.includes(it.id) ? "want" : (S.dnf || []).includes(it.id) ? "skip" : "read" }); };
  let drawn = "";
  const fill = () => {
    const all = v.gather(); all.filter(x => x.b).forEach(add);
    const left = all.filter(x => !x.b), some = left.filter(x => x.maybe?.length), none = left.filter(x => !x.maybe?.length), sig = JSON.stringify(left.map(x => [x.say, (x.maybe || []).map(b => b.id)]));
    if(sig !== drawn){ drawn = sig; const busy = new Map([...box.querySelectorAll(".vask[data-busy]")].map(r => [r.dataset.say, r])), row = x => busy.get(x.say) || voiceRow(x, hands);
      box.replaceChildren(...some.map(row), ...(none.length ? [Object.assign(document.createElement("h3"), { textContent: "We could not place these" }), ...none.map(row)] : [])); }
    return all;
  };
  const close = () => { const all = fill(), n = all.length, got = all.filter(x => x.b).length;
    t.title(n ? `We heard about ${n} title${n === 1 ? "" : "s"}. We matched ${got === n ? n === 1 ? "it" : "them all" : got || "none"}.` : "Nothing left to sort."); t.ready(); };
  const hands = { take: (x, b) => { v.taken.set("s:" + x.say, b); close(); }, drop: x => { v.gone.add("s:" + x.say); close(); } };
  t.look(true); fill();
  while(t.live && v.pending.size && Date.now() - t0 < VOICE_MS){ t.bar((Date.now() - t0) / VOICE_MS); await new Promise(r => setTimeout(r, 150)); fill(); }
  const cut = v.pending.size > 0, deaf = v.run.n.dead > 0 && !v.run.n.ok; v.run.stop();
  if(!t.live) return;
  t.bar(null); t.look(false);
  t.miss(deaf ? "Open Library isn't answering, so this is only what we carry." : cut ? "Open Library was slow, so a few may need a search." : "");
  close();
}

/* ---------- views ---------- */
let BUILD = null;   // the add-books screen's own refresh, while it's up
/* Repaint whatever is on screen after a library change. Add-books updates in place: a
   full render would throw away the search the reader is in the middle of. */
function repaintHere(){
  const v = document.querySelector(".view.main");
  if(S.view === "build" && BUILD) BUILD();
  else if(v){ paintTab(v); }
  else render();
}
function shelvedToast(b, tier, sn){
  (sn ? m => sayUndo(m, sn) : toast)(tier === "dnf" ? "Noted. We won't deal it again." : tier === "nope" ? "Noted. It stays out of your ranking."
    : S.view === "build" ? `${shortT(b.title)} is on your shelf. Ranking comes next.`
    : "On your shelf. Rank it from your Library whenever.");
}
function setView(v){ S.view = v; render(); }
/* A view can resolve state synchronously while painting (a queued duel that needs no
   question) and trigger a nested render. The sequence token lets the outer, stale
   pass detect that and skip appending its now-empty view on top of the fresh one. */
const isLight = () => document.documentElement.getAttribute("data-theme") === "light";
function setTheme(next){
  const r = document.documentElement;
  if(next === "dark") r.removeAttribute("data-theme"); else r.setAttribute("data-theme", "light");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next === "light" ? "#F7EFDE" : "#0E1410");
  try{ localStorage.setItem("handed-theme", next); }catch(e){}
}
let renderSeq = 0;
function render(){
  const seq = ++renderSeq;
  app.innerHTML = "";
  const v = S.view;
  const el = document.createElement("div");
  el.className = "view " + v;
  VIEWS[v]?.(el);
  if(renderSeq === seq && S.view === v){ app.appendChild(el); refitDeck(); }
  persist();
}

/* The splash is a title page: the name, a line, and room around them. Three settings of it:
   "type" is the name alone, "rule" adds a printer's swelled rule, "wall" sets it over the
   faintest shelf of spines. The first is one word away from the others. */
let SPLASH = "rule";
const SWELL = "M0 4C46 3.8 62 2.4 80 2.4S114 3.8 160 4C114 4.2 98 5.6 80 5.6S46 4.2 0 4Z";
const RULE_SVG = `<svg class="swell" viewBox="0 0 160 8" width="160" height="8" aria-hidden="true"><path d="${SWELL}"/></svg>`;
const WALL_TITLES = ["Middlemarch","The Waves","Beloved","Dune","Emma","The Odyssey","Persuasion","Ulysses","Walden","Rebecca","Kindred","Dracula","Stoner","Possession","The Trial","Frankenstein"];
/* How it works, under the splash and nowhere else. The pledge is the fine print. */
const HOW = [
  ["Bring the books you love.", "The ones you still think about."],
  ["Tell us what they meant to you.", "A line or two, in your own words. Voice, if you like."],
  ["Browse a shelf stocked for you alone.", "A small, curated hand, every pick explained. That bookstore feeling, tailored to you."],
  ["Buy wherever you like.", "Paper or audio, new or used, any store."],
];
const HOW_FINE = "Some links may earn us a small commission; the picks never depend on where you buy.";
const howHtml = () => `<section class="how" aria-label="How ${APP} works">
    <p class="howval">Your personal bookstore, with a bookseller who truly knows you.</p>
    <ol>${HOW.map(([t, d]) => `<li><b>${t}</b><span>${d}</span></li>`).join("")}</ol>
    <p class="howfine">${HOW_FINE}</p></section>`;
/* A new calendar day, by the reader's own date and nothing finer. The reader lands on the
   shelves with today's hand up and a line over it saying so. The line stays until the first
   card is dealt with, so a reload, or a detour through a duel, doesn't lose it. Someone in
   the middle of something is left there and finds it when they come back to the deck. */
function arriveIfNewDay(){
  const t = todayKey();
  if(S.lastVisit === t) return false;
  const due = !!S.lastVisit && S.view !== "intro";
  S.lastVisit = t; if(due) S.arrived = t;
  persist();
  if(!due || S.view !== "main" || document.querySelector(".sheet")) return false;
  S.tab = "discover";
  if(S.blind && !S.tiers.loved.length) return true;   // still a stranger: the wild cards stay out
  if(S.mode !== "foryou"){ S.mode = "foryou"; S.genre = null; S.likeId = null; buildDeck(); }
  return true;
}
const arriving = () => S.arrived === todayKey() && inHand() && handState().n === 0;
const arriveHtml = () => { const b = BY[readingIds()[0]];
  return `<span class="arriveline"><small>${esc(new Date().toLocaleDateString(undefined, { weekday:"long", month:"long", day:"numeric" }))}</small>${b ? `Still in ${esc(shortT(b.title))}? ` : ""}Today's hand is ready.</span>`; };
document.addEventListener("visibilitychange", () => { if(!document.hidden && BOOTED && arriveIfNewDay()) render(); });
let BOOTED = false;

const VIEWS = {
  intro(el){
    el.classList.add("splash", "titlepage", "tp-" + SPLASH);
    el.innerHTML = `
      ${SPLASH === "wall" ? `<div class="tpwall" aria-hidden="true">${WALL_TITLES.map((t, i) => `<i style="background:${SPINE_HUES[i]}">${t}</i>`).join("")}</div>` : ""}
      <div class="tphead">
        ${FROM_FRIEND ? `<p class="tpfriend">A friend handed you this.</p>` : ""}
        <h1 class="wordmark">${APP}<span class="dot"></span></h1>
        ${SPLASH === "rule" ? RULE_SVG : ""}
        <p class="tagline">Like a friend would.</p>
      </div>
      <button class="btn" id="go">Build my shelf</button>
      <button class="btn quiet alt" id="skip">Just show me books</button>
      ${howHtml()}`;
    el.querySelector("#go").onclick = () => setView("build");
    el.querySelector("#skip").onclick = () => {
      // For you has nothing to say to a stranger, and the button promised books
      if(!rankAll().length && !S.saved.length && !S.lifeAns.length){ S.blind = true; S.mode = "surprise"; }
      S.view = "main"; render(); };
  },

  /* add what you've read: real search + imports. No duels here — batch first, rank after. */
  build(el){
    const told = () => rankAll().length + S.saved.length + Object.keys(S.reading).length + (S.dnf || []).length, n = told();
    const addMode = !!S.addFrom;   // reached from inside the app, not onboarding
    el.innerHTML = `
      <div class="pad">
        <span class="kicker">Your shelf</span>
        <h1 class="h-display" style="font-size:26px">${addMode ? "Add to your shelf" : "What have you read?"}</h1>
        <p class="muted" style="font-size:15px">${addMode
          ? "Search it, then say what it is to you. Ranking comes after."
          : "Add 5 to 10 you remember clearly. Ranking comes after, two at a time."}</p>
        <div class="qwrap"><input id="q" type="search" autocomplete="off" placeholder="Search by title or author…" class="searchin"><button class="qx" aria-label="Clear the search" hidden>×</button></div>
        <div class="addways">
          <button class="chip achip" id="scanb">Scan a barcode</button>
          <button class="chip achip" id="shelfb">Photo of a shelf</button>
          <button class="chip achip" id="voiceb">Say your shelf</button>
        </div>
      </div>
      <div class="scroll">
        <div class="rows" id="res" style="padding-top:0"></div>
        <div class="pad" style="padding-top:4px">
          <div class="statcard" style="margin:0">
            <b class="cardtitle">Bring a list instead?</b>
            <p class="muted" style="font-size:13.5px;margin-top:3px">On goodreads.com: My Books → Import/Export. Or drop any list: text or a screenshot.</p>
            <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
              <label class="chip achip" style="cursor:pointer">Goodreads CSV<input id="grfile" type="file" accept=".csv,text/csv" hidden></label>
              <label class="chip achip" style="cursor:pointer">List or screenshot<input id="dropfile" type="file" accept=".csv,.txt,text/csv,text/plain,image/*" hidden></label>
            </div>
            <div id="grmsg" class="muted" style="font-size:13px;font-style:italic;margin-top:6px"></div>
          </div>
        </div>
      </div>
      <div class="foot" style="flex-direction:column;gap:6px">
        <button class="btn ${addMode || n ? "" : "quiet"}" id="done">${addMode ? "Done" : n ? "To the shelves" : "Skip for now"}</button>
        <span class="muted" id="cnt" style="font-size:13px">${addMode ? `${n} with us so far.` : n ? `${n} added. ${n >= 5 ? "That's a real shelf." : "5 to 10 gives us a real read on you."}` : "Even three gives us a real start."}</span>
      </div>`;
    const res = el.querySelector("#res"), q = el.querySelector("#q");
    const bump = () => {
      const m = told();
      el.querySelector("#cnt").textContent = addMode ? `${m} with us so far.`
        : m ? `${m} added. ${m >= 5 ? "That's a real shelf." : "5 to 10 gives us a real read on you."}` : "Even three gives us a real start.";
      if(!addMode){ const dn = el.querySelector("#done"); dn.textContent = m ? "To the shelves" : "Skip for now"; dn.classList.toggle("quiet", !m); }
    };
    // one fan open at a time; a tap anywhere else, or Escape, folds it away and does nothing more
    const fold = but => { let n = 0; res.querySelectorAll(".rowb.adding").forEach(r => { if(r !== but){ r._fold(); n++; } }); return n; };
    el.addEventListener("click", e => { if(!e.target.closest(".addrow") && fold() && e.target.closest("#res")){ e.stopPropagation(); e.preventDefault(); } }, true);
    el.addEventListener("keydown", e => { const r = e.key === "Escape" && e.target.closest?.(".rowb.adding"); if(r){ r._fold(); r.querySelector(".addone").focus(); } });
    BUILD = () => { res.querySelectorAll(".rowb").forEach(r => r._sync?.()); bump(); };
    let t = null; const clear = el.querySelector(".qx");
    clear.onclick = () => { q.value = ""; q.oninput(); q.focus(); };
    q.oninput = () => {
      clearTimeout(t);
      const v = q.value.trim();
      clear.hidden = !q.value;
      if(!v){ res.innerHTML = ""; return; }
      t = setTimeout(async () => {
        const rowFor = bb => {
          const row = document.createElement("div"); row.className = "rowb"; row.dataset.bid = bb.id;
          row.innerHTML = `${cover(bb)}<div class="ri">
              <div class="t">${esc(bb.title)}</div>
              <div class="sub">${esc(bb.author)}${bb.year ? " · " + yearN(bb.year) : ""}</div>
              <div class="sub nw" data-crowd>${bb.rating ? `<span class="stars" style="font-size:13px">★</span> ${bb.rating.toFixed(2)}${bb.ratings_count ? " · " + ratingsN(bb.ratings_count) : ""}` : ""}</div>
            </div>
            <div class="addrow"></div>`;
          const acts = row.querySelector(".addrow");
          // only a book on the shelf is done: saved, passed or set down, it can still be marked read
          row._sync = () => {
            const on = readSet().has(bb.id), dn = (S.dnf || []).includes(bb.id), now = !!S.reading[bb.id], sv = S.saved.includes(bb.id);
            row.classList.remove("adding"); row.querySelector("[data-crowd]").hidden = on || dn || now;   // other people's stars are for books not opened yet
            if(on){ acts.innerHTML = `<span class="shelved">Shelved ✓</span>`; return; }
            const state = now ? "Reading ✓" : sv ? "Saved ✓" : dn ? "Set down ✓" : "Add";
            acts.innerHTML = `<button class="chip achip addone" aria-expanded="false" aria-label="${state === "Add" ? "Add" : state.slice(0, -2) + ". Change"}, ${esc(bb.title)}">${state}</button>`;
            acts.querySelector(".addone").onclick = () => {
              if(row.classList.contains("adding")){ row._fold(); return; }
              fold(row); acts.querySelector(".fan")?.remove();
              const f = openFan(row, acts, `${addBtn("read", "I read it", `data-add="read"`)}${addBtn("now", "Reading", `data-add="now"`, now)}${addBtn("want", sv ? "Saved" : "Save it", `data-add="want"`, sv)}`, bb.title);
              const go = { read: () => tierSheet(bb, tier => { const sn = shelfMemo(bb.id); markRead(bb, tier); BUILD(); shelvedToast(bb, tier, sn); }),
                now: () => { if(!now) readNow(bb); BUILD(); }, want: () => { const sn = shelfMemo(bb.id), fresh = saveBook(bb, "a search"); BUILD(); if(fresh) sayUndo("Saved.", sn); } };
              f.querySelectorAll("[data-add]").forEach(x => x.onclick = () => go[x.dataset.add]());
              f.querySelector("[data-add]").focus({ preventScroll: true });
            };
          };
          row._fold = () => closeFan(row, acts);
          row._sync();
          row.querySelector(".ri").onclick = () => openSheet(bb);
          return row;
        };
        // our own shelves answer first, instantly; Open Library appends what we don't carry
        const shown = new Set();
        res.innerHTML = "";
        localSearch(v).forEach(bb => { shown.add(fpOf(bb)); res.appendChild(rowFor(bb)); });
        if(v.length < 3) return;
        const wait = document.createElement("div");
        wait.className = "empty"; wait.style.cssText = "padding:14px;font-size:14.5px";
        wait.textContent = shown.size ? "Checking the wider stacks…" : "Searching the stacks…";
        res.appendChild(wait);
        try {
          const books = await olSearch(v);
          wait.remove();
          books.forEach(b => {
            const bb = BY[adopt(b)];
            if(shown.has(fpOf(bb))) return;
            shown.add(fpOf(bb)); res.appendChild(rowFor(bb));
          });
          if(!res.children.length) res.innerHTML = `<div class="empty" style="padding:14px">Nothing by that name. Try the author?</div>`;
        } catch(e){
          if(e.name === "AbortError") return;
          wait.remove();
          if(!res.children.length) res.innerHTML = `<div class="empty" style="padding:14px">The stacks aren't answering. Check your connection and try again.</div>`;
        }
      }, 350);
    };
    el.querySelector("#scanb")?.addEventListener("click", scanFlow);
    el.querySelector("#shelfb")?.addEventListener("click", () => shelfSheet(BUILD));
    el.querySelector("#voiceb")?.addEventListener("click", () => voiceSheet(BUILD));
    el.querySelector("#grfile").onchange = async e => {
      const f = e.target.files[0]; if(!f) return;
      e.target.value = "";   // the same file can be chosen again
      const msg = el.querySelector("#grmsg");
      msg.textContent = "";
      try {
        goodreadsFlow(await f.text(), ({ read, want, now, undone }) => {
          msg.textContent = `${read} read books shelved by your stars · ${want} saved for later${now ? ` · ${now} in Reading` : ""}.`;
          if(undone) msg.textContent = "";
          BUILD();
        });
      } catch(err){ msg.textContent = NOT_CSV; }
    };
    el.querySelectorAll("#dropfile").forEach(x => x.onchange = () => {
      const f = x.files[0]; if(!f) return;
      x.value = "";
      dropListFlow(f, BUILD);
    });
    el.querySelector("#done").onclick = () => {
      const back = S.addFrom; S.addFrom = null;
      if(back) S.tab = back;   // Done returns to the exact tab the reader came from
      if(queueCount()) setView("rankintro");
      else { S.view = "main"; render(); }
    };
    setTimeout(() => { if(!document.querySelector(".sheet")) q.focus(); }, 300);
  },

  /* the interstitial between adding and dueling */
  rankintro(el){
    el.classList.add("splash");
    const n = queueCount();
    const seededElsewhere = rankAll().filter(id => S.seeded[id] === true && !S.placeQueue.some(e => e.id === id)).length;
    el.innerHTML = `
      <span class="kicker">Set up your shelf</span>
      <h1 class="h-display" style="font-size:30px;max-width:16ch">Now the fun part.</h1>
      <p class="tagline" style="font-size:17px;font-style:normal;max-width:30ch">${n} book${n>1?"s":""} to place, two at a time. Pick the one you liked better.</p>
      ${seededElsewhere ? `<p class="muted" style="font-size:13.5px;max-width:32ch">Your stars already ordered ${seededElsewhere} more. Duels settle those whenever you like.</p>` : ""}
      <button class="btn" id="go">Rank my books</button>
      <button class="btn quiet alt" id="later">Finish later</button>`;
    el.querySelector("#go").onclick = runQueue;
    el.querySelector("#later").onclick = () => { S.view = "main"; render(); };
  },

  /* pairwise placement: which did you like better? */
  place(el){
    const p = S.pending;
    if(!p){ setView("main"); return; }
    const arr = S.tiers[p.tier], done = p.re ? "set" : undefined;
    if(p.lo >= p.hi){
      arr.splice(p.lo, 0, p.id);
      afterPlace(p.id, p.retView, done);
      return;
    }
    if(p.re && p.asked >= RE_ASKS){   // the middle of what its duels left open
      arr.splice((p.lo + p.hi) >> 1, 0, p.id);
      afterPlace(p.id, p.retView, "rough");
      return;
    }
    const mid = (p.lo + p.hi) >> 1;
    const A = BY[p.id], B = BY[arr[mid]];
    if(!A || !B){ arr.splice(Math.min(p.lo, arr.length), 0, p.id); afterPlace(p.id, p.retView, p.re && "rough"); return; }
    const total = Math.min(p.re ? RE_ASKS : Infinity, Math.ceil(Math.log2(arr.length + 1)));
    const more = p.retView === "queue" ? queueCount() : 0;
    el.classList.add("duel");
    el.innerHTML = `
      <span class="kicker">Placing ${esc(A.title)}${more ? ` · ${more} more after this` : ""}</span>
      <h1 class="h-display" style="font-size:25px;max-width:22ch">Which did you like better?</h1>
      <div class="pair">
        <button class="card2" data-pick="A">${cover(A)}<span class="t">${esc(A.title)}</span></button>
        <span class="vs">or</span>
        <button class="card2" data-pick="B">${cover(B)}<span class="t">${esc(B.title)}</span></button>
      </div>
      <div class="rankline">${Math.min(p.asked + 1, total)} of about ${total}</div>
      <button class="btn quiet" id="skip">Too close to call</button>
      ${p.retView === "queue" ? `<button class="btn quiet" id="bail" style="font-size:13.5px">Finish the rest later</button>` : ""}
      ${S.compLog.length > 1 ? `<div class="striplane"></div>` : ""}`;
    let picked = false;
    el.querySelectorAll(".card2").forEach(btn => btn.onclick = () => {
      if(picked) return; picked = true;
      const a = btn.dataset.pick === "A";
      const entry = a ? [p.id, arr[mid]] : [arr[mid], p.id];
      S.compLog.push(entry);
      if(a) p.hi = mid; else p.lo = mid + 1;
      p.asked++;
      btn.classList.add("won");
      el.querySelector(`.card2[data-pick="${a ? "B" : "A"}"]`).classList.add("lost");
      setTimeout(render, 550);
      // an optional afterthought, never a gate: the next pair is already on its way
      offerReason(entry);
    });
    el.querySelector("#skip").onclick = () => { if(picked) return; picked = true;
      arr.splice(mid + 1, 0, p.id); afterPlace(p.id, p.retView, done); };
    el.querySelector("#bail")?.addEventListener("click", () => {
      if(picked) return; picked = true;
      parkPlacing();   // no verdict was given on this one: it keeps its rough place and its spot in the line
      S.placeQueue.unshift(S.placeQueue.pop());
      rebuildProfile(); refreshTasteTitle(); persist();
      S.view = "main"; render();
      const left = queueCount();
      toast(left ? `Saved. ${left} still to place, in your Library.` : "All placed. Your shelf is in order.");
    });
  },

  /* the note moment: an interstitial after a placement, never required */
  note(el){
    const ctx = NOTE_CTX;
    const b = ctx && BY[ctx.id];
    if(!b){ NOTE_CTX = S.noteCtx = null; S.view = "main"; render(); return; }
    const fineShelf = S.tiers.fine.includes(b.id), cur = S.notes[b.id], dr = drafts()[b.id];   // what they said halfway through, if they did
    el.classList.add("duel");
    el.innerHTML = `<div class="notecard">
      <span class="bigquill">${quill(40)}</span>
      <span class="kicker">${esc(fullT(b.title))} is on the shelf</span>
      <h1 class="h-display" style="font-size:24px;max-width:22ch">${cur ? "Anything to add, now it\u2019s finished?" : fineShelf ? "What worked, and what didn\u2019t?" : "What made it great?"}</h1>
      <p class="muted" style="font-size:14.5px;max-width:34ch;text-align:center;margin:2px 0 4px">${cur ? "This is what you said along the way." : "Tell it like you would to a friend. We quote you back."}</p>
      ${teachNote()}${draftLine(b.id, dr)}
      ${noteFieldHtml(dr ? dr.text : cur ? cur.text : "")}
      <button class="btn" id="keepnote" ${cur || dr ? "" : "disabled"}>Keep it</button>
      <button class="btn quiet" id="skipnote">${cur ? "Leave it as it was" : "Skip"}</button></div>`;
    const field = el.querySelector("[data-notetext]");
    const keep = el.querySelector("#keepnote");
    field.addEventListener("input", () => { keep.disabled = !field.value.trim(); });
    const stopMic = wireMic(el, field, (dr || cur)?.raw || null);
    holdDraft(b.id, field, stopMic);
    const leave = () => {
      stopMic(); NOTE_CTX = S.noteCtx = null; S.noteAsked[b.id] = true; S.noteTaught = true; persist();
      if(ctx.ret === "build") setView("build");
      else { S.view = "main"; render(); }
    };
    keep.onclick = () => {
      stopMic();   // still listening? what was heard is tidied before it's kept
      if(!saveNote(b.id, field.value, stopMic.raw())) return;
      leave();
      toast(noteKept(b.id));
    };
    el.querySelector("#skipnote").onclick = () => { if(cur) setDraft(b.id, ""); leave(); };
  },

  main(el){
    el.innerHTML = `
      <div class="topbar">
        <span class="brandcol"><span class="wordmark">${APP}<span class="dot"></span></span></span>
        <span style="display:flex;gap:2px;align-items:center">
          <button class="btn quiet" id="addbk" style="padding:6px 10px;font-weight:600">+ Add</button>
          <button class="btn quiet" id="themeb" aria-label="Toggle theme" style="padding:6px 8px">${MOON_SVG}</button>
          <button class="btn quiet" id="settingsb" aria-label="Settings" style="padding:6px 8px">${SETTINGS_SVG}</button>
        </span>
      </div>
      <div id="tabwrap" style="flex:1;display:flex;flex-direction:column;min-height:0"></div>
      <nav class="tabbar" role="tablist">
        <button role="tab" data-tab="discover" aria-selected="false"><svg viewBox="0 0 24 24"><path d="M4.5 18.5V7.5a2.5 2.5 0 0 1 2.5-2.5h2.6l2 2h5.9a2.5 2.5 0 0 1 2.5 2.5v9"/><path d="M4.5 18.5h15.5"/><path d="M12 9.6v5.2M9.4 12.2h5.2"/></svg><span class="tl">Discover</span></button>
        <button role="tab" data-tab="saved" aria-selected="false"><svg viewBox="0 0 24 24"><path d="M5 19.5V9.8a1.3 1.3 0 0 1 1.3-1.3h11.4A1.3 1.3 0 0 1 19 9.8v9.7"/><path d="M4 19.5h16"/><path d="M8.2 8.5V6.6a1 1 0 0 1 1-1h5.6a1 1 0 0 1 1 1v1.9"/><path d="M12 12.1v3.2"/></svg><span class="tl">Saved</span></button>
        <button role="tab" data-tab="reading" aria-selected="false"><svg viewBox="0 0 24 24"><path d="M12 7.2C10 5.7 7 5.2 3.5 5.5V18c3.5-.3 6.5.2 8.5 1.7 2-1.5 5-2 8.5-1.7V5.5C17 5.2 14 5.7 12 7.2Z"/><path d="M12 7.2v12.5"/></svg><span class="tl">Reading</span></button>
        <button role="tab" data-tab="you" aria-selected="false"><svg viewBox="0 0 24 24"><path d="M4.5 19.5V5.6a1.1 1.1 0 0 1 1.1-1.1h2.6a1.1 1.1 0 0 1 1.1 1.1v13.9"/><path d="M9.3 19.5V7.4a1.1 1.1 0 0 1 1.1-1.1H13a1.1 1.1 0 0 1 1.1 1.1v12.1"/><path d="m14.9 7.9 2.5-.6a1.1 1.1 0 0 1 1.3.8l2.4 10.3-4 1.1Z"/><path d="M3.5 19.5h17"/></svg><span class="tl">Library</span></button>
      </nav>`;
    el.querySelector("#addbk").onclick = () => { S.addFrom = S.tab; setView("build"); };
    el.querySelector("#themeb").onclick = () => setTheme(isLight() ? "dark" : "light");
    el.querySelector("#settingsb").onclick = settingsSheet;
    el.querySelectorAll("[role=tab]").forEach(t => t.onclick = () => { dropReasonStrip(); dropToast(); S.tab = t.dataset.tab; paintTab(el); });
    lostBar(el);
    paintTab(el);
  },
};
const SPINE_HUES = ["#273F56","#5B2B22","#2E4A3C","#4C3A58","#6E5212","#35494F","#56262F","#24523F",
  "#473B2A","#2C3A5E","#5F4A1C","#3E2D4C","#315247","#5B3326","#28415C","#51442B"];
function spineWall(view){
  view.querySelectorAll(".spinewall,.wallveil").forEach(x => x.remove());
  if(S.tab !== "discover") return;
  const titles = [];
  for(const id of [...S.deck.slice(S.deckPos + 1), ...S.saved, ...rankAll()]){
    const t = BY[id]?.title; if(t && !titles.includes(t)) titles.push(t);
    if(titles.length >= 16) break;
  }
  while(titles.length < 16) titles.push("");
  const wall = document.createElement("div"); wall.className = "spinewall"; wall.setAttribute("aria-hidden", "true");
  wall.innerHTML = titles.map((t, i) => `<div class="sp" style="background:${SPINE_HUES[i % SPINE_HUES.length]}">${esc(shortT(t))}</div>`).join("");
  const veil = document.createElement("div"); veil.className = "wallveil"; veil.setAttribute("aria-hidden", "true");
  view.prepend(veil); view.prepend(wall);
}
function paintTab(el){
  spineWall(el);
  el.querySelectorAll("[role=tab]").forEach(t => t.setAttribute("aria-selected", String(t.dataset.tab === S.tab)));
  const w = el.querySelector("#tabwrap");
  // the same tab repainting under the reader keeps its place; a new tab starts at the top
  const at = w.dataset.showing === S.tab ? w.querySelector(":scope > .scroll")?.scrollTop : 0;
  w.dataset.showing = S.tab; w.innerHTML = "";
  TABS[S.tab](w);
  if(at) w.querySelector(":scope > .scroll").scrollTop = at;
  persist();
}
/* ---------- tier sheet: how was it? ---------- */
function tierSheet(b, after){
  document.querySelectorAll(".sheet,.sheetveil").forEach(x => x.remove());
  const veil = document.createElement("div"); veil.className = "sheetveil";
  const d = document.createElement("div"); d.className = "sheet"; d.style.top = "auto";
  d.innerHTML = `<div class="grab"></div><button class="sheetx" aria-label="Close">×</button><div class="inner" style="text-align:center;padding-bottom:30px">
    <h2 class="h-display" style="font-size:22px;margin:6px 0 2px">${esc(b.title)}</h2>
    <p class="muted" style="font-size:14.5px;margin-bottom:14px">How was it?</p>
    <div style="display:flex;flex-direction:column;gap:9px;max-width:280px;margin:0 auto">
      <button class="btn ghost" data-t="loved">Loved it</button>
      <button class="btn ghost" data-t="fine">It was fine</button>
      <button class="btn ghost" data-t="nope">Not for me</button>
      <button class="btn quiet" data-t="dnf" style="font-size:13.5px">Couldn't finish it</button>
    </div></div>`;
  const close = () => { veil.remove(); d.remove(); };
  veil.onclick = d.querySelector(".sheetx").onclick = d.querySelector(".grab").onclick = close;
  d.querySelectorAll("[data-t]").forEach(x => x.onclick = () => { close(); after(x.dataset.t); });
  app.append(veil, d);
}

/* ---------- tabs ---------- */
/* The strip repaints with every choice: put it back where it was, then make sure the
   chosen tab is really in view (the right edge fades, so "in view" stops short of it). */
let STRIP_X = 0;
function seatStrip(m){
  if(!m || !m.isConnected) return;
  m.scrollLeft = STRIP_X;
  const on = m.querySelector('[aria-pressed="true"]');
  if(on){
    const a = on.getBoundingClientRect(), b = m.getBoundingClientRect();
    if(a.left < b.left + 12 || a.right > b.right - 30) m.scrollLeft += a.left + a.width / 2 - b.left - b.width / 2;
  }
  STRIP_X = m.scrollLeft;
}
const TABS = {
  discover(w){
    if(S.blind && S.tiers.loved.length){ S.blind = false; if(S.mode === "surprise"){ S.mode = "foryou"; buildDeck(); } }   // now there's someone to pick for
    const modeChips = [["foryou","For you"],["surprise","Surprise me"],["fresh","New"]];
    modeChips.splice(1, 0, ["mood","Mood"]);   // second, so it's on screen at every phone width
    const liking = S.mode === "like" && BY[S.likeId];
    w.innerHTML = `
      <div class="modes" id="modes">
        ${liking ? `<button class="chip" id="likechip" aria-pressed="true">Like ${esc(shortT(BY[S.likeId].title))} <span style="opacity:.75">×</span></button>` : ""}
        ${modeChips.map(([k,t]) => `<button class="chip" data-m="${k}" aria-pressed="${String(S.mode===k)}">${t}</button>`).join("")}
        ${GENRES.map(([k,t]) => `<button class="chip" data-g="${k}" aria-pressed="${String(S.mode==="genre"&&S.genre===k)}">${t}</button>`).join("")}
      </div>
      <div id="deckarea" style="flex:1;display:flex;flex-direction:column;min-height:0"></div>`;
    refreshTasteTitle();
    const strip = w.querySelector("#modes");
    seatStrip(strip); requestAnimationFrame(() => seatStrip(strip));   // a first render paints before it's on the page
    strip.addEventListener("scroll", () => { if(strip.isConnected) STRIP_X = strip.scrollLeft; }, { passive: true });
    w.querySelector("#likechip")?.addEventListener("click", () => {
      S.mode = "foryou"; S.likeId = null; buildDeck(); paintTab(w.closest(".view"));
    });
    w.querySelectorAll("[data-m]").forEach(c => c.onclick = () => {
      if(c.dataset.m === "mood"){ moodFlow(w); return; }
      dropToast(); S.blind = false; S.mode = c.dataset.m; S.genre = null; S.likeId = null; buildDeck(); paintTab(w.closest(".view"));
    });
    w.querySelectorAll("[data-g]").forEach(c => c.onclick = () => {
      dropToast(); S.mode = "genre"; S.genre = c.dataset.g; S.likeId = null; buildDeck(); paintTab(w.closest(".view"));
    });
    const area = w.querySelector("#deckarea");
    if(S.mode === "fresh"){
      const usable = FRESH.some(b => !known(b.id));
      if(!usable || Date.now() - freshAt >= FRESH_TTL){
        area.innerHTML = `<div class="empty">Checking what's new at the counter…</div>`;
        ensureFresh().then(() => {
          if(S.mode !== "fresh" || !w.isConnected) return;
          if(!FRESH.some(b => !known(b.id))){
            area.innerHTML = `<div class="empty">Couldn't reach the new shelves just now.<br>Check your connection and try again.</div>`;
            return;
          }
          buildDeck(); drawDeck(area);
        });
        return;
      }
      if(!S.deck.length || S.deckPos >= S.deck.length || !S.deck.every(id => BY[id]?.live || BY[id]?.fresh)) buildDeck();
      drawDeck(area);
      return;
    }
    ensureFresh().catch(() => {});   // warm the fresh pool in the background for For-you deals
    if(!S.deck.length || S.deckPos >= S.deck.length) buildDeck();
    drawDeck(area);
  },

  /* Saved, one pile at a time. iOS-grammar rows: swipe left to remove, drag the handle to
     pin a place, tap for the book. Everything else you can do with it is on its sheet. */
  saved(w){
    orderPiles();
    const all = S.saved, at = shownPile(), ids = pileIds(at.id).filter(id => BY[id]), many = sorted();
    const bare = !all.length && !S.piles.length, held = ids.some(id => pinned(id, at.id)), top = at.id === NEXT && many;
    const say = [at.ours && BY_US,
      held ? !at.ours && `<span>Pinned books stay put.</span>` : top ? `<span>Where we'd start, out of all ${all.length}.</span>` : ids.length > 1 && !at.ours && `<span>In our order. Drag to change it.</span>`].filter(Boolean).join("");
    w.innerHTML = `<div class="scroll savedscroll">
      <div class="pad savedhead">
        <h1 class="h-display" style="font-size:26px">${all.length ? `${all.length} book${all.length>1?"s":""} saved` : "Nothing saved yet"}</h1>
      </div>
      ${bare ? "" : stripHtml(piles(), at.id, pileIds)}
        ${say || held || at.id !== NEXT ? `<div class="pileline">
          ${say}
          ${held ? `<button class="morelink" id="unpinall">Let Handed order it</button>` : ""}
          ${at.id !== NEXT ? `<button class="morelink" id="editpile">${at.ours ? "Make it yours" : "Edit pile"}</button>` : ""}</div>` : ""}
        <div class="rows nsrows" id="rows"></div></div>`;
    const rows = w.querySelector("#rows");
    const repaint = () => { const v = w.closest(".view"); if(v){ paintTab(v); } };
    // another pile starts from its top, with the strip where the thumb left it
    const show = id => { S.pileAt = id;
      const sc = document.querySelector(".savedscroll"), head = sc?.querySelector(".savedhead");
      const y = head ? Math.min(sc.scrollTop, head.offsetTop + head.offsetHeight) : 0;   // where the strip sits before it sticks: stuck, its own offset is the scroll
      paintSaved(true); const to = document.querySelector(".savedscroll"); if(to) to.scrollTop = y; };
    wireStrip(w, show, ON_SAVED);
    w.querySelector("#editpile")?.addEventListener("click", () => pileSheet(at));
    w.querySelector("#unpinall")?.addEventListener("click", () => {
      const sn = snapshotShelf();
      unpinPile(at.id); paintSaved(true);
      toastUndo("Back in our order.", () => { restoreShelf(sn); paintSaved(); });
    });
    if(bare){
      rows.innerHTML = `<div class="empty"><span style="font-size:34px" aria-hidden="true">⌂</span>
        Swipe right on anything you'd want handed to you.<br>It lands here.
        <button class="chip achip" id="addsv" style="font-style:normal;font-size:14px;margin-top:6px">+ Add books you've read</button></div>`;
      rows.querySelector("#addsv").onclick = () => { S.addFrom = "saved"; setView("build"); };
      return;
    }
    if(!ids.length){
      rows.innerHTML = `<div class="empty pileempty">${at.id === NEXT ? "All clear. The next book you save lands here." : "Room here for something good. Open any saved book and tap Move to a pile."}</div>`;
      return;
    }
    const why = pileWhy(ids, at.id);
    const doRemove = b => {
      const sn = removeBook(b.id);
      repaint();
      toastUndo("Off your saved list.", () => { restoreShelf(sn);
        const v2 = document.querySelector(".view.main"); if(v2){ paintTab(v2); } });
    };
    ids.forEach((id, i) => {
      const b = BY[id], lead = i ? null : why;
      const row = document.createElement("div"); row.className = "rowb ns"; row.dataset.id = id;
      row.innerHTML = `
        <button class="rowrm" data-a="rm" aria-label="Remove ${esc(b.title)}">Remove</button>
        <div class="rowslide">
          ${cover(b)}
          <div class="ri">
            <div class="t" role="button" tabindex="0">${esc(b.title)}${pinned(id, at.id) ? PIN_SVG : ""}</div>
            <div class="sub nw">${esc(b.author)}${top && homeOf(id) !== REST ? ` · <i>${esc(pileName(homeOf(id)))}</i>` : ""}</div>
            ${lead ? `<div class="pilewhy">${lead.own ? HOME_SVG : ""}<span>${lead.say}</span></div>` : ""}
            ${S.owned[id] && !lead?.own ? `<div class="owntag">${HOME_SVG}On your shelf at home</div>` : ""}
          </div>
          <span class="nshandle" data-a="drag" aria-label="Reorder ${esc(b.title)}">
            <svg viewBox="0 0 24 24" width="17" height="17" style="stroke:currentColor;fill:none;stroke-width:1.8"><path d="M5 9h14M5 15h14"/></svg>
          </span>
        </div>`;
      const title = row.querySelector(".t");   // a thumb taps anywhere on the row; a keyboard opens the book from its title
      title.onkeydown = e => { if(e.key === "Enter" || e.key === " "){ e.preventDefault(); openSheet(b); } };
      row.querySelector('[data-a="rm"]').onclick = e => { e.stopPropagation(); doRemove(b); };
      wireNsRow(row, b, doRemove, rows, repaint);
      rows.appendChild(row);
    });
    const ground = document.createElement("p");
    ground.className = "groundline";
    ground.textContent = "No due dates here.";
    rows.appendChild(ground);
  },

  /* The open books. A quiet room: what's underway, a note while it's fresh, and the ways out. */
  reading(w){
    const ids = readingIds(), n = ids.length;
    w.innerHTML = `<div class="scroll readscroll">${n ? `
      <div class="pad savedhead"><h1 class="h-display" style="font-size:26px">${n === 1 ? "One book" : n < NUM.length ? `${capital(numW(n))} books` : `${n} books`} underway</h1></div>
      ${nowHtml(ids)}` : `
      <div class="empty readempty">${OPEN_SVG}
        <h1 class="h-display">Nothing underway yet.</h1>
        <p>Mark a book <b>I'm reading this</b> when you start it, and it lives here. Jot down what you think along the way.</p>
        <button class="chip achip" id="addnow">+ Add what you're reading</button></div>`}</div>`;
    wireNow(w);
    w.querySelector("#addnow")?.addEventListener("click", () => { S.addFrom = "reading"; setView("build"); });
  },

  you(w){
    rebuildProfile();
    const [d,s,l,p] = S.ax;
    const axes = [["Light","Dark",d],["Grounded","Strange",s],["Plot-first","Prose-first",l],["Quick","Slow burn",p]];
    sortLib();
    const all = rankAll(), at = libShown(), ids = libIds(at.id).filter(id => BY[id]), no = at.id === ALL ? S.tiers.nope.filter(id => BY[id]) : [];   // the unranked wait under the whole ranking, not under a slice of it
    const four = plateFour();
    const qn = queueCount();
    const notedList = Object.entries(S.notes || {}).filter(([id]) => BY[id]).sort((a, z) => (z[1].d || 0) - (a[1].d || 0));
    const margRow = ([id, n]) => `<button class="margrow" data-note="${esc(id)}">
            <b>${esc(fullT(BY[id].title))}</b><span>${esc(notePreview(n.text))}</span></button>`;
    const dn = at.id === ALL ? (S.dnf || []).filter(id => BY[id]) : [];
    w.innerHTML = `
      <div class="scroll libscroll">
        <div class="pad" style="padding-bottom:6px"><span class="kicker">Reader file</span>
          <h1 class="h-display" style="font-size:25px;font-style:italic;font-weight:480" data-tastetitle>${esc(S.tasteTitle || "still reading you…")}</h1>
          <button class="morelink filelink" id="fileb">How we know →</button></div>
        ${qn ? `<div class="pad" style="padding-top:0;padding-bottom:4px">
          <button class="queuepill" id="runq"><b>${qn} book${qn>1?"s":""} to place</b>, two at a time →</button></div>` : ""}
        ${all.length ? `
        <div class="pad" style="padding-top:0;padding-bottom:4px;flex-direction:row;justify-content:space-between;align-items:center;gap:8px">
          <span class="kicker">Your shelf · ${all.length}</span>
          ${ranked().length > 2 ? `<button class="chip achip" id="settle" style="font-size:13px;flex:none">Settle it</button>` : ""}
        </div>
        <section class="shelfsec" aria-label="Your ranking">${stripHtml(libPiles(), at.id, libIds)}
          ${at.id === ALL ? "" : `<div class="pileline">${at.ours ? BY_US : ids.length > 1 ? "<span>In your all-time order.</span>" : ""}
            <button class="morelink" id="editpile">${at.ours ? "Make it yours" : "Edit pile"}</button></div>`}
          <div class="rows" id="rank" style="padding-top:2px"></div></section>
        ${no.length ? `
        <div class="pad" style="padding-top:8px;padding-bottom:4px"><span class="kicker" style="color:var(--ink2)">Not for me · ${no.length}</span></div>
        <div class="rows" id="noperows" style="padding-top:2px"></div>` : ""}` : `
        <div class="pad" style="padding-top:0"><div class="statcard" style="margin:0">
          <b class="cardtitle">Your shelf is empty.</b>
          <p class="muted" style="font-size:14px;margin-top:4px">Add books you've read and rank them two at a time. That's how we learn your taste.</p>
          <button class="chip achip" id="addb" style="margin-top:10px">Add books</button></div></div>`}
        ${dn.length ? `
        <div class="pad" style="padding-top:8px;padding-bottom:4px"><span class="kicker" style="color:var(--ink2)">Couldn't finish · ${dn.length}</span></div>
        <div class="rows" id="dnfrows" style="padding-top:2px"></div>` : ""}
        <div class="pad" style="padding-top:8px;padding-bottom:4px;flex-direction:row;justify-content:space-between;align-items:baseline">
          <span class="kicker">Taste profile</span>
          ${four.length ? `<button class="chip achip" id="plateb" style="font-size:13px">Share your bookplate</button>` : ""}
        </div>
        <div class="statcard" style="margin-top:0">
          ${all.length || S.saved.length || Object.keys(S.reading).length
            ? axes.map(([a,b2,v]) => `<div class="axis"><div class="lbl"><span>${a}</span><span>${b2}</span></div><div class="bar"><i style="left:${(v*100).toFixed(0)}%"></i></div></div>`).join("")
              + `<p class="muted" style="font-size:12.5px;font-style:italic;margin:10px 0 0">Your Loved shelf moves this most. Duels fine-tune it.</p>`
            : `<p class="muted" style="font-size:14px">This draws itself after your first few books.</p>`}
        </div>
        <div class="pad" style="padding-top:8px;padding-bottom:4px"><span class="kicker">Your marginalia</span></div>
        <div class="statcard" id="margcard" style="margin-top:0">
          ${notedList.length ? `
          <p class="muted" style="font-size:13px;margin-bottom:9px">Your words, quoted back when we hand you something.</p>
          ${notedList.filter(([id]) => onShelf(id)).map(margRow).join("")}
          ${notedList.some(([id]) => !onShelf(id)) ? `<div class="margoff">No longer on your shelf</div>
          ${notedList.filter(([id]) => !onShelf(id)).map(margRow).join("")}` : ""}`
          : `<p class="muted" style="font-size:13.5px">Open a book you\u2019ve read and tap \u201cAdd a note\u201d. We quote you back.</p>`}
        </div>
        ${(S.mutedAuthors || []).length ? `
        <div class="pad" style="padding-top:8px;padding-bottom:4px"><span class="kicker">Muted authors</span></div>
        <div class="statcard" id="mutedcard" style="margin-top:0">
          <p class="muted" style="font-size:13px;margin-bottom:9px">Still on your shelf, just not recommended.</p>
          <div class="tagrow">${S.mutedAuthors.map((a, i) => `<button class="chip" data-unmute="${i}" style="font-size:13px">${esc(a)} <span style="opacity:.7">×</span></button>`).join("")}</div>
        </div>` : ""}
        <div class="pad" style="padding-top:8px;padding-bottom:4px"><span class="kicker">The counter's notes</span></div>
        <div class="statcard" id="lifecard" style="margin-top:0">
          <p class="muted" style="font-size:14px;margin-bottom:10px">Anything else we should know about you?</p>
          ${S.lifeAns.length ? `<div class="tagrow" style="margin-bottom:12px">${S.lifeAns.map(a => `<span class="tag" style="font-size:13px">${esc(a.label)}</span>`).join("")}</div>` : ""}
          ${(S.lifeNotes || []).length ? `<div class="tagrow" style="margin-bottom:12px">${S.lifeNotes.map((n, i) =>
            `<button class="chip" data-ln="${i}" aria-label="Remove note: ${esc(n)}" style="font-size:13px">${esc(n)} <span style="opacity:.7">×</span></button>`).join("")}</div>` : ""}
          <form id="lnote" style="display:flex;gap:8px">
            <input type="text" class="lnotein" autocomplete="off" value="" placeholder="e.g. &#8220;I do triathlons&#8221;">
            <button class="chip achip" style="flex:none">Keep it</button>
          </form>
          <div class="intros" style="margin-top:14px">
            <div class="introw">
              <div class="ipn"><b>Goodreads</b><small>Your stars set the first order.</small>
                ${S.grImported ? `<small class="insight">Imported. Duels settle the order.</small>` : ""}</div>
              <label class="chip achip" style="flex:none;font-size:12.5px;cursor:pointer">${S.grImported ? "Import again" : "Import CSV"}<input id="grfile2" type="file" accept=".csv,text/csv" hidden></label>
            </div>
            <div class="introw">
              <div class="ipn"><b>Drop any list</b><small>Text, a screenshot or a shelf photo. It's read on your device, and the titles are looked up on Open Library.</small></div>
              <label class="chip achip" style="flex:none;font-size:12.5px;cursor:pointer">Choose file<input id="dropfile2" type="file" accept=".csv,.txt,text/csv,text/plain,image/*" hidden></label>
            </div>
            <div class="introw">
              <div class="ipn"><b>Say your shelf</b><small>Read us your titles out loud. We'll write them down.</small></div>
              <button class="chip achip" id="voiceb2" style="flex:none;font-size:12.5px">Start talking</button>
            </div>
            <div class="introw">
              <div class="ipn"><b>Apple Books charts</b><small>This week's top sellers feed New automatically.</small></div>
            </div>
          </div>
        </div>
        <div style="height:24px"></div>
      </div>`;
    const show = id => { S.lib.at = id;
      const sc = document.querySelector(".libscroll"), y = sc ? Math.min(sc.scrollTop, sc.querySelector(".shelfsec").offsetTop) : 0;
      paintSaved(true); const to = document.querySelector(".libscroll"); if(to) to.scrollTop = y; };
    wireStrip(w, show, ON_LIB);
    w.querySelector("#editpile")?.addEventListener("click", () => pileSheet(at, null, ON_LIB));
    const rank = w.querySelector("#rank"), readRow = (id, box) => {
      const b = BY[id], at = overallRank(id);
      const row = document.createElement("div"); row.className = "rowb rank ns"; row.dataset.id = id;
      row.innerHTML = `<button class="rowrm" aria-label="Remove ${esc(b.title)} from your shelf">Remove</button>
        <div class="rowslide">${at ? `<span class="rn">${at}</span>` : ""}${cover(b)}<div class="ri">
          <div class="t">${markTitle(b, !!at)}</div>
          <div class="sub nw">${esc(b.author)}${at && S.seeded[id] ? ` · <i>${S.seeded[id] === 2 ? "still settling" : "not dueled yet"}</i>` : ""}</div>
          ${rowNote(id)}
        </div></div>`;
      row.querySelector("[data-quill]")?.addEventListener("click", () => noteSheet(b));
      const doRemove = b2 => {
        const sn = removeBook(b2.id);
        paintTab(w.closest(".view"));
        toastUndo("Off your shelf.", () => { restoreShelf(sn);
          const v2 = document.querySelector(".view.main"); if(v2) paintTab(v2); });
      };
      row.querySelector(".rowrm").onclick = e => { e.stopPropagation(); doRemove(b); };
      wireNsRow(row, b, doRemove, box, () => paintTab(w.closest(".view")));
      box.appendChild(row);
    };
    if(rank){
      if(at.id !== ALL) ids.forEach(id => readRow(id, rank));
      else for(const t of ["loved", "fine"]){   // two headings over one ranking: the numbers run straight through
        const l = ids.filter(id => S.tiers[t].includes(id) && BY[id]); if(!l.length) continue;
        const hd = document.createElement("h2");
        hd.className = "tierhead"; hd.textContent = TIER_LABEL[t];
        rank.appendChild(hd);
        l.forEach(id => readRow(id, rank));
      }
      if(!ids.length) rank.innerHTML = `<div class="empty pileempty">${at.id === ALL ? "Nothing ranked yet. The books you like line up here, best first." : "Room here for something good. Open any book in your ranking and tap Move to a pile."}</div>`;
      const nos = w.querySelector("#noperows"); no.forEach(id => readRow(id, nos));
    }
    const dnrows = w.querySelector("#dnfrows");
    if(dnrows){
      (S.dnf || []).filter(id => BY[id]).forEach(id => {
        const b = BY[id];
        const row = document.createElement("div"); row.className = "rowb rank ns";
        row.innerHTML = `<button class="rowrm" aria-label="Forget that you set ${esc(b.title)} down">Forget</button>
          <div class="rowslide">${cover(b)}<div class="ri">
            <div class="t">${markTitle(b, true)}</div>
            <div class="sub nw">${esc(b.author)}</div>
            ${rowNote(id) || `<div class="sub"><i>set down unfinished</i></div>`}
          </div></div>`;
        const doForget = b2 => {
          unDnf(b2.id);
          paintTab(w.closest(".view"));
          toastUndo("Forgotten. It can be dealt again.", () => {
            if(!(S.dnf || []).includes(b2.id)) S.dnf.push(b2.id);
            rebuildProfile(); refreshTasteTitle(); persist();
            const v2 = document.querySelector(".view.main"); if(v2) paintTab(v2);
          });
        };
        row.querySelector(".rowrm").onclick = e => { e.stopPropagation(); doForget(b); };
        wireNsRow(row, b, doForget, dnrows, () => paintTab(w.closest(".view")));
        dnrows.appendChild(row);
      });
    }
    w.querySelectorAll("[data-note]").forEach(x => x.onclick = () => noteSheet(BY[x.dataset.note]));
    w.querySelectorAll("[data-unmute]").forEach(x => x.onclick = () => {
      const name = S.mutedAuthors[+x.dataset.unmute];
      unmuteAuthor(name);
      toast(`${name} is back in the running.`);
      paintTab(w.closest(".view"));
    });
    w.querySelector("#fileb").onclick = () => readerFile();
    w.querySelector("#runq")?.addEventListener("click", runQueue);
    w.querySelector("#settle")?.addEventListener("click", () => settleIt(w));
    w.querySelector("#addb")?.addEventListener("click", () => setView("build"));
    w.querySelector("#plateb")?.addEventListener("click", () => bookplate(plateFour()));
    const lf = w.querySelector("#lnote");
    lf.onsubmit = e => {
      e.preventDefault();
      const input = lf.querySelector("input");
      const v = input.value.trim();
      if(!v) return;
      const kept = addLifeNote(v);
      if(kept !== "full") input.value = "";
      if(kept === "kept" || kept === "tender") paintTab(w.closest(".view"));
      toast(LIFE_SAY[kept]);
    };
    w.querySelectorAll("[data-ln]").forEach(x => x.onclick = () => {
      const back = dropLifeNote(+x.dataset.ln);
      paintTab(w.closest(".view"));
      toastUndo("Crossed out.", () => { back(); repaintHere(); });
    });
    const gf = w.querySelector("#grfile2");
    gf.onchange = async e => {
      const f = e.target.files[0]; if(!f) return;
      e.target.value = "";
      try { goodreadsFlow(await f.text(), repaintHere); }
      catch(err){ toast(NOT_CSV); }
    };
    w.querySelector("#voiceb2").onclick = () => voiceSheet(repaintHere);
    w.querySelector("#dropfile2").onchange = e => {
      const f = e.target.files[0]; if(!f) return;
      e.target.value = "";
      dropListFlow(f, repaintHere);
    };
  },
};

/* Nightstand row grammar: swipe left reveals Remove (keep going to remove outright),
   the ⠿ handle drags the row to a new queue position, a plain tap opens the sheet.
   Pointer events, so mouse-drag works exactly like touch. */
function wireNsRow(row, b, doRemove, rows, repaint){
  const slide = row.querySelector(".rowslide");
  const handle = row.querySelector(".nshandle");
  const OPEN = -88;
  let sx = null, sy = null, dx = 0, mode = null, justSwiped = false;
  const settle = x => { slide.style.transition = "transform .25s ease"; slide.style.transform = x ? `translateX(${x}px)` : ""; row.classList.toggle("open", x === OPEN); };
  const closeOthers = () => rows.querySelectorAll(".rowb.ns.open").forEach(r => {
    if(r === row) return;
    const s = r.querySelector(".rowslide");
    s.style.transition = "transform .25s ease"; s.style.transform = ""; r.classList.remove("open");
  });
  slide.addEventListener("pointerdown", e => {
    justSwiped = false;
    const on = e.target.closest("button, .nshandle");
    if(on && !on.matches(".quill")) return;   // a swipe may start on the quill: it sits where thumbs do
    sx = e.clientX; sy = e.clientY; dx = 0; mode = null;
  });
  slide.addEventListener("pointermove", e => {
    if(sx === null) return;
    const mx = e.clientX - sx, my = e.clientY - sy;
    if(!mode){
      if(Math.abs(mx) > 9 && Math.abs(mx) > Math.abs(my) * 1.3){ mode = "x"; closeOthers(); slide.setPointerCapture(e.pointerId); }   // captured only now, so a plain tap still reaches the quill
      else if(Math.abs(my) > 9) mode = "scroll";
      else return;
    }
    if(mode !== "x") return;
    dx = Math.min(10, Math.max(-row.offsetWidth * 0.85, mx + (row.classList.contains("open") ? OPEN : 0)));
    slide.style.transition = "none";
    slide.style.transform = `translateX(${dx}px)`;
  });
  const endX = () => {
    if(sx === null) return;
    if(mode === "x"){
      justSwiped = true;
      const w0 = row.offsetWidth;
      if(dx < -w0 * 0.55){
        slide.style.transition = "transform .2s ease"; slide.style.transform = `translateX(${-w0}px)`;
        setTimeout(() => doRemove(b), 150);
      }
      else if(dx < -52) settle(OPEN);
      else settle(0);
    }
    sx = sy = null; mode = null; dx = 0;
  };
  slide.addEventListener("pointerup", endX);
  slide.addEventListener("pointercancel", endX);
  slide.addEventListener("click", e => {
    if(e.target.closest("button, .nshandle")) return;
    if(justSwiped){ justSwiped = false; return; }
    if(row.classList.contains("open")){ settle(0); return; }
    openSheet(b);
  });
  // --- the handle: drag to a new queue slot (rows without one just swipe) ---
  if(!handle) return;
  handle.addEventListener("pointerdown", e => {
    e.preventDefault(); e.stopPropagation();
    handle.setPointerCapture(e.pointerId);
    closeOthers();
    const items = [...rows.querySelectorAll(".rowb.ns")];
    const myIdx = items.indexOf(row);
    const rects = items.map(r => r.getBoundingClientRect());
    const slot = rects[myIdx].height;   // rows sit flush, a hairline between them
    const startY = e.clientY, sc = rows.closest(".scroll"), from = sc.scrollTop;
    let tgt = myIdx, lastY = startY, raf = 0;
    row.classList.add("dragging");
    // held near an edge, the pile scrolls under the book: a long one is still one drag
    const creep = () => {
      const box = sc.getBoundingClientRect(), was = sc.scrollTop, step = lastY < box.top + 88 ? -7 : lastY > box.bottom - 44 ? 7 : 0;
      if(step){ sc.scrollTop = Math.min(was + step, Math.max(from, rects[rects.length - 1].bottom - box.top + from + 48 - box.height)); if(sc.scrollTop !== was) place(); }
      raf = requestAnimationFrame(creep);
    };
    const onMove = ev => { lastY = ev.clientY; place(); };
    const place = () => {
      const y = lastY + sc.scrollTop - from;
      row.style.transform = `translateY(${y - startY}px)`;
      tgt = myIdx;
      for(let i = 0; i < items.length; i++){
        if(i === myIdx) continue;
        const mid = rects[i].top + rects[i].height / 2;
        if(i < myIdx && y < mid) tgt = Math.min(tgt, i);
        if(i > myIdx && y > mid) tgt = Math.max(tgt, i);
      }
      items.forEach((r, i) => {
        if(r === row) return;
        let off = 0;
        if(tgt < myIdx && i >= tgt && i < myIdx) off = slot;
        if(tgt > myIdx && i > myIdx && i <= tgt) off = -slot;
        r.style.transition = "transform .16s ease";
        r.style.transform = off ? `translateY(${off}px)` : "";
      });
    };
    raf = requestAnimationFrame(creep);
    const onUp = ev => {
      cancelAnimationFrame(raf);
      if(ev.type === "pointercancel") tgt = myIdx;   // the phone took the touch away: nobody chose this place
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onUp);
      row.classList.remove("dragging");
      if(tgt !== myIdx){
        const p = shownPile().id;
        pinAt(b.id, items[tgt].dataset.id, p);
        const top = p === NEXT ? "up next" : "on top";
        toast(tgt === 0 ? `${shortT(b.title)} is ${top}. The rest follow our order.` : "Pinned there. The rest follow our order.");
      }
      repaint();
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onUp);
  });
}

/* Settle it: duel two neighbors; if the lower one wins, they swap */
function settleIt(w){
  const pairs = [];
  for(const t of ["loved","fine"]){
    const arr = S.tiers[t];
    for(let i = 0; i + 1 < arr.length; i++)
      if(S.seeded[arr[i]] || S.seeded[arr[i+1]]) pairs.push([t, i]);
    const asked = new Set(S.compLog.map(c => [c[0], c[1]].sort().join("|"))), open = arr.map((_, i) => i).filter(i => i + 1 < arr.length && !asked.has([arr[i], arr[i + 1]].sort().join("|")));
    const from = open.length ? open : arr.map((_, i) => i).slice(0, -1);   // a pair they've already settled comes back only when every pair has been
    if(arr.length > 1) pairs.push([t, from[Math.floor(Math.random() * from.length)]]);
  }
  if(!pairs.length){ toast("Rank two more books first."); return; }
  const [t, i] = pairs[hash32(String(Date.now())) % pairs.length];
  const arr = S.tiers[t];
  const [a, b2] = [arr[i], arr[i+1]];
  const A = BY[a], B = BY[b2];
  const veil = document.createElement("div"); veil.className = "sheetveil";
  const d = document.createElement("div"); d.className = "sheet"; d.style.top = "auto";
  d.innerHTML = `<div class="grab"></div><button class="sheetx" aria-label="Close">×</button><div class="inner" style="text-align:center">
      <h2 class="h-display" style="font-size:22px;margin:8px 0 16px">Which did you like better?</h2>
      <div class="pair" style="display:flex;gap:14px;justify-content:center">
        <button class="card2 mini" data-p="${esc(a)}">${cover(A)}<span class="t">${esc(A.title)}</span></button>
        <button class="card2 mini" data-p="${esc(b2)}">${cover(B)}<span class="t">${esc(B.title)}</span></button>
      </div>
      <button class="btn quiet" id="xskip" style="margin-top:12px">Too close to call</button></div>`;
  const close = () => { veil.remove(); d.remove(); };
  veil.onclick = d.querySelector(".sheetx").onclick = d.querySelector(".grab").onclick = d.querySelector("#xskip").onclick = close;
  d.querySelectorAll("[data-p]").forEach(x => x.onclick = () => {
    const win = x.dataset.p, lose = win === a ? b2 : a;
    const entry = [win, lose], sn = snapshotShelf();
    S.compLog.push(entry);
    delete S.seeded[a]; delete S.seeded[b2]; S.placeQueue = (S.placeQueue || []).filter(e => e.id !== a && e.id !== b2);
    if(win === b2){ arr[i] = b2; arr[i+1] = a; }
    rebuildProfile(); refreshTasteTitle(); persist(); close();
    paintTab(w.closest(".view"));
    toastUndo(`${shortT(BY[win].title)} ${win === b2 ? "moves up to" : "holds"} #${overallRank(win)}.`, () => { dropReasonStrip(); restoreShelf(sn); repaintHere(); });
    offerReason(entry);
  });
  app.append(veil, d);
}

/* ---------- bookplate: up to four loved books, typeset, to be shown ----------
   The public one. "Send it to someone" is a book handed to one friend; this is a shelf held up for
   anyone, so it's made to be posted: square, or tall for a story. Only loved books go on it, and
   nothing private does: what's said about the reader comes from those books alone.
   They're chosen in the composer's own picker (S.faves), topped up from the rank. It's a real PNG
   drawn on canvas: covers are tried with CORS and fall back to painted spines (the Goodreads CDN
   sends no CORS headers), so the canvas never taints and export always works. */
const plateShelf = () => S.tiers.loved.filter(id => BY[id]);
function plateFour(){
  const loved = plateShelf(), picks = (S.faves || []).filter(id => loved.includes(id)).slice(0, 4);
  return [...picks, ...loved.filter(id => !picks.includes(id))].slice(0, 4);
}
function toggleFave(id){
  prunePins();
  const i = S.faves.indexOf(id);
  if(i >= 0) S.faves.splice(i, 1);
  else if(S.faves.length >= 4){ toast("That's four. Tap one to take it off first."); return false; }
  else S.faves.push(id);
  persist(); return true;
}
function plateImg(srcs){
  return new Promise(res => {
    if(!srcs || !srcs.length) return res(null);
    let done = false;
    const settle = v => { if(!done){ done = true; res(v); } };
    const i = new Image(); i.crossOrigin = "anonymous";
    i.onload = () => settle(i);
    i.onerror = () => settle(plateImg(srcs.slice(1)));
    setTimeout(() => settle(null), 6000);
    i.src = srcs[0];
  });
}
function plateWrap(x, text, maxW, maxLines = 3){
  const words = String(text).split(/\s+/), lines = [];
  let cur = "";
  for(let w of words){
    // one unbroken run wider than the line is broken by hand
    while(w.length > 1 && x.measureText(w).width > maxW){
      let n = w.length - 1; while(n > 1 && x.measureText(w.slice(0, n)).width > maxW) n--;
      if(cur){ lines.push(cur); cur = ""; } lines.push(w.slice(0, n)); w = w.slice(n);
    }
    const t = cur ? cur + " " + w : w;
    if(x.measureText(t).width > maxW && cur){ lines.push(cur); cur = w; } else cur = t;
  }
  if(cur) lines.push(cur);
  return lines.slice(0, maxLines);
}
/* ---------- the card stock ----------
   Every picture we hand out is cut from the same sheet: 1080 by 1350, the paper and ink of
   whichever room the reader is in, a double brass frame, and the mark at the foot. */
const CARD_W = 1080, CARD_H = 1350, DISP = `"Source Serif 4",Georgia,serif`, SANS = `"Figtree",system-ui,sans-serif`;
async function cardStock(H = CARD_H){
  const css = getComputedStyle(document.documentElement), C = n => css.getPropertyValue(n).trim();
  // a face the page hasn't used yet isn't loaded, and a canvas won't wait for it
  await Promise.race([Promise.all([`600 40px ${DISP}`, `italic 500 40px ${DISP}`, `700 40px ${SANS}`, `400 40px ${SANS}`].map(f => document.fonts.load(f))).catch(() => {}), new Promise(r => setTimeout(r, 3000))]);
  const cv = document.createElement("canvas"); cv.width = CARD_W; cv.height = H;
  const x = cv.getContext("2d"), c = { cv, x, H, paper: C("--paper"), ink: C("--ink"), ink2: C("--ink2"), brass: C("--brass"), soft: C("--brass-soft"), line: C("--line") };
  x.fillStyle = c.paper; x.fillRect(0, 0, CARD_W, H);
  x.strokeStyle = c.soft; x.lineWidth = 3; x.strokeRect(46, 46, CARD_W - 92, H - 92);
  x.lineWidth = 1.25; x.strokeRect(64, 64, CARD_W - 128, H - 128);
  x.textAlign = "center"; x.textBaseline = "alphabetic";
  return c;
}
const cardPng = c => new Promise(r => c.cv.toBlob(r, "image/png"));
function cardMark({ x, ink, brass }, y, size = 30){
  const k = size / 30, mark = "H A N D E D", dot = 4.5 * k, cx = CARD_W / 2 - dot - 3 * k;
  x.fillStyle = ink; x.font = `700 ${size}px ${SANS}`;
  const mw = x.measureText(mark).width;
  x.fillText(mark, cx, y);
  x.fillStyle = brass; x.beginPath(); x.arc(cx + mw / 2 + 11 * k, y - dot, dot, 0, 7); x.fill();   // a full stop, on the baseline
}
function cardSwell({ x, brass }, y, w){
  x.save(); x.translate((CARD_W - w) / 2, y); x.scale(w / 160, w / 160); x.translate(0, -4);
  x.fillStyle = brass; x.fill(new Path2D(SWELL)); x.restore();
}
/* A cover where CORS allows, a painted spine where it doesn't. The type on a spine grows with
   it and gives way to the longest word. */
function cardCover({ x, line }, b, img, x0, y0, w, h, r = 8){
  const box = () => { x.beginPath(); if(x.roundRect) x.roundRect(x0, y0, w, h, r); else x.rect(x0, y0, w, h); };
  x.save(); box(); x.clip();
  if(img){
    const s = Math.max(w / img.width, h / img.height);
    x.drawImage(img, x0 + (w - img.width * s) / 2, y0 + (h - img.height * s) / 2, img.width * s, img.height * s);
  } else {
    const [c1, c2] = SPINE_COLORS[hash32(b.id) % SPINE_COLORS.length], k = w / 192, room = w - 28 * k, t = coverTitle(b.title);
    const g = x.createLinearGradient(x0, y0, x0 + w, y0 + h);
    g.addColorStop(0, c1); g.addColorStop(1, c2);
    x.fillStyle = g; x.fillRect(x0, y0, w, h);
    let fs = 19 * k; x.font = `600 ${fs}px ${DISP}`;
    const widest = Math.max(...t.split(/\s+/).map(q => x.measureText(q).width));
    if(widest > room) x.font = `600 ${fs *= room / widest}px ${DISP}`;
    x.fillStyle = "#F6EDD8";
    cardFit(x, t, () => x.font, fs, fs, room, 5).ls.slice(0, 5).forEach((l, i) => x.fillText(l, x0 + w / 2, y0 + 92 * k + i * fs * 1.32));
    x.font = `italic ${15 * k}px ${DISP}`; x.globalAlpha = .85;
    x.fillText(plateWrap(x, b.author, room, 1)[0] || "", x0 + w / 2, y0 + h - 42 * k);
  }
  x.restore();
  x.strokeStyle = line; x.lineWidth = 1; box(); x.stroke();
}
/* Words that have to fit: the size comes down until they take no more than `most` lines, then
   the lines are evened out, so nothing ends on a word alone. */
function cardFit(x, text, font, from, to, maxW, most){
  let size = from, ls;
  for(;; size -= 2){ x.font = font(size); ls = plateWrap(x, text, maxW, 99);
    if(size <= to || ls.length <= most && ls.every(l => x.measureText(l).width <= maxW)) break; }
  for(let w = maxW - 12; w > maxW * .45; w -= 12){ const t = plateWrap(x, text, w, 99); if(t.length > ls.length || t.some(l => x.measureText(l).width > w)) break; ls = t; }
  return { ls, size, font: font(size) };
}
function cardLines(x, f, y, lead, color){ x.font = f.font; x.fillStyle = color; f.ls.forEach((l, i) => x.fillText(l.replace(/(\S)'/g, "$1\u2019"), CARD_W / 2, y + i * f.size * lead)); }

/* One book, one line, one person. The line comes first, the way you'd write inside a cover. */
async function handedCard(b, line, quote, imgP = plateImg(coverCandidates(b))){
  const [c, img] = await Promise.all([cardStock(), imgP]), { x } = c, TOP = 128, END = CARD_H - 176;
  const long = line.length > 62;   // their own words may run on: smaller, and over more lines
  const say = cardFit(x, line, s => `italic 500 ${s}px ${DISP}`, long ? 50 : 62, long ? 32 : 44, 780, long ? 4 : 2);
  const ttl = cardFit(x, fullT(b.title), s => `600 ${s}px ${DISP}`, 46, 32, 800, 2);
  const by = cardFit(x, b.author || "", s => `400 ${s}px ${SANS}`, 27, 20, 800, 1);
  const q = quote && cardFit(x, `\u201C${quote}\u201D`, s => `italic 400 ${s}px ${DISP}`, 34, 27, 760, 3);
  const sayH = say.ls.length * say.size * 1.18, ttlH = ttl.ls.length * ttl.size * 1.2, qH = q ? 92 + q.ls.length * q.size * 1.36 : 0;
  const rest = sayH + 40 + 52 + 46 + ttlH + 44 + qH;   // everything but the cover, gaps included
  const h = Math.max(300, Math.min(590, END - TOP - rest)), w = h * (img ? Math.min(.78, Math.max(.6, img.width / img.height)) : 2 / 3);
  let y = TOP + Math.max(0, (END - TOP - rest - h) / 2);
  cardLines(x, say, y + say.size * .82, 1.18, c.ink);
  y += sayH + 40; cardSwell(c, y, 210);
  y += 52;
  x.save(); x.shadowColor = "rgba(0,0,0,.38)"; x.shadowBlur = 46; x.shadowOffsetY = 20; x.fillStyle = c.paper; x.fillRect((CARD_W - w) / 2 + 5, y + 5, w - 10, h - 10); x.restore();
  cardCover(c, b, img, (CARD_W - w) / 2, y, w, h, 12);
  y += h + 46;
  cardLines(x, ttl, y + ttl.size * .8, 1.2, c.ink);
  y += ttlH; cardLines(x, by, y + 27, 1.2, c.ink2);
  y += 44;
  if(q){
    x.font = `600 24px ${SANS}`; x.fillStyle = c.brass; x.fillText("In my own words", CARD_W / 2, y + 48);
    cardLines(x, q, y + 48 + q.size * 1.45, 1.36, c.ink);
  }
  cardMark(c, CARD_H - 112, 26);
  return cardPng(c);
}
async function inviteCard(){
  const c = await cardStock(), { x } = c;
  cardMark(c, 575, 84);
  cardSwell(c, 662, 330);
  cardLines(x, cardFit(x, "You've been handed an invitation.", s => `italic 500 ${s}px ${DISP}`, 60, 44, 640, 2), 780, 1.25, c.ink);
  return cardPng(c);
}
/* One line on the reader, as a bookseller would say it of a regular to someone else. Read off the
   loved shelf and nothing but: no notes, no answers, nothing set down. */
const PLATE_SAY = [["likes a light left on", "doesn't flinch from the dark ones"], ["wants both feet on the ground", "likes the world tilted a little"],
  ["reads to find out what happens", "reads for the sentences"], ["likes a book that gets moving", "lets a book take its time"]];
function plateLine(){
  const l = booksOf(S.tiers.loved), ax = l.filter(b => b.axes);
  const leans = ax.length < 3 ? [] : [0, 1, 2, 3].map(i => ({ i, v: ax.reduce((a, b) => a + b.axes[i], 0) / ax.length })).map(x => ({ ...x, off: Math.abs(x.v - .5) })).filter(x => x.off >= .08).sort((a, z) => z.off - a.off).slice(0, 2);
  if(leans.length) return capital(leans.map(x => PLATE_SAY[x.i][+(x.v > .5)]).join(", and ")) + ".";
  const n = t => l.filter(b => (b.tags || []).includes(t)).length, t = Object.keys(BRIDGE_TAGS).filter(t => n(t) >= 2).sort((a, z) => n(z) - n(a))[0];
  return t ? `Keeps coming back to ${BRIDGE_TAGS[t]}.` : l.length > 1 ? "Loved every one of these." : "Loved this one.";
}
const PLATE_SIGN = "Handed to you, like a friend would.";
/* Square for a feed. Tall for a story, where the phone lays its own buttons over the top and bottom:
   everything that matters keeps to the middle. */
const PLATE_SHAPES = { square: { H: 1080, top: 112, end: 1080 - 108, title: 52, line: 33, most: 300, gap: 22 }, story: { H: 1920, top: 250, end: 1920 - 250, title: 66, line: 44, most: 430, gap: 34 } };
async function plateBlob(four = plateFour(), shape = "square", covers = id => plateImg(coverCandidates(BY[id]))){
  four = four.filter(id => BY[id] && S.tiers.loved.includes(id));
  const o = PLATE_SHAPES[shape], [c, ...imgs] = await Promise.all([cardStock(o.H), ...four.map(covers)]), { x } = c, tall = shape === "story";
  const title = cardFit(x, capital(S.tasteTitle || localTasteTitle()), s => `italic 600 ${s}px ${DISP}`, o.title, o.title - 14, tall ? 800 : 780, tall ? 3 : 2);
  const line = cardFit(x, plateLine(), s => `italic 400 ${s}px ${DISP}`, o.line, o.line - 8, tall ? 780 : 800, 2);
  const rows = tall && four.length === 4 ? [four.slice(0, 2), four.slice(2)] : [four], wide = Math.max(1, ...rows.map(r => r.length)), k = tall ? 1.3 : 1;
  const titleH = title.ls.length * title.size * 1.2, lineH = line.ls.length * line.size * 1.34, foot = 118 * k, rest = 54 * k + titleH + 34 * k + 40 * k + lineH + 44 * k + foot;
  const room = o.end - o.top, h = Math.min(tall && rows.length === 1 && four.length < 3 ? 640 : rows.length === 1 && four.length < 3 && !tall ? 400 : o.most, (room - rest - (rows.length - 1) * o.gap) / rows.length, (880 - (wide - 1) * o.gap) / wide * 1.5), w = h / 1.5;
  let y = o.top + Math.max(0, (room - rest - rows.length * h - (rows.length - 1) * o.gap) / 2);
  x.fillStyle = c.brass; x.font = `600 ${22 * k}px ${SANS}`; x.fillText("E X   L I B R I S", CARD_W / 2, y + 20 * k);
  y += 54 * k; cardLines(x, title, y + title.size * .86, 1.2, c.ink);
  y += titleH + 34 * k;
  rows.forEach((r, n) => {
    let x0 = (CARD_W - r.length * w - (r.length - 1) * o.gap) / 2;
    r.forEach((id, i) => {
      x.save(); x.shadowColor = "rgba(0,0,0,.32)"; x.shadowBlur = 30; x.shadowOffsetY = 13; x.fillStyle = c.paper; x.fillRect(x0 + 4, y + 4, w - 8, h - 8); x.restore();
      cardCover(c, BY[id], imgs[n * 2 + i], x0, y, w, h, 9); x0 += w + o.gap;
    });
    y += h + (n < rows.length - 1 ? o.gap : 0);
  });
  y += 40 * k; cardLines(x, line, y + line.size * .84, 1.34, c.ink);
  y += lineH + 22 * k; cardSwell(c, y, 190 * k);
  y += 22 * k + 62 * k; cardMark(c, y, 27 * k);
  x.fillStyle = c.ink2; x.font = `italic ${23 * k}px ${DISP}`; x.fillText(PLATE_SIGN, CARD_W / 2, y + 40 * k);
  return cardPng(c);
}
function saveFile(blob, name){
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const canHand = file => !!(navigator.canShare && navigator.canShare({ files:[file] }));
/* The card was drawn before the tap, so the phone's share sheet opens straight off it. */
async function sharePlate(btn, blob, name){
  const say = t => { btn.textContent = t; clearTimeout(btn._t); btn._t = setTimeout(() => { btn.textContent = "Share the card"; }, 2800); };
  if(!blob){ say("Couldn't draw it. Screenshot instead."); return; }
  const file = new File([blob], name, { type: "image/png" });
  try {
    if(canHand(file)){ await navigator.share({ files: [file] }); say("Shared \u2713"); }
    else { saveFile(blob, name); say("Saved \u2713"); }
  } catch(e){ if(!e || e.name !== "AbortError"){ saveFile(blob, name); say("Saved \u2713"); } }
}

/* ---------- handing something to someone ----------
   One reader to one reader: a card, a line, a link, and the phone's own share sheet. The card
   is drawn before the tap, because a phone only opens its share sheet straight off one. */
/* Words typed for a card: one paragraph, nothing that could reorder or hide the letters around it. */
const SAY_MAX = 120;
const cleanSay = t => String(t || "").normalize("NFC").replace(/[\u0000-\u001F\u007F-\u009F\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]+/g, " ").replace(/\s+/g, " ").trim();
const linePick = (lines, on = 0) => `<div class="linepick" role="group" aria-label="Choose a line">${lines.map((l, i) => `<button data-line="${i}" aria-pressed="${i === on}">${esc(l)}</button>`).join("")}</div>`;
function wireLines(d, pick){
  const all = d.querySelectorAll("[data-line]");
  all.forEach(x => x.onclick = () => { all.forEach(y => y.setAttribute("aria-pressed", String(y === x))); pick(+x.dataset.line); });
}
async function handOver(btn, blob, name, text){
  const say = t => { btn.textContent = t; clearTimeout(btn._t); btn._t = setTimeout(() => { btn.textContent = btn.dataset.say; }, 2800); };
  const file = blob && new File([blob], name, { type:"image/png" });
  try {
    if(navigator.share){ await navigator.share(file && canHand(file) ? { files:[file], text } : { text }); say("Handed over ✓"); return; }
  } catch(e){ if(e && e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); say("Copied, ready to paste"); }
  catch(e){ say("Couldn't copy. Screenshot instead."); }
}
/* o: head, name, go (the button), lines, own (they may write their own), quoted (the first line is their note speaking), quote, draw(line, quote), text(line, quote), hint */
function handSheet(o, back){
  document.querySelectorAll(".sheet,.sheetveil").forEach(x => x.remove());
  const veil = document.createElement("div"); veil.className = "sheetveil";
  const d = document.createElement("div"); d.className = "sheet sendsheet";
  d.setAttribute("role", "dialog"); d.setAttribute("aria-label", o.head);
  const lines = o.lines || [];
  d.innerHTML = `<div class="grab"></div><button class="sheetx" aria-label="Close">\u00D7</button><div class="inner">
    <h2 class="h-display">${o.head}</h2>
    <div class="sendcard"><span class="muted">Setting the type…</span><img alt="" hidden></div>
    ${lines.length ? linePick(lines) : ""}
    ${o.own ? `<input class="ownline" data-ownline type="text" maxlength="${SAY_MAX}" placeholder="Or say it your way." aria-label="Or say it your way" autocomplete="off" enterkeyhint="done">` : ""}
    ${o.quote ? `<label class="notetoggle"><input type="checkbox" data-withnote><span><b>Add my own words</b><small>\u201C${esc(o.quote)}\u201D</small></span></label>` : ""}
  </div>
  <div class="sendfoot"><button class="btn" data-send data-say="${o.go}" disabled>${o.go}</button>
    <span class="muted">${o.hint}</span><button class="morelink" data-savecard hidden>Save the card</button></div>`;
  const img = d.querySelector(".sendcard img"), btn = d.querySelector("[data-send]"), keep = d.querySelector("[data-savecard]");
  let i = 0, withNote = false, turn = 0, blob = null;
  const own = d.querySelector("[data-ownline]"), toggle = d.querySelector(".notetoggle");
  const now = () => [cleanSay(own?.value) || lines[i] || "", withNote && !toggle?.hidden ? o.quote : ""];
  // the note is already what the card says: no second helping of it underneath
  const sync = () => { const mine = !!cleanSay(own?.value); if(toggle) toggle.hidden = !!o.quoted && !i && !mine;
    own?.classList.toggle("on", mine); d.querySelectorAll("[data-line]").forEach((x, n) => x.setAttribute("aria-pressed", String(!mine && n === i))); };
  const draw = async () => {
    const mine = ++turn; btn.disabled = true;
    const b = await o.draw(...now()).catch(() => null);
    if(mine !== turn || !d.isConnected) return;
    blob = b; btn.disabled = false;   // no picture is no reason not to send the words
    d.querySelector(".sendcard").hidden = !b;
    if(!b) return;
    URL.revokeObjectURL(img.src); img.src = URL.createObjectURL(b); img.hidden = false; img.previousElementSibling.hidden = true;
    img.alt = "The card: " + (o.lines ? now().filter(Boolean).join(" ") : o.alt);
    keep.hidden = canHand(new File([b], o.name, { type:"image/png" }));
  };
  const close = () => { URL.revokeObjectURL(img.src); veil.remove(); d.remove(); back?.(); };   // opened from a book: back to that book
  veil.onclick = d.querySelector(".sheetx").onclick = d.querySelector(".grab").onclick = close;
  wireLines(d, n => { i = n; if(own) own.value = ""; sync(); draw(); });
  let typing = null;
  own?.addEventListener("input", () => { sync(); turn++; btn.disabled = true; clearTimeout(typing); typing = setTimeout(draw, 260); });   // nothing goes out until the card shows what was typed
  own?.addEventListener("keydown", e => { if(e.key === "Enter" && !e.isComposing) own.blur(); });
  sync();
  d.querySelector("[data-withnote]")?.addEventListener("change", e => { withNote = e.target.checked; draw(); });
  btn.onclick = () => handOver(btn, blob, o.name, o.text(...now()));
  keep.onclick = () => saveFile(blob, o.name);
  app.append(veil, d); draw();
  return d;
}
/* Two ways to share, and they're not the same thing: a book for someone you know, or your own shelf
   held up for anyone. Both sheets carry the choice, with the one you're in lit. */
const lanesHtml = at => `<div class="lanes" role="group" aria-label="Who is it for?">${[["friend", "For a friend", "One book, with a word from you"], ["show", "Your shelf, to show", "A bookplate, for anyone to see"]].map(([k, t, s]) => `<button data-lane="${k}" aria-pressed="${k === at}"><b>${t}</b><small>${s}</small></button>`).join("")}</div>`;
/* Coming from the bookplate, a friend's book still has to be picked. */
function friendPick(back){
  const { d, close } = smallSheet("friendpick", `<h2 class="h-display">Which book?</h2><p class="muted">Pick one you loved, then say why it made you think of them.</p><div class="pickgrid" role="group" aria-label="Which book?"></div>`);
  const grid = d.querySelector(".pickgrid"), shelf = plateShelf(), lay = n => {
    grid.innerHTML = shelf.slice(0, n).map(id => `<button class="pick" data-pick="${esc(id)}" aria-label="${esc(BY[id].title)}">${cover(BY[id])}</button>`).join("") + (n < shelf.length ? `<button class="chip achip pickall">Show all ${shelf.length}</button>` : "");
    grid.querySelector(".pickall")?.addEventListener("click", () => lay(shelf.length));
    grid.querySelectorAll("[data-pick]").forEach(x => x.onclick = () => { close(); sendSheet(BY[x.dataset.pick], back); });
  };
  lay(PICK_FIRST);
}
/* A link only names a book the other phone will have too. One found in a search lives on this
   phone alone, so it travels with the friend's welcome instead. */
const appLink = q => new URL("./", location.href).href + q;
const onEveryShelf = b => !S.extra[b.id] && !b.live && !b.ol;
const bookLink = b => appLink(onEveryShelf(b) ? "?b=" + encodeURIComponent(b.id) : "?from=friend");
const HAND_LINES = {
  read: ["I thought of you when I read this.", "This has you all over it.", "Read this so we can talk about it."],
  unread: ["I saw this and thought of you.", "This has you all over it.", "Read this with me?"],   // nobody says they read what they haven't
};
function sendSheet(b, back){
  const note = String(S.notes?.[b.id]?.text || "").trim(), img = plateImg(coverCandidates(b)), read = readSet().has(b.id);
  const key = note && noteSnippet(warmText(b.id)), lead = read && key ? `\u201C${key}\u201D I thought of you.` : "";
  const d = handSheet({ own: true, quoted: !!lead, head: "Send it to someone", go: "Send it", name: "handed-a-book.png",
    lines: [...(lead ? [lead] : []), ...HAND_LINES[read ? "read" : "unread"]],
    quote: key,
    draw: (line, quote) => handedCard(b, line, quote, img),
    text: (line, quote) => `${line}\n\n${fullT(b.title)} by ${String(b.author || "").replace(/\s+/g, " ")}${quote ? `\nIn my own words: \u201C${quote}\u201D` : ""}\n${bookLink(b)}`,
    hint: onEveryShelf(b) ? "The link opens this book for them." : "Goes with a link to the shop.",
  }, back);
  if(plateShelf().length){   // with nothing loved yet there's no shelf to show
    d.querySelector(".inner").insertAdjacentHTML("afterbegin", lanesHtml("friend"));
    d.querySelector('[data-lane="show"]').onclick = () => bookplate(plateFour(), () => sendSheet(b, back), back);
  }
  return d;
}
const INVITE_LINE = "I found a bookseller who knows me. It might get to know you too.";
const inviteSheet = back => handSheet({ head: "Invite a friend", go: "Hand it over", name: "handed-invitation.png",
  alt: "You've been handed an invitation.", draw: inviteCard, text: () => `${INVITE_LINE}\n${appLink("?from=friend")}`,
  hint: `Goes with a line from you: \u201C${INVITE_LINE}\u201D` }, back);

/* ---------- arriving by a friend's link ----------
   ?b= opens the book they were handed; ?from=friend warms the title page. Each leaves the
   address once it's been answered. The book waits for the shelf it lives on, for a newcomer to
   get past the title page, and for any sheet already up. */
let HANDED_ID = new URLSearchParams(location.search).get("b"), FROM_FRIEND = new URLSearchParams(location.search).get("from") === "friend";
let SHELVED_ALL = false;   // the second shelf has come in, or isn't going to
function dropParam(k){
  const u = new URL(location.href); if(!u.searchParams.has(k)) return;
  u.searchParams.delete(k); history.replaceState(history.state, "", u);
}
function openHanded(){
  if(HANDED_ID === null || !BOOTED || !SHELVED_ALL && !CURATED.has(HANDED_ID)) return;
  const b = Object.hasOwn(BY, HANDED_ID) ? BY[HANDED_ID] : null;
  if(b && (S.view === "intro" || !app.firstChild || document.querySelector(".sheet"))) return;
  HANDED_ID = null; dropParam("b");
  if(b) openSheet(b);
}
new MutationObserver(openHanded).observe(app, { childList: true });
const PICK_FIRST = 20;   // four rows of the shelf, then the rest on request
/* friend: how to get to the other lane from here. back: where closing leads, if this was opened from a book. */
function bookplate(four, friend = null, back = null){
  document.querySelectorAll(".sheet,.sheetveil").forEach(x => x.remove());
  const veil = document.createElement("div"); veil.className = "sheetveil";
  const d = document.createElement("div"); d.className = "sheet sendsheet platesheet";
  d.setAttribute("role", "dialog"); d.setAttribute("aria-label", "Your shelf, to show");
  d.innerHTML = `<div class="grab"></div><button class="sheetx" aria-label="Close">×</button><div class="inner">
    ${lanesHtml("show")}
    <h2 class="h-display">Your bookplate</h2>
    <div class="seg shapes" role="group" aria-label="What shape?"><button data-shape="square" aria-pressed="true">Square, for a feed</button><button data-shape="story" aria-pressed="false">Tall, for a story</button></div>
    <div class="sendcard square"><span class="muted">Setting the type…</span><img alt="" hidden></div>
    <h3>Choose up to four</h3>
    <p class="muted pickhow">Only books you loved.</p>
    <div class="pickgrid" role="group" aria-label="Choose up to four"></div>
  </div>
  <div class="sendfoot"><button class="btn" id="shareplate" disabled>Share the card</button><button class="morelink" id="copyplate">Copy it as text</button></div>`;
  const $ = q => d.querySelector(q), img = $(".sendcard img"), btn = $("#shareplate");
  const close = () => { URL.revokeObjectURL(img.src); veil.remove(); d.remove(); back?.(); };
  // the picker: every loved book, best first. Whatever is on the plate is lit; a tap takes it off or puts it on
  const grid = $(".pickgrid"), shelf = plateShelf(), had = new Map();
  const coverOf = id => had.get(id) || had.set(id, plateImg(coverCandidates(BY[id]))).get(id);   // asked for once, however often the card is drawn again
  let open = false, shape = "square", turn = 0, blob = null;
  const draw = async () => {
    const mine = ++turn; blob = null; btn.disabled = true;
    $(".sendcard").className = "sendcard " + shape;
    if(!four.length){ img.hidden = true; $(".sendcard span").hidden = false; $(".sendcard span").textContent = "Pick a book to start."; return; }
    const b = await plateBlob(four, shape, coverOf).catch(() => null);
    if(mine !== turn || !d.isConnected) return;
    blob = b; btn.disabled = false; $(".sendcard span").hidden = !!b;
    if(!b){ img.hidden = true; $(".sendcard span").textContent = "We couldn't draw it on this phone."; return; }
    URL.revokeObjectURL(img.src); img.src = URL.createObjectURL(b); img.hidden = false;
    img.alt = `Your bookplate: ${four.map(id => BY[id].title).join(", ")}. ${plateLine()}`;
  };
  const sync = () => {
    grid.querySelectorAll("[data-pick]").forEach(c => { const i = four.indexOf(c.dataset.pick);
      c.setAttribute("aria-pressed", String(i >= 0)); c.querySelector("i.pn").textContent = i >= 0 ? i + 1 : ""; });
    $("#copyplate").disabled = !four.length; draw();
  };
  const lay = () => {
    const show = shelf.filter((id, i) => open || i < PICK_FIRST || four.includes(id));
    grid.innerHTML = show.map(id => `<button class="pick" data-pick="${esc(id)}" aria-label="${esc(BY[id].title)}">${cover(BY[id])}<i class="pn"></i></button>`).join("")
      + (show.length < shelf.length ? `<button class="chip achip pickall">Show all ${shelf.length}</button>` : "");
    grid.querySelector(".pickall")?.addEventListener("click", () => { open = true; lay(); });
    grid.querySelectorAll("[data-pick]").forEach(c => c.onclick = () => {
      const was = S.faves;
      S.faves = [...four];   // the plate as it stands is the starting point, topped-up books included
      if(!toggleFave(c.dataset.pick)){ S.faves = was; persist(); return; }
      four = [...S.faves]; sync();
    });
    sync();
  };
  veil.onclick = $(".sheetx").onclick = $(".grab").onclick = close;
  d.querySelectorAll("[data-shape]").forEach(x => x.onclick = () => { shape = x.dataset.shape; d.querySelectorAll("[data-shape]").forEach(y => y.setAttribute("aria-pressed", String(y === x))); draw(); });
  $('[data-lane="friend"]').onclick = () => friend ? friend() : friendPick(() => bookplate(plateFour()));
  btn.onclick = () => sharePlate(btn, blob, `handed-bookplate-${shape}.png`);
  $("#copyplate").onclick = async e => {
    const x = e.currentTarget, txt = `${capital(S.tasteTitle || localTasteTitle())}\n${four.map(id => `${BY[id].title} by ${String(BY[id].author || "").replace(/\s+/g, " ")}`).join("\n")}\n${plateLine()}\n\nMy ${APP} bookplate. ${PLATE_SIGN}`;
    try { await navigator.clipboard.writeText(txt); x.textContent = "Copied ✓"; }
    catch(err){ x.textContent = "Couldn't copy. Screenshot instead."; }
  };
  app.append(veil, d); lay();
}

/* ---------- mood flow ----------
   A mood is read for what it leans toward: [the words, how we'd say it back, tags, and
   where it sits on the taste axes]. Only a book that really carries the thing is told
   "you wanted X"; anything else says plainly that it isn't a match for the words. */
const MOODS = [
  [/\b(?:comfort\w*|co[sz]y|warm\w*|rainy|sunday|blanket|soothing|feel.?good)\b/i, "comfort", ["heartwarming","charming","hopeful","funny","friendship"], { heavy:.15 }],
  [/\b(?:gentle|quiet|calm|soft|tender|peaceful|kind)\b/i, "something gentle", ["quiet","heartwarming","charming","hopeful"], { heavy:.25 }],
  [/\b(?:smart|clever|brainy|learn\w*|think\w*|ideas?|curious|interesting)\b/i, "something smart", ["big-ideas","science","psychology","economics"], {}],
  [/\b(?:devastat\w*|sad|cry|tears?|tearjerker|heartbreak\w*|grief|wreck\w*)\b/i, "something devastating", ["grief","tearjerker","tragedy","heavy","melancholy","bleak"], { heavy:.9 }],
  [/\b(?:disappear|lost in|worlds?|escape|immers\w*|epic)\b/i, "a world to disappear into", ["fantasy","epic","sci-fi","magical-realism"], { strange:.8, slow:.65 }],
  [/\b(?:strange|weird|odd|surreal|uncanny|dream\w*)\b/i, "something strange", ["surreal","weird","strange","magical-realism","unsettling"], { strange:.9 }],
  [/\b(?:far ?away|distant|travel\w*|journey|elsewhere|adventur\w*)\b/i, "somewhere far away", ["adventure","sci-fi","fantasy","nature"], {}],
  [/\b(?:funny|fun|laugh\w*|hilarious|light|silly|witty)\b/i, "a laugh", ["funny","comedy","satire"], { heavy:.15 }],
  [/\b(?:dark|heavy|bleak|grim|noir)\b/i, "something dark", ["dark","bleak","noir","gothic","horror"], { heavy:.85 }],
  [/\b(?:scary|creepy|spooky|horror|chills?|chilling|ghosts?)\b/i, "a scare", ["horror","ghost","gothic","unsettling"], { heavy:.8 }],
  [/\b(?:romance|romantic|love|swoony?)\b/i, "a love story", ["romance","marriage"], {}],
  [/\b(?:fast|page.?turner|gripping|thrill\w*|twist\w*|plane|beach)\b/i, "a page-turner", ["thriller","suspense","heist"], { slow:.15 }],
  [/\b(?:short|quick|slim)\b/i, "", [], { slow:.2 }],   // we don't know page counts, so we never claim one
  [/\b(?:slow|linger\w*|savou?r\w*|patient)\b/i, "a slow burn", ["quiet","literary"], { slow:.85 }],
  [/\b(?:true|real.?life|memoirs?|biograph\w*)\b/i, "a true story", ["memoir","biography"], {}],
  [/\b(?:histor\w*|the past|war)\b/i, "a step into the past", ["historical","history","war"], {}],
  [/\b(?:myster\w*|whodunn?it|puzzles?|detectives?|crime|murder)\b/i, "a puzzle", ["mystery","puzzle","noir"], {}],
  [/\b(?:beautiful\w*|prose|lyrical|sentences|literary|poetic)\b/i, "good sentences", ["literary"], {}],
  [/\b(?:magic\w*|dragons?|witch\w*|fairy)\b/i, "some magic", ["fantasy","fairy-tale","magical-realism"], { strange:.8 }],
  [/\b(?:space|robots?|future|aliens?)\b/i, "the future", ["sci-fi","hard-sci-fi","cyberpunk"], {}],
  [/\b(?:homework|school|dense|dry|serious|difficult)\b/i, "", ["philosophical","classic"], {}],
];
const MOOD_STOP = new Set("away back down over under around between after before during again still also only even much many lots always maybe today week time times life people person story stories novel novels titles they them their there here your yours mine were been being because while than find finding looking look show please recommend recommendation suggest need needs next whole last first thing things myself yourself something somewhere someone anything want wants with without that this like book books read reading make makes feel feels feeling have about into from just really kind sort give need more most than then very some what when where which would could should little good great nothing never".split(" "));
/* We hold no page counts, so "short" is never a promise. What we can do is leave out the ones
   everybody knows are doorstops, and say that's what we did. */
const SHORT_RE = /\b(?:short(?:ish|er)?|quick|slim|brief|novellas?|in one sitting|under \d+ pages)\b/i;
const LONG_BOOKS = new Set(["a little life","war and peace","infinite jest","the goldfinch","the secret history","les miserables","anna karenina","the brothers karamazov","crime and punishment","the idiot","demons",
  "middlemarch","bleak house","david copperfield","great expectations","vanity fair","jane eyre","moby dick","moby dick or the whale","ulysses","don quixote","the count of monte cristo","the three musketeers","gone with the wind",
  "it","the stand","under the dome","11 22 63","the shining","swan song","the passage","the terror","the historian","outlander","shantaram","the pillars of the earth","world without end","atlas shrugged","the fountainhead",
  "roots","lonesome dove","a suitable boy","the poisonwood bible","the amazing adventures of kavalier clay","cryptonomicon","seveneves","1q84","2666","kafka on the shore","the wind up bird chronicle","the name of the wind",
  "the way of kings","jonathan strange mr norrell","wolf hall","bring up the bodies","cutting for stone","the covenant of water","demon copperhead","the overstory","the luminaries","the nix","east of eden","the grapes of wrath",
  "all the light we cannot see","the book thief","the nightingale","the great alone","kristin lavransdatter","the tale of genji","of human bondage","the magic mountain","buddenbrooks","the forsyte saga","the thorn birds","shogun",
  "hawaii","the source","the covenant","the mists of avalon","dune","the lord of the rings","pachinko","the cider house rules","a prayer for owen meany","the world according to garp","middlesex","the corrections","freedom","underworld",
  "gravity s rainbow","the amber spyglass","the power broker","team of rivals","alexander hamilton","steve jobs","truman","john adams","the rise and fall of the third reich","guns germs and steel","sapiens","the emperor of all maladies",
  "the warmth of other suns","behave","thinking fast and slow","unbroken","and the band played on","the making of the atomic bomb","postwar","the executioner s song","the time traveler s wife","the invisible life of addie larue","the priory of the orange tree",
  "cloud cuckoo land","cloud atlas","hyperion","the three body problem","the eye of the world","the wise man s fear","a game of thrones","the heart s invisible furies","the seven moons of maali almeida","babel","the bee sting","tomorrow and tomorrow and tomorrow"]);
const knownLong = b => LONG_BOOKS.has(stripTitle(b.title)) || has(b, "epic", "family-saga") || (b.axes || [])[3] >= .85;
/* Asked for on a child's behalf: only books that sit with younger readers, and none that
   carry what those shelves sometimes carry. */
const KIDS_RE = /\b(?:kids?|child(?:ren)?(?:['’]s)?|sons?|daughters?|toddlers?|grand(?:sons?|daughters?|kids?|child(?:ren)?)|nephews?|nieces?|\w+[- ]year[- ]olds?|little (?:one|boy|girl)s?|my (?:boys?|girls?)|bedtime stor(?:y|ies)|pupils|(?:elementary|primary|middle)[- ]school\w*)\b/i;
const NOT_KIDS_RE = /\b(?:rap(?:e|ed|ist)|abus\w+|incest|molest\w*|suicid\w*|self[- ]harm|overdose|addict\w*|drugs?|heroin|meth|alcoholi\w*|prostitut\w*|sex\w*|erotic\w*|virgin\w*|pregnan\w*|anorexi\w*|bulimi\w*|eating disorder|cutting|kill(?:ed|er|ers|ing)?|murder\w*|corpses?|tortur\w*|massacre\w*|slave\w*|kidnap\w*|brutal\w*|fuck\w*|shit\w*|bitch\w*|damned|perks of being)\b/i;
const NOT_KIDS_TITLES = new Set(["thirteen reasons why","th1rteen r3asons why","go ask alice","speak","crank","looking for alaska","the fault in our stars","if i stay","a child called it","before i fall","the lovely bones","lord of the flies","the catcher in the rye",
  "wintergirls","living dead girl","glass","impulse","identical","burned","tricks","the screwtape letters","till we have faces","the great divorce","mere christianity","out of the silent planet","perelandra","that hideous strength","switch bitch","my uncle oswald","tiger eyes","summer sisters","wifey","smart women","in the unlikely event","the casual vacancy","then again maybe i won t","the knife of never letting go","the neverending story","push","precious","sold","the absolutely true diary of a part time indian","forever","all the bright places","my sister s keeper","the kite runner","a clockwork orange","flowers in the attic","where she went","the outsiders","the chocolate war","the bell jar","1984","animal farm","brave new world","the color purple","willow","cut","it s kind of a funny story"]);
/* Tags can't tell a picture book from a teen novel, so this goes by who wrote it. */
const KIDS_BY = new Set(("roald dahl|e b white|beverly cleary|katherine paterson|c s lewis|madeleine l engle|kate dicamillo|judy blume|louis sachar|astrid lindgren|frances hodgson burnett|a a milne|dr seuss|shel silverstein|maurice sendak|eric carle|margaret wise brown|laura ingalls wilder|l m montgomery|j k rowling|rick riordan|jeff kinney|lemony snicket|r j palacio|norton juster|e l konigsburg|jerry spinelli|gary paulsen|sharon creech|christopher paul curtis|lynne reid banks|wilson rawls|kenneth grahame|j m barrie|lewis carroll|beatrix potter|arnold lobel|h a rey|ludwig bemelmans|virginia lee burton|robert mccloskey|crockett johnson|don freeman|ezra jack keats|jan brett|mo willems|tomie depaola|patricia polacco|chris van allsburg|david wiesner|cynthia rylant|patricia maclachlan|scott o dell|jean craighead george|elizabeth george speare|william steig|michael ende|eoin colfer|cressida cowell|brian jacques|mary norton|p l travers|hugh lofting|johanna spyri|anna sewell|gertrude chandler warner|barbara park|dav pilkey|mary pope osborne|e nesbit|munro leaf|leo lionni|julia donaldson|oliver jeffers|grace lin|linda sue park|pam mu oz ryan|pam munoz ryan|katherine applegate|trenton lee stewart|jeanne birdsall|natalie babbitt|antoine de saint exup ry|antoine de saint exupery|kevin henkes|ian falconer|judith viorst|marcus pfister|robert munsch|sam mcbratney|bill martin jr|watty piper|enid blyton|donald j sobol|sydney taylor|noel streatfeild|carlo collodi|jacob grimm|hans christian andersen|cornelia funke|christopher paolini|tony diterlizzi|patrick ness").split("|"));
/* When what they need is a story that sits with loss, a few that have done it for generations. */
const KIDS_LOSS = new Set(["bridge to terabithia","charlotte s web","walk two moons","where the red fern grows","missing may","tuck everlasting","a monster calls","love that dog","the tenth good thing about barney","nana upstairs nana downstairs","sadako and the thousand paper cranes","the giving tree"]);
const LOSS_RE = /\b(?:grie(?:f|ving)|loss|lost (?:a|his|her|their|my|our)|died|death|dying|passed away|funeral|sad)\b/i;
const forKids = b => (KIDS_BY.has(normT(b.author)) || KIDS_LOSS.has(stripTitle(b.title))) && !has(b, "nonfiction", "memoir", "horror", "true-crime")
  && !isGrave(b) && !NOT_KIDS_TITLES.has(stripTitle(b.title))
  && !NOT_KIDS_RE.test([b.title, b.hook, b.sell, typeof b.desc === "string" ? b.desc : ""].join(" . "));
/* "Something like Circe": the title has to be one we hold, tried longest first, so "like The
   Night Circus but darker" finds the circus. A one-word title has to be a well-known one:
   "like home" is a feeling. */
const LIKE_RE = /\b(?:like|similar to|along the lines of|in the (?:vein|spirit|style) of|reminds me of|same as|as good as|fans? of|i (?:loved|liked|enjoyed|just (?:read|finished)))\s+(.+)$/i;
function likeTarget(text){
  const m = text.match(LIKE_RE);
  if(!m) return null;
  const tail = m[1].replace(/^["“'‘]|["”'’.!?]+$/g, "").trim(), words = tail.split(/\s+/).slice(0, 12);
  for(let n = words.length; n > 0; n--){
    const t = words.slice(0, n).join(" ").replace(/[,;:.!?"”]+$/, ""), rest = words.slice(n).join(" ");
    const by = t.match(/^(.+?)\s+by\s+(.+)$/i), hit = localMatch(t) || by && localMatch(by[1], by[2]);
    const one = normT(t).split(" ").length === 1;
    if(hit && (!one || normT(t).length >= 4 && (hit.sell || (hit.ratings_count || 0) >= 60000) && !/^(?:home|this|that|magic|love|summer|winter|heaven|friends?|family|paradise)$/i.test(t))) return { book: hit, rest };
  }
  return { book: null, asked: cutWords(tail.split(/\s+(?:but|only|except)\s+|,/i)[0], 40), titled: /^(?:["“]|the |a |an )?\p{Lu}/u.test(tail) };
}
const PLACE_WORDS = { japan:"japan|japanese|tokyo|kyoto|osaka|samurai|geishas?|shoguns?", china:"china|chinese|beijing|shanghai", india:"india|indian|delhi|mumbai|bombay|calcutta", france:"france|french|paris", italy:"italy|italian|rome|venice|florence|naples",
  russia:"russia|russian|moscow|soviet", england:"england|english|london", ireland:"ireland|irish|dublin", germany:"germany|german|berlin", spain:"spain|spanish|barcelona|madrid", greece:"greece|greek|athens", africa:"africa|african|nigeria\\w*|kenya\\w*", mexico:"mexico|mexican", korea:"korea|korean|seoul", egypt:"egypt|egyptian|cairo" };
const wordRe = w => new RegExp(`\\b(?:${PLACE_WORDS[w] || (w.length > 4 ? w.replace(/s$/, "") + "(?:s|es|ing|ed)?" : w)})\\b`, "i");
/* Someone who writes "my dad died" isn't giving us a keyword. These are chosen by hand: books
   written from inside a loss, and quiet ones that ask nothing. The reader picks which they need. */
const WITH_LOSS = [["when-breath-becomes-air", "A surgeon writing in his own last year, clear and without self-pity."], ["the-year-of-magical-thinking-didion", "Joan Didion on the year after her husband died. It doesn't hurry you."],
  ["crying-in-h-mart", "A daughter, her mother, and the food between them."], ["h-is-for-hawk", "A daughter trains a hawk in the year after her father dies."], ["a-grief-observed-lewis", "The notebooks C.S. Lewis kept after his wife died. Short, and honest about the anger."],
  ["being-mortal-gawande", "A doctor on what matters near the end, for anyone sitting beside it."], ["gilead-robinson", "An old father writing to his small son. Slow and full of light."], ["hamnet", "A family and the son they lose. Save it for a day with room in it."]];
const QUIET_COMPANY = [["84-charing-cross-road-hanff", "Twenty years of letters between a reader and a bookshop. Short and funny, and a little sad at the very end."], ["a-psalm-for-the-wild-built", "A monk, a robot and a great deal of tea. It asks nothing of you."], ["all-creatures-great-and-small-herriot", "A country vet and his patients. Each chapter stands alone, so stop anywhere."],
  ["the-house-in-the-cerulean-sea", "Kind people being kind to each other, near the sea."], ["legends-and-lattes", "An orc opens a coffee shop. That's most of it, and it's enough."], ["our-souls-at-night-haruf", "Two neighbors, both alone, decide to keep each other company. Small and plain."],
  ["the-wind-in-the-willows-grahame", "A river, a picnic, old friends. Good to have read to you, too."], ["a-gentleman-in-moscow", "A man makes a whole life in one building. Unhurried, and good company."], ["pilgrim-at-tinker-creek-dillard", "A year of looking closely at one creek. Open it anywhere."],
  ["gift-from-the-sea-lindbergh", "A few quiet essays from a week by the water."], ["winnie-the-pooh-milne", "You know these already. That can be the point."]];
function moodTender(text){
  const kf = knownFps(), ok = ([id]) => { const b = BY[id]; return b && (ownedUnread(id) || !known(id) && !kf.has(fpOf(b))) && !isMuted(b); };
  const loss = LOST_RE.test(text) || LOST_ONE.test(text) || /\b(?:grief|griev|mourn|bereav|funeral|hospice|passed away|passing|widow)/i.test(text);
  const near = loss ? WITH_LOSS.filter(ok).slice(0, 3) : [], calm = QUIET_COMPANY.filter(ok).slice(0, 5 - near.length);
  return { tender: true, picks: [...near, ...calm].map(([id, why]) => ({ b: BY[id], why: ownedUnread(id) ? why + " Already on your shelf at home." : why })),
    note: `That's a lot to carry. ${near.length && calm.length ? "The first few know something about it. The rest are only good company." : "These are only good company."} None of them will mind waiting.` };
}
/* What the counter can honestly say to a mood: { picks: [{b, why}], note }. No match is an
   answer too: it never fills five rows with books that have nothing to do with the words. */
function moodRead(text){
  text = text.replace(/\b(dark|light|sad|warm|fast|slow|smart|strang|weird|scar|funn|cos|soft)(i?er)\b/gi, (m, w) => ({ strang:"strange", scar:"scary", funn:"funny", cos:"cosy", sad:"sad" })[w.toLowerCase()] || w).replace(/\bsadder\b/gi, "sad");
  const like = likeTarget(text), seed = like && like.book, kids = KIDS_RE.test(text), short = SHORT_RE.test(text);
  if(!seed && isTender(text) && !(kids && LOSS_RE.test(text) && !/\b(?:i|i['\u2019]m|we) (?:lost|miss|am|grie)/i.test(text))) return moodTender(text);
  const NOT = /\b(?:not|no|nothing|without|never|isn.?t|less)\s+(?:(?:too|so|very|a|an|any|that|like)\s+)*([\w-]+)/gi;
  const said0 = seed ? text.replace(LIKE_RE, " ") + " " + like.rest : text;
  const away = [...said0.matchAll(NOT)].map(m => m[1]).join(" "), toward = said0.replace(NOT, " ");
  const on = MOODS.filter(m => m[0].test(toward)), off = away ? MOODS.filter(m => m[0].test(away)) : [];
  // a word that already spoke for the mood isn't a subject too: "far away" says far away, not "away"
  const rest = on.reduce((t, m) => t.replace(new RegExp(m[0].source, "gi"), " "), toward);
  const words = [...new Set(rest.toLowerCase().split(/[^\p{L}\p{N}'-]+/u).filter(w => w.length > 3 && !MOOD_STOP.has(w) && !/^to.?night$/.test(w) && !KIDS_RE.test(w) && !(kids && /^(?:years?|old|olds)$/.test(w)) && !SHORT_RE.test(w) && !on.some(m => m[0].test(w))))];
  const kf = knownFps(), AX = { heavy:0, strange:1, slow:3 }, res = words.map(w => [w, wordRe(w)]);
  const loss = kids && LOSS_RE.test(text), factual = /\bhistory of\b/i.test(toward);
  const pool = [...CATALOG, ...Object.keys(S.owned).map(id => S.extra[id]).filter(Boolean)].filter(b => (ownedUnread(b.id) || !known(b.id) && !kf.has(fpOf(b))) && !isMuted(b) && !heldOff(b) && !cooledOut(b.id)
    && (hasCopy(b) || !!aboutLine(b)) && !(seed && fpOf(b) === fpOf(seed)) && !(short && knownLong(b)) && (!kids || forKids(b)) && (!loss || KIDS_LOSS.has(stripTitle(b.title))));
  const fit = b => {
    const tags = b.tags || [], ax = b.axes || [.5,.5,.5,.5], ours = `${b.adjs || ""} ${b.hook || ""}`;
    let pts = 0, best = 0, said = "", hits = 0, subj = false;
    for(const [re, say, lean, axes] of on){
      const p = .9 * Math.min(2, tags.filter(t => lean.includes(t)).length) + (re.test(ours) ? .8 : 0);
      pts += p;
      for(const k in axes) pts += .9 * (.5 - Math.abs(ax[AX[k]] - axes[k]));
      if(say && p > best){ best = p; said = say; }
    }
    if(res.length){
      const list = (b.title.match(/,/g) || []).length > 1;   // a subtitle that lists places isn't about each of them
      const all = `${list ? b.title.split(":")[0] : b.title} . ${b.author} . ${tags.join(" ")} . ${ours} . ${b.sell || ""} . ${typeof b.desc === "string" ? b.desc : ""}`;
      for(const [w, re] of res) if(re.test(all)){ hits++; pts += 1.2; if(!said || hits === 1) subj = true, said = PLACE_WORDS[w] ? w.charAt(0).toUpperCase() + w.slice(1) : `\u201C${w}\u201D`; }
    }
    if(factual) pts += has(b, "history") ? 1.5 : 0;
    for(const [re, , lean, axes] of off){
      pts -= 1.2 * Math.min(2, tags.filter(t => lean.includes(t)).length) + (re.test(ours) ? 1 : 0);
      for(const k in axes) pts -= .9 * (.5 - Math.abs(ax[AX[k]] - axes[k]));
    }
    const near = !seed ? 0 : kinship(b, seed) || (kindOf(b) === kindOf(seed) && axDist(b, seed) <= .5 && (b.tags || []).some(t => (seed.tags || []).includes(t)) ? .3 : 0);
    if(seed) pts += near ? likeScore(b, seed) + near + (authorKey(b) === authorKey(seed) ? 1 : 0) + Math.min(1, Math.max(0, Math.log10((b.ratings_count || 1) / 5e3)) * .6) : 0;
    return { b, said, hits, subj, near, s: pts + score(b) * .5 + (hasCopy(b) ? .5 : 0) };
  };
  let all = pool.map(fit), note = "";
  const none = say => ({ picks: [], note: say });
  if(seed) all = all.filter(x => x.near > 0);
  else {
    if(loss) all.forEach(x => x.said = "a story that sits with loss");
    const told = factual ? all.filter(x => has(x.b, "history", "historical", "biography", "memoir")) : all;
    const hit = loss ? [] : told.filter(x => x.hits > 0);
    if(like && !like.book && like.titled && !hit.length)
      return none(`We don't have \u201C${like.asked}\u201D on our shelves to work from. Try another book you loved, or a feeling.`);
    if(hit.length) all = hit;                                  // they named a subject: every pick is about it
    else if(on.length || kids || short){
      if(words.length) note = `We had nothing for \u201C${words[0]}\u201D, so these go by the rest of what you said.`;
      if(!loss && on.some(m => m[1])) all = all.filter(x => x.said);
    }
    else return none(`Nothing on our shelves matched those words. Try a feeling, a place, or a book you loved.`);
  }
  if(short) note = [note, "We don't keep page counts, so these aren't promised short. We left out the ones we know are long."].filter(Boolean).join(" ");
  if(kids) note = [note, "These sit with younger readers. Check the age range before you hand one over."].filter(Boolean).join(" ");
  const picks = [], who = new Set();
  for(const x of all.sort((a, z) => z.hits - a.hits || z.s - a.s)){
    if(who.has(authorKey(x.b))) continue;   // five picks, five authors
    who.add(authorKey(x.b)); picks.push(x);
    if(picks.length === 5) break;
  }
  if(!picks.length) return none(kids ? "Nothing we'd hand to a child matched that. Try a different word or two."
    : `Nothing on our shelves matched those words. Try a feeling, a place, or a book you loved.`);
  return { note, picks: picks.map(({ b, said, subj }, i) => {
    if(seed){
      const st = new Set(seed.tags || []), t = kinship(b, seed) && tagName(leadTag(specific(b.tags).filter(x => st.has(x)))), n = fullT(seed.title);
      if(authorKey(b) === authorKey(seed)) return { b, why: `${seed.author} again: the closest thing to ${n} is its own author.` };
      if(!t) return { b, why: [`Close to ${n} in feel, by our reckoning.`, `We'd shelve it a few spines from ${n}.`][i % 2] };
      return { b, why: [`The ${t} side of ${n}, in other hands.`, `Shares its ${t} thread with ${n}.`, `If ${n} worked on you, start with the ${t} here.`,
        `We'd shelve it a few spines from ${n}.`, `Close to ${n}, by our reckoning: ${t} again.`][i] };
    }
    const [x, y] = (b.adjs || "").split(" · "), X = x && x.charAt(0).toUpperCase() + x.slice(1);
    // a word found in what a book is about is only that: we say it's in there, not that it's what they meant
    const why = subj ? [`You said ${said}. It's in this one.`, `There's ${said} in this one, too.`, `${said} again, from another shelf.`, `Another with ${said} in it.`, `And ${said} turns up here as well.`][i] : said ? [
      x && y ? `You wanted ${said}. This is ${x} and ${y}.` : `You wanted ${said}. This is where we'd start.`,
      x ? `Our first instinct for ${said}: ${x}, no second-guessing.` : `Our first instinct for ${said}.`,
      `Less obvious for ${said}, but it holds up.`,
      x && y ? `${X}, ${y}. That's one answer to ${said}.` : `Another good answer to ${said}.`,
      `For ${said}, we'd walk you to this shelf.`][i]
      : ["The closest we have to what you asked for.", "By our reading, this one fits the request."][i % 2];
    return { b, why };
  }).map(({ b, why }) => ({ b, why: ownedUnread(b.id) ? why + " Already on your shelf at home." : why })) };
}
const moodPicks = text => moodRead(text).picks;
function moodFlow(w){
  document.querySelectorAll(".sheet,.sheetveil").forEach(x => x.remove());
  const veil = document.createElement("div"); veil.className = "sheetveil";
  const d = document.createElement("div"); d.className = "sheet moodsheet"; d.style.top = "12%";
  d.innerHTML = `<div class="grab"></div><button class="sheetx" aria-label="Close">×</button>
    <h2 class="h-display moodq">What are you in the mood for?</h2><div class="inner">
    <form id="mf"><input id="mi" type="text" autocomplete="off" aria-label="Your mood" placeholder="Strange but gentle, far away" class="searchin" style="width:100%">
    <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
      ${["rainy Sunday comfort","smart but not homework","short and devastating","a world to disappear into"].map(x => `<button type="button" class="chip" data-s aria-pressed="false">${x}</button>`).join("")}
    </div>
    <button class="btn" id="mgo" style="margin-top:16px;width:100%" disabled>Find it</button></form>
    <div id="mres" class="rows" style="padding:16px 0 6px" aria-live="polite"></div></div>`;
  const close = () => { veil.remove(); d.remove(); };
  veil.onclick = close;
  d.querySelector(".sheetx").onclick = close;
  d.querySelector(".grab").onclick = close;
  const input = d.querySelector("#mi"), go = d.querySelector("#mgo"), chips = [...d.querySelectorAll("[data-s]")];
  // the field is the one truth: chips light up and the button wakes from what's in it
  const sync = () => {
    const v = input.value.trim();
    chips.forEach(c => c.setAttribute("aria-pressed", String(c.textContent === v)));
    go.disabled = !v;
  };
  input.addEventListener("input", sync);
  chips.forEach(c => c.onclick = () => { input.value = c.getAttribute("aria-pressed") === "true" ? "" : c.textContent; sync(); });
  d.querySelector("#mf").onsubmit = e => {
    e.preventDefault();
    const text = input.value.trim(); if(!text) return;
    const res = d.querySelector("#mres"), inner = d.querySelector(".inner");
    const { picks, note } = moodRead(text);
    input.blur();
    res.innerHTML = "";
    picks.forEach(({b, why}) => {
      const about = b.hook || typeof b.desc === "string" && pickJacket(b, 150) || aboutLine(b);
      const row = document.createElement("button"); row.className = "rowb";
      row.innerHTML = `${cover(b)}<div class="ri">
        <div class="t">${esc(b.title)}</div>
        <div class="sub">${esc(byLine(b))}${b.rating ? ` · <span class="nw">★ ${b.rating.toFixed(2)}</span>` : ""}</div>
        <div class="sub moodabout">${esc(about)}</div>
        <div class="sub moodwhy">${esc(why)}</div></div>`;
      row.onclick = () => { close(); openSheet(b); };
      res.appendChild(row);
    });
    if(!picks.length) res.innerHTML = `<div class="empty" style="padding:16px">${esc(note)}</div>`;
    else if(note) res.insertAdjacentHTML("afterbegin", `<p class="muted moodnote">${esc(note)}</p>`);
    inner.scrollTop += res.getBoundingClientRect().top - inner.getBoundingClientRect().top;
  };
  app.append(veil, d);
  setTimeout(() => { if(d.isConnected && !input.value) input.focus(); }, 350);
}

/* ---------- swipe deck ---------- */
/* Card fronts. The reason comes first, at the size a pitch used to have: in For you it has the
   front to itself, with whatever backs it up, and what the book is about waits on the back.
   On the browsing shelves the reason leads and the book's own words follow it. A card with no
   reason to give opens with the book. */
const AX_LEX = [
  [0, +1, /\b(grief|war|death|dying|loss|haunted?|murder|brutal|ghost|tragedy|darkness)\b/i],
  [0, -1, /\b(charming?|warm(?:th)?|funny|hilarious|joy|delight(?:ful)?|hope(?:ful)?|heartwarming)\b/i],
  [1, +1, /\b(magic(?:al)?|impossible|dreams?|surreal|uncanny|myth(?:ology)?|otherworldly|strange|fantastical)\b/i],
  [1, -1, /\b(true story|real[- ]life|history|historian|reporter|investigation|account|document(?:s|ed)?)\b/i],
  [2, -1, /\b(heist|race|conspiracy|twists?|hunt(?:ed)?|chase|secrets?|escape)\b/i],
  [2, +1, /\b(lyrical|language|voice|meditation|prose|poetic|sentences)\b/i],
  [3, +1, /\b(sweeping|saga|generations?|epic|decades|lifetime)\b/i],
];
const TAG_LEX = {
  "love-story": /\b(love|romance|marriage|heart|affair)\b/i,
  "sci-fi": /\b(space|planets?|galaxy|future|robots?|starship|aliens?)\b/i,
  "historical": /\b(century|king|queen|empire|wartime|revolution|1[0-9]{3}s?)\b/i,
  "survival": /\b(surviv\w+|wilderness|ocean|mountains?|stranded|expedition)\b/i,
  "family-saga": /\b(family|mother|father|sisters?|brothers?|sons?|daughters?)\b/i,
  "psychology": /\b(mind|memory|obsession|madness|identity)\b/i,
  "war": /\b(war|soldiers?|battle|army)\b/i,
  "mystery": /\b(murder|detective|clues?|disappear\w*|vanish\w*)\b/i,
  "big-ideas": /\b(humankind|civilization|economy|science|revolutions?)\b/i,
  "funny": /\b(funny|hilarious|comic|wit|absurd)\b/i,
  "nature": /\b(forest|river|wild|birds?|trees?|landscape)\b/i,
  "adventure": /\b(journey|voyage|quest|expedition|adventure)\b/i,
};
/* Jacket copy arrives with its own punctuation; it's set in the house style like the rest. */
const undash = t => typeof t !== "string" ? t
  : t.replace(/\s*(?:\u2014|--+)\s*(?:from the publisher|(?:provided by )?publisher(?:'s description)?|[\w.]+\.com|(?:back|front) cover|cover|(?:book )?jacket|container|title page(?: verso)?)\.?\s*$/i, "")
    .replace(/\s*-{2,}\s*|(?<!\d)\s+\u2013\s+/g, () => String.fromCharCode(0x2014))   // typed dashes, and the spaced en kind
    .replace(/([.!?…"\u201D])\s*\u2014+\s*/g, "$1 ").replace(/\s*\u2014+\s*$/, "").replace(/^\s*\u2014+\s*/, "").replace(/\s*[,;:]?\s*\u2014+\s*/g, ", ");
/* Sentences of jacket copy. A stop after "Dr." or an initial isn't the end of one. */
function sentences(d){
  const out = [];
  for(const x of d.split(/(?<=[.!?…]["\u201D\u2019)]?)\s+/)){
    const last = out[out.length - 1];
    if(last && (/(?:^|[\s(])(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|Prof|Rev|Gen|Col|Lt|Capt|Sgt|vs|No|Vol|\p{Lu})\.$/u.test(last) || /^\p{Ll}/u.test(x))) out[out.length - 1] = last + " " + x;
    else out.push(x);
  }
  return out;
}
/* Cataloguer's notes that ride along in the description field: true, and nothing to do with the book. */
const META_RE = /\b(?:was|also|originally|first|previously|simultaneously) published\b|\bpublished (?:in|as|under)\b.*\b(?:title|edition|imprint)\b|\bwith (?:the )?title:|\boriginal title\b|\bincludes (?:bibliographical|an? (?:excerpt|index|reading group|preview))|\breading group guide\b|\bISBN\b|\b\d+ (?:p\.|pages)(?:\s|$)|^(?:contents|summary|note|librarian|edition|series)\b\s*(?:note)?\s*:|\blibrarian['\u2019]s note\b|\balternate cover\b|\bthis edition\b|\baccelerated reader\b|\blexile\b/i;
const jacketText = t => { const d = undash(t); if(!d) return ""; const keep = sentences(d).filter(x => !META_RE.test(x)); return keep.join(" ").replace(/^summary:\s*/i, ""); };
/* A sentence that leans on the one before it can't open a card: "Soon he is privy to…" */
const LEANS_RE = /^["\u201C\u2018'(]?(?:soon|then|but|and|so|yet|or|nor|still|however|meanwhile|now|instead|thus|therefore|also|besides|afterwards?|eventually|finally|later|suddenly|together|there|he|she|they|it|his|her|hers|their|theirs|its|him|them|this|that|these|those|such|both|neither|each|here|what['\u2019]s more|in (?:the end|turn|fact|addition|time)|as a result|at the same time|(?:when|as|while|after|before|until|if|though|although|because|once|with|for|to) (?:he|she|they|it|his|her|their|its|this|that|these|those|them|him)|(?:one|another|others?) (?:of (?:them|these|those))?)(?=[\s,'\u2019])/i;
/* The sentences of the copy that are fit to print: whole ones only. A last line the source left
   without its stop gets one; a line the source broke off isn't used. */
function wholeSents(desc){
  const all = sentences(jacketText(desc)), end = all.length - 1;
  return all.map((x, i) => i === end && /[\p{L}\p{N})"\u201D]$/u.test(x) && !/[.!?]["\u201D\u2019)]*$/.test(x) && !DANGLES.test(x) ? x + "." : x)
    .filter(x => /[.!?]["\u201D\u2019)]*$/.test(x) && !/(?:\.{2,}|\u2026)["\u201D\u2019)]*$/.test(x));
}
const jacketSents = desc => wholeSents(desc).filter(x => x.length > 25);   // long enough to mean something on a card
/* The excerpt is chosen FOR this reader, then filled to the room there is. Each sentence is
   scored against the taste axes and tag weights; the best one that can open does, and the
   others join, in their printed order, for as long as fits(text) says there's space. With no
   signal it reads as printed. Always whole sentences: null when not even one fits. */
const copySents = b => b.sell ? sentences(b.sell.replace(/\*\*/g, "")) : jacketSents(b.desc);   // our own pitch, or the jacket's
function fillJacket(b, fits){
  const sents = copySents(b);
  if(!sents.length) return null;
  const axW = (i, dir) => dir > 0 ? Math.max(0, S.ax[i] - .5) * 2 : Math.max(0, .5 - S.ax[i]) * 2;
  const scoreS = s => {
    let sc = 0;
    for(const [i, dir, re] of AX_LEX) if(re.test(s)) sc += axW(i, dir);
    for(const t in TAG_LEX) if((S.tagW[t] || 0) > .5 && TAG_LEX[t].test(s)) sc += Math.min(1.2, S.tagW[t]) * .8;
    return sc;
  };
  const say = at => [...at].sort((a, z) => a - z).map(i => sents[i]).join(" ");
  const alone = i => i === 0 || !LEANS_RE.test(sents[i]);   // a sentence that leans on another needs it in front
  const ranked = sents.map((s, i) => ({ i, sc: scoreS(s) })).sort((a, z) => z.sc - a.sc || a.i - z.i);
  const opens = [];
  for(const { i } of ranked) opens.push(...(alone(i) ? [[i]] : alone(i - 1) ? [[i - 1, i]] : []));
  const at = new Set(opens.find(o => fits(say(o))));
  if(!at.size) return null;
  for(let grew = true; grew;){
    grew = false;
    for(const { i } of ranked){
      if(at.has(i) || !(alone(i) || at.has(i - 1)) || !fits(say([...at, i]))) continue;
      at.add(i); grew = true;
    }
  }
  return say(at);
}
/* The same choice by length alone, for places that aren't a measured card. */
const pickJacket = (b, max = 260) => fillJacket(b, t => t.length <= max);
const JLABEL = `<span class="jlabel">What it's about</span>`;
function jacketInner(b){
  const jac = pickJacket(b);
  return jac ? `${JLABEL}<span class="jtxt">${esc(jac)}</span>`
    : `<span class="hookline">${esc(aboutLine(b))}</span>`;   // stands in until the copy arrives, and stays if it never does
}
function frontHtml(b, hunch){
  const ev = evidenceFor(b, { hunch }), line = showsTie(b, ev) ? ev.line : "", mine = line && isWhy(ev);
  if(mine && S.mode === "foryou") return `<div class="kicker whykick">Why it's for you</div><div class="sell t2lead whyfirst">${line}</div>${(ensurePlan().more.get(b.id) || []).map(o => `<div class="tease whymore">${o.line}</div>`).join("")}`;
  if(mine) return `<div class="sell t2lead">${line}</div><div class="jsub" data-jacket>${jacketInner(b)}</div>`;
  return (b.sell ? `<div class="sell">${sellHtml(b.sell)}</div>` : `<div class="sell t2" data-jacket>${jacketInner(b)}</div>`) + (line || seriesLine(b) ? `<div class="tease">${line || seriesLine(b)}</div>` : "");
}
/* With no words for a book yet, its place in a series is at least about the book. */
function seriesLine(b){
  const [, series, n] = !hasCopy(b) && String(b.series || "").match(/^(.+), #(\d+)$/) || [];
  return series ? `Book ${n} of <b>${esc(series)}</b>.` : "";
}
/* What the book is, for the back of a card and the sheet: our pitch, or the jacket's own words. */
function aboutHtml(b){
  const t = b.sell ? sellHtml(b.sell) : esc(wholeSents(b.desc).join(" ") || b.hook || "");
  return t && `<span class="abouttxt">${t}</span>`;
}
/* Before a card faces the reader it has to have something to say. A wordless one steps
   back for the next worded card; a hunch or a surprise with no words is not dealt. Once
   a card is face up it only leaves for falling below the standard, never for a better one. */
let FACED = null;
function readyFacing(){
  let moved = weedDeck();
  for(let guard = 0; guard < 40; guard++){
    const id = S.deck[S.deckPos], b = BY[id];
    if(!b) break;
    const hunch = S.hunches.includes(id), wild = hunch || S.mode === "surprise";
    const last = S.dealt.slice(-(DEAL_WINDOW - 1)).map(r => r.a);
    const again = id !== FACED && last.includes(authorKey(b));   // a short stack can run out of other names
    const fit = S.mode === "foryou" && id === FACED || (wild ? hasCopy(b) : !isWordless(b) || id === FACED && meetsStandard(b, evidenceFor(b)));
    if(fit && !again) break;
    const ok = (x, i) => i > S.deckPos && BY[x] && !S.hunches.includes(x)
      && (wild ? hasCopy(BY[x]) : !isWordless(BY[x]));
    let j = NOCOPY.size ? S.deck.findIndex((x, i) => ok(x, i) && hasCopy(BY[x]) && !last.includes(authorKey(BY[x]))) : -1;   // lookups are failing: go for words already in hand
    if(j < 0) j = S.deck.findIndex((x, i) => ok(x, i) && !last.includes(authorKey(BY[x])));
    // only the same author again: someone else comes down from the shelves before a name repeats
    const relief = () => {
      const have = new Set(S.deck), soon = S.hunches.filter(h => { const at = S.deck.indexOf(h); return at > S.deckPos && at < S.deckPos + DEAL_WINDOW; }).map(h => authorKey(BY[h]));
      const [sub] = topOf(poolForMode().filter(x => (wild ? hasCopy(x) : !isWordless(x)) && !have.has(x.id) && !cooledOut(x.id) && !last.includes(authorKey(x)) && !soon.includes(authorKey(x))), 1);
      if(sub){ S.deck.splice(S.deckPos, 0, sub); moved = true; }
      return !!sub;
    };
    if(j < 0 && !hunch && (again || S.deck.some(ok)) && (relief() || fit)) break;
    if(j < 0) j = S.deck.findIndex(ok);
    if(hunch){ S.hunches = S.hunches.filter(x => x !== id); S.deck.splice(S.deckPos, 1); }
    else if(j > 0){ const [lift] = S.deck.splice(j, 1); S.deck.splice(S.deckPos, 0, lift); }
    else if(wild){
      const have = new Set(S.deck);
      const [sub] = topOf(poolForMode().filter(x => hasCopy(x) && !have.has(x.id) && !cooledOut(x.id)), 1);
      if(noCopy(b)) S.deck.splice(S.deckPos, 1);
      if(sub) S.deck.splice(S.deckPos, 0, sub);
      else if(!noCopy(b)) break;     // copy still on its way and nothing better: the fetch decides
    }
    else {                           // nothing worded left anywhere: whatever still meets the standard may face
      if(meetsStandard(b, evidenceFor(b))) break;
      const fair = (x, i) => i > S.deckPos && BY[x] && meetsStandard(BY[x], evidenceFor(BY[x]));
      j = S.deck.findIndex((x, i) => fair(x, i) && !last.includes(authorKey(BY[x])));
      if(j < 0){ j = S.deck.findIndex(fair); if(j >= 0 && relief()) break; }
      if(j < 0) break;
      const [lift] = S.deck.splice(j, 1); S.deck.splice(S.deckPos, 0, lift);
      break;
    }
    moved = true;
  }
  if(moved){ resortDeck(); persist(); }
}
/* ---------- setting a card ----------
   The text on a front is chosen by measuring the box it's in, never by a fixed number of
   lines. The reason takes the size the room allows, and a jacket excerpt whatever is left, less
   a little air above the buttons. When things are tight they give way in this order: the hint,
   what backs the reason up, a long quote for a shorter whole one (then for other evidence), a
   little of the type size, long titles, and the jacket. When the words are few they go the other
   way, up to three sizes larger, so that a short reason fills its card. The words never change. */
const AIR = 12;
const FULL = .72;   // how much of the room between title and buttons the words should hold before they stop growing
const UP = [{ why: 1.13, rest: 1.05, head: 1.06 }, { why: 1.27, rest: 1.1, head: 1.14 }, { why: 1.42, rest: 1.16, head: 1.22 }];
function fitCard(c, b, hunch){
  const f = c.querySelector(".cfront"), acts = f && f.querySelector(".acts");
  if(!f || !f.clientHeight) return;   // not on the page yet: refitDeck() comes back for it
  const slot = f.querySelector("[data-t2]");
  const over = () => f.scrollHeight > f.clientHeight;
  const roomy = (air = AIR) => { const last = [...f.querySelectorAll(".sell,.jsub,.tease")].pop(), end = f.querySelector(".fliphint") || acts;
    return !over() && end.offsetTop - last.offsetTop - last.offsetHeight >= air; };
  const reset = () => { slot.innerHTML = frontHtml(b, hunch); };
  const fill = () => {
    const j = slot.querySelector("[data-jacket]"); if(!j || !hasCopy(b)) return true;
    j.innerHTML = `${JLABEL}<span class="jtxt"></span>`;
    const x = j.querySelector(".jtxt"), got = fillJacket(b, t => { x.textContent = t; return roomy(); });
    if(got){
      x.textContent = got;
      // the next sentence was too long for what's left? then these are set a little larger
      const px = parseFloat(getComputedStyle(x).fontSize);
      for(let k = 1; k <= 3 && px + k <= 17; k += .5){ x.style.fontSize = px + k + "px"; if(!roomy()){ x.style.fontSize = k > .5 ? px + k - .5 + "px" : ""; break; } }
    } else j.innerHTML = `<span class="hookline">${esc(aboutLine(b))}</span>`;
    return !!got;
  };
  // type tightens a step at a time before any title is cut
  const squeeze = steps => steps.some(k => {
    f.querySelectorAll(".sell,.jsub,.tease,.tcol .t").forEach(e => { e.style.fontSize = ""; e.style.fontSize = parseFloat(getComputedStyle(e).fontSize) * k + "px"; });
    return fill() && !over(); });
  const fullness = () => { const t = [...f.querySelectorAll(".whykick,.sell,.jsub,.tease")], top = f.querySelector(".top"), from = top.offsetTop + top.offsetHeight;
    const end = f.querySelector(".fliphint") || acts, last = t[t.length - 1];
    return (last.offsetTop + last.offsetHeight - t[0].offsetTop) / (end.offsetTop - from); };
  const grow = () => {
    const set = [[".sell", "why"], [".jsub,.jsub .jtxt,.sell .jtxt,.tease", "rest"], [".tcol .t", "head"]].flatMap(([q, k]) => [...f.querySelectorAll(q)].map(e => {
      const own = e.matches(".sell .jtxt"); return { e, k: own ? "why" : k, was: e.style.fontSize, px: parseFloat(getComputedStyle(e).fontSize) }; }));
    const cov = f.querySelector(".cov"), w = cov.offsetWidth;
    const at = (s, calm) => { const k = s && { ...UP[s - 1], ...(calm ? { head: 1 } : {}) };
      set.forEach(x => { x.e.style.fontSize = s ? (x.px * k[x.k]).toFixed(1) + "px" : x.was; }); cov.style.width = s ? Math.round(w * k.head) + "px" : ""; if(s) f.dataset.up = s; else delete f.dataset.up; };
    const sits = () => roomy(18) && f.scrollWidth <= f.clientWidth;
    let s = 0, calm = false;   // calm: a long title keeps its size, and the words still get theirs
    while(s < UP.length && fullness() < FULL){ const was = calm; at(s + 1, calm); if(!sits() && !calm) at(s + 1, calm = true); if(!sits()){ at(s, was); break; } s++; }
  };
  f.querySelectorAll("[style*=font-size]").forEach(e => { e.style.fontSize = ""; });
  f.querySelector(".cov").style.width = ""; delete f.dataset.up;
  reset();
  for(let n = 0; n < 12; n++){
    if(fill() && !over()){
      grow();
      return;
    }
    const hint = f.querySelector(".fliphint"), ev = evidenceFor(b, { hunch }), more = [...slot.querySelectorAll(".whymore")].pop();
    if(hint){ hint.remove(); continue; }
    if(more){ more.remove(); continue; }
    if(!ev || ev.kind !== "note") break;
    const k = b.id + "|" + ev.cites[0]; QUOTE_STEP.set(k, (QUOTE_STEP.get(k) || 0) + 1);   // the next quote down the list; past the end, a different reason
    PLAN.key = null; reset();
  }
  if(squeeze([.96, .92])) return;
  f.querySelectorAll("[data-short]").forEach(x => { const after = x.parentNode.nextSibling; x.replaceWith(x.dataset.short);
    if(after && after.nodeType === 3) after.data = after.data.replace(/^\.(?!\.)/, ""); });
  if(!squeeze([1, .96, .92]) && over()) [.88, .84, .8, .76].some(k => { squeeze([k]); return !over(); });
}
/* Whatever changes the box or the letters in it (the first layout, a rotation, the fonts
   arriving) sets the cards again. */
let DECK_SIZE = "";
function refitDeck(){
  const deck = app.querySelector("#deck"); if(!deck || !deck.clientHeight) return;
  const size = deck.clientWidth + "x" + deck.clientHeight;
  if(size !== DECK_SIZE){ DECK_SIZE = size; QUOTE_STEP.clear(); PLAN.key = null; }
  deck.querySelectorAll(".card").forEach(c => c._fit?.());
}
const DECK_RO = "ResizeObserver" in window ? new ResizeObserver(refitDeck) : null;
document.fonts?.addEventListener?.("loadingdone", refitDeck);
const byLine = b => `${b.author}${b.year ? " · " + yearN(b.year) : ""}`;
/* Mentioned on one closing card, once. After that the invitation lives in Settings and on the share sheets. */
const inviteDue = () => { if(rankAll().length < INVITE_AT) return false; const t = todayKey(); if(!S.invited){ S.invited = t; persist(); } return S.invited === t; };
const INVITE_AT = 8;   // nobody vouches for a shop on their first visit
function drawDeck(area){
  area.innerHTML = `<div class="handline"></div><div class="deckwrap"><div class="deck" id="deck"></div></div>`;
  const deckEl = area.querySelector("#deck"), handline = area.querySelector(".handline");
  DECK_RO?.disconnect(); DECK_RO?.observe(deckEl);
  // what the facing card quotes goes on the record once it's set, since setting it can change the line
  const tally = () => { const b = BY[S.deck[S.deckPos]]; if(!b || handDone() || !deckEl.clientHeight) return;
    const hunch = S.hunches.includes(b.id), ev = evidenceFor(b, { hunch });
    tallyWords(b, frontTeaser(b, { hunch }));
    if(ev?.kind === "note") spendQuote(b); };
  const paint = () => {
    deckEl.innerHTML = "";
    area.querySelectorAll(".rewind").forEach(x => x.remove());
    deckEl.classList.remove("undoable");
    if(LAST_SWIPE){
      deckEl.classList.add("undoable");
      const rw = document.createElement("button");
      rw.className = "rewind"; rw.title = "Undo last swipe"; rw.setAttribute("aria-label", "Undo last swipe");
      rw.innerHTML = "&#10554;";
      rw.onclick = undoSwipe;
      area.querySelector(".deckwrap").appendChild(rw);
    }
    readyFacing();
    // set before the cards go in: the line takes its room from the deck
    handline.innerHTML = inHand() && S.deckPos < S.deck.length
      ? `${arriving() ? arriveHtml() : ""}<span class="handmark">Hand ${handState().n + 1} of ${HAND_SIZE} · today</span>` : "";
    if(handDone()){
      deckEl.innerHTML = `<div class="empty handclose">
        <div class="hc-title h-display">That's today's hand.</div>
        <p class="hc-line">Five more tomorrow. Or keep going.</p>
        <button class="btn ghost" id="keepb">Keep browsing</button>
        ${inviteDue() ? `<button class="hc-invite" id="inviteb">Someone you'd trade shelves with? <b>Hand them an invitation.</b></button>` : ""}
      </div>`;
      deckEl.querySelector("#inviteb")?.addEventListener("click", () => inviteSheet());
      deckEl.querySelector("#keepb").onclick = () => { handState().free = true; persist(); paint(); };
      return;
    }
    const next = S.deck.slice(S.deckPos, S.deckPos + 3);
    if(next.length){
      noteShown(next[0]); FACED = next[0];
      persist();
    }
    if(!next.length){
      if(S.mode === "foryou" && !SHELVED_ALL){ deckEl.innerHTML = `<div class="empty">One moment. Picking yours.</div>`; return; }
      if(S.mode === "foryou" && !poolForMode().some(hasWhy)){
        // nothing we could give a reason for: say so, and say what would change it
        const met = rankAll().length + S.saved.length + Object.keys(S.reading).length > 0;
        deckEl.innerHTML = `<div class="empty handclose">
          <div class="hc-title h-display">${met ? "Nothing with your name on it yet." : "We don't know you yet."}</div>
          <p class="hc-line">Every book here comes with a reason, and the reason is you. Tell us one you loved and we'll start there.</p>
          <button class="btn" id="lovedb">Add a book you loved</button>
          <button class="btn quiet" id="wildb">Surprise me instead</button></div>`;
        deckEl.querySelector("#lovedb").onclick = () => { S.addFrom = S.tab; setView("build"); };
        deckEl.querySelector("#wildb").onclick = () => { S.mode = "surprise"; buildDeck(); paintTab(area.closest(".view")); };
        return;
      }
      deckEl.innerHTML = `<div class="empty">That's everyone for now. Try another tab.<br><br><button class="btn ghost" id="re">Deal again</button></div>`;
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
            toast("Noted. The shelves just rearranged for you.");
            out(paint);
          });
          c.querySelector("[data-skip]").onclick = () => { S.askSeen.push(ask.id); S.deckPos++; extendDeck(); persist(); out(paint); };
        } else { c.style.pointerEvents = "none"; c.inert = true; }
        deckEl.appendChild(c);
        return;
      }
      const b = BY[id];
      const wager = S.hunches.includes(id);   // the seal means a real out-of-profile bet, in any mode
      const c = document.createElement("article"); c.className = "card" + (wager ? " hunch" : "");
      c.dataset.bid = b.id;
      c.style.transform = top ? "" : `scale(${1 - (next.length-1-k)*0.045}) translateY(${(next.length-1-k)*-12}px)`;
      const hint = firstHand();
      c.innerHTML = `
        <div class="cardinner">
          <div class="cface cfront">
            <span class="badge fold">Save</span><span class="badge pass">Pass</span>
            ${wager ? `<div class="ritual"><span class="seal2">a hunch</span></div>` : ""}
            <div class="top">
              <div class="cov">${cover(b)}</div>
              <div class="tcol">
                <div class="t">${esc(b.title)}</div>
                <div class="a" data-by>${esc(byLine(b))}</div>
                <div class="rate" data-rate>${rateLineHtml(b)}</div>
                <button class="details" data-details aria-label="Details for ${esc(b.title)}">Details${CHEV}</button>
              </div>
            </div>
            <div class="t2wrap" data-t2>${frontHtml(b, wager)}</div>
            ${hint ? `<div class="fliphint">Tap for more</div>` : ""}
            <div class="acts">
              <button class="actpass" data-flyleft>← Pass</button>
              <button class="chip readchip" data-read>Read it</button>
              <button class="actsave" data-flyright>Save →</button>
            </div>
          </div>
          <div class="cface cback">
            <div class="backbar"><button class="chip backchip" data-unflip>\u2039 Cover</button></div>
            <div class="backscroll">
            <div class="bt">${esc(b.title)}</div>
            <div class="ba">${esc(b.author)}${b.year ? " · " + yearN(b.year) : ""}</div>
            <div class="brate" data-brate>${backRateHtml(b)}</div>
            <div class="aboutk" data-about ${aboutHtml(b) ? "" : "hidden"}><span class="kicker">What it's about</span><div class="whyhtml">${aboutHtml(b)}</div></div>
            <div class="whyk kicker">Why it's for you</div>
            <div class="whyhtml whycase" data-why></div>
            ${srcNote(b) ? `<div class="srcline">${esc(srcNote(b))}</div>` : ""}
            <div class="tagrow backtags">${(b.tags||[]).slice(0,3).map(t => `<span class="tag">${esc(t)}</span>`).join("")}</div>
            <div class="backacts">
              <button class="chip achip" data-buy>Get a copy</button>
              <button class="chip achip" data-like>More like this</button>
              <button class="chip" data-more>Full details</button>
            </div>
            </div>
          </div>
        </div>`;
      c.inert = !top;   // the cards waiting behind are there to be seen, not reached
      if(top){
        wireSwipe(c, b, paint);
        c.querySelector("[data-flyleft]").addEventListener("click", e => { e.stopPropagation(); c._fly(-1); });
        c.querySelector("[data-flyright]").addEventListener("click", e => { e.stopPropagation(); c._fly(1); });
        const readIt = e => {
          e.stopPropagation();
          tierSheet(b, tier => {
            markRead(b, tier);
            shelvedToast(b, tier);
            paint();
          });
        };
        c.querySelectorAll("[data-read]").forEach(x => {
          x.addEventListener("pointerdown", e => e.stopPropagation());
          x.addEventListener("click", readIt);
        });
        c.querySelector("[data-details]").addEventListener("click", e => { if(!e.detail){ e.stopPropagation(); c.dispatchEvent(new MouseEvent("click", { detail: 1 })); } });   // from a keyboard; a finger's tap is the card's own
        c.querySelector("[data-buy]").addEventListener("click", e => { e.stopPropagation(); openSheet(b, { scrollBuy: true }); });
        c.querySelector("[data-like]").addEventListener("click", e => {
          e.stopPropagation();
          S.likeId = b.id; S.mode = "like"; S.genre = null;
          buildDeck();
          const v = c.closest(".view"); if(v) paintTab(v);
        });
        c.querySelector("[data-more]").addEventListener("click", e => { e.stopPropagation(); openSheet(b); });
        c.querySelector("[data-unflip]").addEventListener("click", e => { e.stopPropagation(); c.classList.remove("flipped"); faceUp(c); });
        const bs = c.querySelector(".backscroll"), cbk = c.querySelector(".cback");
        const updFade = () => {
          cbk.classList.toggle("more-above", bs.scrollTop > 6);
          cbk.classList.toggle("more-below", bs.scrollTop + bs.clientHeight < bs.scrollHeight - 6);
        };
        bs.addEventListener("scroll", updFade, { passive: true });
        let whyAsked = false;
        c.addEventListener("click", () => {
          if(!c.classList.contains("flipped")){ return; }
          if(whyAsked){ requestAnimationFrame(updFade); return; }
          whyAsked = true;
          const { html: why, mine } = whyBack(b, { hunch: wager, surprise: S.mode === "surprise" && !wager });
          c.querySelector("[data-why]").innerHTML = why;
          tallyWords(b, why);
          const k = c.querySelector(".whyk");
          if(!why) k.style.display = "none"; else if(!mine) k.textContent = "Why it's here";
          requestAnimationFrame(updFade);
        });
      } else c.style.pointerEvents = "none";
      deckEl.appendChild(c); c._fit = () => { fitCard(c, b, wager); if(top) tally(); }; c._fit();
    });
    // jacket copy: prefetch for the next few second-shelf cards, and when it lands
    // for a card already up, set the words into the reserved slot in place
    S.deck.slice(S.deckPos, S.deckPos + (S.mode === "surprise" ? 8 : 4)).forEach(id => {
      const b2 = BY[id];
      if(!b2 || !mayAskCopy(b2)) return;
      jacketLine(b2).then(() => {
        if(!deckEl.isConnected) return;
        const card = deckEl.querySelector(`.card[data-bid="${CSS.escape(b2.id)}"]`), hunch = S.hunches.includes(b2.id);
        if(!card) return;
        if(noCopy(b2) && S.deck[S.deckPos] === b2.id && !handDone()
          && S.mode !== "foryou" && (hunch || S.mode === "surprise" || !meetsStandard(b2, evidenceFor(b2)))){ paint(); return; }   // facing with too little to say: let another step up
        card._fit();
        const about = card.querySelector("[data-about]"), words = aboutHtml(b2);
        about.hidden = !words; about.querySelector(".whyhtml").innerHTML = words;
        // the lookup may also have brought the year, a rating or a cover the feed didn't have
        card.querySelector("[data-by]").textContent = byLine(b2);
        card.querySelector("[data-rate]").innerHTML = rateLineHtml(b2);
        card.querySelector("[data-brate]").innerHTML = backRateHtml(b2);
        if(!card.querySelector(".cov img")) card.querySelector(".cov").innerHTML = cover(b2);
      });
    });
    // live-rated books (post-snapshot catalog): fetch Open Library numbers for cards
    // in or near view, then fill the rating lines in place if the card is still up
    S.deck.slice(S.deckPos, S.deckPos + 5).forEach(id => {
      const b = BY[id];
      if(!b || !b.live_ratings || !b.olid || b.olr_done) return;
      hydrateRatings(b).then(ok => {
        if(!ok || !deckEl.isConnected) return;
        const card = deckEl.querySelector(`.card[data-bid="${CSS.escape(b.id)}"]`);
        if(!card) return;
        const r = card.querySelector("[data-rate]"), br = card.querySelector("[data-brate]");
        if(r) r.innerHTML = rateLineHtml(b);
        if(br) br.innerHTML = backRateHtml(b);
      });
    });
  };
  paint();
}
/* Only the side that's showing can be reached by a keyboard or a screen reader. */
const faceUp = c => { const on = c.classList.contains("flipped"), f = c.querySelector(".cfront"), k = c.querySelector(".cback"); if(f) f.inert = on; if(k) k.inert = !on; };
function wireSwipe(c, b, repaint){
  faceUp(c);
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
    keepLive(b.id);
    SWIPED_SESSION = true;
    noteDealt(b, dir < 0);
    LAST_SWIPE = { id: b.id, dir, wasSaved: S.saved.includes(b.id), wasPassed: S.passes.includes(b.id), meta: S.savedMeta[b.id] };
    if(dir > 0){ if(!S.saved.includes(b.id)) S.saved.unshift(b.id);   // new saves land on top of the nightstand
      S.savedMeta[b.id] = { d: Date.now(), m: modeLabel() };
      S.passes = S.passes.filter(x => x !== b.id); toastUndo("Saved.", undoSwipe); }
    else if(!S.passes.includes(b.id) && !S.saved.includes(b.id)) S.passes.push(b.id);
    rebuildProfile(); nudgeTitle();
    S.swipes = (S.swipes || 0) + 1;
    S.deckPos++;
    handTick();
    extendDeck();
    // the undealt deck re-deals after every swipe; every 4th we say so, once, if it moved
    if(resortDeck()) whyState.moved = true;
    if(S.swipes % 4 === 0 && whyState.moved){
      whyState.moved = false;
      refreshTasteTitle();
      if(!S.resortNoted){ S.resortNoted = true; const tell = (k = 0) => { if(S.view !== "main" || S.tab !== "discover" || document.querySelector(".sheet, .card.ask")) return;
        if(document.querySelector(".toast")){ if(k < 8) setTimeout(() => tell(k + 1), 1000); return; } toast("The deck just re-sorted to your swipes."); }; setTimeout(tell, 500); }
    }
    persist();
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
  c.addEventListener("pointerdown", e => {
    if(e.target.closest("button,a")) return;   // let the card's own buttons receive their clicks
    x0 = {x:e.clientX, y:e.clientY}; c.setPointerCapture(e.pointerId);
  });
  c.addEventListener("pointermove", move);
  c.addEventListener("pointerup", up);
  c.addEventListener("pointercancel", up);
  c.addEventListener("click", e => {
    if(dragged){ dragged = false; return; }
    if(e.detail){ c.classList.toggle("flipped"); faceUp(c); }
  });
  c.addEventListener("keydown", e => {
    if(e.key === "ArrowRight") c._fly(1);
    if(e.key === "ArrowLeft") c._fly(-1);
    if(e.key === "Enter") openSheet(b);
  });
  c.tabIndex = 0;
}

/* Bring something into view inside its own sheet or list. scrollIntoView() also scrolls every box
   around it, and the phone's frame is one: that's how a sheet used to slide off the top for good. */
function showIn(el, block = "nearest", smooth = false){
  const box = el?.closest(".inner, .scroll"); if(!box) return;
  const r = el.getBoundingClientRect(), b = box.getBoundingClientRect(), top = r.top - b.top - 10, end = r.bottom - b.bottom + 10;
  const by = block === "start" ? top : block === "end" ? end : block === "center" ? (top + end) / 2 : top < 0 ? top : end > 0 ? Math.min(end, top) : 0;
  box.scrollBy({ top: by, behavior: smooth && !matchMedia("(prefers-reduced-motion:reduce)").matches ? "smooth" : "auto" });
}
/* ---------- detail sheet ---------- */
function sheetRateHtml(b){
  if(!b.rating) return "";
  return `<div class="stars" style="margin-top:7px;font-size:16px">${stars(b.rating)}</div>
        <div style="font-size:14px;margin-top:2px"><b style="font-variant-numeric:tabular-nums">${b.rating.toFixed(2)}</b> <span class="muted">· ${ratingsN(b.ratings_count)}${esc(ratedOn(b))}</span></div>`;
}
function sheetDistHtml(b){
  const dd = distOf(b), total = (dd || []).reduce((a, x) => a + x, 0) || 0;
  if(!total) return "";
  return `<h3>${ratingsN(b.ratings_count)}${esc(ratedOn(b))}</h3>
    <div class="dist">${[5,4,3,2,1].map(i => { const v = dd[i-1];
      return `<div class="dr"><span>${i} ★</span><span class="db"><i style="width:${(v/total*100).toFixed(1)}%"></i></span><span>${(v/total*100).toFixed(0)}%</span></div>`; }).join("")}</div>`;
}
/* A small sheet to add, edit or delete the note on one book. */
function noteSheet(b, back){
  document.querySelectorAll(".sheet,.sheetveil").forEach(x => x.remove());
  const cur = (S.notes || {})[b.id], dr = drafts()[b.id];
  const veil = document.createElement("div"); veil.className = "sheetveil";
  const d = document.createElement("div"); d.className = "sheet notesheet";
  d.innerHTML = `<div class="grab"></div><button class="sheetx" aria-label="Close">\u00D7</button><div class="inner">
    <h3 style="margin-top:2px">${cur ? "Your note on" : "A note on"} ${esc(fullT(b.title))}</h3>
    <p class="muted" style="font-size:13.5px;margin:4px 0 10px">${S.reading[b.id] ? "Halfway thoughts count. They stay with the book when you finish." : "Tell it like you would to a friend. We quote you back."}</p>
    ${teachNote()}${draftLine(b.id, dr)}
    ${noteFieldHtml(dr ? dr.text : cur ? cur.text : "")}
    <div class="actions" style="margin-top:14px">
      ${cur ? `<button class="btn ghost" data-delnote>Delete it</button>` : ""}
      <button class="btn" data-keepnote ${cur || dr ? "" : "disabled"}>Keep it</button>
    </div>
  </div>`;
  const field = d.querySelector("[data-notetext]");
  const keep = d.querySelector("[data-keepnote]");
  field.addEventListener("input", () => { keep.disabled = !field.value.trim(); });
  const stopMic = wireMic(d, field, (dr || cur)?.raw || null);
  holdDraft(b.id, field, stopMic);
  const repaintYou = () => { const v = document.querySelector(".view.main"); if(v && S.tab !== "discover") paintTab(v); };
  const close = () => { stopMic(); veil.remove(); d.remove(); back?.(); };   // opened from a book: back to that book
  veil.onclick = close;
  d.querySelector(".sheetx").onclick = close;
  d.querySelector(".grab").onclick = close;
  keep.onclick = () => {
    stopMic();
    if(!saveNote(b.id, field.value, stopMic.raw())) return;
    close(); repaintYou();
    toast(noteKept(b.id));
  };
  d.querySelector("[data-delnote]")?.addEventListener("click", () => {
    stopMic(); const back2 = dropNote(b.id); close(); repaintYou();
    toastUndo("Note gone. Your ranking still counts.", () => { back2(); repaintYou(); });
  });
  app.append(veil, d);
}

function openSheet(b, { scrollBuy = false } = {}){
  document.querySelectorAll(".sheet,.sheetveil").forEach(x => x.remove());
  const read = readSet().has(b.id), note = (S.notes || {})[b.id], now = !!S.reading[b.id], saved = S.saved.includes(b.id);
  const done = read || now || (S.dnf || []).includes(b.id);   // opened, one way or another: no shop on the page, just a quiet way back to it, and what the crowd gave it waits in Details
  const buyBlock = `<h3 id="buy">Get a copy</h3>
    <p class="pledge">Buy it anywhere. Some links may earn us a small commission. The pick never depends on it.</p>
    <div class="prices compact">
      ${buyHtml(b)}
    </div>`;
  const why = whyHtml(b), about = aboutHtml(b);
  tallyWords(b, why);
  const veil = document.createElement("div"); veil.className = "sheetveil";
  const d = document.createElement("div"); d.className = "sheet"; d.dataset.book = b.id;
  d.innerHTML = `<div class="grab"></div><button class="sheetx" aria-label="Close">×</button><div class="inner">
    <div class="head">${cover(b)}
      <div>
        <div class="t">${esc(b.title)}</div>
        <div class="muted" style="font-size:15px;margin-top:3px">${esc(b.author)}${b.year ? " · " + yearN(b.year) : ""}</div>
        ${done ? "" : `<span data-shrate>${sheetRateHtml(b)}</span>`}
        <div class="tagrow" style="margin-top:9px">${(b.tags||[]).slice(0,3).map(t => `<span class="tag">${esc(t)}</span>`).join("")}</div>
        ${read ? `<div class="sub" style="margin-top:8px;font-style:italic;color:var(--brass)">${overallRank(b.id) ? `#${overallRank(b.id)} on your shelf` : "Read, and not in your ranking"}</div>` : ""}
        ${(S.dnf || []).includes(b.id) ? `<div class="sub" style="margin-top:8px;font-style:italic">Set down unfinished. It won't be dealt again.</div>` : ""}
        ${now ? `<div class="sub nowtag">Reading now · ${sinceLine(b.id).replace(/^./, c => c.toLowerCase())}</div>` : ""}
      </div>
    </div>

    <div class="standing">
      <div class="slimbar" role="group" aria-label="Where it stands with you">${addBtn("read", "I read it", `id="readb"`, read)}${addBtn("now", "I'm reading this", `id="nowb"`, now, "Reading it")}${addBtn("want", saved ? "Saved" : "Save it", `id="saveb"`, saved)}</div>
      ${read ? `<div class="slimbar verdict" role="group" aria-label="How was it?">${VERDICTS.map(([t, say]) => `<button id="v-${t}" data-v="${t}" aria-pressed="${t === tierNow(b.id)}">${say}</button>`).join("")}</div>
      <div class="leaving" role="alert" hidden></div>` : ""}
      <div class="standacts" id="standacts"></div>
    </div>

    ${now && !note ? noteCta("noteb", "Halfway thoughts are the honest ones. They stay with the book when you finish.", FRESH_NOTE) : ""}
    ${read && !note ? noteCta("noteb", S.tiers.loved.includes(b.id) ? "Say why it landed. That's what finds your next one." : S.tiers.fine.includes(b.id) ? "Say what worked and what didn't. We listen to both." : "Say what put you off, while you remember. Only you will see it.") : ""}
    ${!read && !now && !note && (S.dnf || []).includes(b.id) ? noteCta("noteb", "What you put down tells us as much as what you loved.", "Say why you set it down") : ""}
    ${note ? `<h3>Your words</h3>
    <blockquote class="mynote"><p>${esc(note.text)}</p>
      <footer><span>${[note.cut ? "An earlier version lost the end of this one." : note.raw ? TIDY_LINE : "", usedLine(S.wordUse.notes[b.id])].filter(Boolean).join(" ")}</span><button class="morelink" id="noteb" aria-label="Edit your note">Edit</button></footer></blockquote>` : ""}

    ${why ? `<h3>Why it's for you</h3>
    <div class="whylive" id="why">${why}</div>` : ""}

    <div data-jacket>${about ? `<h3>What it's about</h3><div class="aboutsheet">${about}</div>` : ""}</div>
    ${done ? `<details class="shmore" ${b.rating ? "" : "hidden"}><summary>Details${CHEV}</summary><div><span data-shrate>${sheetRateHtml(b)}</span><div data-shdist>${sheetDistHtml(b)}</div></div></details>` : `<div data-shdist>${sheetDistHtml(b)}</div>`}

    ${poolHtml(b)}

    ${done ? "" : buyBlock}

    <div class="sharerow">
      <button class="chip achip" id="sendb">Send it to someone</button>
      <button class="chip achip" id="likeb">More like this</button>
    </div>
    <div class="quietacts">
      ${read || S.saved.includes(b.id) ? `<button class="morelink" id="rmbook">${read ? "Remove from shelf" : "Remove from saved"}</button>` : ""}
      ${onShelf(b.id) ? `<button class="morelink" id="ownb">${S.owned[b.id] ? "I don't own this one" : "I own this one"}</button>` : ""}
      ${(S.dnf || []).includes(b.id) ? `<button class="morelink" id="undnfb">Forget that I set it down</button>` : ""}
      ${done ? `<button class="morelink" id="againb" aria-expanded="false">${now ? "Get a copy" : "Buy it again, or as a gift"}</button>` : ""}
      ${b.author ? `<button class="morelink" id="muteb">${isMuted(b) ? `Show ${esc(b.author)} again` : `Don't show me ${esc(b.author)}`}</button>` : ""}
    </div>
    ${done ? `<div id="again" hidden>${buyBlock}</div>` : ""}
  </div>`;
  // what's under the sheet is drawn again when the book's standing changed while it was up
  const standing = () => JSON.stringify([tierNow(b.id), overallRank(b.id), S.saved.includes(b.id), !!S.reading[b.id], (S.dnf || []).includes(b.id), !!S.notes[b.id], !!S.owned[b.id]]), stood = standing();
  const close = () => { veil.remove(); d.remove(); if(standing() !== stood) repaintHere(); };
  veil.onclick = close;
  d.querySelector(".sheetx").onclick = close;
  d.querySelector(".grab").onclick = close;
  d.querySelector("#againb")?.addEventListener("click", e => {
    const at = d.querySelector("#again"); at.hidden = !at.hidden;
    e.currentTarget.setAttribute("aria-expanded", String(!at.hidden));
    if(!at.hidden) showIn(at);
  });
  let sy = null;
  d.addEventListener("touchstart", e => { if(d.querySelector(".inner").scrollTop <= 0) sy = e.touches[0].clientY; }, {passive:true});
  d.addEventListener("touchmove", e => { if(sy !== null && e.touches[0].clientY - sy > 90) { close(); sy = null; } }, {passive:true});
  app.append(veil, d);
  if(b.live_ratings && b.olid && !b.olr_done) hydrateRatings(b).then(ok => {
    if(!ok || !d.isConnected) return;
    d.querySelector("[data-shrate]").innerHTML = sheetRateHtml(b);
    d.querySelector("[data-shdist]").innerHTML = sheetDistHtml(b);
    const more = d.querySelector(".shmore"); if(more) more.hidden = !b.rating;
  });
  const vouched = trustedIsbn(b);
  if(!b.sell) jacketLine(b).then(txt => {
    const slot = d.isConnected && txt ? d.querySelector("[data-jacket]") : null;
    // the title check may just have vouched for this ISBN: the links can now be direct
    if(d.isConnected && trustedIsbn(b) !== vouched) d.querySelector(".prices").innerHTML = buyHtml(b);
    const words = slot && wholeSents(txt).join(" ");
    if(words) slot.innerHTML = `<h3>What it's about</h3><div class="aboutsheet">${esc(words)}</div>`;
  });
  if(scrollBuy) requestAnimationFrame(() => {
    const inner = d.querySelector(".inner"), h = d.querySelector("#buy");
    if(inner && h) inner.scrollTop += h.getBoundingClientRect().top - inner.getBoundingClientRect().top - 10;
  });
  const on = (q, go) => d.querySelector(q)?.addEventListener("click", go), leave = go => () => { close(); go(b); };
  // the bar says where the book stands. Tapping the part that's already true changes nothing
  if(now){ on("#readb", leave(finishReading)); on("#saveb", leave(shelveAgain)); }
  else if(read){
    const back = to => () => askFirst(overallRank(b.id) ? to === "now" ? "Reading it again takes it out of your ranking until you finish." : "Saving it again takes it out of your ranking." : "",
      to === "now" ? "Read it again" : "Save it again", () => { close(); takeBack(b, to); });
    on("#nowb", back("now")); on("#saveb", back("want"));
  } else {
    on("#readb", () => { close(); tierSheet(b, tier => { const sn = shelfMemo(b.id); markRead(b, tier); repaintHere(); shelvedToast(b, tier, sn); }); });
    on("#nowb", leave(readNow));
    on("#saveb", e => {
      const sn = shelfMemo(b.id);
      if(!saveBook(b, "the shop")) return;
      const x = e.currentTarget; x.setAttribute("aria-pressed", "true"); x.querySelector("span").textContent = "Saved"; drawActs(); sayUndo("Saved.", sn);
    });
  }
  // what else can be done with it from there, in words
  const drawActs = () => {
    const acts = now ? [["doneb", "Finished it", leave(finishReading)], ["downb", "Set it down", leave(setDown)], ["backb", "Back to the pile", leave(shelveAgain)]]
      : read ? [["rerank", "Re-rank it", reRank], overallRank(b.id) && ["pileb", "Move to a pile", leave(libMoveSheet)]]
      : S.saved.includes(b.id) ? [["pileb", "Move to a pile", leave(moveSheet)], ["copyb", "Get a copy", () => showIn(d.querySelector("#buy"), "start", true)]] : [];
    d.querySelector("#standacts").innerHTML = acts.filter(Boolean).map(([id, say]) => `<button class="morelink" id="${id}">${say}</button>`).join("");
    acts.filter(Boolean).forEach(([id, , go]) => on("#" + id, go));
  };
  d.querySelector("#noteb")?.addEventListener("click", () => { close(); noteSheet(b, () => openSheet(b)); });
  d.querySelector("#ownb")?.addEventListener("click", () => {
    const on = !S.owned[b.id];
    setOwned(b.id, on); persist(); close(); repaintHere();
    toast(on ? "Noted. It's on your shelf at home." : "Noted. Not on your shelf at home.");
  });
  d.querySelector("#undnfb")?.addEventListener("click", () => {
    const sn = shelfMemo(b.id); unDnf(b.id); close();
    repaintHere();
    sayUndo("Forgotten. It can be dealt again.", sn);
  });
  // going back to Reading or Saved means it isn't read any more, so that asks first
  const askFirst = (say, yes, go) => {
    if(!say){ go(); return; }
    const ask = d.querySelector(".leaving"), acts = d.querySelector("#standacts");
    ask.innerHTML = `<p>${say}</p><div class="actions"><button class="btn ghost" data-stay>Keep it ranked</button><button class="btn" data-go>${yes}</button></div>`;
    ask.hidden = false; acts.hidden = true;
    ask.querySelector("[data-stay]").onclick = () => { ask.hidden = true; acts.hidden = false; };
    ask.querySelector("[data-go]").onclick = go;
    showIn(ask);
  };
  const reRank = () => { close();
    tierSheet(b, tier => {
      if(tier === "nope" && tierNow(b.id) !== "nope"){ reverdict(b, tier); return; }   // it leaves the ranking the same way, wherever it's said
      beginPlace(b.id, tier, "main");
    }); };
  drawActs();
  // a new verdict places the book again
  d.querySelectorAll("[data-v]").forEach(x => x.onclick = () => {
    const t = x.dataset.v, ask = d.querySelector(".leaving");
    if(t === tierNow(b.id)){ if(!ask.hidden) ask.querySelector("[data-stay]").click(); return; }
    close(); reverdict(b, t);   // Undo is the way back: nobody is asked twice
  });
  d.querySelector("#rmbook")?.addEventListener("click", () => {
    const wasRead = read;
    const sn = removeBook(b.id);
    close();
    repaintHere();
    toastUndo(wasRead ? "Off your shelf." : "Off your saved list.", () => { restoreShelf(sn); repaintHere(); });
  });
  d.querySelector("#sendb").onclick = () => { close(); sendSheet(b, () => openSheet(b)); };
  d.querySelector("#likeb")?.addEventListener("click", () => {
    close(); parkPlacing();
    S.likeId = b.id; S.mode = "like"; S.genre = null; S.tab = "discover";
    buildDeck();
    S.view = "main"; render();
  });
  d.querySelector("#muteb")?.addEventListener("click", () => {
    close();
    if(isMuted(b)){ unmuteAuthor(b.author); toast(`${b.author} is back in the running.`); }
    else muteAuthor(b);
    const v = document.querySelector(".view.main"); if(v) paintTab(v);
  });
}

/* ---------- the counter's notes: shared by the Library and Settings ---------- */
const LIFE_SAY = { kept:"Noted. We'll remember.", tender:"Thank you for telling us. It stays here, and we won't quote it back.", full:"The notes are full. Remove one to add another.", twin:"Already in the notes." };
function addLifeNote(v){
  S.lifeNotes = S.lifeNotes || [];
  if(S.lifeNotes.length >= 8) return "full";
  if(S.lifeNotes.some(n => n.toLowerCase() === v.toLowerCase())) return "twin";
  S.lifeNotes.push(v);
  rebuildProfile(); refreshTasteTitle(); persist();
  return isTender(v) ? "tender" : "kept";
}
function dropLifeNote(i){
  const [gone] = S.lifeNotes.splice(i, 1), used = S.wordUse.life[gone];
  delete S.wordUse.life[gone];
  rebuildProfile(); refreshTasteTitle(); persist();
  return () => { if(S.lifeNotes.includes(gone)) return; S.lifeNotes.splice(i, 0, gone); if(used) S.wordUse.life[gone] = used;
    rebuildProfile(); refreshTasteTitle(); persist(); };
}

/* ---------- receipts: when the reader's own words are really quoted ----------
   Counted from the line that was shown, not from what the engine meant to say: a note is
   used on a book when its quote is there on the card, its back or its sheet. Each book
   counts once, however often it's looked at. */
function tallyWords(b, html){
  if(!html) return;
  const mark = (at, key) => { const l = at[key] = at[key] || []; if(!l.includes(b.id)){ l.push(b.id); persist(); } };
  const said = q => q && html.includes(`\u201C${esc(q)}\u201D`);
  for(const [id, n] of Object.entries(S.notes || {})) if(id !== b.id && noteQuotes(warmText(id)).some(said)) mark(S.wordUse.notes, id);
  (S.lifeNotes || []).forEach(n => { if(said(lifeQuote(n))) mark(S.wordUse.life, n); });
  S.lifeAns.map(askNow).forEach(a => { if(a.line && html.includes(`<b>${esc(a.line)}</b>`)) mark(S.wordUse.life, a.label); });
}
function usedLine(ids){
  const n = (ids || []).length; if(!n) return "";
  const last = BY[ids[n - 1]], t = last ? esc(fullT(last.title)) : "";
  return n === 1 ? (t ? `Quoted once, for ${t}.` : "Quoted once.")
    : t ? `Quoted for ${t} and ${n - 1} more.` : `Quoted on ${n} books.`;
}

/* ---------- sheets that are whole pages: Settings and the reader file ---------- */
const VERSION = 31;   // moves with the shell cache in sw.js
function pageSheet(cls, label, head, back){
  document.querySelectorAll(".sheet,.sheetveil").forEach(x => x.remove());
  const veil = document.createElement("div"); veil.className = "sheetveil";
  const d = document.createElement("div"); d.className = "sheet pagesheet " + cls;
  d.setAttribute("role", "dialog"); d.setAttribute("aria-label", label);
  d.innerHTML = `<div class="grab"></div><button class="sheetx" aria-label="Close">\u00D7</button><div class="pagehead">${back ? `<button class="backchip2" data-back>${CHEV}${back.name}</button>` : ""}${head}</div><div class="inner"></div>`;   // the head stays put, so nothing scrolls behind the ×
  const close = () => { veil.remove(); d.remove(); };
  veil.onclick = d.querySelector(".sheetx").onclick = d.querySelector(".grab").onclick = close;
  d.querySelector("[data-back]")?.addEventListener("click", () => { close(); back.go(); });
  app.append(veil, d);
  return { d, inner: d.querySelector(".inner"), close };
}

/* ---------- the reader file: receipts ----------
   Everything we think we know, each with the books or the words it came from. A lean
   or a thread that can't name its evidence isn't on the page. */
const AX_SAY = [
  ["You like a book that leaves a light on.", "You don't flinch from the dark ones."],
  ["You like a story with both feet on the ground.", "You're happiest when the world tilts a little."],
  ["You read to find out what happens next.", "You'll follow a good sentence anywhere."],
  ["You like a book that gets moving.", "You lean toward books that earn their endings."],
];
function listNames(names, max = 2, and = "and"){
  const n = names.length;
  if(n <= 1) return names.join("");
  if(n <= max) return names.slice(0, -1).join(", ") + ` ${and} ` + names[n - 1];
  return names.slice(0, max).join(", ") + ` and ${n - max} more`;
}
const titlesOf = (books, max) => listNames(books.map(b => esc(fullT(b.title))), max);
const threadName = t => { const s = t === "sci-fi" ? t : t.replace(/-/g, " "); return s.charAt(0).toUpperCase() + s.slice(1); };
function fileLeans(){
  const pool = [...S.tiers.loved, ...S.tiers.fine, ...Object.keys(S.reading), ...S.saved].map(id => BY[id]).filter(b => b && b.axes);
  return S.ax.map((v, i) => ({ v, i, hi: v > .5, off: Math.abs(v - .5) }))
    .filter(x => x.off >= .08)
    .map(x => ({ ...x, on: pool.filter(b => x.hi ? b.axes[x.i] >= .6 : b.axes[x.i] <= .4) }))
    .filter(x => x.on.length).sort((a, z) => z.off - a.off)
    .map(x => ({ say: AX_SAY[x.i][+x.hi], from: `Going by ${titlesOf(x.on, 2)}.` }));
}
function fileThreads(){
  const pool = [...S.tiers.loved, ...S.tiers.fine, ...Object.keys(S.reading), ...S.saved].map(id => BY[id]).filter(Boolean);
  return Object.keys(S.tagW).filter(t => !GENERIC_TAGS.has(t) && shelfW(t) > .8).sort((a, z) => shelfW(z) - shelfW(a))
    .map(t => ({ t, on: pool.filter(b => (b.tags || []).includes(t)) })).filter(x => x.on.length > 1)   // once is a book, twice is a thread
    .slice(0, 5).map(x => ({ say: esc(threadName(x.t)), from: titlesOf(x.on, 3) }));
}
/* One loved book is a book. Trust takes a second one, or praise for the writing itself. */
function fileAuthors(){
  const sat = l => `${titlesOf(l, 2)} ${l.length > 1 ? "were" : "was"} fine by you.`;
  return [...AUTHOR.lean.values()].filter(a => a.w > 1.1 && a.loved.length && !isMuted({ author: a.name })).sort((a, z) => z.w - a.w).slice(0, 4)
    .map(a => ({ say: esc(a.name), from: [a.loved.length === 1 && a.prose[0] === a.loved[0] ? `You loved ${titlesOf(a.loved)} and praised the writing.` : `You loved ${titlesOf(a.loved, 3)}.`, a.fine.length && sat(a.fine),
      a.prose.length && !(a.loved.length === 1 && a.prose[0] === a.loved[0]) && `You praised the writing in ${titlesOf(a.prose, 2)}.`].filter(Boolean).join(" ") }));
}
/* When a set-down or disliked book really does weigh on its author, the page says so. */
const authorToo = books => { const n = new Set(books.map(leanKey).filter(k => k && AUTHOR.lean.get(k)?.w < 0)).size;
  return n ? `, ${n > 1 ? "authors" : "author"} included` : ""; };
/* Does this note move the profile, or only wait to be quoted? The page says which. */
const noteWorks = (id, text) => !isTender(text) && !S.tiers.nope.includes(id) && !(S.dnf || []).includes(id) && (praisesProse(text) && readSet().has(id) && !S.tiers.nope.includes(id) || MARGIN_RULES.some(([re, r]) => re.test(text) && (!r.fineOnly || S.tiers.fine.includes(id))));
function readerFile(back){
  rebuildProfile();
  back = back && back.go ? back : null;   // opened from a page of Settings: that's the way back
  const again = () => readerFile(back);
  const { d, inner, close } = pageSheet("filesheet", "Reader file", back ? "" : `<span class="kicker">Reader file</span>`, back);
  const row = (say, from) => `<div class="filerow"><b>${oneStop(say)}</b><small>${oneStop(from)}</small></div>`;
  const leans = fileLeans(), threads = fileThreads(), trusted = fileAuthors();
  const uses = id => (S.wordUse.notes[id] || []).length;
  const noted = Object.entries(S.notes || {}).filter(([id, n]) => BY[id] && n && n.text)
    .sort((a, z) => uses(z[0]) - uses(a[0]) || (z[1].d || 0) - (a[1].d || 0));
  const life = [...(S.lifeNotes || []).map(n => [n, n]), ...S.lifeAns.map(a => [a.label, a.label])];
  const words = noted.slice(0, 6).map(([id, n]) => `<button class="wordrow" data-w="${esc(id)}">
      <q>${esc(notePreview(n.text))}</q>
      <small>On ${markTitle({ id, title: fullT(BY[id].title) }, false, ".")} ${!onShelf(id) ? "No longer on your shelf, so it doesn't steer your picks." : usedLine(S.wordUse.notes[id])
        || (noteWorks(id, n.text) ? "Already steering your picks. Not quoted yet." : "On file for the right book.")}</small></button>`)
    .concat(life.map(([t, k]) => `<div class="wordrow"><q>${esc(t)}</q>
      <small>Told to the counter. ${usedLine(S.wordUse.life[k]) || "On file for the right book."}</small></div>`));
  const dn = (S.dnf || []).map(id => BY[id]).filter(Boolean), no = S.tiers.nope.map(id => BY[id]).filter(Boolean), mu = S.mutedAuthors || [];
  const unread = Object.keys(S.owned).filter(ownedUnread).map(id => BY[id]).filter(Boolean);
  const strong = [
    dn.length && row(`You set down ${titlesOf(dn, 2)}.`, `Our loudest hint. We steer away from more like it${authorToo(dn)}.`),
    no.length && row(`${titlesOf(no, 2)}: not for you.`, `We lean the other way${authorToo(no)}.`),
    mu.length && row(`No more ${listNames(mu.map(esc), 3, "or")}.`, "Your word is final. Change it in Settings."),
    unread.length > 2 && row(`You own ${unread.length} books you haven't read.`, `${titlesOf(unread, 2)}, for a start. Mood looks through them too.`),
    S.compLog.length && row(`You've settled ${S.compLog.length === 1 ? "one head-to-head" : S.compLog.length + " head-to-heads"}.`, "They set the order of your shelf."),
  ].filter(Boolean);
  // the book most worth a first note: the highest one without
  const ask = noted.length ? null : BY[[...S.tiers.loved, ...S.tiers.fine].find(id => BY[id])];
  const any = leans.length || threads.length || trusted.length || words.length || strong.length || ask;
  inner.innerHTML = `
    <h2 class="h-display filetitle" data-tastetitle>${esc(S.tasteTitle || "still reading you\u2026")}</h2>
    ${any ? "" : `<p class="muted fileline">Nothing on file yet. Shelve a few books and the receipts collect here.</p>
      <button class="btn" data-addbooks style="margin-top:18px">Add books</button>`}
    ${leans.length ? `<h3>How you read</h3>${leans.map(x => row(x.say, x.from)).join("")}` : ""}
    ${threads.length ? `<h3>What keeps turning up</h3>${threads.map(x => row(x.say, x.from)).join("")}` : ""}
    ${trusted.length ? `<h3>Authors you trust</h3>${trusted.map(x => row(x.say, x.from)).join("")}` : ""}
    ${words.length || ask ? `<h3>Your words at work</h3>${words.join("")}` : ""}
    ${ask ? `<p class="muted fileline">${words.length ? "No book notes yet." : "Nothing here yet."}</p>
      ${noteCta("firstnote", `Tell us why ${esc(fullT(ask.title))} landed and watch it get used.`)}` : ""}
    ${strong.length ? `<h3>Said plainly</h3>${strong.join("")}` : ""}
    <p class="ondevice">${WHERE_LINE}</p>`;
  inner.querySelectorAll("[data-w]").forEach(x => x.onclick = () => noteSheet(BY[x.dataset.w], again));
  inner.querySelector("#firstnote")?.addEventListener("click", () => noteSheet(ask, again));
  inner.querySelector("[data-addbooks]")?.addEventListener("click", () => { close(); S.addFrom = S.tab; setView("build"); });
  return d;
}

/* ---------- backup: one sealed file, for restoring ----------
   Not a data export: a header, a checksum and an encoded blob that only Restore reads.
   Line one names the format and its version, so a later app can still open an older file.
   2 added piles: a version 1 file restores with every saved book in Up next. 3 added Reading now
   and places in Up next; an older file's half-read Goodreads books move there. 4 added the Library's piles; before it, there are none. */
const BACKUP_V = 4, BACKUP_HEAD = "HANDED-BACKUP/";
const BACKUP_BAD = { alien:"That isn't a Handed backup.", broken:"That backup is damaged, so we left your shelf alone.",
  newer:"That backup is from a newer Handed. Reload the app, then try again." };
function fnv(str){ let h = 0x811c9dc5; for(let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193); return (h >>> 0).toString(16).padStart(8, "0"); }
const packBackup = () => sealShelf(packState());
function sealShelf(state){
  const bytes = new TextEncoder().encode(JSON.stringify({ v: BACKUP_V, at: Date.now(), state }));
  let bin = "";
  for(let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
  const body = btoa(bin);
  return `${BACKUP_HEAD}${BACKUP_V}\n${fnv(body)}\n${body}\n`;
}
/* The state inside a backup, or a throw whose message is a key of BACKUP_BAD. */
function readBackup(text){
  const [head, sum, ...rest] = String(text || "").trim().split(/\r?\n/), v = head.startsWith(BACKUP_HEAD) ? +head.slice(BACKUP_HEAD.length) : 0;
  if(!Number.isInteger(v) || v < 1) throw new Error("alien");
  if(v > BACKUP_V) throw new Error("newer");
  const body = rest.join("");
  let st;
  try {
    if(fnv(body) !== sum) throw 0;
    st = JSON.parse(new TextDecoder("utf-8", { fatal:true }).decode(Uint8Array.from(atob(body), c => c.charCodeAt(0)))).state;
    if(!["loved", "fine", "nope"].every(t => Array.isArray(st.tiers[t]))) throw 0;
  } catch(e){ throw new Error("broken"); }
  // only fields this app knows, each of the kind it expects; whatever was mid-air stays behind
  const kind = x => Array.isArray(x) ? "list" : typeof x, out = freshState();
  for(const k of Object.keys(out)) if(out[k] !== null && k in st && st[k] !== null && kind(st[k]) === kind(out[k])) out[k] = st[k];
  if(st.hand && typeof st.hand.d === "string") out.hand = { d: st.hand.d, n: +st.hand.n || 0, free: !!st.hand.free };
  if(typeof st.hintDay === "string") out.hintDay = st.hintDay;
  soundState(out);
  if(st.piles === undefined && st.nsOrdered === true) out.pins = handOrder(out.saved, out.savedMeta);
  tidyPiles(out); tidyReading(out);
  if(isMap(st.pending) && typeof st.pending.id === "string" && out.tiers[st.pending.tier] && !out.tiers[st.pending.tier].includes(st.pending.id)) out.tiers[st.pending.tier].push(st.pending.id);
  return Object.assign(out, { view:"main", tab:"you", mode:"foryou", deck:[], deckPos:0, hunches:[], lastVisit: todayKey() });
}
function restoreBackup(st){
  saveNow();
  const was = localStorage.getItem("folio-v1");
  // what's here now is held until the restored shelf has come up and drawn itself (see boot)
  try { if(was) sessionStorage.setItem("handed-before", was); } catch(e){}
  try { localStorage.setItem("folio-v1", JSON.stringify(st)); }
  catch(e){ try { if(was) localStorage.setItem("folio-v1", was); } catch(e2){} return false; }
  SAVE_HALT = true;
  try { sessionStorage.setItem("handed-restored", "1"); } catch(e){}
  location.reload();   // boot is the one path that knows how to bring a saved shelf up
  return true;
}
/* ---------- copies kept on the phone ----------
   Backup files nobody had to remember to make: one on the first visit of a day, one just before every
   import, and the day's copy made over after an import or a repair. They're sealed like a .handed file
   and sit in a store of their own (handed-copies), away from the shelf.
   Nothing here reads or writes S. A copy is made only from the saved text: for the day's first one,
   as it stood before this visit ran a line of its own logic over it. So whatever the app might do to
   the shelf, the copies from before it stay as they were.
   And they don't keep up with a shelf that's falling apart: if more than a fifth of the ranked books
   in the newest copy are gone, copying stops, the old ones stay, and Your data asks the reader. */
const COPY_DAYS = 7, COPY_BEFORE = 3, COPY_KEY = "handed-copies-v1", COPY_LOSS = .2;
const copyFlags = () => { try { const f = JSON.parse(localStorage.getItem(COPY_KEY) || "{}"); return isMap(f) ? f : {}; } catch(e){ return {}; } };
const setCopyFlags = f => { try { localStorage.setItem(COPY_KEY, JSON.stringify({ ...copyFlags(), ...f })); } catch(e){} };
let COPY_TRIPPED = false;   // shelfSafe refused something on this visit: nothing it may have touched is copied
let copyLine = Promise.resolve();   // one at a time, in the order they were asked for
const queueCopy = go => copyLine = copyLine.then(go).catch(e => { console.warn("[handed] no copy made:", e && (e.message || e.name)); return null; });
/* Runs one piece of work on the store: all of it happens, or none. */
function copyStore(mode, work){
  return new Promise((ok, no) => {
    const o = indexedDB.open("handed-copies", 1);
    o.onupgradeneeded = () => o.result.createObjectStore("copies", { keyPath: "id" });
    o.onerror = () => no(o.error); o.onblocked = () => no(new Error("blocked"));
    o.onsuccess = () => {
      const db = o.result, tx = db.transaction("copies", mode); let out;
      tx.oncomplete = () => { db.close(); ok(out); };
      tx.onabort = tx.onerror = () => { db.close(); no(tx.error || new Error("stopped")); };
      try { work(tx.objectStore("copies"), x => { out = x; }); } catch(e){ tx.abort(); }
    };
  });
}
/* Newest first. */
const listCopies = () => copyStore("readonly", (st, give) => { const q = st.getAll(); q.onsuccess = () => give(q.result.sort((a, z) => z.at - a.at)); });
const shelvedIn = st => [...new Set([...st.tiers.loved, ...st.tiers.fine, ...st.tiers.nope, ...st.saved, ...Object.keys(st.reading), ...(st.dnf || [])])];
/* How many of one shelf's ranked books are nowhere on another. By what the book is and not by its id:
   an import that turns out to be a catalog book changes ids without going anywhere. */
function goneFrom(was, now){
  const name = (st, id) => { const b = st.extra?.[id] || BY[id]; return b ? fpOf(b) : id; };
  const on = new Set(shelvedIn(now).map(id => name(now, id))), ranked = [...new Set(["loved", "fine", "nope"].flatMap(t => was.tiers[t]).map(id => name(was, id)))];
  return { gone: ranked.filter(x => !on.has(x)).length, of: ranked.length };
}
/* kind: "day" (one a day, made over) or "before" (what was here just before an import). trust: the
   reader did this themselves, so a smaller shelf is the right one. */
const keepCopy = (kind, raw, { why = "", trust = false } = {}) => queueCopy(async () => {
  if(!raw || COPY_TRIPPED && !trust) return null;
  const f = copyFlags(); trust ||= !!f.trust;
  if(f.halt && !trust) return null;
  const { stash, ...state } = JSON.parse(raw), text = sealShelf(state), st = readBackup(text), n = shelvedIn(st).length;   // it has to open again before it's worth keeping
  const all = await listCopies(), last = all[0];
  if(last && !trust){
    const { gone, of } = goneFrom(readBackup(last.text), st);
    if(gone > of * COPY_LOSS){
      if(!SHELF2_OK && Object.keys(st.extra).length) return null;   // can't tell a joined double from a loss without the whole catalog: ask again next visit
      setCopyFlags({ halt: { gone, of } }); return null;
    }
  }
  if(!n && !Object.keys(st.notes).length && !last) return null;   // nothing here yet
  const day = todayKey(), at = Math.max(Date.now(), (last?.at || 0) + 1), one = { id: kind === "day" ? "day:" + day : "before:" + at, kind, day, at, n, why, text };
  const keep = [one, ...all.filter(c => c.id !== one.id)], over = [["day", COPY_DAYS], ["before", COPY_BEFORE]].flatMap(([k, max]) => keep.filter(c => c.kind === k).slice(max));
  await copyStore("readwrite", st => { st.put(one); over.forEach(c => st.delete(c.id)); });   // in with the new, out with the old: one step
  setCopyFlags({ day: kind === "day" ? day : f.day, halt: undefined, trust: undefined });
  return one;
});
const savedText = () => { saveNow(); return localStorage.getItem("folio-v1"); };
/* The day's copy, made over from what's saved now. */
const copyToday = o => keepCopy("day", savedText(), o);
let RAW_AT_OPEN = null;
async function copyOnOpening(){
  const raw = RAW_AT_OPEN; RAW_AT_OPEN = null;
  if(!raw || !("indexedDB" in window) || copyFlags().day === todayKey() && !copyFlags().trust) return;   // trust: a restore has just brought this shelf up
  // this text is older than anything this visit has done, so a refused clean-up since doesn't spoil it
  const was = COPY_TRIPPED; COPY_TRIPPED = false; setCopyFlags({ halt: undefined });
  await keepCopy("day", raw); COPY_TRIPPED ||= was;
}
/* "A copy from Tuesday". */
function copyName(c){
  const [y, m, d] = c.day.split("-").map(Number), on = new Date(y, m - 1, d), [ty, tm, td] = todayKey().split("-").map(Number);
  const ago = Math.round((new Date(ty, tm - 1, td) - on) / 864e5);
  const when = ago <= 0 ? "today" : ago === 1 ? "yesterday" : ago < 7 ? on.toLocaleDateString("en-US", { weekday: "long" }) : on.toLocaleDateString("en-US", { month: "long", day: "numeric" });
  return c.kind === "before" ? `Before ${c.why || "an import"}, ${when}` : `A copy from ${when}`;
}
/* ---------- a copy off the phone ----------
   What a saved .handed file is measured against: what it held, as short marks. Three weeks on and at
   least a handful of changes later, Settings carries one line about it. Nowhere else, ever. */
const SAFE_KEY = "handed-safe-v1", SAFE_DAYS = 21, SAFE_MOVES = 5;
const shelfMarks = () => [...["loved", "fine", "nope"].flatMap(t => S.tiers[t].map(id => t + id)), ...S.saved.map(id => "s" + id), ...Object.keys(S.reading).map(id => "r" + id), ...(S.dnf || []).map(id => "d" + id),
  ...Object.entries(S.notes).map(([id, n]) => "n" + id + (n.d || ""))].map(fnv);
const safeNow = () => { try { const x = JSON.parse(localStorage.getItem(SAFE_KEY) || "null"); return x && Array.isArray(x.m) && +x.t ? x : null; } catch(e){ return null; } };
function markSafe(t, m){ try { localStorage.setItem(SAFE_KEY, JSON.stringify({ t, m })); } catch(e){} }
function copyOwed(){
  const was = safeNow(); if(!was || Date.now() - was.t < SAFE_DAYS * 864e5) return false;
  const now = shelfMarks(), a = new Set(was.m), b = new Set(now);
  return now.filter(x => !a.has(x)).length + was.m.filter(x => !b.has(x)).length >= SAFE_MOVES;
}
async function saveBackup(){
  const name = `handed-backup-${todayKey()}.handed`, blob = new Blob([packBackup()], { type:"application/octet-stream" });
  const file = new File([blob], name, { type: blob.type });
  // an installed iPhone app can't download, but its share sheet has Save to Files
  if(platformOf() !== "desktop" && navigator.canShare && navigator.canShare({ files:[file] })){
    try { await navigator.share({ files:[file] }); markSafe(Date.now(), shelfMarks()); return true; }
    catch(e){ if(e && e.name === "AbortError") return false; }
  }
  saveFile(blob, name); markSafe(Date.now(), shelfMarks());
  return true;
}

/* ---------- the home screen ---------- */
let INSTALL_ASK = null;   // Chrome's own install prompt, held until the reader asks for it
addEventListener("beforeinstallprompt", e => { e.preventDefault(); INSTALL_ASK = e; });
addEventListener("appinstalled", () => { INSTALL_ASK = null; });
const isInstalled = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
function platformOf(){
  const ua = navigator.userAgent;
  if(/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  return /Android/.test(ua) ? "android" : "desktop";
}
const INSTALL_STEPS = {
  ios: ["Open Handed in Safari and tap Share.", "Choose Add to Home Screen."],
  android: ["Open your browser's menu, the three dots.", "Choose Install app or Add to Home screen."],
  desktop: ["Open Handed on your phone.", "Add it to your home screen from the browser's menu."],
};

/* ---------- the portrait ----------
   Two to four sentences on who this reader is, each one read off the record and none of them
   said without the evidence for it. READS are the things a reader may not have noticed: every
   entry returns nothing until its own threshold is met, and names what it rests on. Ordered
   by how much of a surprise it tends to be. */
const LEAN_SAY = [["you like a light left on", "you don't flinch from the dark ones"], ["you want both feet on the ground", "you like the world tilted a little"],
  ["you read to find out what happens", "you read for the sentences"], ["you like a book that gets moving", "you let a book take its time"]];
const NUM = ["no","one","two","three","four","five","six","seven","eight","nine","ten"];
const numW = n => NUM[n] || String(n);
const capital = t => t.charAt(0).toUpperCase() + t.slice(1);
const booksOf = ids => (ids || []).map(id => BY[id]).filter(Boolean);
const mid = l => { const a = [...l].sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; };
const crowd = b => b.rating_src === "ol" || b.live || b.fresh ? 0 : b.ratings_count || 0;   // only counts from the one snapshot compare
const few = l => titlesOf(l, l.length === 3 ? 3 : 2);   // "and 1 more" costs as much as the name
const READS = {
  /* what head-to-heads give away: the winner leans one way time after time */
  duels(){
    const WAY = [["lighter", "darker"], ["more grounded", "stranger"], ["more plot-driven", "better-written"], ["quicker", "slower"]];
    let best = null;
    WAY.forEach(([lo, hi], i) => {
      const d = S.compLog.map(([w, l]) => (BY[w]?.axes?.[i] ?? NaN) - (BY[l]?.axes?.[i] ?? NaN)).filter(x => Math.abs(x) >= .1);
      const up = d.filter(x => x > 0).length, n = Math.max(up, d.length - up);
      if(d.length >= 5 && n / d.length >= .75 && (!best || n / d.length > best.r)) best = { r: n / d.length, n, of: d.length, w: up > d.length - up ? hi : lo, i, hi: up > d.length - up };
    });
    if(!best) return null;
    const w = best.w === "better-written" ? "the one that lives in its sentences" : `the ${best.w} one`;
    return { ax:[best.i], say: `Given two books, you take ${w}: ${best.n === best.of ? `all ${numW(best.n)} times so far` : `${numW(best.n)} times out of ${numW(best.of)}`}.` };
  },
  /* slow books forgiven for their prose, and only for that */
  patience(){
    const slow = booksOf(S.tiers.loved).filter(b => b.axes && b.axes[3] >= .6), fine = slow.filter(b => b.axes[2] >= .6);
    if(fine.length < 3 || fine.length / slow.length < .75) return null;
    const plain = booksOf([...S.tiers.fine, ...S.tiers.nope, ...S.dnf]).find(b => b.axes && b.axes[3] >= .6 && b.axes[2] < .55);
    return { ax:[2, 3], say: `You'll forgive a slow start when the sentences are good. ${few(fine)} got away with it${plain ? `; ${esc(fullT(plain.title))} didn't` : ""}.` };
  },
  /* what's being saved isn't what's being loved */
  reaching(){
    const sv = booksOf(S.saved), lv = booksOf(S.tiers.loved); if(sv.length < 4 || lv.length < 4) return null;
    const share = (l, t) => l.filter(b => (b.tags || []).includes(t)).length / l.length;
    const t = [...new Set(sv.flatMap(b => specific(b.tags)))].filter(t => !TONE_TAGS.has(t) && BRIDGE_TAGS[t] && share(sv, t) >= .6 && share(lv, t) <= .2).sort((a, z) => share(sv, z) - share(sv, a))[0];
    return t ? { tag: t, say: `Your saved list is mostly ${esc(tagName(t))}, and your Loved shelf has ${share(lv, t) ? "hardly any" : "none"}. You're reaching past what you know.` } : null;
  },
  /* couldn't-finish books the whole world was reading */
  hype(){
    const dn = booksOf(S.dnf), lv = booksOf(S.tiers.loved).map(crowd).filter(Boolean);
    if(dn.length < 2 || lv.length < 3 || !dn.every(b => crowd(b) >= 3e5) || mid(lv) * 2 > mid(dn.map(crowd))) return null;
    return { say: `${dn.length === 2 ? "Both books" : `All ${numW(dn.length)} books`} you couldn't finish were ones everybody was reading: ${few(dn)}. The ones you love are quieter company.` };
  },
  /* set down for pace, not for weight */
  pace(){
    const dn = booksOf(S.dnf).filter(b => b.axes), dark = booksOf(S.tiers.loved).filter(b => b.axes && b.axes[0] >= .65);
    if(dn.length < 2 || !dn.every(b => b.axes[3] >= .6 && b.axes[0] < .65) || dark.length < 2) return null;
    return { ax:[0, 3], say: `It's never the heavy books that lose you. You loved ${few(dark)}; what you set down was slow.` };
  },
  /* found by the reader, or handed over by us: which lands more often */
  finds(){
    const all = [...rankAll(), ...S.dnf], ours = all.filter(id => S.handed?.[id]), own = all.filter(id => !S.handed?.[id]);
    if(ours.length < 4 || own.length < 4) return null;
    const hit = l => l.filter(id => S.tiers.loved.includes(id)).length, a = hit(own) / own.length, z = hit(ours) / ours.length;
    if(Math.abs(a - z) < .3) return null;
    const n = l => `${numW(hit(l))} of ${numW(l.length)}`;
    return { say: a > z ? `You love the books you find yourself more often than the ones we hand you: ${n(own)}, against ${n(ours)}. We're taking notes.`
      : `You're a better guest than a scout. You've loved ${n(ours)} we handed you, and ${n(own)} you found yourself.` };
  },
  /* the very top of the shelf isn't made of what the rest of it is */
  summit(){
    const lv = booksOf(S.tiers.loved), top = lv[0]; if(lv.length < 5 || !S.compLog.some(([w]) => w === top.id)) return null;
    const t = [...new Set(lv.flatMap(b => specific(b.tags)))].filter(t => !TONE_TAGS.has(t) && BRIDGE_TAGS[t] && !(top.tags || []).includes(t) && lv.filter(b => (b.tags || []).includes(t)).length / lv.length >= .6)[0];
    return t ? { tag: t, say: `Most of what you love is ${esc(tagName(t))}. The book you put above all of it, ${esc(fullT(top.title))}, isn't.` } : null;
  },
  /* fond of books the crowd marks down */
  contrary(){
    const lv = booksOf(S.tiers.loved).filter(b => crowd(b) && b.rating), low = lv.filter(b => b.rating < 3.9);
    return low.length >= 3 && low.length / lv.length >= .5 ? { say: `You're fondest of books the crowd marks down. ${few(low)} all sit under 3.9 stars, and on your Loved shelf.` } : null;
  },
  /* an author loved once and put down once */
  author(){
    const a = [...AUTHOR.lean.values()].find(a => a.loved.length && (a.dnf.length || a.nope.length)); if(!a) return null;
    const x = a.dnf[0] || a.nope[0];
    return { say: `You follow books, not names. You loved ${titlesOf(a.loved, 1)} and ${a.dnf.length ? "set down" : "didn't care for"} ${esc(fullT(x.title))}, and ${esc(a.name)} wrote both.` };
  },
  /* the reason given most when two good books met */
  reasons(){
    const l = S.compLog.map(x => x[2]).filter(Boolean), top = ["story", "characters", "writing", "taught"].map(k => [k, l.filter(x => x === k).length]).sort((a, z) => z[1] - a[1])[0];
    if(l.length < 4 || top[1] / l.length < .6) return null;
    return { say: `When you've told us why one book beat another, ${numW(top[1])} times out of ${numW(l.length)} it was ${{ story: "the story", characters: "the people in it", writing: "the writing", taught: "what it taught you" }[top[0]]}.` };
  },
  /* what the reader's own notes keep returning to */
  words(){
    const l = Object.entries(S.notes || {}).filter(([id, n]) => onShelf(id) && BY[id] && n?.text).map(x => x[1].text), n = l.filter(praisesProse).length;
    return l.length >= 3 && n / l.length >= .6 ? { ax:[2], say: `Left to your own words, you talk about the writing: ${n === l.length ? `all ${numW(n)}` : `${numW(n)} of your ${numW(l.length)}`} notes do.` } : null;
  },
};
/* [{k, say}], in reading order. k names the signal each sentence rests on. */
function portrait(){
  rebuildProfile();
  const loved = booksOf(S.tiers.loved), read = booksOf(rankAll()), n = read.length + booksOf(S.dnf).length, out = [];
  if(n < 3){
    if(!n && !S.saved.length) return [{ k:"new", say:"We haven't really met yet. Shelve a few books you remember clearly, and this page starts to look like you." }];
    if(!n) return [{ k:"saved", say:`You haven't told us what you've read, but you've got your eye on ${few(booksOf(S.saved))}.` }, { k:"more", say:"That's a start. A few books you've finished would tell us the rest." }];
    if(loved.length) out.push({ k:"first", say:`We've only just met, and the first thing we learned is that you loved ${few(loved)}.` });
    else out.push({ k:"few", say:`We've only just met. So far we know how ${few(read.length ? read : booksOf(S.dnf))} went, and not yet what you love.` });
    out.push({ k:"more", say:"A few more books and we can say something you don't already know." });
    return out;
  }
  const seen = Object.entries(READS).map(([k, f]) => { const x = f(); return x && { k, ...x }; }).filter(Boolean)
    .reduce((a, x) => a.length < 2 && !a.some(y => (y.ax || []).some(i => (x.ax || []).includes(i))) ? [...a, x] : a, []);   // two at most, on two different subjects
  const said = i => seen.some(x => (x.ax || []).includes(i));
  // the plain leans first, as one sentence; an axis the finds below speak to isn't said twice
  const pool = [...S.tiers.loved, ...S.tiers.fine, ...Object.keys(S.reading), ...S.saved].map(id => BY[id]).filter(b => b && b.axes);
  const leans = S.ax.map((v, i) => ({ i, hi: +(v > .5), off: Math.abs(v - .5) }))
    .filter(x => x.off >= .08 && !said(x.i) && pool.filter(b => x.hi ? b.axes[x.i] >= .6 : b.axes[x.i] <= .4).length >= 2)
    .sort((a, z) => z.off - a.off).slice(0, 2);
  if(leans.length) out.push({ k:"leans", say: capital(leans.map(x => LEAN_SAY[x.i][x.hi]).join(", and ")) + "." });
  const on = t => [...loved, ...booksOf(S.tiers.fine)].filter(b => (b.tags || []).includes(t));
  const t = Object.keys(S.tagW).filter(t => BRIDGE_TAGS[t] && !GENERIC_TAGS.has(t) && !TONE_TAGS.has(t) && shelfW(t) > .8 && !seen.some(s => s.tag === t) && !(t === "literary" && (said(2) || leans.some(x => x.i === 2))) && on(t).length >= 3).sort((a, z) => shelfW(z) - shelfW(a))[0];
  if(t) out.push({ k:"thread", say:`You keep coming back to ${BRIDGE_TAGS[t]}: ${few(on(t))}.` });
  if(!out.length && loved.length) out.push({ k:"loved", say:`What we know best is what you loved: ${titlesOf(loved, 3)}.` });
  seen.forEach((x, i) => out.push({ k: x.k, say: i || !out.length ? x.say : "You may not have noticed this. " + x.say }));
  const by = [...AUTHOR.lean.values()].filter(a => a.loved.length > 1 && !isMuted({ author: a.name })).sort((a, z) => z.w - a.w)[0];
  if(out.length < 3 && by) out.push({ k:"trust", say:`And you trust ${esc(by.name)}, with ${numW(by.loved.length)} books on your Loved shelf to show for it.` });
  if(out.length < 2) out.push({ k:"more", say: loved.length ? "The rest is still coming into focus. Every book you place brings it closer." : "We know what didn't work. Tell us one you loved and the picture turns around." });
  return out.map(x => ({ k: x.k, say: oneStop(x.say) }));
}

/* ---------- settings ----------
   A short front page, the reader first, and four doors. Each door is its own sheet with a way
   back, so no screen ever holds more than one subject. */
const setRow = (name, line, act) => `<div class="setrow"><div class="ipn"><b>${name}</b>${line ? `<small>${line}</small>` : ""}</div>${act || ""}</div>`;
const doorRow = (key, name, line) => `<button class="setrow door" data-door="${key}"><span class="ipn"><b>${name}</b><small>${line}</small></span>${CHEV}</button>`;
function settingsSheet(){
  const { d, inner, close } = pageSheet("setsheet", "Settings", `<h2 class="h-display">Settings</h2>`);
  inner.innerHTML = `
    <section class="portrait" aria-label="You, as a reader">
      <span class="kicker">You, as a reader</span>
      <p>${portrait().map(x => `<span data-p="${x.k}">${x.say}</span>`).join(" ")}</p>
      <button class="morelink filelink" data-file>${rankAll().length || S.saved.length ? "See how we know" : "Open your reader file"}${CHEV}</button>
    </section>
    <div class="doors">
      ${doorRow("taste", "Your taste", "What we know, and what you'd like us to remember.")}
      ${doorRow("look", "Appearance", isLight() ? "Warm cream, like a page." : "Library green, lamp on.")}
      ${doorRow("data", "Your data", "It lives here with you. Keep a spare copy.")}
      ${doorRow("about", "About", FEEDBACK_EMAIL ? "Who we are, and where to write." : "The short version.")}
    </div>
    ${copyOwed() ? `<button class="morelink filelink safeline" data-saveoff>Save a copy off this phone${CHEV}</button>` : ""}`;
  inner.querySelector("[data-saveoff]")?.addEventListener("click", async e => { const x = e.currentTarget; if(await saveBackup()){ x.remove(); toast("Saved. Keep that file somewhere safe."); } });
  inner.querySelector("[data-file]").onclick = () => { close(); readerFile({ name:"Settings", go: settingsSheet }); };
  inner.querySelectorAll("[data-door]").forEach(x => x.onclick = () => { close(); SET_PAGES[x.dataset.door](); });
  return d;
}
/* One of the doors: a sheet that can redraw itself in place. body() returns the markup,
   wire(on, redo, page) hooks it up again after every draw. */
function setPage(key, name, body, wire){
  const page = pageSheet("setsheet setsub", name, `<h2 class="h-display">${name}</h2>`, { name:"Settings", go: settingsSheet });
  page.d.dataset.page = key;
  const draw = () => {
    const at = page.inner.scrollTop;
    page.inner.innerHTML = body(); page.inner.scrollTop = at;
    const on = (q, fn) => page.inner.querySelectorAll(q).forEach(x => x.addEventListener("click", () => fn(x)));
    wire(on, () => { draw(); repaintHere(); }, { ...page, draw });
  };
  draw();
  return page.d;
}
/* Everyone this app talks to, by name. If a new one is added, it's added here. */
const WHERE_LINE = "Your shelf, ranks and notes live on this device. Book details, covers and charts come from Open Library, Google Books, Apple Books and Goodreads\u2019 image server. They see which book or cover is asked for. Google Books also gets your top two or three genre words, like \u201Cfantasy\u201D, to fetch new releases. None of them gets your shelf or your notes.";
/* The one thing that leaves the phone as sound. */
const MIC_LINE = "When you talk to Handed, your browser turns the sound into words, and most browsers send it to their maker\u2019s servers to do that, usually Apple or Google. We never get the recording. Titles you say may be looked up on Open Library.";
/* One plain line on the state of the shelf, for when something looks wrong. */
const shelfLine = () => `On this device: ${rankAll().length} ranked, ${S.saved.length} saved, ${Object.keys(S.notes).length} notes. ${SHELF2_OK ? "The full catalog is loaded." : SHELVED_ALL ? "The full catalog hasn't loaded, so some books may be out of sight. Nothing is lost." : "The full catalog is loading."}${S.lost ? ` ${lostCount() + S.lost.maybe.length} missing books found: see Your data.` : ""}`;
const SET_PAGES = {
  taste: () => setPage("taste", "Your taste", () => {
    const mu = S.mutedAuthors || [], chips = [...S.lifeAns.map((a, i) => ["sa", i, a.label]), ...(S.lifeNotes || []).map((n, i) => ["sn", i, n])];
    return `${doorRow("file", "Reader file", "Everything we think we know, with receipts.")}
      <h3>The counter's notes</h3>
      <p class="muted setline">${chips.length ? "What we keep in mind. Tap one to forget it." : "Anything we should know about you? Life counts too."}</p>
      ${chips.length ? `<div class="tagrow">${chips.map(([k, i, t]) => `<button class="chip" data-${k}="${i}" aria-label="Forget: ${esc(t)}">${esc(t)} <span style="opacity:.7">\u00D7</span></button>`).join("")}</div>` : ""}
      <form data-lform><input type="text" class="lnotein" autocomplete="off" aria-label="Add to the counter's notes" placeholder="e.g. &#8220;I do triathlons&#8221;"><button class="chip achip" style="flex:none">Keep it</button></form>
      <h3>Muted authors</h3>
      ${mu.length ? `<p class="muted setline">We've stopped handing you these.</p>` + mu.map((a, i) => setRow(esc(a), "", `<button class="chip achip" data-um="${i}" aria-label="Unmute ${esc(a)}">Unmute</button>`)).join("")
        : `<p class="muted setline">Nobody. If you've had enough of someone, say so from any of their books.</p>`}`;
  }, (on, redo, { inner, close }) => {
    on("[data-door]", () => { close(); readerFile({ name:"Your taste", go: SET_PAGES.taste }); });
    on("[data-sn]", x => { dropLifeNote(+x.dataset.sn); redo(); });
    on("[data-sa]", x => { const [gone] = S.lifeAns.splice(+x.dataset.sa, 1); delete S.wordUse.life[gone.label];
      rebuildProfile(); refreshTasteTitle(); persist(); redo(); });
    on("[data-um]", x => { const name = S.mutedAuthors[+x.dataset.um]; unmuteAuthor(name); redo(); toast(`${name} is back in the running.`); });
    inner.querySelector("[data-lform]").onsubmit = e => {
      e.preventDefault();
      const f = e.target.querySelector("input"), v = f.value.trim(); if(!v) return;
      const kept = addLifeNote(v);
      if(kept !== "full") f.value = "";
      if(kept === "kept" || kept === "tender") redo();
      toast(LIFE_SAY[kept]);
    };
  }),

  look: () => setPage("look", "Appearance", () => `
      <p class="muted setline">Two rooms, same shop.</p>
      <div class="rooms">${[["dark", "Green", "The library, lamp on"], ["light", "Cream", "The page, in daylight"]].map(([k, n, l]) =>
        `<button class="room ${k}" data-theme-to="${k}" aria-pressed="${(k === "light") === isLight()}"><i aria-hidden="true">H<span class="dot"></span></i><b>${n}</b><small>${l}</small></button>`).join("")}</div>`,
    (on, redo, { draw }) => on("[data-theme-to]", x => { setTheme(x.dataset.themeTo); draw(); })),

  data: () => setPage("data", "Your data", () => `
      <p class="setlead">${WHERE_LINE}</p>
      <p class="muted setline" data-micsay>${MIC_LINE}</p>
      ${setRow("Backup", "One file, for the day you change phones.", `<button class="chip achip" data-backup>Back up</button>`)}
      ${setRow("Restore", "Puts a backup in place of what's here.", `<label class="chip achip" style="cursor:pointer">Choose file<input type="file" data-restore hidden></label>`)}
      ${S.lost ? setRow("Missing books", "Books an update took off your shelf by mistake.", `<button class="chip achip" data-lostsee>See them</button>`) : ""}
      <div class="setline" data-bkmsg role="status"></div>
      <section data-copies hidden></section>`,
  (on, redo, { d, inner, draw }) => {
    on("[data-lostsee]", () => lostSheet(SET_PAGES.data));
    const say = msg => { d.querySelector("[data-bkmsg]").textContent = msg; };
    on("[data-backup]", async () => { if(await saveBackup()) say("Backed up. Keep that file somewhere safe."); });
    const some = (k, one, many = one) => k ? `${k} ${k === 1 ? one : many}` : "";
    const all = s => { const l = [some(Object.values(s.tiers).flat().length, "read"), some(s.saved.length, "saved"), some(Object.keys(s.reading).length, "in Reading"), some((s.dnf || []).length, "set down"), some(Object.keys(s.notes).length, "note", "notes")].filter(Boolean);
      return l.length ? l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}` : l[0] : "nothing on the shelf"; };
    const ask = (box, what, st, go) => {
      box.innerHTML = `<p>${what} has ${all(st)}.</p><p>It replaces what's here now: ${all(S)}.</p>
        <span class="tagrow"><button class="chip achip" data-rgo>Restore it</button><button class="chip" data-rno>Keep what's here</button></span>`;
      box.querySelector("[data-rgo]").onclick = go;
      box.querySelector("[data-rno]").onclick = () => { box.innerHTML = ""; };
    };
    const noRoom = "There wasn't room to restore it. Nothing changed.";
    /* What's here now is copied first, so a restore can be taken back; a shelf we've stopped copying isn't. */
    const bring = async (st, fail) => {
      inner.querySelectorAll("[data-rgo]").forEach(x => { x.disabled = true; });
      await Promise.race([keepCopy("before", savedText(), { why: "you restored a copy" }), new Promise(ok => setTimeout(ok, 1500))]);
      setCopyFlags({ trust: 1 });   // the shelf that comes up is the one they chose, whatever its size
      if(!restoreBackup(st)){ setCopyFlags({ trust: undefined }); fail(noRoom); }
    };
    // no accept filter: phones gray out a file type they've never heard of. The header decides.
    inner.querySelector("[data-restore]").onchange = async e => {
      const f = e.target.files[0]; e.target.value = ""; if(!f) return;
      let st;
      try { st = readBackup(await f.text()); } catch(err){ say(BACKUP_BAD[err.message] || BACKUP_BAD.broken); return; }
      const go = () => bring(st, say);
      if(!rankAll().length && !S.saved.length && !Object.keys(S.reading).length && !Object.keys(S.notes).length && !(S.dnf || []).length && !S.lifeNotes.length){ go(); return; }
      ask(d.querySelector("[data-bkmsg]"), "This backup", st, go);
    };
    const at = inner.querySelector("[data-copies]"), books = n => `${n} book${n === 1 ? "" : "s"}`;
    copyLine.then(listCopies).then(l => {
      if(!at.isConnected || !l.length) return;
      const halt = copyFlags().halt;
      at.innerHTML = `<h3>Snapshots on this phone</h3>
        <p class="muted setline">We keep a copy each day you visit, and one before you bring in a list. They sit in the same place as your shelf, so they can undo a mistake, not a lost phone or a browser that clears everything. For that, save a backup file somewhere else.</p>
        ${halt ? `<div class="setcard" data-copyhalt><b>${halt.gone} ranked book${halt.gone === 1 ? " is" : "s are"} gone since the last copy.</b><p>We've stopped making new ones, so the copies below are safe. If that wasn't you, restore one.</p><button class="chip achip" data-copyok>It was me, carry on</button></div>` : ""}
        ${l.map((c, i) => setRow(esc(copyName(c)), books(c.n), `<button class="chip achip" data-copy="${i}" aria-label="Restore: ${esc(copyName(c))}">Restore</button>`) + `<div class="setline copyask" role="status"></div>`).join("")}`;
      at.hidden = false;
      at.querySelector("[data-copyok]")?.addEventListener("click", async () => { await copyToday({ trust: true }); draw(); toast("Right you are. We're keeping copies again."); });
      at.querySelectorAll("[data-copy]").forEach(x => x.onclick = () => {
        const c = l[+x.dataset.copy], box = x.closest(".setrow").nextElementSibling;
        at.querySelectorAll(".copyask").forEach(y => { y.innerHTML = ""; });
        let st; try { st = readBackup(c.text); } catch(e){ box.textContent = "That copy is damaged, so we left your shelf alone."; return; }
        ask(box, "This copy", st, () => bring(st, m => { box.textContent = m; }));
        box.scrollIntoView({ block: "nearest" });
      });
    }).catch(() => {});
  }),

  about: () => setPage("about", "About", () => { const os = platformOf(); return `
      <p class="setlead">A bookseller who gets to know you, and never minds how long you browse.</p>
      ${FEEDBACK_EMAIL ? setRow("Tell us", "What worked, what didn't. A person reads it.", `<a class="chip achip" data-feedback style="text-decoration:none" href="mailto:${esc(FEEDBACK_EMAIL)}?subject=${encodeURIComponent(APP + " feedback")}">Write</a>`) : ""}
      ${setRow("Invite a friend", "For someone you'd trade books with.", `<button class="chip achip" data-invite>Invite</button>`)}
      ${isInstalled() ? "" : `<h3>Keep it on your home screen</h3>
      <div class="setcard" data-install><ol>${INSTALL_STEPS[os].map(x => `<li>${x}</li>`).join("")}</ol>
        ${INSTALL_ASK ? `<button class="chip achip" data-installgo>Install</button>` : ""}
        ${os === "ios" ? `<p class="muted">The installed app starts with an empty shelf. Back up in Your data first, then restore there.</p>` : ""}</div>`}
      <p class="setabout"><span class="wordmark">${APP}<span class="dot"></span></span><span class="muted">Version ${VERSION}</span></p>${lastRan() ? `<p class="muted ranline">Last photo: ${esc(lastRan())}</p>` : ""}
      <p class="muted ranline">${shelfLine()}</p>`; },
    (on, redo, { d, draw, close }) => { on("[data-invite]", () => { close(); inviteSheet(SET_PAGES.about); }); on("[data-installgo]", async () => { const p = INSTALL_ASK; INSTALL_ASK = null; try { p.prompt(); await p.userChoice; } catch(e){} if(d.isConnected) draw(); }); }),
};

/* ---------- boot ---------- */
/* A new version waits its turn: never over an open sheet, a duel, or words someone is typing. */
const midThought = () => !!document.querySelector(".sheet, .rec") || ["place", "note", "build"].includes(S.view)
  || [...document.querySelectorAll("input, textarea")].some(f => /^(?:text|search|)$/.test(f.type === "textarea" ? "" : f.type) && (f === document.activeElement || f.value !== f.defaultValue));
function reloadWhenIdle(){
  if(midThought()){ setTimeout(reloadWhenIdle, 1200); return; }
  saveNow(); location.reload();
}
/* The one way in, and what happens when it's blocked. A restored shelf that won't come up gives way
   to the one it replaced. Failing that, the reader gets their data in hand and never a blank page. */
async function boot(){
  try { await openShop(); sessionStorage.removeItem("handed-before"); }
  catch(e){
    console.error("[handed]", e);
    SAVE_HALT = true; clearTimeout(saveT);
    const was = sessionStorage.getItem("handed-before");
    if(was){ sessionStorage.removeItem("handed-before"); sessionStorage.removeItem("handed-restored"); sessionStorage.setItem("handed-refused", "1"); localStorage.setItem("folio-v1", was); location.reload(); return; }
    app.innerHTML = `<div class="empty trouble"><h1 class="h-display">Something's stuck.</h1><p>Your shelf is still on this device. Save a copy first, then try again.</p><button class="btn" data-copy>Save a copy</button><button class="btn quiet" data-again>Try again</button></div>`;
    app.querySelector("[data-copy]").onclick = () => saveFile(new Blob([localStorage.getItem("folio-v1") || ""], { type:"application/json" }), `handed-shelf-${todayKey()}.json`);
    app.querySelector("[data-again]").onclick = () => location.reload();
  }
}
async function openShop(){
  if(history.state?.sheet) history.replaceState(null, "");   // reloaded with a sheet up: it isn't any more
  try {
    const r = await fetch("books.json");
    const premium = await r.json();
    premium.forEach(b => CURATED.add(b.id));
    registerCatalog(premium);
  } catch(e){
    app.innerHTML = `<div class="empty">The shelf wobbled. Give us a second, then reload.</div>`;
    return;
  }
  const staleCopy = ["old-desc-v1", "old-desc-v3"].some(k => localStorage.getItem(k) !== null);
  ["old-desc-v1", "old-desc-v2", "old-desc-v3", "handed-isbn-ok-v1", "fresh-v1"].forEach(k => localStorage.removeItem(k));
  RAW_AT_OPEN = localStorage.getItem("folio-v1");   // the day's copy is made from this, before anything below can touch it
  loadFreshCache();   // re-register cached live books before persisted state is filtered against BY
  restore();
  if(staleCopy) [...FRESH, ...Object.values(S.extra || {}), ...(Array.isArray(S.stash) ? S.stash : [])].forEach(b => { if(b) delete b.desc; });
  Object.values(S.extra || {}).forEach(b => { if(b && b.id) BY[b.id] = b; });
  // what was on screen last time stands in for itself until the second shelf brings the real record
  (Array.isArray(S.stash) ? S.stash : []).forEach(b => { if(b && b.id && b.title && !BY[b.id]){ BY[b.id] = b; STASH.set(b.id, b); } });
  delete S.stash;
  migrateDupes();   // imported editions that duplicate a catalog book collapse onto it
  // NOTE: shelves/saved/queue are NOT pruned against BY here — ids that live on the
  // lazy second shelf aren't registered yet. pruneGhosts() runs once catalog2 settles.
  // The hand in progress is remembered whole, so the same card faces the reader after a reload.
  const wasDealt = (S.deck || []).slice(0, S.deckPos).filter(dealable), left = (S.deck || []).slice(S.deckPos);
  S.deck = [...wasDealt, ...left.filter(id => dealable(id) && !known(id))]; S.deckPos = wasDealt.length;
  RESUME = S.mode !== "like" && S.hand?.d === todayKey() && left.length && S.deck[S.deckPos] === left[0]
    ? { left, deal: S.dealCount } : null;
  if(RESUME) FACED = left[0];
  S.mutedAuthors = Array.isArray(S.mutedAuthors) ? S.mutedAuthors.filter(x => typeof x === "string" && x) : [];
  S.exposure = (S.exposure && typeof S.exposure === "object") ? S.exposure : {};
  S.dealCount = +S.dealCount || 0;
  S.dealt = Array.isArray(S.dealt) ? S.dealt.filter(r => r && Array.isArray(r.c)) : [];
  S.sinks = Array.isArray(S.sinks) ? S.sinks.filter(r => r && Array.isArray(r.c) && Array.isArray(r.t)) : [];
  readerSalt();
  S.encore = Array.isArray(S.encore) ? S.encore : [];
  if(!S.nsOrdered){ S.saved.reverse(); S.nsOrdered = true; }   // older saves stored append-order; the nightstand reads top-first
  if(S.mode === "like"){ S.mode = "foryou"; S.deck = []; S.deckPos = 0; }   // a seeded deck is a session mood, not a setting
  S.likeId = null;
  if(S.pending && !BY[S.pending.id]) S.pending = null;
  if(S.view === "place" && !S.pending) S.view = "main";
  // the note card was up and never answered: offer it again
  if(S.view === "note" && S.noteCtx && BY[S.noteCtx.id] && readSet().has(S.noteCtx.id)) NOTE_CTX = S.noteCtx;
  else { S.noteCtx = null; if(S.view === "note") S.view = "main"; }
  if(S.view === "rankintro" && !queueCount()) S.view = "main";
  if(S.view === "arrive") S.arrived = todayKey();   // left standing on the old threshold screen
  if(S.view === "intro" && (rankAll().length || S.saved.length || Object.keys(S.reading).length || S.swipes)) S.view = "main";   // the title page is for a first visit only
  if(!VIEWS[S.view]) S.view = "main";   // a stale or unknown persisted view must never blank the app
  if(S.view !== "build") S.addFrom = null;
  rebuildProfile();
  S.tasteTitle = rankAll().length || S.saved.length || Object.keys(S.reading).length || S.lifeAns.length ? localTasteTitle() : "";
  arriveIfNewDay(); BOOTED = true;
  render();
  dropParam("from");
  if(!safeNow() && (rankAll().length || S.saved.length)) markSafe(Date.now(), shelfMarks());   // the three weeks are counted from here
  if(sessionStorage.getItem("handed-refused")){ sessionStorage.removeItem("handed-refused"); toast("That backup wouldn't open, so your shelf is as it was."); }
  if(SHELF_UNREAD) toast("We couldn't read your saved shelf, so we set a copy aside. If you have a backup, restore it in Settings.");
  if(sessionStorage.getItem("handed-restored")){ sessionStorage.removeItem("handed-restored"); toast("Restored. Everything's back in its place."); }
  if("serviceWorker" in navigator && location.protocol === "https:"){
    navigator.serviceWorker.register("sw.js").then(reg => {
      /* iOS restores a suspended tab without a navigation, so no update check runs
         on its own: ask for one whenever the tab wakes, at most once a minute */
      let lastCheck = 0;
      const check = () => {
        if(document.visibilityState !== "visible" || Date.now() - lastCheck < 60000) return;
        lastCheck = Date.now(); reg.update().catch(() => {});
      };
      document.addEventListener("visibilitychange", check);
      window.addEventListener("pageshow", check);
    }).catch(() => {});
    /* when a new version takes control, swap to it right away (once per load,
       and only after a controller existed, so a first install never reloads) */
    let hadSW = !!navigator.serviceWorker.controller, swapped = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if(hadSW && !swapped){ swapped = true; reloadWhenIdle(); }
      hadSW = true;
    });
  }
  loadPool();
  loadCatalog2();
}
/* ---------- the second shelf: the goodbooks-10k snapshot, lazy-loaded ----------
   books.json (233 hand-sold books) boots the app instantly; catalog2.json (~9.6k more,
   same real Goodreads distributions) streams in behind it. If the fetch fails the app
   simply runs on the first shelf — no error, no wait. The deck is rebuilt over the
   full pool only when the reader hasn't swiped yet this session, so a hand mid-play
   is never yanked away. */
const STASH = new Map();   // on-screen books restored from the last visit, ahead of the shelf they live on
let RESUME = null;         // {left, deal}: the undealt hand as the last visit left it
const dealable = id => BY[id] ? !heldOff(BY[id]) : isAsk(id) && ASKS.some(a => a.id === id.slice(4) && !S.askSeen.includes(a.id));
/* Everything still to come goes back in its old order behind the card already facing. */
function resumeHand(){
  const upTo = S.deck.slice(0, S.deckPos + 1), have = new Set(upTo);
  S.deck = [...upTo, ...RESUME.left.filter(id => !have.has(id) && dealable(id) && !known(id) && !isMuted(BY[id]))];
  RESUME = null;
  warmDescs(); extendDeck(); persist();
}
let SHELF2_OK = false;    // the second shelf has really arrived: the only time "no such book" means anything
let shelf2Busy = false;
const retryShelf2 = () => { if(BOOTED && SHELVED_ALL && !SHELF2_OK && !shelf2Busy) loadCatalog2(); };
addEventListener("online", retryShelf2);
document.addEventListener("visibilitychange", () => { if(!document.hidden) retryShelf2(); });
async function loadCatalog2(){
  let added = 0;
  const again = SHELVED_ALL; shelf2Busy = true;
  try {
    const r = await fetch("catalog2.json");
    if(r.ok){
      const more = await r.json();
      if(Array.isArray(more) && more.length){
        STASH.forEach((b, id) => { if(BY[id] === b) delete BY[id]; });
        added = registerCatalog(more);
        STASH.forEach((b, id) => { if(!BY[id]) BY[id] = b; else if(typeof b.desc === "string") BY[id].desc ??= b.desc; });
        SHELF2_OK = true;
      }
    }
  } catch(e){}
  shelf2Busy = false;
  if(again && !SHELF2_OK) return;
  if(added) migrateDupes();   // an imported edition may now have its catalog twin on the big shelf
  SHELVED_ALL = true;
  if(!again) copyOnOpening();
  if(SHELF2_OK){              // only now is "not in BY" proof that an id is truly stale
    pruneGhosts(); findLost();
    // a first visit loads this before the service worker is listening: put it by, so it's there offline (SHELF2 in sw.js)
    navigator.serviceWorker?.ready.then(() => caches.match("catalog2.json")).then(hit => hit || caches.open("handed-catalog-v1").then(c => c.add("catalog2.json"))).catch(() => {});
  }
  if(added){
    const held = CATALOG.reduce((a, b) => a + (isCompilation(b) ? 1 : 0), 0);
    if(held) console.info(`[handed] ${held} box sets & compilations held off the deck (still searchable)`);
    const comp = CATALOG.reduce((a, b) => a + (isCompanion(b) && !isCompilation(b) ? 1 : 0), 0);
    if(comp) console.info(`[handed] ${comp} companions & tie-ins held off the deck (still searchable)`);
  }
  if(RESUME && RESUME.deal === S.dealCount && S.deckPos < S.deck.length){
    resumeHand();
    const v = document.querySelector(".view.main");
    if(v && S.tab === "discover" && !v.querySelector(".card.flipped")) paintTab(v);
  }
  else if(added && !SWIPED_SESSION && !(again && S.deck.length > S.deckPos) && !String(S.view).startsWith("intro")){
    // the card already facing was chosen on the evidence and someone may be reading it: it stays, and the full shelf fills in behind it
    const face = document.querySelector(".view.main .deck .card") && BY[S.deck[S.deckPos]] ? S.deck[S.deckPos] : null;
    buildDeck();
    if(face && dealable(face) && !known(face)){ S.deck = [face, ...S.deck.filter(id => id !== face)]; S.deckPos = 0; FACED = face; }
    const v = document.querySelector(".view.main");
    if(v && S.tab === "discover" && !v.querySelector(".card.flipped")) paintTab(v);
  }
  if(added && (S.saved.length || Object.keys(S.reading).length)){   // the books that couldn't be weighed at boot now can
    rebuildProfile();
    const v = document.querySelector(".view.main");
    if(v && S.tab === "saved" && !v.querySelector(".rowb.dragging, .rowb.open")) paintTab(v);
  }
  if(added && rankAll().length){   // and the ranked ones that had no title to show yet
    const v = document.querySelector(".view.main");
    if(v && S.tab === "you" && !v.querySelector(".rowb.open, #lnote :focus")) paintTab(v);
  }
  const v0 = document.querySelector(".view.main");
  if(v0 && S.tab === "discover" && S.mode === "foryou" && !v0.querySelector(".card, .sheet, .handclose")) paintTab(v0);   // the deck was waiting to hear
  openHanded();
}
/* Persisted ids are pruned only after the whole catalog has had its chance to load:
   pruning at boot would eat every shelf entry that lives in catalog2.json. */
const pruneGhosts = () => shelfSafe("clearing out old ids", dropGhosts);
function dropGhosts(){
  for(const t of Object.keys(S.tiers)) S.tiers[t] = S.tiers[t].filter(id => BY[id]);
  for(const k of ["saved","passes"]) S[k] = (S[k]||[]).filter(id => BY[id]);
  for(const id of Object.keys(S.reading)) if(!BY[id]) delete S.reading[id];
  S.placeQueue = (S.placeQueue || []).filter(e => e && BY[e.id] && readSet().has(e.id));
  prunePins();
}
/* ---------- books an update lost ----------
   Until version 26, a visit that couldn't fetch the second shelf took every book that lives on it
   for a stray and dropped it from the reader's lists, for good. The duels stayed behind. Nothing
   the reader does leaves a duel without its book (removing one clears its duels), so an id that is
   only in the duels was lost that way, and so was a saved book whose card memory has no book. An
   id with nothing but a shelving date might also be one the reader removed: those are offered
   apart, left out unless asked for. Looked for once; the offer waits until it's answered. */
function findLost(){
  if(S.lossChecked) return;
  S.lossChecked = 26;
  const on = new Set([...rankAll(), ...(S.dnf || []), ...S.saved, ...Object.keys(S.reading), ...S.passes, S.pending?.id, ...(S.placeQueue || []).map(e => e.id)]);
  const gone = id => BY[id] && !CURATED.has(id) && !S.extra[id] && !on.has(id);
  const dueled = [...new Set(S.compLog.flatMap(c => [c[0], c[1]]))].filter(gone);
  const saved = Object.keys(S.savedMeta).filter(id => gone(id) && !dueled.includes(id));
  const maybe = [...new Set([...Object.keys(S.shelvedAt), ...Object.keys(S.notes)])].filter(id => gone(id) && !dueled.includes(id) && !saved.includes(id));
  if(dueled.length || saved.length || maybe.length >= 3) S.lost = { dueled, saved, maybe };
  persist();
  const v = document.querySelector(".view.main"); if(v) lostBar(v);
}
/* A lost book goes back where its duels say: into the band of the books it was weighed against,
   below the ones that beat it. That's a good guess and not a memory, so it's marked as settling. */
function putBack(ids){
  const lost = S.lost, sn = { shelf: snapshotShelf(), lost }, here = new Set(ids);
  const near = {}; S.compLog.forEach(([w, l]) => { (near[w] ||= new Set()).add(l); (near[l] ||= new Set()).add(w); });
  const tierOf = id => { const seen = new Set([id]), q = [id], n = { loved: 0, fine: 0, nope: 0 };
    while(q.length) for(const x of near[q.shift()] || []) if(!seen.has(x)){ seen.add(x); q.push(x); const t = ["loved", "fine", "nope"].find(t => S.tiers[t].includes(x)); if(t) n[t]++; }
    return n.loved || n.nope ? n.loved >= n.fine && n.loved >= n.nope ? "loved" : n.nope > n.fine ? "nope" : "fine" : "fine"; };
  const score = id => S.compLog.reduce((a, [w, l]) => a + (w === id) - (l === id), 0);
  const ranked = [...lost.dueled, ...lost.maybe].filter(id => here.has(id)).map(id => [id, tierOf(id), score(id)]).sort((a, b) => b[2] - a[2]);
  for(const [id, t] of ranked){
    const l = S.tiers[t], under = Math.max(-1, ...S.compLog.filter(c => c[1] === id).map(c => l.indexOf(c[0])));
    const over = S.compLog.filter(c => c[0] === id).map(c => l.indexOf(c[1])).filter(i => i >= 0);
    l.splice(under >= 0 ? under + 1 : over.length ? Math.min(...over) : l.length, 0, id);
    if(t !== "nope") S.seeded[id] = 2;
    S.shelvedAt[id] ||= Date.now();
  }
  lost.saved.filter(id => here.has(id)).forEach(id => S.saved.push(id));
  delete S.lost;
  rebuildProfile(); refreshTasteTitle(); resortDeck(); copyToday();
  return () => { restoreShelf(sn.shelf); S.lost = sn.lost; copyToday({ trust: true }); };
}
const lostCount = () => S.lost ? S.lost.dueled.length + S.lost.saved.length : 0;
const lostSay = () => { const n = lostCount(), m = S.lost?.maybe.length || 0;
  return n ? `We found ${n} book${n === 1 ? "" : "s"} that went missing in an update. Put ${n === 1 ? "it" : "them"} back?`
    : `${m} books may have gone missing in an update. Have a look?`; };
function lostBar(el){
  if(!S.lost || S.lost.later || el.querySelector(".lostbar")) return;
  const bar = document.createElement("div"); bar.className = "lostbar"; bar.setAttribute("role", "status");
  bar.innerHTML = `<p>${lostSay()}</p><span><button class="chip achip" data-lostsee>See them</button><button class="chip" data-lostlater>Not now</button></span>`;
  bar.querySelector("[data-lostsee]").onclick = () => lostSheet();
  bar.querySelector("[data-lostlater]").onclick = () => { S.lost.later = true; persist(); bar.remove(); toast("They'll wait in Settings, under Your data."); };
  el.querySelector("#tabwrap").before(bar);
}
function lostSheet(back){
  const { dueled, saved, maybe } = S.lost, on = new Set([...dueled, ...saved]);
  const group = (say, ids) => ids.length ? `${say ? `<h3>${say}</h3>` : ""}<div class="lostrows">${ids.map(id => `<button class="lostrow" data-lid="${esc(id)}" aria-pressed="${on.has(id)}">${cover(BY[id])}<span><b>${esc(fullT(BY[id].title))}</b><small>${esc(BY[id].author)}</small></span><i class="tick" aria-hidden="true"></i></button>`).join("")}</div>` : "";
  const all = { dueled: dueled.filter(id => BY[id]), saved: saved.filter(id => BY[id]), maybe: maybe.filter(id => BY[id]) };
  const { d, close } = smallSheet("lostsheet", `<h2 class="h-display">Books that went missing</h2><p class="muted setline">${on.size ? "An update took these off your shelf by mistake. Ranked books go back close to where they stood, marked as still settling." : "These have a shelving date and no place on your shelf. Some may be books you took off yourself."}</p>
    ${group(dueled.length && saved.length ? "On your ranked shelf" : "", all.dueled)}${group("On your saved list", all.saved)}
    ${on.size && all.maybe.length ? `<h3>Maybe these too</h3><p class="muted setline">Some of these you may have taken off yourself, so they stay out unless you tap them.</p>` : ""}${group("", all.maybe)}
    <div class="actions lostgo"><button class="btn" data-putback></button></div><button class="morelink" data-lostno>Leave them off for good</button>`);
  const go = d.querySelector("[data-putback]"), draw = () => { go.textContent = on.size ? `Put ${on.size === 1 ? "it" : on.size} back` : "Tap the ones you want back"; go.disabled = !on.size; };
  draw();
  d.querySelectorAll("[data-lid]").forEach(x => x.onclick = () => { const id = x.dataset.lid; on.has(id) ? on.delete(id) : on.add(id); x.setAttribute("aria-pressed", String(on.has(id))); draw(); });
  const shut = () => { close(); back?.(); };
  d.previousElementSibling.onclick = d.querySelector(".sheetx").onclick = d.querySelector(".grab").onclick = shut;
  go.onclick = () => { const n = on.size, undo = putBack([...on]); close(); S.view = "main"; S.tab = "you"; S.lib.at = "all"; render();
    toastUndo(`${n === 1 ? "It's" : `${n} books are`} back on your shelf.`, () => { undo(); render(); }); };
  d.querySelector("[data-lostno]").onclick = () => { const was = S.lost; delete S.lost; persist(); close(); repaintHere(); document.querySelector(".lostbar")?.remove();
    toastUndo("Left off.", () => { S.lost = was; persist(); render(); }); };
}
boot();
