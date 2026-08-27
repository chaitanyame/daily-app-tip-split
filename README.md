# Bill Split + Tip Calculator

A clean, mobile-responsive vanilla web app that calculates the tip and per-person share for a bill. No frameworks, no CDNs — just HTML, CSS, and JavaScript in a single file.

**Live:** https://daily-app-tip-split.vercel.app

## What it does

- Enter the bill amount (defaults to 0)
- Pick a tip percentage from quick presets (10 / 15 / 18 / 20 / 25%) or enter a custom amount
- Adjust the number of people splitting the bill with +/- buttons
- Instantly see the **total with tip**, **tip amount**, **per-person total**, and **per-person tip**
- Validation: bill amount and tip can't be negative; people must be ≥ 1

## How to run

```bash
cd daily-app-tip-split
python3 -m http.server 8765
# open http://localhost:8765
```

Run the Playwright test suite (requires Node + Playwright installed):

```bash
npm run test
```

## Testing hook

The app exposes a `window.__tipApp` API for Playwright-driven deterministic testing:

```js
window.__tipApp.getState();            // { bill, tipPct, tipAmt, people, total, perPerson, tipPerPerson }
window.__tipApp.setBill(amount);       // set bill, re-render
window.__tipApp.setTipPct(pct);        // set tip %
window.__tipApp.setPeople(n);          // set people count
```