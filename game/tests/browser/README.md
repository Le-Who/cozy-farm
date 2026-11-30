# Focused native Orders regression

Run from `game/` with paths to an existing Playwright module and Chromium-compatible testing browser:

```sh
PLAYWRIGHT_MODULE=/path/to/playwright-core/index.mjs \
CHROMIUM_PATH=/path/to/chrome-headless-shell \
node --test tests/browser/market-order-selection.test.mjs
```

Optional `ORDERS_SELECTION_OUTPUT` writes per-viewport screenshots and JSON observations. Chromium sandbox stays enabled. The test uses a new temporary browser context, an earned public-reducer fixture, and a local Vite server. It neither reads a real save nor permits external requests. It checks the existing Orders selection at desktop, portrait and short landscape: nested picker position is retained, the selected detail receives focus, all choices remain available, and browsing does not write the farm.

For shopper-to-commission navigation, use the same environment variables with `node --test tests/browser/shop-customer-commission.test.mjs`. Optional `SHOP_ENTRY_OUTPUT` stores screenshots and observations. The earned fixture verifies the selected buyer's real offer, same-buyer request memory, zero-write browsing, and generic active-order/completed-receipt routes. Accepting a fixture order is one separate explicit action; it does not deliver or pay anything.

## Bea: take one jar, leave the other on sale

From `game/`, with the same `PLAYWRIGHT_MODULE` and `CHROMIUM_PATH`:

```sh
ONE_JAR_OUTPUT=/path/to/fresh-artifact-directory node --test tests/browser/neighbor-shelf-one-jar.test.mjs
```

This runs three independent localhost checks at CSS 1280×720, DPR 1. `ONE_JAR_HEADED=1` can be used with full Chromium. It never uses the live site, an existing browser profile, or a real player save. The setup replays the 122 ordinary actions of `tests/neighbor-shelf-exact-entry.test.ts` (model-earned, not 122 browser clicks), placing the two real products through shop commands. It starts at D16 in the village with 68 coins, one orchard tart on shelf 1, two jars of apple-and-pear confiture on shelf 3 at 16 coins each, and none in the bag. All interactions under test use browser clicks.

- **Layout:** Map → Neighbors → Bea's plan → shop. Shelf 3 receives focus; “Вернуть 1 в припасы” and the original full-return ↶ are visible. Inspect screenshots 01–03 for clear distinction, spacing, price and same-meeting return; geometry assertions are not a subjective readability review.
- **Exact save:** closed shop, 0 primary writes on entry, 1 on the explicit button, none on Back or reload. Only the bag jar count (0→1) and shelf jar count (2→1) change. The same tea is ready after Back and reload, but the test does not serve it or claim a reward. The reload does not reseed the profile.
- **Natural sale:** separate context using the same earned profile with control prices of 10,000 and 1. Let a real buyer buy one jar: the other jar and the original ↶ remain, the partial action is removed, the bag stays at 0 and coins rise by 1. Normal visitor progress saves are allowed. The existing Node regression separately covers delivery of an old click before/after redraw; this browser test does not dispatch a fake click to a detached control.

When requested, screenshots and `one-jar-report.json` keep layout evidence, exact persistence and buyer evidence separate. The initial source for this recipe was `c3c611adbc79e811ebf17a263b5f5c254df119fd`, which has the same app files as `e4b080fb35290de6f55c9dbe2fbc29da91e7123e`.
