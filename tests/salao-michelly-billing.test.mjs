import test from "node:test";
import assert from "node:assert/strict";
import {
  SALAO_MICHELLY_TENANT_ID,
  SALAO_MICHELLY_PRICE_MINOR,
  SALAO_MICHELLY_BILLING_DAY,
  SALAO_MICHELLY_BILLING_START_CYCLE,
  evaluateSalaoMichellyCycle,
  cycleDatesForMonth
} from "../worker/src/salao-michelly-billing.js";
import worker from "../worker/src/index.js";

const spNoon = (iso) => Date.parse(`${iso}T12:00:00-03:00`);

test("Salão Michelly constants match R$ 200,00 day-28 config starting 2026-11", () => {
  assert.equal(SALAO_MICHELLY_TENANT_ID, "salao-michelly");
  assert.equal(SALAO_MICHELLY_PRICE_MINOR, 20000);
  assert.equal(SALAO_MICHELLY_BILLING_DAY, 28);
  assert.equal(SALAO_MICHELLY_BILLING_START_CYCLE, "2026-11");
});

test("on 2026-12-15 with no paid cycles, 2026-11 is immediately locked", () => {
  const c = evaluateSalaoMichellyCycle({}, spNoon("2026-12-15"));
  assert.equal(c.cycleMonth, "2026-11");
  assert.equal(c.dueDateBr, "28/11/2026");
  assert.equal(c.graceEndsDateBr, "30/11/2026");
  assert.equal(c.lockDateBr, "01/12/2026");
  assert.equal(c.phase, "locked");
  assert.equal(c.locked, true);
  assert.equal(c.showNotice, true);
});

test("on 2026-12-15 after 2026-11 is paid, admin panel and public site immediately unlock", () => {
  const c = evaluateSalaoMichellyCycle({ asaasPaidCycles: ["2026-11"] }, spNoon("2026-12-15"));
  assert.equal(c.cycleMonth, "2026-12");
  assert.equal(c.phase, "upcoming");
  assert.equal(c.locked, false);
  assert.equal(c.showNotice, false);
});

test("December 2026 notice, due_today, grace_period, and lock transitions", () => {
  const paidNov = { asaasPaidCycles: ["2026-11"] };
  assert.equal(evaluateSalaoMichellyCycle(paidNov, spNoon("2026-12-24")).showNotice, false);

  const dueSoon = evaluateSalaoMichellyCycle(paidNov, spNoon("2026-12-25"));
  assert.equal(dueSoon.phase, "due_soon");
  assert.equal(dueSoon.showNotice, true);
  assert.equal(dueSoon.locked, false);
  assert.equal(dueSoon.daysUntilDue, 3);

  const dueToday = evaluateSalaoMichellyCycle(paidNov, spNoon("2026-12-28"));
  assert.equal(dueToday.phase, "due_today");
  assert.equal(dueToday.locked, false);

  const grace1 = evaluateSalaoMichellyCycle(paidNov, spNoon("2026-12-29"));
  assert.equal(grace1.phase, "grace_period");
  assert.equal(grace1.graceDaysRemaining, 2);
  assert.equal(grace1.locked, false);

  const grace2 = evaluateSalaoMichellyCycle(paidNov, spNoon("2026-12-30"));
  assert.equal(grace2.phase, "grace_period");
  assert.equal(grace2.graceDaysRemaining, 1);
  assert.equal(grace2.locked, false);

  const locked = evaluateSalaoMichellyCycle(paidNov, spNoon("2026-12-31"));
  assert.equal(locked.phase, "locked");
  assert.equal(locked.locked, true);
});

test("February 2027 cross-month grace period (Feb 28 -> Mar 1-2 grace -> Mar 3 lock)", () => {
  const dates = cycleDatesForMonth("2027-02");
  assert.equal(dates.dueDate, "2027-02-28");
  assert.equal(dates.graceEndsDate, "2027-03-02");
  assert.equal(dates.lockDate, "2027-03-03");

  const paidUpToJan = { asaasPaidCycles: ["2026-11", "2026-12", "2027-01"] };
  const mar1 = evaluateSalaoMichellyCycle(paidUpToJan, spNoon("2027-03-01"));
  assert.equal(mar1.cycleMonth, "2027-02");
  assert.equal(mar1.phase, "grace_period");
  assert.equal(mar1.graceDaysRemaining, 2);
  assert.equal(mar1.locked, false);

  const mar2 = evaluateSalaoMichellyCycle(paidUpToJan, spNoon("2027-03-02"));
  assert.equal(mar2.cycleMonth, "2027-02");
  assert.equal(mar2.phase, "grace_period");
  assert.equal(mar2.graceDaysRemaining, 1);
  assert.equal(mar2.locked, false);

  const mar3 = evaluateSalaoMichellyCycle(paidUpToJan, spNoon("2027-03-03"));
  assert.equal(mar3.cycleMonth, "2027-02");
  assert.equal(mar3.phase, "locked");
  assert.equal(mar3.locked, true);
});

test("stays locked in Jan 2027 until BOTH 2026-11 and 2026-12 are paid", () => {
  const nonePaid = evaluateSalaoMichellyCycle({}, spNoon("2027-01-10"));
  assert.equal(nonePaid.cycleMonth, "2026-11");
  assert.equal(nonePaid.locked, true);

  const onlyNovPaid = evaluateSalaoMichellyCycle({ asaasPaidCycles: ["2026-11"] }, spNoon("2027-01-10"));
  assert.equal(onlyNovPaid.cycleMonth, "2026-12");
  assert.equal(onlyNovPaid.locked, true);

  const bothPaid = evaluateSalaoMichellyCycle({ asaasPaidCycles: ["2026-11", "2026-12"] }, spNoon("2027-01-10"));
  assert.equal(bothPaid.cycleMonth, "2027-01");
  assert.equal(bothPaid.locked, false);
  assert.equal(bothPaid.showNotice, false);
});

test("worker enforces POST and CORS for /api/salao-michelly/* routes (both Salão Michelly and Litoral em Movimento)", async () => {
  const env = {
    ALLOWED_ORIGINS: "https://salaodamichelly.alansmsolutions.com,https://www.litoralemmovimento.alansmsolutions.com"
  };

  for (const origin of [
    "https://salaodamichelly.alansmsolutions.com",
    "https://www.litoralemmovimento.alansmsolutions.com"
  ]) {
    const preflight = await worker.fetch(
      new Request("https://worker.example/api/salao-michelly/public-status", {
        method: "OPTIONS",
        headers: { Origin: origin }
      }),
      env
    );
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
  }

  const getResp = await worker.fetch(
    new Request("https://worker.example/api/salao-michelly/billing-status", {
      method: "GET",
      headers: { Origin: "https://www.litoralemmovimento.alansmsolutions.com" }
    }),
    env
  );
  assert.equal(getResp.status, 405);
});
