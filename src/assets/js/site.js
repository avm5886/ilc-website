/* Independent Lease Consultants: site behaviour (no dependencies) */
(function () {
  "use strict";

  var cfg = window.ILC_CONFIG || {};
  var ROOT = window.ILC_ROOT || "/";
  var PREVIEW = !!window.ILC_PREVIEW;
  var loadedAt = Date.now();
  var ILC = (window.ILC = window.ILC || {});

  /* ---------- Small helpers shared with tools.js and request.js ---------- */
  ILC.url = function (path) {
    if (!PREVIEW) return path;
    var m = path.match(/^([^#?]*)(.*)$/);
    var p = m[1].replace(/^\//, "");
    if (p === "" || /\/$/.test(p)) p += "index.html";
    return ROOT + p + m[2];
  };
  function storage(kind) {
    var mem = {};
    function box() { try { return window[kind]; } catch (e) { return null; } }
    return {
      get: function (k) { try { var v = box().getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return mem[k] || null; } },
      set: function (k, v) { mem[k] = v; try { box().setItem(k, JSON.stringify(v)); } catch (e) { /* keep in memory */ } },
      del: function (k) { delete mem[k]; try { box().removeItem(k); } catch (e) { /* nothing to remove */ } }
    };
  }
  ILC.session = storage("sessionStorage");
  ILC.local = storage("localStorage");
  ILC.esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  ILC.ref = function () {
    var d = new Date(), a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", s = "";
    for (var i = 0; i < 4; i++) s += a.charAt(Math.floor(Math.random() * a.length));
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return "ILC-" + String(d.getFullYear()).slice(2) + p(d.getMonth() + 1) + p(d.getDate()) + "-" + s;
  };
  ILC.track = function (name, props) {
    try { if (window.plausible) window.plausible(name, { props: props || {} }); } catch (e) { /* analytics is optional */ }
  };
  ILC.copy = function (text, btn) {
    function done(ok) {
      if (!btn) return;
      var old = btn.textContent;
      btn.textContent = ok ? "Copied" : "Select and copy below";
      setTimeout(function () { btn.textContent = old; }, 2200);
    }
    try {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); ILC.showCopyBox(text, btn); });
    } catch (e) { done(false); ILC.showCopyBox(text, btn); }
  };
  ILC.showCopyBox = function (text, near) {
    if (!near || !near.parentNode) return;
    var box = near.parentNode.parentNode.querySelector(".copy-box");
    if (!box) {
      box = document.createElement("textarea");
      box.className = "copy-box sent-summary";
      box.setAttribute("readonly", "readonly");
      box.setAttribute("aria-label", "Summary to copy");
      box.style.width = "100%";
      box.rows = 8;
      near.parentNode.parentNode.appendChild(box);
    }
    box.value = text;
    box.focus();
    box.select();
  };
  /* A tool hands its numbers to the request desk */
  ILC.handoff = function (type, tool, summary) {
    ILC.session.set("ilc_tool", { type: type, tool: tool, text: summary, at: new Date().toISOString() });
    ILC.track("Tool handoff", { tool: tool, type: type });
    window.location.href = ILC.url("/request/#" + type);
  };

  /* ---------- First touch: where this visitor came from (kept on this device only until they file a request) ---------- */
  (function () {
    if (ILC.local.get("ilc_touch")) return;
    var q;
    try { q = new URLSearchParams(location.search); } catch (e) { q = null; }
    var ref = "";
    try { ref = document.referrer ? new URL(document.referrer).hostname : ""; } catch (e) { ref = ""; }
    if (ref && ref === location.hostname) ref = "";
    ILC.local.set("ilc_touch", {
      landing: location.pathname,
      referrer: ref,
      source: q ? q.get("utm_source") || "" : "",
      medium: q ? q.get("utm_medium") || "" : "",
      campaign: q ? q.get("utm_campaign") || "" : "",
      first_seen: new Date().toISOString().slice(0, 10)
    });
  })();

  /* ---------- Mobile navigation ---------- */
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.getElementById("site-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", String(!open));
      document.body.classList.toggle("nav-open", !open);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && document.body.classList.contains("nav-open")) {
        toggle.setAttribute("aria-expanded", "false");
        document.body.classList.remove("nav-open");
        toggle.focus();
      }
    });
  }
  document.querySelectorAll(".menu-toggle").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var li = btn.closest(".has-menu");
      var open = btn.getAttribute("aria-expanded") === "true";
      btn.setAttribute("aria-expanded", String(!open));
      li.classList.toggle("menu-open", !open);
    });
  });

  /* ---------- Current year, optional booking link, print buttons ---------- */
  document.querySelectorAll("[data-year]").forEach(function (el) { el.textContent = String(new Date().getFullYear()); });
  document.querySelectorAll("[data-booking]").forEach(function (el) {
    if (cfg.bookingUrl) { el.setAttribute("href", cfg.bookingUrl); el.hidden = false; } else { el.hidden = true; }
  });
  var framed = false;
  try { framed = window.self !== window.top; } catch (e) { framed = true; }
  document.querySelectorAll("[data-print]").forEach(function (el) {
    if (framed) { el.hidden = true; return; }
    el.addEventListener("click", function () { try { window.print(); } catch (e) { /* not available here */ } });
  });

  /* ---------- Optional analytics (off until a key is set in site.json) ---------- */
  if (!PREVIEW && cfg.analytics) {
    var s;
    if (cfg.analytics.plausibleDomain) {
      s = document.createElement("script");
      s.defer = true; s.src = "https://plausible.io/js/script.js";
      s.setAttribute("data-domain", cfg.analytics.plausibleDomain);
      document.head.appendChild(s);
    }
    if (cfg.analytics.cloudflareToken) {
      s = document.createElement("script");
      s.defer = true; s.src = "https://static.cloudflareinsights.com/beacon.min.js";
      s.setAttribute("data-cf-beacon", JSON.stringify({ token: cfg.analytics.cloudflareToken }));
      document.head.appendChild(s);
    }
  }

  /* ---------- Forms ---------- */
  /* Preselect <select data-param="x"> from ?x=... or #x-value */
  var params;
  try { params = new URLSearchParams(location.search); } catch (e) { params = null; }
  document.querySelectorAll("select[data-param]").forEach(function (sel) {
    var key = sel.getAttribute("data-param");
    var v = params && params.get(key);
    if (!v && location.hash.indexOf("#" + key + "-") === 0) v = location.hash.slice(key.length + 2);
    if (v && sel.querySelector('option[value="' + v.replace(/"/g, "") + '"]')) sel.value = v;
  });

  function serialize(form) {
    var data = {};
    new FormData(form).forEach(function (v, k) {
      if (k === "_gotcha" || typeof v !== "string") return;
      v = v.trim();
      if (!v) return;
      data[k] = data[k] ? data[k] + ", " + v : v;
    });
    return data;
  }

  function setStatus(form, kind, message) {
    var box = form.querySelector(".form-status");
    if (!box) return;
    box.className = "form-status is-" + kind;
    box.innerHTML = message;
    box.setAttribute("tabindex", "-1");
    box.focus();
  }

  function readable(data) {
    var lines = [];
    Object.keys(data).forEach(function (k) {
      if (k.charAt(0) === "_") return;
      lines.push(k.replace(/_/g, " ") + ": " + data[k]);
    });
    return lines.join("\n");
  }

  function nextSteps(meta) {
    var link = (cfg.uploadLinks || {})[meta.upload || "default"] || (cfg.uploadLinks || {})["default"] || "";
    var html = "";
    if (meta.upload) {
      html += link
        ? '<p><a class="btn btn-primary" href="' + ILC.esc(link) + '" rel="noopener">Upload files securely</a></p>' +
          '<p class="small">Put your reference in the file names if you can. Files go straight into a folder only ILC can open.</p>'
        : "<p>We'll send a private upload link with our reply, so nothing sensitive travels by email.</p>";
    }
    return html;
  }

  function confirmHtml(meta, data, how) {
    var promise = meta.thanks || (cfg.replyPromise ? "We reply within " + cfg.replyPromise + "." : "We'll reply by email.");
    var head = how === "preview"
      ? "<strong>Preview only: nothing was sent.</strong> Once the site is live this is what the visitor sees, and the request below lands on the front desk board."
      : "<strong>Request filed.</strong> " + promise;
    return head +
      '<div class="ref-box"><span class="small muted">Your reference</span><div class="ref">' + ILC.esc(meta.ref) + "</div>" +
      '<span class="small">Quote it if you ' + (cfg.phoneDisplay ? 'call <a href="' + ILC.esc(cfg.phoneHref) + '">' + ILC.esc(cfg.phoneDisplay) + "</a> or " : "") + "email " +
      '<a href="mailto:' + ILC.esc(cfg.fallbackEmail) + '">' + ILC.esc(cfg.fallbackEmail) + "</a>.</span></div>" +
      nextSteps(meta) +
      (how === "preview" ? '<div class="sent-summary">' + ILC.esc(readable(data)) + "</div>" : "");
  }

  /* Refuse identifiers we never want in a web form */
  function sensitive(data) {
    var bad = /\b\d{3}-\d{2}-\d{4}\b|\bssn\b\s*[:#]?\s*\d|\bsocial security (number|no\.?)\s*[:#]?\s*\d/i;
    return Object.keys(data).some(function (k) { return k.charAt(0) !== "_" && bad.test(String(data[k])); });
  }

  ILC.submit = function (form, meta) {
    meta = meta || {};
    var honey = form.querySelector("[name=_gotcha]");
    if (honey && honey.value) return;
    if (!form.checkValidity()) { form.reportValidity(); return; }
    var data = serialize(form);
    if (sensitive(data)) {
      setStatus(form, "error", "<strong>Please take out the Social Security number.</strong> We never collect SSNs, dates of birth or license numbers through this site. Send the request without it and we'll arrange a secure way to share anything sensitive.");
      return;
    }
    if (Date.now() - loadedAt < 2500) { loadedAt = 0; setStatus(form, "info", "One more click: press the button again to send."); return; }

    meta.ref = meta.ref || ILC.ref();
    meta.type = meta.type || form.getAttribute("data-form") || "website";
    meta.queue = meta.queue || form.getAttribute("data-queue") || "general";
    meta.audience = meta.audience || form.getAttribute("data-audience") || "prospect";
    meta.upload = meta.upload || form.getAttribute("data-upload") || "";
    meta.thanks = meta.thanks || form.getAttribute("data-thanks") || "";
    var touch = ILC.local.get("ilc_touch") || {};
    var tool = ILC.session.get("ilc_tool");
    data._ref = meta.ref;
    data._type = meta.type;
    data._label = meta.label || meta.type;
    data._queue = meta.queue;
    data._audience = meta.audience;
    data._page = location.pathname;
    data._submitted = new Date().toISOString();
    data._landing = touch.landing || "";
    data._referrer = touch.referrer || "";
    data._utm_source = touch.source || "";
    data._utm_medium = touch.medium || "";
    data._utm_campaign = touch.campaign || "";
    if (tool && form.hasAttribute("data-attach-tool") && !form.querySelector("[data-tool-off]")) {
      data.tool_used = tool.tool;
      data.tool_summary = tool.text;
    }

    function finish(how) {
      form.querySelectorAll(".form-fields").forEach(function (el) { el.hidden = true; });
      setStatus(form, how === "preview" ? "info" : "ok", confirmHtml(meta, data, how));
      ILC.session.del("ilc_tool");
      ILC.track("Request filed", { type: meta.type, audience: meta.audience });
      try { form.dispatchEvent(new CustomEvent("ilc:filed", { bubbles: true, detail: meta })); } catch (e) { /* older browsers */ }
    }

    /* The private preview never sends anything, whether or not an endpoint is set. */
    if (PREVIEW) { finish("preview"); return; }
    var endpoint = cfg.formEndpoint;
    if (!endpoint) {
      var subject = "Website request " + meta.ref + ": " + data._label;
      var href = "mailto:" + cfg.fallbackEmail + "?subject=" + encodeURIComponent(subject) +
        "&body=" + encodeURIComponent("Reference: " + meta.ref + "\n" + readable(data));
      setStatus(form, "info",
        "<strong>Almost there.</strong> Your email program should open with everything filled in (reference " + ILC.esc(meta.ref) + "). " +
        'If it doesn\'t, <a href="' + href + '">click here</a>, or email <a href="mailto:' + cfg.fallbackEmail + '">' + cfg.fallbackEmail +
        "</a>" + (cfg.phoneDisplay ? " or call " + ILC.esc(cfg.phoneDisplay) : "") + ".");
      window.location.href = href;
      return;
    }

    var btn = form.querySelector("[type=submit]");
    if (btn) { btn.disabled = true; btn.dataset.label = btn.textContent; btn.textContent = "Sending…"; }
    var body = new FormData();
    Object.keys(data).forEach(function (k) { body.append(k, data[k]); });
    var opts = { method: "POST", body: body };
    if (cfg.endpointNoCors) opts.mode = "no-cors";
    fetch(endpoint, opts).then(function (r) {
      if (!cfg.endpointNoCors && !r.ok) throw new Error("HTTP " + r.status);
      finish("sent");
    }).catch(function () {
      setStatus(form, "error",
        "<strong>That didn't go through.</strong> Nothing was lost on your side. Please try again, " +
        (cfg.phoneDisplay ? 'call <a href="' + ILC.esc(cfg.phoneHref) + '">' + ILC.esc(cfg.phoneDisplay) + "</a>, " : "") + "or email " +
        '<a href="mailto:' + cfg.fallbackEmail + '">' + cfg.fallbackEmail + "</a> and mention reference " + ILC.esc(meta.ref) + ".");
    }).then(function () {
      if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label; }
    });
  };

  document.querySelectorAll("form[data-form]").forEach(function (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      ILC.submit(form, { label: form.getAttribute("data-label") || "" });
    });
  });

  /* Newsletter sign-up and other one-field forms use the same path */

  /* ---------- Hero statement: one orchestrated reveal ---------- */
  var stmt = document.querySelector(".stmt");
  if (stmt && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    requestAnimationFrame(function () { stmt.classList.add("is-live"); });
  } else if (stmt) {
    stmt.classList.add("is-live", "no-motion");
  }
})();
