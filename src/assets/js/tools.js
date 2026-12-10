/* Independent Lease Consultants: free tools.
 * Part 1 is plain arithmetic (also loaded by tools/test_tools.js under Node).
 * Part 2 wires each calculator to its page. Nothing typed into a tool leaves the browser
 * unless the visitor presses "Send this to ILC".
 */
(function (root) {
  "use strict";

  /* ================================================================ Part 1: arithmetic */
  var C = {};
  function r2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
  function r4(n) { return Math.round((n + Number.EPSILON) * 10000) / 10000; }
  function has(v) { return v !== null && v !== undefined && v !== "" && !isNaN(v); }
  C.r2 = r2; C.r4 = r4;

  /* CPI escalator: the highest new rate the inputs allow, and what a billed rate overshoots by */
  C.cpi = function (i) {
    var change;
    if (i.mode === "pct") {
      if (!has(i.pct)) return null;
      change = i.pct / 100;
    } else {
      if (!has(i.base) || !has(i.now) || i.base <= 0) return null;
      change = i.now / i.base - 1;
    }
    var allowed = change, capped = false;
    if (has(i.cap) && allowed > i.cap / 100) { allowed = i.cap / 100; capped = true; }
    var floored = false;
    if (!i.decrease && allowed < 0) { allowed = 0; floored = true; }
    var sf = (has(i.shareFixed) ? i.shareFixed : 100) / 100;
    var sm = (has(i.shareMile) ? i.shareMile : 100) / 100;
    var periods = i.period === "week" ? 52 : 12;
    var units = has(i.units) && i.units > 0 ? i.units : 1;
    var out = { change: change, allowed: allowed, capped: capped, floored: floored, periods: periods, units: units };
    if (has(i.fixed)) {
      out.expFixed = r2(i.fixed * (1 + sf * allowed));
      out.fixedIncrease = r2(out.expFixed - i.fixed);
      if (has(i.billedFixed)) {
        out.overFixed = r2(i.billedFixed - out.expFixed);
        out.billedPct = i.fixed > 0 ? i.billedFixed / i.fixed - 1 : null;
        out.annualFixed = r2(Math.max(out.overFixed, 0) * periods * units);
      }
    }
    if (has(i.mile)) {
      out.expMile = r4(i.mile * (1 + sm * allowed));
      if (has(i.billedMile)) {
        out.overMile = r4(i.billedMile - out.expMile);
        var miles = has(i.miles) ? i.miles : 0;
        out.annualMile = r2(Math.max(out.overMile, 0) * miles * 12 * units);
      }
    }
    out.annualTotal = r2((out.annualFixed || 0) + (out.annualMile || 0));
    out.compared = has(out.overFixed) || has(out.overMile);
    out.over = (has(out.overFixed) && out.overFixed > 0.004) || (has(out.overMile) && out.overMile > 0.00004);
    return out;
  };

  /* Invoice self-check: fixed charge against schedule, mileage arithmetic, billed miles against GPS */
  C.invoice = function (i) {
    var rows = [], over = 0, under = 0, question = 0, checked = 0;
    (i.units || []).forEach(function (u) {
      var row = { unit: u.unit || "", flags: [] };
      if (has(u.sched) && has(u.billed)) {
        checked++;
        row.fixedVar = r2(u.billed - u.sched);
        if (row.fixedVar > 0.004) { over += row.fixedVar; row.flags.push({ kind: "flag", text: "Fixed charge is " + row.fixedVar.toFixed(2) + " above the schedule" }); }
        else if (row.fixedVar < -0.004) { under += -row.fixedVar; row.flags.push({ kind: "soon", text: "Fixed charge is " + (-row.fixedVar).toFixed(2) + " below the schedule" }); }
        else row.flags.push({ kind: "ok", text: "Fixed charge matches the schedule" });
      }
      if (has(u.rate) && has(u.miles)) {
        row.expMileage = r2(u.rate * u.miles);
        if (has(u.mileCharge)) {
          checked++;
          row.mileVar = r2(u.mileCharge - row.expMileage);
          if (row.mileVar > 0.009) { over += row.mileVar; row.flags.push({ kind: "flag", text: "Mileage charge is " + row.mileVar.toFixed(2) + " more than miles × rate" }); }
          else if (row.mileVar < -0.009) { under += -row.mileVar; row.flags.push({ kind: "soon", text: "Mileage charge is " + (-row.mileVar).toFixed(2) + " less than miles × rate" }); }
          else row.flags.push({ kind: "ok", text: "Mileage math checks out" });
        }
      }
      if (has(u.gps) && has(u.miles) && u.gps > 0) {
        checked++;
        row.milesDiff = u.miles - u.gps;
        row.milesPct = row.milesDiff / u.gps;
        if (row.milesPct > 0.03) {
          row.milesCost = has(u.rate) ? r2(row.milesDiff * u.rate) : 0;
          question += row.milesCost;
          row.flags.push({ kind: "flag", text: "Billed " + Math.round(row.milesDiff).toLocaleString("en-US") + " more miles than your GPS shows (" + (row.milesPct * 100).toFixed(1) + "%)" });
        } else if (row.milesPct < -0.03) {
          row.flags.push({ kind: "soon", text: "Billed fewer miles than your GPS shows" });
        } else row.flags.push({ kind: "ok", text: "Billed miles agree with GPS" });
      }
      rows.push(row);
    });
    var extras = 0, extraRows = [];
    (i.extras || []).forEach(function (e) {
      if (!has(e.amount) || e.amount === 0) return;
      var kind = e.kind || "depends";
      if (kind !== "yours") extras += e.amount;
      extraRows.push({ name: e.name, amount: r2(e.amount), kind: kind });
    });
    var per = i.period === "week" ? 52 : 12;
    return { rows: rows, extraRows: extraRows, over: r2(over), under: r2(under), question: r2(question), extras: r2(extras),
             checked: checked, annualOver: r2(over * per), total: r2(over + question + extras), periods: per };
  };

  /* Lease quote comparison over a term, with an annual CPI assumption */
  C.quote = function (q, termMonths, annualMiles, cpiPct) {
    var fixedMonthly = (q.period === "week" ? q.fixed * 52 / 12 : q.fixed) || 0;
    var share = (has(q.share) ? q.share : 100) / 100;
    var esc = (has(cpiPct) ? cpiPct : 0) / 100;
    if (has(q.cap)) esc = Math.min(esc, q.cap / 100);
    var total = has(q.once) ? q.once : 0, years = [], fixedTotal = 0, mileTotal = 0;
    for (var m = 0; m < termMonths; m++) {
      var y = Math.floor(m / 12);
      var f = fixedMonthly * (1 + share * (Math.pow(1 + esc, y) - 1));
      var mi = (annualMiles / 12) * (q.mile || 0) * Math.pow(1 + esc, y);
      years[y] = (years[y] || 0) + f + mi;
      fixedTotal += f; mileTotal += mi;
    }
    total += fixedTotal + mileTotal;
    var miles = annualMiles * termMonths / 12;
    return { total: r2(total), fixedTotal: r2(fixedTotal), mileTotal: r2(mileTotal), years: years.map(r2),
             perMonth: r2(total / termMonths), perMile: miles > 0 ? r4(total / miles) : null,
             fixedAnnual: r2(fixedMonthly * 12), mile: q.mile || 0 };
  };
  C.quotes = function (i) {
    if (!has(i.term) || i.term <= 0 || !has(i.annualMiles)) return null;
    var a = C.quote(i.a, i.term, i.annualMiles, i.cpi), b = C.quote(i.b, i.term, i.annualMiles, i.cpi);
    var out = { a: a, b: b, diff: r2(Math.abs(a.total - b.total)), winner: a.total < b.total ? "a" : (b.total < a.total ? "b" : "tie") };
    var dr = b.mile - a.mile, df = a.fixedAnnual - b.fixedAnnual;
    out.breakeven = (Math.abs(dr) > 1e-9 && df / dr > 0) ? Math.round(df / dr) : null;
    return out;
  };

  /* Cost per mile */
  C.cpm = function (items, miles) {
    if (!has(miles) || miles <= 0) return null;
    var total = 0, rows = [];
    Object.keys(items).forEach(function (k) { var v = has(items[k]) ? items[k] : 0; total += v; rows.push({ key: k, amount: v, cpm: r4(v / miles) }); });
    var driver = has(items.driver) ? items.driver : 0;
    rows.forEach(function (r) { r.share = total > 0 ? r.amount / total : 0; });
    return { total: r2(total), cpm: r4(total / miles), cpmNoDriver: r4((total - driver) / miles), rows: rows, miles: miles };
  };

  /* Days between two ISO dates (b - a), calendar days */
  C.days = function (a, b) {
    var A = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
    var B = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
    return Math.round((B - A) / 86400000);
  };
  C.addMonths = function (iso, n) {
    var y = +iso.slice(0, 4), m = +iso.slice(5, 7) - 1 + n, d = +iso.slice(8, 10);
    var t = new Date(Date.UTC(y, m, 1));
    var last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
    t.setUTCDate(Math.min(d, last));
    return t.toISOString().slice(0, 10);
  };

  /* Turn-in planner */
  C.turnin = function (units, today) {
    var out = { rows: [], exposed: 0, inWindow: 0, past: 0 };
    (units || []).forEach(function (u) {
      if (!u.end || !/^\d{4}-\d{2}-\d{2}$/.test(u.end)) return;
      var d = C.days(today, u.end), stage;
      if (d < 0) { stage = "past"; out.past++; }
      else if (d <= 30) stage = "final";
      else if (d <= 60) stage = "repair";
      else if (d <= 90) stage = "inspect";
      else stage = "build";
      if (d >= 0 && d <= 90) { out.inWindow++; if (u.record !== "full") out.exposed++; }
      out.rows.push({ unit: u.unit || "Unit", end: u.end, days: d, stage: stage, record: u.record || "none" });
    });
    out.rows.sort(function (a, b) { return a.days - b.days; });
    return out;
  };

  /* DQ file checker */
  C.DQ_ITEMS = [
    { key: "app", who: "all", text: "Application for employment", rule: "49 CFR 391.21", when: "At hire" },
    { key: "mvr3", who: "all", text: "Motor vehicle record from each state licensed in during the prior 3 years", rule: "391.23(a)(1)", when: "Within 30 days of hire" },
    { key: "road", who: "all", text: "Road test certificate, or a copy of the CDL accepted in its place", rule: "391.31, 391.33", when: "Before driving" },
    { key: "med", who: "noncdl", text: "Medical examiner's certificate", rule: "391.43, 391.51(b)(7)", when: "At hire and each new exam" },
    { key: "registry", who: "noncdl", text: "Note that the examiner was on the National Registry", rule: "391.23(m)(1)", when: "With each certificate" },
    { key: "medmvr", who: "cdl", text: "Motor vehicle record showing current medical certification status", rule: "391.23(m)(2), 391.51(b)(7)", when: "At hire and after each new exam" },
    { key: "sph", who: "all", text: "Safety performance history requests to previous DOT employers (kept in the investigation file)", rule: "391.23(d), 391.53", when: "Within 30 days of hire" },
    { key: "chpre", who: "cdl", text: "Clearinghouse pre-employment full query", rule: "382.701(a)", when: "Before a safety-sensitive function" },
    { key: "datest", who: "cdl", text: "Pre-employment drug test result (or a documented exception)", rule: "382.301", when: "Before a safety-sensitive function" },
    { key: "policy", who: "cdl", text: "Signed receipt for the drug and alcohol policy", rule: "382.601(d)", when: "At hire" },
    { key: "consent", who: "cdl", text: "Driver's consent for Clearinghouse limited queries", rule: "382.703", when: "Before each limited query (may cover several years)" }
  ];
  C.dq = function (i) {
    var cdl = !!i.cdl, gaps = [], due = [], ok = 0, total = 0;
    C.DQ_ITEMS.forEach(function (it) {
      if (it.who === "cdl" && !cdl) return;
      if (it.who === "noncdl" && cdl) return;
      total++;
      if (i.items && i.items[it.key]) ok++; else gaps.push({ text: it.text, rule: it.rule, when: it.when });
    });
    function clock(label, rule, last) {
      total++;
      if (!last) { gaps.push({ text: label + ": no date on file", rule: rule, when: "Every 12 months" }); return; }
      var next = C.addMonths(last, 12), d = C.days(i.today, next);
      if (d < 0) gaps.push({ text: label + " is overdue by " + (-d) + " days", rule: rule, when: "Was due " + next });
      else { ok++; if (d <= 60) due.push({ text: label + " is due in " + d + " days", date: next }); }
    }
    clock("Annual motor vehicle record", "391.25(a)", i.dates && i.dates.mvr);
    clock("Annual review of the driving record", "391.25(c)", i.dates && i.dates.review);
    if (cdl) clock("Clearinghouse limited query", "382.701(b)", i.dates && i.dates.query);
    total++;
    var med = i.dates && i.dates.med;
    if (!med) gaps.push({ text: "Medical certification: no expiration date on file", rule: "391.45", when: "Up to 24 months" });
    else {
      var dm = C.days(i.today, med);
      if (dm < 0) gaps.push({ text: "Medical certification expired " + (-dm) + " days ago", rule: "391.45", when: "Expired " + med });
      else { ok++; if (dm <= 60) due.push({ text: "Medical certification expires in " + dm + " days", date: med }); }
    }
    return { gaps: gaps, due: due, ok: ok, total: total, pct: total ? ok / total : 0 };
  };

  /* Fuel tax: IFTA test, due dates, MCS-150 month */
  C.iftaNeeded = function (i) {
    var heavy = has(i.weight) && i.weight > 26000;
    var qualified = heavy || i.axles === "3";
    return { qualified: qualified, needed: qualified && i.multi === "yes", heavy: heavy };
  };
  C.shiftWeekend = function (d) {
    var day = d.getUTCDay();
    if (day === 6) d.setUTCDate(d.getUTCDate() + 2);
    if (day === 0) d.setUTCDate(d.getUTCDate() + 1);
    return d;
  };
  C.quarterDeadlines = function (today, n) {
    var y = +today.slice(0, 4), out = [];
    var defs = [[1, "Jan–Mar", 3, 30], [2, "Apr–Jun", 6, 31], [3, "Jul–Sep", 9, 31], [4, "Oct–Dec", 0, 31]];
    for (var yr = y - 1; yr <= y + 2 && out.length < n; yr++) {
      for (var k = 0; k < 4 && out.length < n; k++) {
        var q = defs[k], dueYear = q[0] === 4 ? yr + 1 : yr;
        var due = C.shiftWeekend(new Date(Date.UTC(dueYear, q[2], q[3])));
        var iso = due.toISOString().slice(0, 10);
        if (iso >= today) out.push({ label: "Q" + q[0] + " " + yr, period: q[1] + " " + yr, due: iso, days: C.days(today, iso) });
      }
    }
    return out;
  };
  C.mcs150 = function (usdot, today) {
    var s = String(usdot || "").replace(/\D/g, "");
    if (!s) return null;
    var last = +s.charAt(s.length - 1), prev = s.length > 1 ? +s.charAt(s.length - 2) : 0;
    var month = last === 0 ? 10 : last, odd = prev % 2 === 1;
    var y = +today.slice(0, 4), m = +today.slice(5, 7);
    var year = y;
    while ((year % 2 === 1) !== odd || (year === y && month < m)) year++;
    return { month: month, year: year, odd: odd };
  };

  /* Scorecard: answers are 2 (yes), 1 (partly), 0 (no) */
  C.score = function (answers, areas) {
    var out = { areas: [], total: 0, max: 0, answered: 0 };
    areas.forEach(function (a) {
      var s = 0, n = 0;
      a.q.forEach(function (key) { if (has(answers[key])) { s += +answers[key]; n++; } });
      out.areas.push({ key: a.key, name: a.name, score: s, max: a.q.length * 2, answered: n, pct: n ? s / (n * 2) : null });
      out.total += s; out.max += a.q.length * 2; out.answered += n;
    });
    out.pct = out.answered ? out.total / (out.answered * 2) : null;
    return out;
  };

  /* Audit value estimate */
  C.estimate = function (i) {
    if (!has(i.units) || !has(i.spend) || !has(i.pct)) return null;
    var monthly = i.units * i.spend;
    return { monthly: r2(monthly), annualSpend: r2(monthly * 12), annual: r2(monthly * 12 * i.pct / 100),
             perUnit: r2(i.spend * 12 * i.pct / 100), term: has(i.months) ? r2(monthly * i.months * i.pct / 100) : null };
  };

  if (typeof module !== "undefined" && module.exports) { module.exports = C; return; }
  root.ILCCalc = C;
  if (typeof document === "undefined") return;

  /* ================================================================ Part 2: pages */
  var ILC = root.ILC || {};
  var esc = ILC.esc || function (s) { return String(s); };
  function $(sel, el) { return (el || document).querySelector(sel); }
  function $$(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }
  function num(el) {
    if (!el) return null;
    var v = String(el.value || "").replace(/[$,%\s]/g, "");
    if (v === "") return null;
    var n = parseFloat(v);
    return isNaN(n) ? null : n;
  }
  function val(form, name) { return num(form.elements[name]); }
  function radio(form, name) { var el = form.querySelector('[name="' + name + '"]:checked'); return el ? el.value : null; }
  function money(n) { return (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function money0(n) { return (n < 0 ? "-$" : "$") + Math.round(Math.abs(n)).toLocaleString("en-US"); }
  function rate(n) { return "$" + n.toFixed(4); }
  function pct(n, d) { return (n * 100).toFixed(d === undefined ? 2 : d) + "%"; }
  function today() { var d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  function niceDate(iso) {
    var m = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return m[+iso.slice(5, 7) - 1] + " " + (+iso.slice(8, 10)) + ", " + iso.slice(0, 4);
  }
  function row(k, v, cls, sub) { return '<li' + (sub ? ' class="sub"' : "") + '><span class="k">' + k + '</span><span class="v' + (cls ? " " + cls : "") + '">' + v + "</span></li>"; }
  function panel(title, tag, inner) { return '<div class="panel"><div class="panel-head">' + title + (tag ? " <span>" + tag + "</span>" : "") + "</div>" + inner + "</div>"; }

  /* Remember what the visitor typed, on this device only */
  function save(name, form) {
    var data = {};
    $$("input, select, textarea", form).forEach(function (el) {
      if (!el.name || el.closest("[data-repeat]")) return;
      if (el.type === "radio") { if (el.checked) data[el.name] = el.value; }
      else if (el.type === "checkbox") data[el.name] = el.checked;
      else data[el.name] = el.value;
    });
    $$("[data-repeat]", form).forEach(function (rep) {
      data["__" + rep.getAttribute("data-repeat")] = $$("[data-row]", rep).map(function (r) {
        var o = {}; $$("[data-f]", r).forEach(function (el) { o[el.getAttribute("data-f")] = el.value; }); return o;
      });
    });
    if (ILC.local) ILC.local.set("ilc_tool_" + name, data);
  }
  function restore(name, form) {
    var data = ILC.local ? ILC.local.get("ilc_tool_" + name) : null;
    if (!data) return null;
    Object.keys(data).forEach(function (k) {
      if (k.indexOf("__") === 0) return;
      var els = form.querySelectorAll('[name="' + k + '"]');
      Array.prototype.forEach.call(els, function (el) {
        if (el.type === "radio") el.checked = el.value === data[k];
        else if (el.type === "checkbox") el.checked = !!data[k];
        else el.value = data[k];
      });
    });
    return data;
  }

  function actions(tool, type, label) {
    return '<div class="tool-actions">' +
      '<button class="btn btn-primary" type="button" data-act="send" data-type="' + type + '">' + label + "</button>" +
      '<button class="btn btn-quiet" type="button" data-act="copy">Copy summary</button>' +
      '<button class="btn btn-quiet" type="button" data-print hidden>Print</button>' +
      '<button class="btn btn-quiet" type="button" data-act="reset">Clear</button></div>' +
      '<p class="note">Your numbers stay in this browser. "' + label + '" opens a request with this summary attached, for you to review before anything is sent.</p>';
  }

  var TOOLS = {};

  /* ---------------------------------------------------------------- CPI rate checker */
  TOOLS.cpi = function (el, form, out) {
    function syncMode() {
      var m = radio(form, "mode") || "index";
      $$("[data-mode]", form).forEach(function (n) { n.hidden = n.getAttribute("data-mode") !== m; });
    }
    return function () {
      syncMode();
      var i = { mode: radio(form, "mode") || "index", period: radio(form, "period") || "month", fixed: val(form, "fixed"), mile: val(form, "mile"),
        base: val(form, "base"), now: val(form, "now"), pct: val(form, "pct"), shareFixed: val(form, "shareFixed"), shareMile: val(form, "shareMile"),
        cap: val(form, "cap"), decrease: form.elements.decrease.checked, units: val(form, "units"), miles: val(form, "miles"),
        billedFixed: val(form, "billedFixed"), billedMile: val(form, "billedMile") };
      var r = C.cpi(i), per = i.period === "week" ? "week" : "month";
      if (!r) {
        out.innerHTML = panel("What your lease allows", "", '<div class="verdict idle">Enter the two index values from your letter (or the percentage) to see the highest increase the clause allows.</div>');
        return "";
      }
      var rows = row("CPI change", pct(r.change)) +
        row("Increase the clause allows", pct(r.allowed) + (r.capped ? " (capped)" : "") + (r.floored ? " (no decrease)" : ""));
      var sum = ["CPI rate increase check", "CPI change: " + pct(r.change), "Allowed after cap: " + pct(r.allowed)];
      if (has(r.expFixed)) { rows += row("Highest new fixed charge", money(r.expFixed) + " / " + per) + row("Increase per unit", money(r.fixedIncrease) + " / " + per, "", true); sum.push("Current fixed: " + money(i.fixed) + " per " + per + "; highest allowed: " + money(r.expFixed)); }
      if (has(r.expMile)) { rows += row("Highest new mileage rate", rate(r.expMile) + " / mile"); sum.push("Current mileage rate: " + rate(i.mile) + "; highest allowed: " + rate(r.expMile)); }
      var verdict;
      if (!r.compared) verdict = '<div class="verdict idle">Add the new rate from the lessor\'s letter or your latest invoice to compare it.</div>';
      else if (r.over) {
        verdict = '<div class="verdict flag"><span>Billed above what these inputs allow</span><span class="big">' + money(r.annualTotal) + ' / year</span>' +
          "<small>" + (has(r.overFixed) && r.overFixed > 0 ? money(r.overFixed) + " per unit per " + per + " on the fixed charge" : "") +
          (has(r.overMile) && r.overMile > 0 ? (has(r.overFixed) && r.overFixed > 0 ? "; " : "") + rate(r.overMile) + " per mile" : "") +
          ", across " + r.units + (r.units === 1 ? " unit" : " units") + ".</small></div>";
        sum.push("Billed fixed: " + (has(i.billedFixed) ? money(i.billedFixed) : "n/a") + "; billed mileage rate: " + (has(i.billedMile) ? rate(i.billedMile) : "n/a"));
        sum.push("Above the allowed rate by about " + money(r.annualTotal) + " a year across " + r.units + " unit(s)");
      } else {
        verdict = '<div class="verdict ok"><span>At or below what these inputs allow</span><small>The billed rate is within the clause as you entered it. The five checks below still apply.</small></div>';
        sum.push("Billed rate is at or below the allowed rate");
      }
      if (has(r.billedPct)) rows += row("Increase the lessor applied", pct(r.billedPct), r.over ? "neg" : "");
      out.innerHTML = panel("What your lease allows", "From your inputs", '<ul class="panel-rows">' + rows + "</ul>" + verdict +
        '<p class="panel-note">Check the letter for five things: <mark>base month</mark>, the index series named in the lease, the effective date against your anniversary, the share of the charge that adjusts, and any cap or freeze.</p>') +
        actions("cpi", "cpi-letter-check", "Have ILC check the letter");
      return sum.join("\n");
    };
  };

  /* ---------------------------------------------------------------- Invoice self-check */
  TOOLS.invoice = function (el, form, out) {
    var charges = [];
    try { charges = JSON.parse($("#charge-data").textContent); } catch (e) { charges = []; }
    var unitsBox = $('[data-repeat="units"]', form), extrasBox = $('[data-repeat="extras"]', form), n = 0;
    function field(label, f, ph, pre) {
      n++;
      var id = "iv-" + f + "-" + n;
      return '<div class="field"><label for="' + id + '">' + label + "</label>" + (pre ? '<div class="affix"><span>' + pre + "</span>" : "") +
        '<input id="' + id + '" data-f="' + f + '" inputmode="decimal" placeholder="' + (ph || "") + '">' + (pre ? "</div>" : "") + "</div>";
    }
    function addUnit(d) {
      var div = document.createElement("div");
      div.className = "unit-card"; div.setAttribute("data-row", "");
      n++;
      div.innerHTML = '<button type="button" class="remove" data-remove>Remove</button><div class="unit-grid">' +
        '<div class="field"><label for="iv-unit-' + n + '">Unit</label><input id="iv-unit-' + n + '" data-f="unit" placeholder="2731"></div>' +
        field("Schedule fixed charge", "sched", "3410.00", "$") + field("Billed fixed charge", "billed", "3466.51", "$") +
        field("Rate per mile", "rate", "0.0921", "$") + field("Miles billed", "miles", "4812") + field("Mileage charge billed", "mileCharge", "443.19", "$") +
        field("Your GPS miles (optional)", "gps", "4790") + '</div><div class="unit-flags" data-flags></div>';
      unitsBox.appendChild(div);
      if (d) $$("[data-f]", div).forEach(function (i) { if (d[i.getAttribute("data-f")] != null) i.value = d[i.getAttribute("data-f")]; });
    }
    function addExtra(d) {
      var div = document.createElement("div");
      div.className = "unit-card"; div.setAttribute("data-row", "");
      n++;
      div.innerHTML = '<button type="button" class="remove" data-remove>Remove</button><div class="field-row">' +
        '<div class="field"><label for="iv-cat-' + n + '">Charge</label><select id="iv-cat-' + n + '" data-f="cat">' +
        charges.map(function (c, k) { return '<option value="' + k + '">' + esc(c.name) + "</option>"; }).join("") + "</select></div>" +
        field("Amount", "amount", "612.00", "$") + '</div><div class="unit-flags" data-flags></div>';
      extrasBox.appendChild(div);
      if (d) $$("[data-f]", div).forEach(function (i) { if (d[i.getAttribute("data-f")] != null) i.value = d[i.getAttribute("data-f")]; });
    }
    form.addEventListener("click", function (e) {
      var t = e.target;
      if (t.matches("[data-add-unit]")) { addUnit(); form.dispatchEvent(new Event("input")); }
      if (t.matches("[data-add-extra]")) { addExtra(); form.dispatchEvent(new Event("input")); }
      if (t.matches("[data-remove]")) { t.closest("[data-row]").remove(); form.dispatchEvent(new Event("input")); }
      if (t.matches("[data-example]")) {
        unitsBox.innerHTML = ""; extrasBox.innerHTML = "";
        addUnit({ unit: "2731", sched: "3410.00", billed: "3466.51", rate: "0.0921", miles: "4812", mileCharge: "443.19", gps: "4790" });
        addUnit({ unit: "2745", sched: "3288.00", billed: "3288.00", rate: "0.0921", miles: "5120", mileCharge: "471.55", gps: "4630" });
        var sub = 0, env = 0;
        charges.forEach(function (c, k) { if (/substitute/i.test(c.name)) sub = k; if (/environmental/i.test(c.name)) env = k; });
        addExtra({ cat: String(sub), amount: "612.00" }); addExtra({ cat: String(env), amount: "28.00" });
        form.dispatchEvent(new Event("input"));
      }
    });
    var saved = el._saved;
    if (saved && saved.__units && saved.__units.length) saved.__units.forEach(addUnit); else addUnit();
    if (saved && saved.__extras) saved.__extras.forEach(addExtra);
    var label = { ok: "ok", flag: "flag", soon: "soon" };
    return function () {
      var units = $$("[data-row]", unitsBox).map(function (r) {
        var o = {}; $$("[data-f]", r).forEach(function (i) { var f = i.getAttribute("data-f"); o[f] = f === "unit" ? i.value : num(i); }); return o;
      });
      var extras = $$("[data-row]", extrasBox).map(function (r) {
        var c = charges[+$('[data-f="cat"]', r).value] || {};
        return { name: c.name, kind: c.kind, check: c.check, amount: num($('[data-f="amount"]', r)) };
      });
      var res = C.invoice({ units: units, extras: extras, period: radio(form, "period") || "month" });
      $$("[data-row]", unitsBox).forEach(function (r, k) {
        var f = res.rows[k] ? res.rows[k].flags : [];
        $("[data-flags]", r).innerHTML = f.map(function (x) { return '<span class="pill ' + label[x.kind] + '">' + esc(x.text) + "</span>"; }).join("");
      });
      $$("[data-row]", extrasBox).forEach(function (r, k) {
        var e = extras[k];
        $("[data-flags]", r).innerHTML = e && e.check ? '<span class="pill k-' + e.kind + '">' + (e.kind === "covered" ? "Usually the lessor's cost" : e.kind === "yours" ? "Usually your cost" : "Depends on your schedule") + "</span> <span>" + esc(e.check) + "</span>" : "";
      });
      if (!res.checked && !res.extraRows.length) {
        out.innerHTML = panel("This statement", "", '<div class="verdict idle">Type in one unit from a statement, or load the example, to see the checks run.</div>');
        return "";
      }
      var rows = row("Billed above the schedule or the math", money(res.over), res.over > 0 ? "neg" : "") +
        row("Miles billed beyond your GPS", money(res.question), res.question > 0 ? "neg" : "") +
        row("Extra charges worth a question", money(res.extras), res.extras > 0 ? "neg" : "");
      if (res.under > 0) rows += row("Billed below the schedule", money(res.under), "pos");
      var verdict = res.total > 0
        ? '<div class="verdict flag"><span>Worth disputing or asking about</span><span class="big">' + money(res.total) + "</span><small>" +
          (res.over > 0 ? "If the fixed and mileage errors repeat every " + (res.periods === 52 ? "week" : "month") + ", that part alone is " + money(res.annualOver) + " a year. " : "") + "A question is not yet a credit: each item needs its document.</small></div>"
        : '<div class="verdict ok"><span>Nothing stands out in what you entered</span><small>That covers the lines you typed. Fees, taxes, tolls and units you have already returned are checked the same way.</small></div>';
      out.innerHTML = panel("This statement", res.checked + " checks run", '<ul class="panel-rows">' + rows + "</ul>" + verdict +
        '<p class="panel-note">Figures come only from what you typed. The <a href="' + ILC.url("/tools/lessor-charge-decoder/") + '">charge decoder</a> explains each extra line.</p>') +
        actions("invoice", "free-invoice-audit", "Send this for a free audit");
      var sum = ["Lease invoice self-check", "Billed above schedule or math: " + money(res.over), "Miles beyond GPS: " + money(res.question), "Extra charges to question: " + money(res.extras)];
      res.rows.forEach(function (r) { r.flags.forEach(function (f) { if (f.kind !== "ok") sum.push("Unit " + (r.unit || "?") + ": " + f.text); }); });
      res.extraRows.forEach(function (e) { sum.push(e.name + ": " + money(e.amount)); });
      return sum.join("\n");
    };
  };

  /* ---------------------------------------------------------------- Lease quote comparison */
  function lineChart(a, b, nameA, nameB, maxMiles, yourMiles) {
    var W = 520, H = 230, L = 58, R = 14, T = 12, B = 34, pts = 24, ya = [], yb = [], k;
    for (k = 0; k <= pts; k++) { var m = maxMiles * k / pts; ya.push(a.fixedAnnual + m * a.mile); yb.push(b.fixedAnnual + m * b.mile); }
    var all = ya.concat(yb), hi = Math.max.apply(null, all), lo = Math.min.apply(null, all);
    var step = Math.max(1000, Math.ceil((hi - lo) / 4 / 1000) * 1000);
    lo = Math.floor(lo / step) * step; hi = lo + step * Math.ceil((hi - lo) / step);
    if (hi === lo) hi = lo + step;
    function x(i) { return L + (W - L - R) * i / pts; }
    function xm(miles) { return L + (W - L - R) * miles / maxMiles; }
    function y(v) { return T + (H - T - B) * (1 - (v - lo) / (hi - lo)); }
    function path(arr) { return arr.map(function (v, i) { return (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); }).join(" "); }
    var grid = "", v;
    for (v = lo; v <= hi + 1; v += step) {
      grid += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '" stroke="#E4EAF3"/>' +
        '<text x="' + (L - 6) + '" y="' + (y(v) + 4).toFixed(1) + '" text-anchor="end">$' + Math.round(v / 1000) + "k</text>";
    }
    for (k = 0; k <= 4; k++) {
      grid += '<text x="' + x(pts * k / 4).toFixed(1) + '" y="' + (H - 12) + '" text-anchor="' + (k === 0 ? "start" : k === 4 ? "end" : "middle") + '">' + Math.round(maxMiles * k / 4 / 1000) + "k mi</text>";
    }
    var mark = "";
    if (yourMiles > 0 && yourMiles < maxMiles) {
      mark = '<line class="mark" x1="' + xm(yourMiles).toFixed(1) + '" x2="' + xm(yourMiles).toFixed(1) + '" y1="' + T + '" y2="' + (H - B) + '"/>' +
        '<text x="' + (xm(yourMiles) + 5).toFixed(1) + '" y="' + (T + 10) + '">your miles</text>';
    }
    return '<div class="chart"><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Year-one cost of each quote as annual miles rise">' + grid + mark +
      '<path d="' + path(ya) + '" fill="none" stroke="#1A4BD1" stroke-width="2.5"/><path d="' + path(yb) + '" fill="none" stroke="#C8322B" stroke-width="2.5"/></svg></div>' +
      '<div class="legend"><span><i></i>' + esc(nameA) + '</span><span><i class="b"></i>' + esc(nameB) + "</span><span>Year-one cost by annual miles per unit</span></div>";
  }
  TOOLS.quotes = function (el, form, out) {
    return function () {
      function q(p) { return { fixed: val(form, p + "_fixed"), period: radio(form, p + "_period") || "week", mile: val(form, p + "_mile"), share: val(form, p + "_share"), cap: val(form, p + "_cap"), once: val(form, p + "_once") }; }
      var i = { term: val(form, "term"), annualMiles: val(form, "annualMiles"), cpi: val(form, "cpi"), a: q("qa"), b: q("qb") };
      var nameA = form.elements.qa_name.value || "Quote A", nameB = form.elements.qb_name.value || "Quote B";
      if (!has(i.a.fixed) || !has(i.b.fixed)) {
        out.innerHTML = panel("Side by side", "", '<div class="verdict idle">Enter the fixed charge and mileage rate from each quote to compare them over the term.</div>');
        return "";
      }
      var r = C.quotes(i);
      if (!r) { out.innerHTML = panel("Side by side", "", '<div class="verdict idle">Add the term in months and the miles each unit runs in a year.</div>'); return ""; }
      var win = r.winner === "a" ? nameA : nameB;
      var rows = row(esc(nameA) + ": total over the term", money0(r.a.total)) + row("Per month", money0(r.a.perMonth), "", true) + row("Per mile", r.a.perMile != null ? rate(r.a.perMile) : "n/a", "", true) +
        row(esc(nameB) + ": total over the term", money0(r.b.total)) + row("Per month", money0(r.b.perMonth), "", true) + row("Per mile", r.b.perMile != null ? rate(r.b.perMile) : "n/a", "", true);
      var verdict = r.winner === "tie" ? '<div class="verdict idle">The two quotes cost the same at these miles.</div>'
        : '<div class="verdict ok"><span>' + esc(win) + " costs less at " + Math.round(i.annualMiles).toLocaleString("en-US") + ' miles a year</span><span class="big">' + money0(r.diff) + " per unit</span><small>over " + i.term + " months" +
          (r.breakeven ? ". The answer flips near " + r.breakeven.toLocaleString("en-US") + " miles a year." : ". At these rates it stays cheaper at any mileage.") + "</small></div>";
      var chartMax = Math.max(i.annualMiles * 1.6, (r.breakeven || 0) * 1.3, 20000);
      out.innerHTML = panel("Side by side", "Per unit, " + i.term + " months", '<ul class="panel-rows">' + rows + "</ul>" + verdict + lineChart(r.a, r.b, nameA, nameB, chartMax, i.annualMiles) +
        '<p class="panel-note">The rate is half the quote. Substitute terms, the CPI base month, what maintenance covers and turn-in language move real money too.</p>') +
        actions("quotes", "lease-quote-review", "Have ILC review the quotes");
      return ["Lease quote comparison (" + i.term + " months, " + Math.round(i.annualMiles) + " miles/yr, CPI " + (i.cpi || 0) + "%)",
        nameA + ": " + money0(r.a.total) + " total, " + (r.a.perMile != null ? rate(r.a.perMile) : "n/a") + " per mile",
        nameB + ": " + money0(r.b.total) + " total, " + (r.b.perMile != null ? rate(r.b.perMile) : "n/a") + " per mile",
        "Lower: " + (r.winner === "tie" ? "tie" : win + " by " + money0(r.diff) + " per unit") + (r.breakeven ? "; flips near " + r.breakeven + " miles/yr" : "")].join("\n");
    };
  };

  /* ---------------------------------------------------------------- Cost per mile */
  var CPM_KEYS = [["fixed", "Fixed lease charges"], ["mileage", "Mileage charges"], ["fuel", "Fuel"], ["maint", "Repairs, tires, damage"], ["tolls", "Tolls"], ["ins", "Insurance"], ["lic", "Licensing, permits, taxes"], ["driver", "Driver wages & benefits"], ["other", "Other"]];
  TOOLS.cpm = function (el, form, out) {
    function read(p) { var o = {}; CPM_KEYS.forEach(function (k) { o[k[0]] = val(form, p + "_" + k[0]); }); return o; }
    return function () {
      var cmp = form.elements.compare.checked;
      $$("[data-compare]", form).forEach(function (n) { n.hidden = !cmp; });
      var a = C.cpm(read("a"), val(form, "a_miles"));
      if (!a) { out.innerHTML = panel("Cost per mile", "", '<div class="verdict idle">Enter the miles for the period and at least one cost line.</div>'); return ""; }
      var b = cmp ? C.cpm(read("b"), val(form, "b_miles")) : null;
      var max = Math.max.apply(null, a.rows.map(function (r) { return r.cpm; }).concat(b ? b.rows.map(function (r) { return r.cpm; }) : [0])) || 1;
      var bars = CPM_KEYS.map(function (k, idx) {
        var ra = a.rows[idx], rb = b ? b.rows[idx] : null;
        if (!ra.amount && !(rb && rb.amount)) return "";
        return '<div class="bar-row"><span>' + k[1] + '</span><span><div class="track"><div class="fill" style="width:' + (ra.cpm / max * 100).toFixed(1) + '%"></div></div>' +
          (rb ? '<div class="track" style="margin-top:3px"><div class="fill alt" style="width:' + (rb.cpm / max * 100).toFixed(1) + '%"></div></div>' : "") +
          '</span><span class="num">' + rate(ra.cpm) + (rb ? "<br>" + rate(rb.cpm) : "") + "</span></div>";
      }).join("");
      var rows = row("Total cost", money0(a.total)) + row("Miles", Math.round(a.miles).toLocaleString("en-US")) + row("Cost per mile", rate(a.cpm));
      if (a.cpmNoDriver !== a.cpm) rows += row("Without the driver", rate(a.cpmNoDriver), "", true);
      var verdict = "", sum = ["Cost per mile: " + rate(a.cpm) + " on " + Math.round(a.miles) + " miles (" + money0(a.total) + ")"];
      if (b) {
        var d = b.cpm - a.cpm;
        rows += row("Scenario B cost per mile", rate(b.cpm), d > 0 ? "neg" : "pos");
        verdict = '<div class="verdict ' + (d > 0 ? "flag" : "ok") + '"><span>Scenario B is ' + rate(Math.abs(d)) + " per mile " + (d > 0 ? "more" : "less") + '</span><span class="big">' + money0(Math.abs(d) * a.miles) + "</span><small>at scenario A's miles for the same period</small></div>";
        sum.push("Scenario B: " + rate(b.cpm) + " per mile; difference " + rate(Math.abs(d)) + (d > 0 ? " more" : " less"));
      }
      a.rows.forEach(function (r, idx) { if (r.amount) sum.push(CPM_KEYS[idx][1] + ": " + rate(r.cpm) + " per mile"); });
      out.innerHTML = panel("Cost per mile", b ? "A in blue, B in grey" : "", '<ul class="panel-rows">' + rows + "</ul>" + verdict + '<div class="bars">' + bars + "</div>" +
        '<p class="panel-note">One period of one unit shows the shape. The same math across every unit and twelve months shows which trucks to replace first.</p>') +
        actions("cpm", "cost-analysis", "Ask ILC to run the fleet");
      return sum.join("\n");
    };
  };

  /* ---------------------------------------------------------------- Lessor charge decoder */
  TOOLS.decoder = function (el) {
    var q = $("#decoder-q", el), cards = $$(".charge", el), kind = "all", empty = $(".empty", el);
    function run() {
      var text = (q.value || "").toLowerCase().trim(), shown = 0;
      cards.forEach(function (c) {
        var ok = (kind === "all" || c.getAttribute("data-kind") === kind) && (!text || c.getAttribute("data-text").indexOf(text) !== -1 || c.textContent.toLowerCase().indexOf(text) !== -1);
        c.hidden = !ok; if (ok) shown++;
      });
      if (empty) empty.hidden = shown !== 0;
      $("#decoder-count", el).textContent = shown + (shown === 1 ? " charge" : " charges");
    }
    q.addEventListener("input", run);
    $$(".chip", el).forEach(function (chip) {
      chip.addEventListener("click", function () {
        kind = chip.getAttribute("data-kind");
        $$(".chip", el).forEach(function (c) { c.setAttribute("aria-pressed", String(c === chip)); });
        run();
      });
    });
    run();
    return null;
  };

  /* ---------------------------------------------------------------- Turn-in planner */
  var STAGES = {
    past: ["Lease end date has passed", "Confirm the unit's status with the lessor in writing. Holdover billing and turn-in charges both start from this date."],
    final: ["Final 30 days", "Final photo set, fuel and DEF level, clean-out, transponders and ELD removed, signed turn-in receipt with mileage."],
    repair: ["31 to 60 days", "Decide repair or accept on each item, get tire tread measured, schedule decal removal, line up the replacement or rental."],
    inspect: ["61 to 90 days", "Ask the lessor for a pre-return inspection in writing. Walk each unit yourself first and photograph every panel."],
    build: ["More than 90 days", "Build the record now: a dated photo set per unit every month, so damage can be dated when the bill arrives."]
  };
  TOOLS.turnin = function (el, form, out) {
    var box = $('[data-repeat="units"]', form), n = 0;
    function add(d) {
      n++;
      var div = document.createElement("div");
      div.className = "unit-card"; div.setAttribute("data-row", "");
      div.innerHTML = '<button type="button" class="remove" data-remove>Remove</button><div class="unit-grid">' +
        '<div class="field"><label for="ti-u-' + n + '">Unit</label><input id="ti-u-' + n + '" data-f="unit" placeholder="2731"></div>' +
        '<div class="field"><label for="ti-e-' + n + '">Lease end date</label><input id="ti-e-' + n + '" data-f="end" type="date"></div>' +
        '<div class="field"><label for="ti-r-' + n + '">Dated photo record</label><select id="ti-r-' + n + '" data-f="record"><option value="none">None</option><option value="some">Some photos</option><option value="full">Full set, dated</option></select></div></div>';
      box.appendChild(div);
      if (d) $$("[data-f]", div).forEach(function (i) { if (d[i.getAttribute("data-f")] != null) i.value = d[i.getAttribute("data-f")]; });
    }
    form.addEventListener("click", function (e) {
      if (e.target.matches("[data-add-unit]")) { add(); form.dispatchEvent(new Event("input")); }
      if (e.target.matches("[data-remove]")) { e.target.closest("[data-row]").remove(); form.dispatchEvent(new Event("input")); }
      if (e.target.matches("[data-example]")) {
        box.innerHTML = ""; var t = today();
        add({ unit: "2731", end: C.addMonths(t, 1).slice(0, 8) + "12", record: "none" }); add({ unit: "2745", end: C.addMonths(t, 2).slice(0, 8) + "20", record: "some" });
        add({ unit: "2752", end: C.addMonths(t, 3).slice(0, 8) + "05", record: "full" }); add({ unit: "2760", end: C.addMonths(t, 7).slice(0, 8) + "15", record: "none" });
        form.dispatchEvent(new Event("input"));
      }
    });
    var saved = el._saved;
    if (saved && saved.__units && saved.__units.length) saved.__units.forEach(add); else { add(); add(); }
    var rec = { none: ["flag", "No photos"], some: ["soon", "Some photos"], full: ["ok", "Full record"] };
    return function () {
      var units = $$("[data-row]", box).map(function (r) { var o = {}; $$("[data-f]", r).forEach(function (i) { o[i.getAttribute("data-f")] = i.value; }); return o; });
      var r = C.turnin(units, today());
      if (!r.rows.length) { out.innerHTML = panel("Your turn-in calendar", "", '<div class="verdict idle">Add a unit and its lease end date. The plan builds as you type.</div>'); return ""; }
      var list = r.rows.map(function (u) {
        return '<li><span class="u">' + esc(u.unit) + '</span><span class="d">' + niceDate(u.end) + " &middot; " + (u.days < 0 ? Math.abs(u.days) + " days past" : u.days + " days left") + " &middot; " + STAGES[u.stage][0] +
          '</span><span class="pill ' + rec[u.record][0] + '">' + rec[u.record][1] + "</span></li>";
      }).join("");
      var verdict = r.exposed
        ? '<div class="verdict flag"><span>Inside 90 days without a full photo record</span><span class="big">' + r.exposed + (r.exposed === 1 ? " unit" : " units") + "</span><small>These are the trucks where a damage charge would be your word against the lessor's.</small></div>"
        : '<div class="verdict ok"><span>No unit inside 90 days is missing its record</span><small>Keep the monthly photo set going until each truck is signed back in.</small></div>';
      var seen = {}, stages = "";
      r.rows.forEach(function (u) { if (seen[u.stage]) return; seen[u.stage] = 1; stages += '<div class="stage"><h3>' + STAGES[u.stage][0] + "</h3><p class=\"small\">" + STAGES[u.stage][1] + "</p></div>"; });
      out.innerHTML = panel("Your turn-in calendar", r.rows.length + (r.rows.length === 1 ? " unit" : " units"), '<ul class="timeline">' + list + "</ul>" + verdict) +
        '<div class="stage-list">' + stages + "</div>" + actions("turnin", "turn-in-bill-review", "Plan the turn-in with ILC");
      return ["Lease turn-in plan", r.inWindow + " unit(s) inside 90 days; " + r.exposed + " without a full photo record"].concat(
        r.rows.map(function (u) { return "Unit " + u.unit + ": ends " + u.end + " (" + u.days + " days), record: " + rec[u.record][1]; })).join("\n");
    };
  };

  /* ---------------------------------------------------------------- DQ file checker */
  TOOLS.dq = function (el, form, out) {
    var box = $("[data-dq-items]", form);
    function draw() {
      var cdl = radio(form, "cdl") !== "no";
      var keep = {};
      $$("input[type=checkbox]", box).forEach(function (c) { keep[c.name] = c.checked; });
      box.innerHTML = C.DQ_ITEMS.filter(function (it) { return it.who === "all" || (it.who === "cdl") === cdl; }).map(function (it) {
        return '<label class="check-row"><input type="checkbox" name="i_' + it.key + '"' + (keep["i_" + it.key] ? " checked" : "") + "><span><strong>" + it.text + '</strong><br><span class="muted">' + it.rule + " &middot; " + it.when + "</span></span></label>";
      }).join("");
      $$("[data-cdl-only]", form).forEach(function (n) { n.hidden = !cdl; });
    }
    draw();
    var saved = el._saved;
    if (saved) Object.keys(saved).forEach(function (k) { var c = form.elements[k]; if (c && c.type === "checkbox") c.checked = !!saved[k]; });
    $$('[name="cdl"]', form).forEach(function (r) { r.addEventListener("change", draw); });
    return function () {
      var items = {};
      $$("input[type=checkbox]", box).forEach(function (c) { items[c.name.slice(2)] = c.checked; });
      var cdl = radio(form, "cdl") !== "no";
      var r = C.dq({ cdl: cdl, items: items, today: today(), dates: { mvr: form.elements.d_mvr.value, review: form.elements.d_review.value, med: form.elements.d_med.value, query: form.elements.d_query.value } });
      var cls = r.pct >= 0.99 ? "ok" : (r.pct >= 0.7 ? "warn" : "flag");
      var gaps = r.gaps.map(function (g) { return "<li><b>" + esc(g.text) + "</b><small>" + esc(g.rule) + " &middot; " + esc(g.when) + "</small></li>"; }).join("");
      var due = r.due.map(function (g) { return "<li><b>" + esc(g.text) + "</b><small>" + niceDate(g.date) + "</small></li>"; }).join("");
      out.innerHTML = panel("This driver's file", cdl ? "CDL driver" : "Non-CDL driver",
        '<div class="verdict ' + cls + '"><span>' + r.ok + " of " + r.total + ' items in order</span><div class="meter ' + (cls === "ok" ? "" : cls === "warn" ? "mid" : "low") + '"><i style="width:' + Math.round(r.pct * 100) + '%"></i></div></div>' +
        (gaps ? '<ul class="gaps">' + gaps + "</ul>" : '<p class="panel-note">Nothing missing from what you ticked.</p>') +
        (due ? '<div class="verdict warn"><span>Coming due inside 60 days</span></div><ul class="gaps">' + due + "</ul>" : "") +
        '<p class="panel-note">A summary of 49 CFR Parts 391 and 382 for a single driver, not legal advice. Don\'t type names, license numbers or dates of birth here; the tool doesn\'t need them.</p>') +
        actions("dq", "dq-file-health-check", "Request a free file health check");
      return ["DQ file check (" + (cdl ? "CDL" : "non-CDL") + "): " + r.ok + " of " + r.total + " items in order"].concat(r.gaps.map(function (g) { return "Gap: " + g.text + " (" + g.rule + ")"; }), r.due.map(function (g) { return "Due soon: " + g.text; })).join("\n");
    };
  };

  /* ---------------------------------------------------------------- Fuel tax deadlines */
  TOOLS.fuel = function (el, form, out) {
    var M = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    return function () {
      var t = today(), w = val(form, "weight"), tractor = radio(form, "tractor") === "yes";
      var ifta = C.iftaNeeded({ weight: w, axles: radio(form, "axles") || "2", multi: radio(form, "multi") || "no" });
      var dl = C.quarterDeadlines(t, 4);
      var v = ifta.needed ? '<div class="verdict warn"><span>These trucks need IFTA</span><small>Qualified vehicles running in more than one member jurisdiction need a license, decals and a return every quarter, even a quarter with no miles.</small></div>'
        : (ifta.qualified ? '<div class="verdict ok"><span>Qualified vehicles, single state</span><small>IFTA applies once they cross a state or provincial line. A temporary permit covers an occasional trip.</small></div>'
          : '<div class="verdict ok"><span>Below the IFTA threshold as entered</span><small>Two axles and 26,000 pounds or less, alone or in combination, is not a qualified vehicle.</small></div>');
      var states = [], sum = ["Fuel tax check: IFTA " + (ifta.needed ? "needed" : "not needed as entered")];
      function st(name, on, text) { if (form.elements[name] && form.elements[name].checked) { states.push("<li><b>" + text[0] + '</b> <span class="pill ' + (on ? "soon" : "na") + '">' + (on ? "Likely applies" : "Likely not at this weight") + "</span><small>" + text[1] + "</small></li>"); sum.push(text[0] + ": " + (on ? "likely applies" : "likely not")); } }
      st("s_ny", has(w) && w > 18000, ["New York highway use tax (HUT)", "Trucks and tractors over 18,000 pounds gross weight need a certificate and decal. Most carriers file quarterly, due the last day of the month after the quarter."]);
      st("s_ky", has(w) && w >= 60000, ["Kentucky weight distance tax (KYU)", "Combined licensed weight of 60,000 pounds or more. Quarterly return on Kentucky miles."]);
      st("s_nm", has(w) && w > 26000, ["New Mexico weight distance tax", "Declared gross weight over 26,000 pounds. Quarterly return on New Mexico miles."]);
      st("s_or", has(w) && w > 26000, ["Oregon weight-mile tax", "Over 26,000 pounds. Oregon taxes miles in place of diesel fuel tax, so it runs outside IFTA."]);
      st("s_ct", tractor && has(w) && w >= 26000, ["Connecticut highway use fee", "Tractor-trailer combinations (FHWA classes 8 to 13) at 26,000 pounds or more. Quarterly since late 2023, due the last day of the month after the quarter."]);
      var list = dl.map(function (d) { return "<li><b>" + d.label + " (" + d.period + ")</b><small>Due " + niceDate(d.due) + " &middot; " + d.days + " days</small></li>"; }).join("");
      var mcs = C.mcs150(form.elements.usdot.value, t), mhtml = "";
      if (mcs) {
        mhtml = '<ul class="panel-rows">' + row("Next MCS-150 biennial update", M[mcs.month - 1] + " " + mcs.year) + row("Your cycle", "Every " + (mcs.odd ? "odd" : "even") + "-numbered year", "", true) + "</ul>" +
          '<p class="panel-note">Updates are filed in FMCSA\'s Motus registration system. FMCSA paused enforcement of updates due on or after June 1, 2026 during the changeover; confirm the current status on fmcsa.dot.gov before relying on it.</p>';
        sum.push("MCS-150 update: " + M[mcs.month - 1] + " " + mcs.year);
      }
      out.innerHTML = panel("Your fuel tax calendar", "As of " + niceDate(t), v + '<ul class="gaps">' + list + "</ul>" +
        (states.length ? '<div class="verdict idle"><span><strong>State returns on top of IFTA</strong></span></div><ul class="gaps">' + states.join("") + "</ul>" : "") + mhtml +
        '<p class="panel-note">IFTA due dates move to the next business day when they land on a weekend or holiday; holidays are not adjusted here. Thresholds are summaries. Confirm with each state before you rely on them.</p>') +
        actions("fuel", "fuel-tax-handoff", "Hand the filings to ILC");
      dl.forEach(function (d) { sum.push(d.label + " due " + d.due); });
      return sum.join("\n");
    };
  };

  /* ---------------------------------------------------------------- Fleet lease scorecard */
  var AREAS = [
    { key: "billing", name: "Billing", q: ["q1", "q2", "q3"], fix: ["Check every invoice against the schedule before it is paid", "/services/invoice-auditing/"] },
    { key: "contract", name: "Contract", q: ["q4", "q5", "q6"], fix: ["Get the schedules and the CPI clause in front of someone who reads them for a living", "/services/lease-negotiation/"] },
    { key: "turnin", name: "Turn-in", q: ["q7", "q8", "q9"], fix: ["Start a dated photo record on every unit now", "/services/fleet-record-program/"] },
    { key: "dot", name: "DOT files", q: ["q10", "q11", "q12"], fix: ["Run one list of every driver's four dates", "/services/dot-compliance/"] },
    { key: "fuel", name: "Fuel tax & data", q: ["q13", "q14", "q15"], fix: ["Reconcile telematics miles to fuel and tolls each month", "/services/toll-fuel-reconciliation/"] }
  ];
  TOOLS.score = function (el, form, out) {
    return function () {
      var ans = {};
      AREAS.forEach(function (a) { a.q.forEach(function (k) { var v = radio(form, k); if (v !== null) ans[k] = +v; }); });
      var r = C.score(ans, AREAS);
      if (!r.answered) { out.innerHTML = panel("Your scorecard", "", '<div class="verdict idle">Answer the questions on the left. The score builds as you go, and nothing is sent anywhere.</div>'); return ""; }
      var bars = r.areas.map(function (a) {
        if (a.pct === null) return '<div class="bar-row"><span>' + a.name + '</span><span class="muted">not answered</span><span></span></div>';
        var c = a.pct >= 0.8 ? "" : (a.pct >= 0.5 ? " mid" : " low");
        return '<div class="bar-row"><span>' + a.name + '</span><span><div class="meter' + c + '"><i style="width:' + Math.max(4, Math.round(a.pct * 100)) + '%"></i></div></span><span class="num">' + a.score + " / " + (a.answered * 2) + "</span></div>";
      }).join("");
      var weak = r.areas.filter(function (a) { return a.pct !== null && a.pct < 0.8; }).sort(function (a, b) { return a.pct - b.pct; }).slice(0, 3);
      var fixes = weak.map(function (a) { var f = AREAS.filter(function (x) { return x.key === a.key; })[0].fix; return '<li><b>' + a.name + ':</b> ' + f[0] + '. <a href="' + ILC.url(f[1]) + '">How ILC does it</a></li>'; }).join("");
      var grade = r.pct >= 0.85 ? ["ok", "In good shape"] : (r.pct >= 0.6 ? ["warn", "Gaps worth closing"] : ["flag", "Exposed in several places"]);
      out.innerHTML = panel("Your scorecard", r.answered + " of 15 answered", '<div class="verdict ' + grade[0] + '"><span>' + grade[1] + '</span><span class="big">' + r.total + " / " + (r.answered * 2) + '</span></div><div class="bars">' + bars + "</div>" +
        (fixes ? '<ul class="gaps">' + fixes + "</ul>" : '<p class="panel-note">Every area scores well. A free audit of three months of invoices is the fastest way to confirm it.</p>')) +
        actions("score", "general", "Talk through the results");
      return ["Fleet lease scorecard: " + r.total + " of " + (r.answered * 2)].concat(r.areas.map(function (a) { return a.name + ": " + (a.pct === null ? "not answered" : a.score + " of " + a.answered * 2); })).join("\n");
    };
  };

  /* ---------------------------------------------------------------- Audit value estimator */
  TOOLS.estimate = function (el, form, out) {
    var known = (root.ILC_CONFIG || {}).typicalErrorPct;
    return function () {
      var p = val(form, "pct");
      $("#est-pct-out", form).textContent = (p === null ? 0 : p).toFixed(1) + "%";
      var r = C.estimate({ units: val(form, "units"), spend: val(form, "spend"), pct: p, months: val(form, "months") });
      if (!r) { out.innerHTML = panel("What that could be worth", "", '<div class="verdict idle">Enter your unit count and what an average unit costs per month from the lessor.</div>'); return ""; }
      var rows = row("Lessor spend per year", money0(r.annualSpend)) + row("At your assumption of " + p.toFixed(1) + "%", money0(r.annual) + " / year") + row("Per unit", money0(r.perUnit) + " / year", "", true);
      if (r.term !== null) rows += row("Over the months left on the leases", money0(r.term));
      out.innerHTML = panel("What that could be worth", "Your assumption, your numbers", '<ul class="panel-rows">' + rows + '</ul><div class="verdict warn"><span>Billing errors at this rate</span><span class="big">' + money0(r.annual) + " / year</span><small>An estimate from a percentage you chose, not a finding.</small></div>" +
        '<p class="panel-note">' + (known ? "Across ILC's own audits the share billed in error has averaged about " + known + "%. " : "We don't publish an average error rate, because client figures stay private. ") + "The free audit replaces the assumption with your real number.</p>") +
        actions("estimate", "free-invoice-audit", "Replace the guess with an audit");
      return ["Audit value estimate", "Lessor spend per year: " + money0(r.annualSpend), "Assumed share billed in error: " + p.toFixed(1) + "%", "Estimate: " + money0(r.annual) + " per year"].join("\n");
    };
  };

  /* ---------------------------------------------------------------- start-up */
  $$("[data-tool]").forEach(function (el) {
    var name = el.getAttribute("data-tool"), make = TOOLS[name];
    if (!make) return;
    var form = $("form", el), out = $(".tool-out", el);
    if (form) { el._saved = restore(name, form); form.addEventListener("submit", function (e) { e.preventDefault(); }); }
    var render = make(el, form, out);
    if (!render) return;
    function run() {
      var summary = "";
      try { summary = render() || ""; } catch (e) { out.innerHTML = '<div class="panel"><div class="verdict idle">That input could not be read. Check the numbers and try again.</div></div>'; }
      el._summary = summary;
      $$("[data-print]", out).forEach(function (b) { var framed = false; try { framed = window.self !== window.top; } catch (x) { framed = true; } b.hidden = framed; b.onclick = function () { try { window.print(); } catch (x) { /* unavailable */ } }; });
      $$("[data-act]", out).forEach(function (b) { b.disabled = !summary && b.getAttribute("data-act") !== "reset"; });
    }
    form.addEventListener("input", function () { run(); save(name, form); });
    form.addEventListener("change", function () { run(); save(name, form); });
    out.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]");
      if (!b) return;
      var act = b.getAttribute("data-act");
      if (act === "copy") ILC.copy(el._summary + "\n\nFrom the free tools at independentleaseconsultants.com", b);
      if (act === "send") ILC.handoff(b.getAttribute("data-type"), name, el._summary);
      if (act === "reset") { if (ILC.local) ILC.local.del("ilc_tool_" + name); form.reset(); $$("[data-repeat]", form).forEach(function (r) { r.innerHTML = ""; }); window.location.reload(); }
    });
    run();
    if (ILC.track) form.addEventListener("change", function once() { ILC.track("Tool used", { tool: name }); form.removeEventListener("change", once); });
  });
})(typeof window !== "undefined" ? window : globalThis);
