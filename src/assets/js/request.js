/* Independent Lease Consultants: the request desk.
 * One page, one form, one reference number per request. The list of request types and
 * their fields comes from src/data/requests.json, embedded in the page at build time.
 */
(function () {
  "use strict";
  var ILC = window.ILC || {};
  var esc = ILC.esc;
  var host = document.getElementById("request-desk");
  if (!host) return;
  var data;
  try { data = JSON.parse(document.getElementById("request-data").textContent); } catch (e) { return; }
  var picker = document.getElementById("request-picker");
  var panel = document.getElementById("request-form");
  var byId = {};
  data.types.forEach(function (t) { byId[t.id] = t; });

  /* ---------- the picker ---------- */
  picker.innerHTML = data.groups.map(function (g) {
    return '<div class="req-group"><h2>' + esc(g.title) + '</h2><p class="note" style="margin-bottom:0.9rem">' + esc(g.lead) + '</p><div class="req-types">' +
      data.types.filter(function (t) { return t.group === g.key; }).map(function (t) {
        return '<button type="button" class="req-type" data-type="' + t.id + '" aria-pressed="false"><b>' + esc(t.label) + "</b>" +
          (t.free ? "<em>Free</em>" : "") + "<span>" + esc(t.blurb) + "</span></button>";
      }).join("") + "</div></div>";
  }).join("");

  /* ---------- one field ---------- */
  function fieldHtml(key, f) {
    var id = "rq-" + key, req = f.required ? " required" : "";
    var label = '<label for="' + id + '">' + esc(f.label) + (f.optional ? ' <span class="opt">(optional)</span>' : "") + "</label>";
    var control;
    if (f.type === "select") {
      control = '<select id="' + id + '" name="' + key + '"' + req + ">" + (f.required ? '<option value="">Choose one</option>' : "") +
        f.options.map(function (o) { return "<option>" + esc(o) + "</option>"; }).join("") + "</select>";
    } else {
      control = '<input id="' + id + '" name="' + key + '" type="' + (f.type || "text") + '"' + req +
        (f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : "") + (f.inputmode ? ' inputmode="' + f.inputmode + '"' : "") + ">";
    }
    return '<div class="field">' + label + control + (f.hint ? '<p class="hint">' + esc(f.hint) + "</p>" : "") + "</div>";
  }

  /* ---------- the form for one type ---------- */
  function show(id, scroll) {
    var t = byId[id];
    if (!t) return;
    Array.prototype.forEach.call(picker.querySelectorAll(".req-type"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-type") === id)); });
    var client = t.group === "client";
    var tool = ILC.session.get("ilc_tool");
    var attach = tool && tool.text ? '<div class="field full" data-tool-box><div class="attached"><span><strong>Attached from the ' + esc(tool.tool) +
      ' tool:</strong> your numbers will be included with this request.</span><button type="button" data-tool-remove>Remove</button></div>' +
      '<div class="sent-summary">' + esc(tool.text) + "</div></div>" : "";
    var extra = t.fields.map(function (k) { return fieldHtml(k, data.fields[k]); }).join("");
    var heard = client ? "" : '<div class="field"><label for="rq-heard">How did you find us? <span class="opt">(optional)</span></label><select id="rq-heard" name="heard">' +
      "<option value=\"\">Choose one</option><option>Another fleet told us</option><option>Google search</option><option>LinkedIn</option><option>One of your free tools</option><option>An article of yours</option><option>We already know ILC</option><option>Something else</option></select></div>";
    panel.innerHTML = '<div class="req-form-head"><h2>' + esc(t.label) + '</h2><span class="tag">' + (client ? "Client request" : (t.free ? "Free" : "New request")) + "</span></div>" +
      '<form class="form" data-request novalidate data-attach-tool>' +
      '<div class="form-fields">' +
      '<div class="field"><label for="rq-name">Your name</label><input id="rq-name" name="name" type="text" autocomplete="name" required></div>' +
      '<div class="field"><label for="rq-company">Company</label><input id="rq-company" name="company" type="text" autocomplete="organization" required></div>' +
      '<div class="field"><label for="rq-email">Work email</label><input id="rq-email" name="email" type="email" autocomplete="email" required></div>' +
      '<div class="field"><label for="rq-phone">Phone' + (t.id === "call-back" ? "" : ' <span class="opt">(optional)</span>') + '</label><input id="rq-phone" name="phone" type="tel" autocomplete="tel"' + (t.id === "call-back" ? " required" : "") + "></div>" +
      extra + heard + attach +
      '<div class="field full"><label for="rq-message">' + (client ? "Details" : "Anything we should know?") + (t.fields.length ? ' <span class="opt">(optional)</span>' : "") +
      '</label><textarea id="rq-message" name="message"' + (t.fields.length ? "" : " required") + ' placeholder="A sentence or two is plenty."></textarea></div>' +
      '<div class="field full"><p class="warn-line">Please don\'t type Social Security numbers, dates of birth or license numbers into this form. We\'ll give you a private upload link for documents.</p></div>' +
      '<div class="gotcha" aria-hidden="true"><label for="rq-gotcha">Leave this field empty</label><input id="rq-gotcha" name="_gotcha" type="text" tabindex="-1" autocomplete="off"></div>' +
      '<div class="form-actions"><button class="btn btn-primary btn-lg" type="submit">Send request</button>' +
      '<span class="small">You get a reference number right away' + ((window.ILC_CONFIG || {}).replyPromise ? " and a reply within " + esc(window.ILC_CONFIG.replyPromise) : "") + ".</span></div>" +
      '</div><div class="form-status" role="status" aria-live="polite"></div></form>';
    panel.hidden = false;
    var form = panel.querySelector("form");
    var rm = form.querySelector("[data-tool-remove]");
    if (rm) rm.addEventListener("click", function () { ILC.session.del("ilc_tool"); var b = form.querySelector("[data-tool-box]"); if (b) b.remove(); });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      ILC.submit(form, { type: t.id, label: t.label, queue: t.queue, audience: t.group, upload: t.upload, thanks: t.thanks });
    });
    try { if (location.hash !== "#" + id) history.replaceState(null, "", "#" + id); } catch (e) { location.hash = id; }
    if (scroll) { try { panel.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { panel.scrollIntoView(); } }
  }

  picker.addEventListener("click", function (e) {
    var b = e.target.closest(".req-type");
    if (b) show(b.getAttribute("data-type"), true);
  });
  function fromHash() {
    var id = (location.hash || "").slice(1);
    if (!id) { try { id = new URLSearchParams(location.search).get("type") || ""; } catch (e) { id = ""; } }
    if (!id) { var tool = ILC.session.get("ilc_tool"); if (tool) id = tool.type; }
    if (byId[id]) show(id, true);
  }
  window.addEventListener("hashchange", fromHash);
  fromHash();
})();
