# Gloaming

**The gloaming is the hour you finally pick up your book.** A book-taste app: rank everything you've read two at a time — like you'd argue it out with a friend — and get hand-sell recommendations that cite *your* behavior, not an algorithm's shrug.

## How it works

- **Build your shelf.** Search any book (live Open Library search), say how it was — *Loved it / It was fine / Not for me* — and place it with quick head-to-head duels: "Which did you like better?" Binary insertion means even a big shelf needs only a handful of comparisons per book. Or import your Goodreads library CSV in one go; your stars seed the ranks and duels sharpen them over time.
- **Swipe the shelves.** A Tinder-style deck of recommendations — swipe right to save, left to pass. Flip any card for real Goodreads rating distributions and a "why you, specifically" that cites your actual choices ("You ranked X above Y — that tells us…").
- **The counter asks.** Now and then one question is dealt into the deck ("When you're not reading, where would we find you?"). Answers, plus a free-text note ("I do triathlons"), feed a life-context channel that visibly re-deals the shelves.
- **Your reader file.** The full stack rank, taste axes, a living taste label, and a shareable bookplate.

## What's real

- Book search and metadata: [Open Library](https://openlibrary.org) (no key needed).
- **Live "New & notable" shelf**: Open Library's trending feed + Google Books new releases (both keyless, fetched from your browser), merged, deduped against the catalog and cached for 12 hours. With a free [NYT Books API key](https://developer.nytimes.com) pasted in the Reader file (stored only in your browser), this week's bestseller lists join the shelf too. One source being down never empties it, and a few fresh picks are interleaved into "For you" when the pool is warm.
- Covers: Goodreads CDN art for the built-in catalog, Open Library covers for searched books, with designed spine fallbacks when neither answers.
- The 143-book recommendation catalog ships with real Goodreads rating distributions (goodbooks-10k snapshot, data through 2017).
- Goodreads CSV import (goodreads.com → My Books → Import/Export).
- **Shelf-photo / screenshot import**: drop a photo of a shelf or a screenshot of any list and titles are read **on-device** (vendored [tesseract.js](https://github.com/naptha/tesseract.js), nothing leaves the phone), then matched against Open Library with a confirm step. The OCR runtime (~14 MB in `vendor/`) loads lazily on first use and is cached by the service worker; clean screenshots read near-perfectly, angled shelf photos are best-effort.
- Buy links: a **direct Amazon product page** (for books, ISBN-10 = ASIN) and Bookshop.org for new copies, AbeBooks and ThriftBooks for used (usually cheapest), plus a WorldCat library lookup. Affiliate tags: fill in `AFF` at the top of `app.js` when accounts exist.
- Everything persists in `localStorage`. Installable as a PWA (Add to Home Screen) and works offline once loaded.

## Run it

It's a static site — no build step.

```sh
python3 -m http.server 8000   # then open http://localhost:8000
```

Deploys to GitHub Pages automatically on push to `main` (see `.github/workflows/pages.yml`).

## Roadmap

- Deeper ratings for the live shelf (the curated catalog carries full Goodreads-quality star distributions; live books carry only what their source provides — Google Books ratings are sparse, Open Library trending has none). Hardcover's API is the likely upgrade once its commercial-use data policy settles.
- LLM-written hand-sells (the template engine is designed to be swapped for a model call).
- Smarter shelf-photo parsing (spine-orientation detection for sideways titles) and, where it earns its place, opt-in life-context integrations.
- Barcode scanning ships feature-detected (`BarcodeDetector`, Android Chrome); it needs an on-device pass before we'd call it verified.
