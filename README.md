# Handed

**Handed is the hand-sell, digitized**: the moment a bookseller who knows you presses the right book into your hands. Rank everything you've read two at a time, like you'd argue it out with a friend, and get recommendations that cite *your* behavior, not an algorithm's shrug. Tagline: *Like a friend would.* The look is the after-hours bookshop: library green, brass, one book pulled into the light.

## How it works

- **Build your shelf.** Search any book (live Open Library search), say how it was (*Loved it / It was fine / Not for me*), and place it with quick head-to-head duels: "Which did you like better?" Binary insertion means even a big shelf needs only a handful of comparisons per book. Or import your Goodreads library CSV in one go; your stars seed the ranks and duels sharpen them over time.
- **Swipe the shelves.** A Tinder-style deck of recommendations: swipe right to save, left to pass. The card front carries enough to decide: real rating + reader count, the hook, and a one-line why-teaser tied to your shelf. Flip for the full "Why you", and when it cites a duel ("you put X above Y"), it names the taste that choice revealed and how this book fits it.
- **Add from anywhere.** The **+ Add** button in the top bar opens the add flow from any screen; Done returns you exactly where you were. Remove anything from Saved or the ranked shelf with one tap (with Undo), and the taste engine forgets its duels too.
- **The counter asks.** Now and then one question is dealt into the deck ("When you're not reading, where would we find you?"). Answers, plus a free-text note ("I do triathlons"), feed a life-context channel that visibly re-deals the shelves.
- **Today's hand.** Each day the "For you" deal opens as a hand of five (a line under the tabs reads *Hand 2 of 5 · today*), and after the fifth a closing card says so plainly, with **Keep browsing** as a first-class way to continue. Honest on purpose: no streaks, no guilt, and a missed day is simply never mentioned; tomorrow deals a new hand. Box sets, omnibuses and study bibles are held off the deck entirely (their inflated averages otherwise crowd out real books); they stay searchable.
- **Your reader file.** The full stack rank, taste axes, a living taste label, and a shareable bookplate: choose your four from the picker inside it, then **Share the card** renders a real PNG (drawn on canvas, cover art where licensing allows and painted spines where it doesn't) through the system share sheet.
- **Straight to the hand.** The splash is for first visits only. The first open of a new calendar day lands on Discover with one line over the deck, the date and "Today's hand is ready.", which leaves with the first card. It goes by the reader's local date and nothing finer.
- **The receipts.** "How we know" in the Library opens the reader file: each lean and thread with the books it came from, the reader's own words with a count of the books they were really quoted on, and the plain signals (set down, not for me, muted).
- **Authors.** Loving a book gives its author's other books a modest lift, whole for the first unread one and halved for each after it; Fine is a whisper, Not for me and set-down books lean the other way, and praise for the writing in a note counts a little extra. One card per author in any five still holds, and an author is never a card's only reason. An author with a second loved book, or one and praise for the writing, is listed in the reader file under *Authors you trust*.
- **What never gets dealt.** Later volumes of a series, omnibuses and collected works, companions and tie-ins, scripture, and devotionals unless your shelf leans that way. All of them stay searchable and can be shelved.
- **Settings.** Opens on a short portrait of the reader, then four doors: Your taste (reader file, the counter's notes, muted authors), Appearance, Your data (Backup, Restore) and About (home-screen steps, version). Each portrait line rests on a signal in `READS` with its own threshold and stays silent below it. The feedback row stays hidden until `FEEDBACK_EMAIL` in `app.js` is set.

## What's real

- Book search and metadata: [Open Library](https://openlibrary.org) (no key needed).
- **Live "New" shelf**: Open Library's trending feed + Google Books new releases + Apple Books' top-paid chart (all keyless, fetched from your browser), merged, deduped against the catalog and cached for 12 hours. (The NYT Books API closed to the public in December 2026, so its lists are gone from the live mix; the paste-a-key flow was removed.) Everything on this shelf must have been published within the last 12 months (year-only dates count as July 1; a book with no parseable date stays out). A curated editorial layer (`editorial.json`: real, attributed lists such as Bill Gates' end-of-2026 holiday picks and the NYT's 10 Best Books of 2026) joins the shelf with its source named on each card; each pick carries its Open Library work and ISBN where we could confirm them; an editor's recent pick of an older book is allowed, with the source line carrying the weight. The editorial file is refreshed when the app is deployed, not live. One source being down never empties the shelf, and a few fresh picks are interleaved into "For you" when the pool is warm.
- Covers: Goodreads CDN art for the built-in catalog, Open Library covers for searched books, with designed spine fallbacks when neither answers.
- The recommendation catalog is ~9,850 books in three layers. The premium shelf (`books.json`, loaded at boot) is 233 books: 143 backlist staples with real Goodreads rating distributions (goodbooks-10k snapshot, data through 2017) plus 90 notable books from 2018-2025, each verified against its Open Library work. The newer layer carries no frozen numbers; ratings are fetched live from Open Library in your browser (cached 7 days), shown only when at least 20 readers have rated, with the histogram at 50+, and always labeled "on Open Library". The second shelf (`catalog2.json`, ~9.6k books, lazy-loaded after first paint and cached by the service worker) is the rest of the goodbooks-10k snapshot: real rating distributions, shelf-derived tags, series names, ISBNs (the snapshot's isbn13 column was rounded, so every isbn13 is rebuilt from the row's isbn10 with a fresh check digit; a row without an isbn10 has neither), and Goodreads CDN covers where the snapshot has them. If that fetch fails the app simply runs on the 233. Second-shelf books have no written hand-sell; their detail sheets pull real jacket copy from Open Library instead ("From the jacket", trimmed, cached locally).
- Every catalog book now carries a written two-sentence hand-sell: the "why you" opens with what the book is and why booksellers press it on people, then ties it to your shelf.
- The deck visibly learns: after every 4th swipe the undealt remainder re-sorts against your updated profile (the card on top never jumps), and "For you" gives books from the last three years a bounded nudge (at most +0.12, fading with age, never enough to beat a better taste match).
- Goodreads CSV import (goodreads.com → My Books → Import/Export).
- **Shelf-photo / screenshot import**: drop a photo of a shelf or a screenshot of any list and titles are read **on-device** (vendored [tesseract.js](https://github.com/naptha/tesseract.js), nothing leaves the phone), then matched against Open Library with a confirm step. The OCR runtime (~14 MB in `vendor/`) loads lazily on first use and is cached by the service worker; clean screenshots read near-perfectly, angled shelf photos are best-effort.
- Buy links: Amazon as **Paper · Audio**, Bookshop.org for new copies, AbeBooks and ThriftBooks for used (usually cheapest), plus a WorldCat library lookup. Paper is a direct product page (ISBN-10 = ASIN) only when the ISBN is vouched for: the premium shelf's own isbn10, or a number whose Open Library title matched the book. Everything else is a title + author search, which can't open the wrong book; Audio always searches Audible. All Amazon links come from `amazonLink()` in `app.js`; the marketplace is the `AMAZON` constant and the affiliate tag goes in `AFF`.
- Voice notes are tidied on the device by `tidyVoice()`: capitals, a last full stop, clear fillers and stutters out. It never adds or guesses; anything that could be a real word stays, and the transcript as heard is kept beside the tidied text. Typed notes are left alone.
- Backup is one `.handed` file: a version header, a checksum and an encoded blob, made for Restore and nothing else. It is encoded, not encrypted.
- Everything persists in `localStorage`. Installable as a PWA (Add to Home Screen) and works offline once loaded.

## Run it

It's a static site, no build step.

```sh
python3 -m http.server 8000   # then open http://localhost:8000
```

Deploys to GitHub Pages automatically on push to `main` (see `.github/workflows/pages.yml`).

## Roadmap

### Where marginalia is headed

Marginalia is the long game: everyone records their thirty seconds for a selfish reason (your own recommendations get sharper) and nobody has to publish anything. In a future backend, those private notes aggregate across readers as themes with counts ("From 214 readers' private notes: the word that keeps coming up is *devastating*"), surfacing only past a k-threshold of independent notes (25+), and never quoting any individual reader to anyone else. If enough readers record, public reviews stop being necessary at all. This build is single-player by design: book sheets carry a labeled preview of the section ("Based on 0 recordings so far") and no aggregate numbers: inventing them would be staged data, and this app never does that; today your words come back only to you, verbatim, in your own whys.


- A year in books. The data layer is ready for it now: every shelf placement (`shelvedAt`), save (`savedMeta`), marginalia note and comparison carries a timestamp, so December can replay the year (what you shelved, what you loved, your own words about it) without any new recording. The review itself ships when a year's worth of readers have a year to look back on.
- Deeper ratings for the newest books (the backlist carries full Goodreads-quality star distributions; 2018+ books lean on Open Library's smaller crowd, honestly labeled). Hardcover's API is the likely upgrade once its commercial-use data policy settles.
- LLM-written hand-sells (the template engine is designed to be swapped for a model call).
- Smarter shelf-photo parsing (spine-orientation detection for sideways titles) and, where it earns its place, opt-in life-context integrations.
- Barcode scanning ships feature-detected (`BarcodeDetector`, Android Chrome); it needs an on-device pass before we'd call it verified.
