const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:8765';

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; console.log(`  ✅ ${msg}`); }
  else { fail++; console.log(`  ❌ ${msg}`); }
}

const NUM = (s) => {
  // "#1,234.56" / "12.3" -> number. Rendered via toLocaleString en-US.
  const m = String(s).replace(/[^0-9.-]/g, '');
  return parseFloat(m);
};

function fmt(n) {
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
const approx = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 420, height: 760 } });
  const consoleErrors = [];
  page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', err => { consoleErrors.push('PAGE ERROR: ' + err.message); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.screenshot({ path: '/tmp/daily-app/screenshot.png', fullPage: true });

  // --- Default state: bill 0, tip 18%, 1 person ---------------------------
  console.log('\nDefault state:');
  let st = await page.evaluate(() => window.__tipApp.getState());
  ok(approx(st.bill, 0), `default bill 0 (got ${st.bill})`);
  ok(approx(st.tipPct, 18), `default tip 18% (got ${st.tipPct})`);
  ok(st.people === 1, `default people 1 (got ${st.people})`);
  ok(approx(st.total, 0) && approx(st.perPerson, 0), `default total & per-person 0 (got ${st.total}/${st.perPerson})`);
  ok(await page.textContent('#total') === '$0.00', `rendered total $0.00 (got "${await page.textContent('#total')}")`);
  ok(await page.textContent('#peopleVal') === '1', `rendered people 1 (got "${await page.textContent('#peopleVal')}")`);

  // --- Tip preset buttons drive both state and active class ---------------
  console.log('\nTip presets:');
  await page.click('.tip-btn[data-tip="20"]');
  st = await page.evaluate(() => window.__tipApp.getState());
  ok(approx(st.tipPct, 20), `click 20% updates tipPct (got ${st.tipPct})`);
  const active20 = await page.evaluate(() => document.querySelector('.tip-btn.active')?.dataset.tip);
  ok(active20 === '20', `20% button has .active (got "${active20}")`);
  ok(await page.evaluate(() => document.querySelector('#customTip').value) === '', 'custom field cleared on preset');

  // --- Core math: bill 100, tip 20%, 4 people ----------------------------
  console.log('\nCore math (bill=100, tip=20%, people=4):');
  await page.evaluate(() => { window.__tipApp.setBill(100); window.__tipApp.setTipPct(20); window.__tipApp.setPeople(4); });
  st = await page.evaluate(() => window.__tipApp.getState());
  ok(approx(st.tipAmt, 20),   `tipAmt 20 (got ${st.tipAmt})`);
  ok(approx(st.total, 120),   `total 120 (got ${st.total})`);
  ok(approx(st.perPerson, 30),`perPerson 30 (got ${st.perPerson})`);
  ok(approx(st.tipPerPerson, 5), `tipPerPerson 5 (got ${st.tipPerPerson})`);
  ok(await page.textContent('#perPerson') === '$30.00', `rendered per-person $30.00 (got "${await page.textContent('#perPerson')}")`);

  // --- Custom tip overrides preset ---------------------------------------
  console.log('\nCustom tip:');
  await page.fill('#customTip', '15'); // bill is 100, tip 20% preset @ lastPreset
  await page.press('#customTip', 'Enter');
  st = await page.evaluate(() => window.__tipApp.getState());
  ok(approx(st.tipPct, 15), `custom tip 15% applied (got ${st.tipPct})`);
  ok(approx(st.tipAmt, 15), `recomputed tipAmt 15 (got ${st.tipAmt})`);
  const noPresetActive = await page.evaluate(() => document.querySelectorAll('.tip-btn.active').length);
  ok(noPresetActive === 0, `no preset active when custom entered (got ${noPresetActive})`);
  await page.fill('#customTip', '');
  await page.press('#customTip', 'Enter');
  st = await page.evaluate(() => window.__tipApp.getState());
  ok(approx(st.tipPct, 20), `clearing custom restores preset 20% (got ${st.tipPct})`);
  ok(approx(st.tipAmt, 20), `tipAmt 20 after clear (got ${st.tipAmt})`);
  const activeAfterClear = await page.evaluate(() => document.querySelector('.tip-btn.active')?.dataset.tip);
  ok(activeAfterClear === '20', `20% preset active again (got "${activeAfterClear}")`);

  // --- People steppers ----------------------------------------------------
  console.log('\nPeople stepper:');
  await page.evaluate(() => { window.__tipApp.setBill(50); window.__tipApp.setTipPct(18); window.__tipApp.setPeople(1); });
  st = await page.evaluate(() => window.__tipApp.getState());
  ok(st.people === 1, `reset people to 1 via hook (got ${st.people})`);
  await page.click('#peoplePlus');
  st = await page.evaluate(() => window.__tipApp.getState());
  ok(st.people === 2, `plus -> 2 people (got ${st.people})`);
  ok(await page.textContent('#peopleVal') === '2', `rendered people 2 (got "${await page.textContent('#peopleVal')}")`);
  const pp2 = st.perPerson; // 50 * 1.18 / 2 = 29.5
  ok(approx(pp2, 29.5), `per-person 29.5 for bill 50/18%/2 (got ${pp2})`);
  await page.click('#peopleMinus'); // 2 -> 1 (floor)
  st = await page.evaluate(() => window.__tipApp.getState());
  ok(st.people === 1, `minus decrements to 1 (got ${st.people})`);
  const minusDisabled = await page.locator('#peopleMinus').isDisabled();
  ok(minusDisabled, `minus button disabled at 1 person`);
  await page.click('#peopleMinus', { force: true }); // disabled -> no-op
  st = await page.evaluate(() => window.__tipApp.getState());
  ok(st.people === 1, `clamped: people stays 1 (got ${st.people})`);

  // --- Validation: negative bill -----------------------------------------
  console.log('\nValidation:');
  await page.fill('#billInput', '-5');
  await page.press('#billInput', 'Enter');
  const errText = (await page.textContent('#errMsg')).trim();
  ok(errText.length > 0, `error shown for negative bill (got "${errText}")`);
  ok(await page.textContent('#total') === '—', `total shows em-dash on error`);
  await page.evaluate(() => { window.__tipApp.setBill(80); window.__tipApp.setTipPct(15); window.__tipApp.setPeople(1); });
  st = await page.evaluate(() => window.__tipApp.getState());
  const errAfterFix = (await page.textContent('#errMsg')).trim();
  ok(errAfterFix === '', `no error after restoring valid bill (got "${errAfterFix}")`);
  ok(approx(st.bill, 80), `bill restored to 80 (got ${st.bill})`);
  ok(approx(st.total, 92), `recompute after fix: 80 + 15% = 92 (got ${st.total})`);
  ok(await page.textContent('#total') === '$92.00', `rendered total $92.00 (got "${await page.textContent('#total')}")`);

  // --- Exact decimals / large numbers ------------------------------------
  console.log('\nDecimals & large numbers:');
  await page.evaluate(() => { window.__tipApp.setBill(123.45); window.__tipApp.setTipPct(10); window.__tipApp.setPeople(1); });
  st = await page.evaluate(() => window.__tipApp.getState());
  ok(approx(st.total, 135.795), `123.45 + 10% = 135.795 (got ${st.total})`);
  ok(approx(st.perPerson, 135.795), `perPerson matches (got ${st.perPerson})`);
  await page.evaluate(() => window.__tipApp.setBill(9999.99));
  st = await page.evaluate(() => window.__tipApp.getState());
  ok(approx(st.total, 9999.99 * 1.10, 0.02), `large bill math ok (got ${st.total})`);
  const renderedLarge = await page.textContent('#total');
  ok(renderedLarge === fmt(9999.99 * 1.10), `rendered large total formatted (got "${renderedLarge}")`);

  // --- UI interaction end-to-end via real clicks --------------------------
  console.log('\nEnd-to-end via clicks/inputs:');
  await page.fill('#billInput', '64.50');
  await page.click('.tip-btn[data-tip="25"]');
  await page.click('#peoplePlus');
  await page.click('#peoplePlus'); // 3 people
  await page.click('#peoplePlus'); // 4
  st = await page.evaluate(() => window.__tipApp.getState());
  ok(approx(st.total, 64.50 * 1.25), `click path total 80.625 (got ${st.total})`);
  ok(approx(st.perPerson, 64.50 * 1.25 / 4), `click path per-person (got ${st.perPerson})`);
  ok(await page.textContent('#perPerson') === fmt(64.50 * 1.25 / 4), `rendered per-person (got "${await page.textContent('#perPerson')}")`);

  // --- Custom tip via UI input --------------------------------------------
  console.log('\nCustom tip via UI:');
  await page.fill('#customTip', '12');
  await page.press('#customTip', 'Enter');
  st = await page.evaluate(() => window.__tipApp.getState());
  ok(approx(st.tipPct, 12), `UI custom tip 12% (got ${st.tipPct})`);
  ok(approx(st.tipAmt, 64.50 * 0.12), `tipAmt 7.74 (got ${st.tipAmt})`);

  await page.screenshot({ path: '/tmp/daily-app/screenshot.png', fullPage: true });

  // --- Console errors -----------------------------------------------------
  console.log('\nConsole errors:');
  ok(consoleErrors.length === 0, `no console/page errors (got ${consoleErrors.length})`);
  if (consoleErrors.length) console.log(consoleErrors.join('\n'));

  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail === 0 ? 0 : 1);
})();