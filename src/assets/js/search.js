/* Independent Lease Consultants: site search over the index build.py writes (search-index.json). */
(function () {
  "use strict";
  var ILC = window.ILC || {};
  var box = document.getElementById("search-q"), list = document.getElementById("search-results"), note = document.getElementById("search-note");
  if (!box || !list) return;
  var index = null;
  function score(p, words) {
    var s = 0, t = p.t.toLowerCase(), h = p.h.toLowerCase(), d = p.d.toLowerCase(), x = p.x.toLowerCase();
    for (var i = 0; i < words.length; i++) {
      var w = words[i], hit = 0;
      if (t.indexOf(w) !== -1) hit += 8;
      if (h.indexOf(w) !== -1) hit += 4;
      if (d.indexOf(w) !== -1) hit += 3;
      if (x.indexOf(w) !== -1) hit += 1;
      if (!hit) return 0;
      s += hit;
    }
    return s;
  }
  function run() {
    var q = box.value.toLowerCase().trim();
    if (!index) return;
    if (q.length < 2) { list.innerHTML = ""; note.textContent = "Type two or more letters."; return; }
    var words = q.split(/\s+/);
    var hits = index.map(function (p) { return { p: p, s: score(p, words) }; }).filter(function (r) { return r.s > 0; })
      .sort(function (a, b) { return b.s - a.s; }).slice(0, 20);
    note.textContent = hits.length ? hits.length + (hits.length === 1 ? " page" : " pages") : "Nothing matched. Try a shorter word, or ask us directly.";
    list.innerHTML = hits.map(function (r) {
      return '<li><a href="' + ILC.url(r.p.u) + '">' + ILC.esc(r.p.t) + "</a><p>" + ILC.esc(r.p.d) + "</p></li>";
    }).join("");
  }
  fetch((window.ILC_ROOT || "/") + "search-index.json").then(function (r) { return r.json(); }).then(function (j) {
    index = j; run();
  }).catch(function () { note.textContent = "Search is unavailable right now. The menu and the footer list every page."; });
  box.addEventListener("input", run);
  var form = box.closest("form");
  if (form) form.addEventListener("submit", function (e) { e.preventDefault(); run(); });
})();
