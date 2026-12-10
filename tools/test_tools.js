/* Arithmetic tests for the free tools. Run: node tools/test_tools.js */
const C = require("../src/assets/js/tools.js");
const assert = require("assert");
let n = 0;
function eq(a, b, msg) { n++; assert.strictEqual(a, b, msg + " (got " + a + ", want " + b + ")"); }
function near(a, b, tol, msg) { n++; assert.ok(Math.abs(a - b) <= tol, msg + " (got " + a + ", want " + b + ")"); }

// CPI: 300 -> 309 is 3%; full share; billed 3526 vs allowed 3512.30
let r = C.cpi({ mode: "index", base: 300, now: 309, fixed: 3410, period: "month", mile: 0.0921, shareFixed: 100, shareMile: 100, units: 10, miles: 4500, billedFixed: 3526, billedMile: 0.0952 });
near(r.change, 0.03, 1e-12, "cpi change"); eq(r.expFixed, 3512.3, "cpi expected fixed"); eq(r.expMile, 0.0949, "cpi expected mile");
eq(r.overFixed, 13.7, "cpi over fixed"); eq(r.annualFixed, 1644, "cpi annual fixed = 13.70*12*10");
eq(r.overMile, 0.0003, "cpi over mile"); eq(r.annualMile, 162, "cpi annual mile = .0003*4500*12*10"); eq(r.annualTotal, 1806, "cpi annual total"); eq(r.over, true, "cpi over flag");
// cap at 2%, half share
r = C.cpi({ mode: "pct", pct: 3, cap: 2, fixed: 1000, period: "week", shareFixed: 50, units: 1 });
eq(r.capped, true, "cap applied"); eq(r.expFixed, 1010, "half share of 2% on 1000"); eq(r.periods, 52, "weekly periods");
// falling index, no decrease clause
r = C.cpi({ mode: "index", base: 310, now: 300, fixed: 1000, period: "month" });
eq(r.allowed, 0, "no decrease"); eq(r.expFixed, 1000, "rate held"); eq(r.floored, true, "floored");
r = C.cpi({ mode: "index", base: 310, now: 300, fixed: 1000, period: "month", decrease: true });
near(r.expFixed, 967.74, 0.005, "decrease allowed");
eq(C.cpi({ mode: "index", base: 0, now: 300 }), null, "bad base");
r = C.cpi({ mode: "pct", pct: 3, fixed: 1000, period: "month", billedFixed: 1030 }); eq(r.over, false, "billed equals allowed is not over");

// Invoice: the home page illustration
r = C.invoice({ period: "month", units: [
  { unit: "2731", sched: 3410, billed: 3466.51, rate: 0.0921, miles: 4812, mileCharge: 443.19, gps: 4790 },
  { unit: "2745", sched: 3288, billed: 3288, rate: 0.0921, miles: 5120, mileCharge: 471.55, gps: 4630 } ],
  extras: [{ name: "Substitute vehicle", kind: "covered", amount: 612 }, { name: "Environmental fee", kind: "depends", amount: 28 }, { name: "Tolls", kind: "yours", amount: 90 }] });
eq(r.rows[0].fixedVar, 56.51, "fixed variance"); eq(r.rows[0].expMileage, 443.19, "mileage math 4812*.0921");
eq(r.over, 56.51, "total over"); eq(r.extras, 640, "extras to question exclude 'yours'"); eq(r.annualOver, 678.12, "annualised");
near(r.rows[1].milesPct, 490 / 4630, 1e-9, "gps pct"); eq(r.rows[1].milesCost, 45.13, "gps miles cost 490*.0921"); eq(r.question, 45.13, "question total");
eq(r.total, 741.64, "grand total 56.51+45.13+640"); eq(r.checked, 6, "checks counted");

// Quotes: weekly 612 + .095/mi vs weekly 585 + .118/mi, 30k miles, 72 months, 0% CPI
r = C.quotes({ term: 72, annualMiles: 30000, cpi: 0, a: { fixed: 612, period: "week", mile: 0.095 }, b: { fixed: 585, period: "week", mile: 0.118 } });
eq(r.a.total, 612 * 52 * 6 + 30000 * 0.095 * 6, "quote A total"); eq(r.b.total, 585 * 52 * 6 + 30000 * 0.118 * 6, "quote B total");
eq(r.winner, "b", "B cheaper at 30k (34,674 vs 33,960 a year)"); eq(r.breakeven, Math.round((612 - 585) * 52 / (0.118 - 0.095)), "break-even miles");
near(r.a.perMile, r.a.total / 180000, 0.0001, "per mile");
r = C.quotes({ term: 24, annualMiles: 12000, cpi: 3, a: { fixed: 1000, period: "month", mile: 0.1, share: 50 }, b: { fixed: 1000, period: "month", mile: 0.1 } });
near(r.a.total, 12000 + 1200 + 12 * 1015 + 1200 * 1.03, 0.01, "half-share escalation year 2"); near(r.b.total, 12000 + 1200 + (12000 + 1200) * 1.03, 0.01, "full escalation year 2");
eq(r.winner, "a", "half share is cheaper");

// Cost per mile
r = C.cpm({ fixed: 3410, mileage: 443.19, fuel: 1800, maint: 300, tolls: 150, ins: 400, lic: 0, driver: 6000, other: 0 }, 4812);
near(r.cpm, 12503.19 / 4812, 0.0001, "cpm"); near(r.cpmNoDriver, 6503.19 / 4812, 0.0001, "cpm without driver"); eq(C.cpm({ fixed: 1 }, 0), null, "no miles");

// Dates, turn-in
eq(C.days("2026-12-10", "2027-01-09"), 30, "days"); eq(C.addMonths("2026-01-31", 1), "2026-02-28", "addMonths clamps"); eq(C.addMonths("2025-12-10", 12), "2026-12-10", "add a year");
r = C.turnin([{ unit: "A", end: "2026-12-30", record: "none" }, { unit: "B", end: "2027-02-01", record: "full" }, { unit: "C", end: "2027-08-01", record: "none" }, { unit: "D", end: "2026-12-01", record: "some" }, { unit: "E", end: "" }], "2026-12-10");
eq(r.rows.length, 4, "valid rows"); eq(r.rows[0].unit, "D", "sorted, past first"); eq(r.rows[0].stage, "past", "past stage"); eq(r.rows[1].stage, "final", "final stage");
eq(r.rows[2].stage, "repair", "53 days is 31-60"); eq(r.rows[3].stage, "build", "far out"); eq(r.inWindow, 2, "in window"); eq(r.exposed, 1, "exposed");

// DQ
const all = {}; C.DQ_ITEMS.forEach(i => all[i.key] = true);
r = C.dq({ cdl: true, items: all, today: "2026-12-10", dates: { mvr: "2026-03-01", review: "2026-03-01", query: "2026-05-07", med: "2027-06-01" } });
eq(r.gaps.length, 0, "complete CDL file"); eq(r.ok, r.total, "all ok"); eq(r.total, 9 + 4, "CDL item count");
r = C.dq({ cdl: false, items: {}, today: "2026-12-10", dates: {} }); eq(r.total, 6 + 3, "non-CDL item count"); eq(r.ok, 0, "empty file");
r = C.dq({ cdl: true, items: all, today: "2026-12-10", dates: { mvr: "2025-09-01", review: "2026-01-05", query: "2026-05-07", med: "2026-12-01" } });
eq(r.gaps.length, 2, "overdue MVR and expired medical"); eq(r.due.length, 1, "review due inside 60 days");

// Fuel tax
eq(C.iftaNeeded({ weight: 33000, axles: "2", multi: "yes" }).needed, true, "heavy two-axle interstate");
eq(C.iftaNeeded({ weight: 20000, axles: "3", multi: "yes" }).needed, true, "three axles any weight");
eq(C.iftaNeeded({ weight: 26000, axles: "2", multi: "yes" }).needed, false, "26,000 exactly is not over");
eq(C.iftaNeeded({ weight: 80000, axles: "3", multi: "no" }).needed, false, "single state");
r = C.quarterDeadlines("2026-12-10", 4);
eq(r[0].label, "Q4 2026", "next quarter"); eq(r[0].due, "2027-02-01", "Jan 31 2027 is a Sunday"); eq(r[1].due, "2027-04-30", "Q1 2027"); eq(r[2].due, "2027-08-02", "Jul 31 2027 is a Saturday"); eq(r[3].due, "2027-11-01", "Oct 31 2027 is a Sunday");
eq(C.quarterDeadlines("2026-10-31", 1)[0].label, "Q3 2026", "due today still listed");
r = C.mcs150("1234567", "2026-12-10"); eq(r.month, 7, "last digit 7 is July"); eq(r.odd, false, "next-to-last 6 is even"); eq(r.year, 2028, "July 2026 has passed");
r = C.mcs150("3041230", "2026-08-10"); eq(r.month, 10, "0 is October"); eq(r.odd, true, "3 is odd"); eq(r.year, 2027, "odd year");
r = C.mcs150("1048812", "2026-01-15"); eq(r.month, 2, "Feb"); eq(r.year, 2027, "1 is odd so 2027");
eq(C.mcs150("", "2026-01-01"), null, "empty");

// Scorecard and estimate
const areas = [{ key: "a", name: "A", q: ["q1", "q2", "q3"] }, { key: "b", name: "B", q: ["q4", "q5", "q6"] }];
r = C.score({ q1: 2, q2: 1, q3: 0, q4: 2 }, areas); eq(r.total, 5, "score total"); eq(r.answered, 4, "answered"); near(r.areas[0].pct, 0.5, 1e-9, "area pct"); near(r.pct, 5 / 8, 1e-9, "overall pct");
r = C.estimate({ units: 45, spend: 4200, pct: 2, months: 36 }); eq(r.annualSpend, 2268000, "annual spend"); eq(r.annual, 45360, "2% a year"); eq(r.perUnit, 1008, "per unit"); eq(r.term, 136080, "over 36 months");
console.log(n + " checks passed");
