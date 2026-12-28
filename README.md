# Inkling

**Handed to you, like a friend would.** A book-taste app: rank everything you've read two at a time — like you'd argue it out with a friend — and get hand-sell recommendations that cite *your* behavior, not an algorithm's shrug.

## How it works

- **Build your shelf.** Search any book (live Open Library search), say how it was — *Loved it / It was fine / Not for me* — and place it with quick head-to-head duels: "Which did you like better?" Binary insertion means even a big shelf needs only a handful of comparisons per book. Or import your Goodreads library CSV in one go; your stars seed the ranks and duels sharpen them over time.
- **Swipe the shelves.** A Tinder-style deck of recommendations — swipe right to save, left to pass. Flip any card for real Goodreads rating distributions and a "why you, specifically" that cites your actual choices ("You ranked X above Y — that tells us…").
- **The counter asks.** Now and then one question is dealt into the deck ("When you're not reading, where would we find you?"). Answers, plus a free-text note ("I do triathlons"), feed a life-context channel that visibly re-deals the shelves.
- **Your reader file.** The full stack rank, taste axes, a living taste label, and a shareable bookplate.

## What's real

- Book search and metadata: [Open Library](https://openlibrary.org) (no key needed).
- Covers: Open Library covers CDN, with designed spine fallbacks.
- The 143-book recommendation catalog ships with real Goodreads rating distributions (goodbooks-10k snapshot, data through 2017).
- Goodreads CSV import (goodreads.com → My Books → Import/Export).
- Buy links: a **direct Amazon product page** (for books, ISBN-10 = ASIN) and Bookshop.org for new copies, AbeBooks and ThriftBooks for used (usually cheapest), plus a WorldCat library lookup. Affiliate tags: fill in `AFF` at the top of `app.js` when accounts exist.
- Everything persists in `localStorage`. Installable as a PWA (Add to Home Screen) and works offline once loaded.

## Run it

It's a static site — no build step.

```sh
python3 -m http.server 8000   # then open http://localhost:8000
```

Deploys to GitHub Pages automatically on push to `main` (see `.github/workflows/pages.yml`).

## Roadmap

- OAuth integrations (Gmail receipts/newsletters, Strava, Spotify) — needs registered API clients.
- LLM-written hand-sells (the template engine is designed to be swapped for a model call).
- A bigger, licensed catalog with post-2017 titles (Hardcover API or Open Library ratings at scale).
