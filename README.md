# Sweet Crumbs — Cakes & Chocolate

A full-stack bakery storefront and interactive chocolate scroll story built with **Node.js 24**, **Express**, **SQLite (`node:sqlite`)**, and plain **HTML, CSS, and JavaScript**.

> **Note on the stack:** Unlike a MERN app (MongoDB, Express, React, Node.js), this project uses **SQLite** instead of MongoDB and **vanilla HTML/CSS/JavaScript** instead of React. Everything runs with zero build step and only five npm dependencies.

## Quick Start

1. Install **Node.js 24 or newer**.
2. Open a terminal inside this folder and install dependencies:
   ```bash
   npm install
   ```
3. Start the server:
   ```bash
   npm start
   ```
   For automatic restarts while editing server code:
   ```bash
   npm run dev
   ```
4. Open http://localhost:3000 in your browser.
5. Run the automated API tests:
   ```bash
   npm test
   ```

On first launch, the app automatically creates `db/shop.db`, applies `db/schema.sql`, and seeds 16 bakery items with local photography from `public/assets/`.

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js `>=24` (`node:sqlite` built-in database, `node:test` test runner) |
| Server / API | Express `4.21` |
| Database | SQLite (`DatabaseSync`, WAL mode, foreign keys enabled) |
| Authentication | `express-session` with a custom SQLite session store + `bcryptjs` password hashing |
| Security | `helmet` (CSP & security headers) + `express-rate-limit` on auth routes |
| Frontend | Semantic HTML5, CSS3 (light/dark themes, glassmorphic cart), vanilla JavaScript (no bundler) |
| Motion & Media | WebGL2 live chroma-key shader, WebCodecs + Web Worker (`mp4box 0.5.2`), Lenis `1.1.13` smooth scrolling |
| Typography | Google Fonts — Prata (display) and Inter (body & UI) |

## Features

- **Interactive Scroll Story (`/`)**
  - Five-section editorial story with a pinned chocolate bar rendered on a WebGL2 canvas.
  - Scroll-linked intro, cherry ganache pour, chocolate curls, lid seal, slate plate landing, and crack reveal.
  - Adaptive mobile decoding (lower resolution, frame stepping, smaller bitmap cache, dirty-checked WebGL redraws, and native touch momentum).
  - Full `prefers-reduced-motion` support and responsive mobile layout with drawer menu.
- **Shop Catalog (`/shop.html`)**
  - 16 bakery items stored in SQLite with real local photographs, categories, descriptions, and bestseller tags.
  - Live search across names and descriptions, category filter chips (including `?category=...` deep links), and sorting by price or name.
  - Shrink-and-fly parabola animation from product photo to the navbar bag icon with bounce feedback.
- **Glassmorphic Cart & Checkout (`/cart.html`)**
  - Frosted two-column layout tuned to the cream, espresso, and cherry-red palette in both light and dark modes.
  - Quantity stepper, unit price, line subtotal, remove/clear controls, and automatic pruning of stale or unavailable product IDs.
  - Saved delivery address pre-fill, live address-length indicator, Cash on Delivery flow, and login redirect-back (`login.html?next=cart.html`).
- **Accounts & Orders (`/login.html`, `/signup.html`, `/profile.html`, `/orders.html`)**
  - Session-based signup, login, and logout with session regeneration to prevent fixation.
  - Profile editing (name, email, default address) and password change.
  - Order history showing status badges, itemized lines, rupee totals, reorder button, and cancellation for orders in `placed` status.

## Project Structure

```text
sweet-crumbs/
├── db/
│   ├── database.js         # SQLite setup, WAL mode, safe migrations, and product seed
│   ├── schema.sql          # Relational schema definition
│   └── sessionStore.js     # Persistent express-session store backed by SQLite
├── middleware/
│   └── requireLogin.js     # Protects authenticated routes (401 when logged out)
├── public/
│   ├── assets/
│   │   ├── story/          # Local MP4 clip and WebP load still for the scroll story
│   │   ├── vendor/         # Local Lenis 1.1.13 and mp4box 0.5.2 scripts
│   │   ├── *.jpg           # 16 product photos + hero cake photo
│   │   └── PROJECT_SYNOPSIS.md
│   ├── css/
│   │   ├── story.css       # Styles for the five-section scroll story
│   │   └── style.css       # Shared editorial theme across shop, cart, and account pages
│   ├── js/
│   │   ├── api.js          # Shared fetch helper, navbar renderer, XSS escaping, theme toggle
│   │   ├── auth.js         # Login and signup form handler with safe redirect-back
│   │   ├── cart.js         # Cart controls, pruning, and checkout submission
│   │   ├── decode-worker.js# Web Worker decoding MP4 frames with mp4box + WebCodecs
│   │   ├── flyToCart.js    # Reusable shrink-and-fly animation into the cart icon
│   │   ├── menu.js         # Catalog filtering, search, sorting, and add-to-cart flow
│   │   ├── orders.js       # Order history, reorder, and cancel actions
│   │   ├── profile.js      # Profile update and change-password handlers
│   │   ├── storage.js      # Safe localStorage JSON wrapper
│   │   └── story.js        # WebGL2 shader, Lenis loop, state machine, and input handling
│   ├── cart.html
│   ├── index.html          # Scroll story landing page
│   ├── login.html
│   ├── orders.html
│   ├── profile.html
│   ├── shop.html           # Product catalog page
│   └── signup.html
├── routes/
│   ├── auth.js             # Signup, login, logout, and current-session endpoints
│   ├── orders.js           # Order listing, transactional creation, and cancellation
│   ├── products.js         # Public available-products endpoint
│   └── profile.js          # Profile read/update and password change endpoints
├── test/
│   └── api.test.js         # Automated API & asset verification suite (node:test)
├── package.json
└── server.js               # Express entry point, Helmet CSP, rate limiting, shutdown
```

## Public & Member API Overview

| Method & Path | Access | Description |
|---|---|---|
| `GET /api/products` | Public | Returns available menu items with metadata and local image paths |
| `POST /api/auth/signup` | Public (rate limited) | Creates a customer account and starts a session |
| `POST /api/auth/login` | Public (rate limited) | Authenticates user credentials and regenerates session |
| `POST /api/auth/logout` | Public | Destroys the active session and clears the cookie |
| `GET /api/auth/me` | Public | Returns current logged-in user summary or `null` |
| `GET /api/profile` | Login required | Returns `{ name, email, address }` |
| `PUT /api/profile` | Login required | Updates user profile details |
| `PUT /api/profile/password` | Login required | Changes password after verifying current password |
| `GET /api/orders` | Login required | Lists the user's orders with nested items (single batched item query) |
| `POST /api/orders` | Login required | Validates address/quantities, merges duplicates, uses DB prices inside a transaction |
| `POST /api/orders/:id/cancel` | Login required | Cancels an order owned by the user while status is `placed` |

## Environment Variables

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP server port |
| `NODE_ENV` | unset | Set to `production` to require `SESSION_SECRET`, enable `trust proxy`, and mark cookies `secure` |
| `SESSION_SECRET` | random per restart | Secret used to sign session cookies |
| `DB_PATH` | `db/shop.db` | Override SQLite database path (used by automated tests) |
| `AUTH_RATE_LIMIT_MAX` | `25` | Max login/signup requests per 15-minute window |

## Testing

`npm test` spins up the Express app against a temporary SQLite database and checks:
- Seeded product metadata and existence of every `/assets/*.jpg` image file.
- Security headers and JSON 404 responses for unknown `/api/*` routes.
- Route protection guards and access control for restricted pages and endpoints.
- Signup, duplicate-email conflict, login, logout, and SQLite session persistence.
- Profile updates and password changes.
- Server-side price calculation (rejecting spoofed client prices) and duplicate-item quantity merging.
- Order cancellation rules and restricted order/product operations.

## Deploying to Production

- Set a strong `SESSION_SECRET` and run with `NODE_ENV=production`.
- Serve behind HTTPS so session cookies are transmitted with the `Secure` flag.
- Back up `db/shop.db` (and avoid committing it; it is listed in `.gitignore`).
