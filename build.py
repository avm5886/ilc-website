#!/usr/bin/env python3
"""Independent Lease Consultants website builder (Python standard library only).

    python build.py              -> dist/      production build (clean URLs, root-relative links)
    python build.py --preview    -> preview/   same site with relative links, opens from disk

Pages live in src/pages as HTML fragments. Each starts with a JSON block in an
HTML comment (the "front matter"): title, description, and optional settings.
Site-wide facts (phone, email, menus, the service and tool lists) are in site.json.
"""
import datetime
import hashlib
import html
import json
import os
import posixpath
import re
import shutil
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, "src")
PAGES = os.path.join(SRC, "pages")
DATA = os.path.join(SRC, "data")
PREVIEW = "--preview" in sys.argv
OUT = os.path.join(ROOT, "preview" if PREVIEW else "dist")
SITE = json.load(open(os.path.join(ROOT, "site.json"), encoding="utf-8"))
BASE = SITE["url"].rstrip("/")
TODAY = datetime.date.today().isoformat()
MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August",
          "September", "October", "November", "December"]

# The logo: the truck beside the firm's name in the header, the full logo in white in the footer.
# Both are tracings of ILC's black and white logo (see tools/make_brand.py).
LOGO_MARK = '<img class="brand-mark" src="/assets/img/logo-mark.svg" width="83" height="44" alt="">'
LOGO_FULL_WHITE = ('<img class="brand-lockup" src="/assets/img/logo-full-white.svg" width="200" height="139" '
                   'alt="Independent Lease Consultants" loading="lazy">')


# Second button of a call-to-action band: the phone number when one is published, a call-back request when not.
CALL_BUTTON = ('{{#phone}}<a class="btn btn-outline-light btn-lg" href="{{tel}}">Call {{phone}}</a>{{/phone}}'
               '{{^phone}}<a class="btn btn-outline-light btn-lg" href="/request/#call-back">Ask for a call back</a>{{/phone}}')


def esc(s):
    return html.escape(str(s), quote=True)


def strip_tags(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s)).strip()


def load_json(name):
    with open(os.path.join(DATA, name), encoding="utf-8") as fh:
        return json.load(fh)


def nice_date(iso):
    y, m, d = [int(x) for x in iso.split("-")]
    return "%s %d, %d" % (MONTHS[m - 1], d, y)


# --------------------------------------------------------------------------- pages
class Page:
    def __init__(self, url, fm, body, src=""):
        self.url, self.fm, self.body, self.src = url, fm, body, src
        self.title = fm["title"]
        self.description = fm.get("description", "")
        self.type = fm.get("type", "page")

    @property
    def crumb(self):
        return self.fm.get("crumb") or self.title.split("|")[0].strip()


def read_page_file(path, rel):
    raw = open(path, encoding="utf-8").read()
    m = re.match(r"\s*<!--\s*(\{.*?\})\s*-->\s*", raw, re.S)
    if not m:
        raise SystemExit("No front matter in " + rel)
    try:
        fm = json.loads(m.group(1))
    except ValueError as e:
        raise SystemExit("Bad front matter in %s: %s" % (rel, e))
    if rel.endswith("index.html"):
        url = "/" + rel[:-len("index.html")]
    else:
        url = "/" + rel
    return Page(url, fm, raw[m.end():], rel)


def load_pages():
    pages = {}
    for root, _, files in os.walk(PAGES):
        for f in sorted(files):
            if f.endswith(".html"):
                p = os.path.join(root, f)
                rel = os.path.relpath(p, PAGES).replace(os.sep, "/")
                pg = read_page_file(p, rel)
                pages[pg.url] = pg
    return pages


# --------------------------------------------------------------------- generated pages
def industry_pages():
    out = {}
    data = load_json("industries.json")
    for it in data:
        url = "/industries/%s/" % it["slug"]
        checks = "".join("<li>%s</li>" % c for c in it["problems"])
        does = "".join("<li><strong>%s</strong> %s</li>" % (a, b) for a, b in it["what_we_do"])
        links = "".join('<li><a href="%s">%s</a></li>' % (u, esc(t)) for u, t in it["links"])
        body = """
<section class="page-header"><div class="wrap">{{crumbs}}
  <h1>%(h1)s</h1>
  <p class="lead">%(lead)s</p>
</div></section>
<section class="section"><div class="wrap section-split">
  <aside class="sticky">
    <h2 style="font-size:var(--fs-4)">The fleet</h2>
    <p>%(fleet)s</p>
    <h2 style="font-size:var(--fs-4)">Start here</h2>
    <ul class="link-list">%(links)s</ul>
    <p><a class="btn btn-primary" href="/free-invoice-audit/">Get a free invoice audit</a></p>
  </aside>
  <div class="prose">
    <h2 style="margin-top:0">Where the money and the risk go</h2>
    <ul>%(checks)s</ul>
    <h2>What ILC does about it</h2>
    <ul>%(does)s</ul>
    <h2>What it looks like in practice</h2>
    <p>%(story)s</p>
    <div class="callout"><p><strong>Names stay private.</strong> We don't publish client names or figures. Ask us on a call and we'll describe the closest fleet to yours and what the first ninety days looked like.</p></div>
  </div>
</div></section>
{{cta|%(cta)s|The free audit takes three months of invoices and about two weeks. If everything is clean, you'll know that too.|Get the free audit|/free-invoice-audit/|Ask a question|/request/#general}}
""" % dict(it, checks=checks, does=does, links=links)
        fm = {"title": it["title"], "description": it["description"], "crumb": it["name"],
              "body_class": "page-page page-who", "section": "who",
              "service": {"name": "Fleet lease consulting for " + it["name"].lower(), "serviceType": "Fleet lease consulting"}}
        out[url] = Page(url, fm, body, "data/industries.json")
    return out


# ------------------------------------------------------------------------ chrome
def nav_html(pg):
    sec = pg.fm.get("section") or section_of(pg.url)
    items = []
    for n in SITE["nav"]:
        cur = ' aria-current="page"' if n["key"] == sec else ""
        if n.get("mega"):
            cols = []
            for g in SITE["service_groups"]:
                lis = "".join('<li><a href="%s">%s</a></li>' % (s["url"], esc(s["label"]))
                              for s in SITE["services"] if s["group"] == g["key"])
                cols.append('<li class="menu-col"><span class="menu-title">%s</span><ul>%s</ul></li>' % (esc(g["title"]), lis))
            cols.append('<li class="menu-foot"><a href="/services/">All services</a><a href="/start/">Start online</a></li>')
            items.append('<li class="has-menu has-mega"><a href="%s"%s>%s</a><button class="menu-toggle" aria-expanded="false" '
                         'aria-label="Show %s menu"></button><ul class="menu mega">%s</ul></li>'
                         % (n["href"], cur, esc(n["label"]), esc(n["label"].lower()), "".join(cols)))
        elif n.get("menu"):
            lis = "".join('<li><a href="%s">%s</a></li>' % (m["href"], esc(m["label"])) for m in n["menu"])
            items.append('<li class="has-menu"><a href="%s"%s>%s</a><button class="menu-toggle" aria-expanded="false" '
                         'aria-label="Show %s menu"></button><ul class="menu">%s</ul></li>'
                         % (n["href"], cur, esc(n["label"]), esc(n["label"].lower()), lis))
        else:
            items.append('<li><a href="%s"%s>%s</a></li>' % (n["href"], cur, esc(n["label"])))
    cur = ' aria-current="page"' if sec == "clients" else ""
    items.append('<li class="nav-client"><a href="/clients/"%s>Client desk</a></li>' % cur)
    items.append('<li class="nav-cta"><a class="btn btn-primary" href="/free-invoice-audit/">Free invoice audit</a></li>')
    return "".join(items)


def section_of(url):
    for key, prefixes in (("services", ["/services/", "/start/"]), ("tools", ["/tools/"]),
                          ("who", ["/who-we-serve/", "/industries/", "/lessors/"]),
                          ("results", ["/results/"]),
                          ("insights", ["/insights/", "/glossary/", "/resources/", "/faq/"]),
                          ("about", ["/about/", "/how-it-works/", "/how-we-charge/", "/data-security/", "/contact/"]),
                          ("clients", ["/clients/", "/request/"])):
        if any(url.startswith(p) for p in prefixes):
            return key
    return ""


def header_html(pg):
    return """<a class="skip-link" href="#main">Skip to content</a>
<header class="site-header">
  <div class="wrap nav-row">
    <a class="brand" href="/" aria-label="Independent Lease Consultants home">
      %s
      <span class="brand-name">Independent Lease<br>Consultants</span>
    </a>
    <a class="btn btn-primary nav-quick" href="/free-invoice-audit/">Free audit</a>
    <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav">
      <span class="nav-toggle-bars" aria-hidden="true"></span><span>Menu</span>
    </button>
    <nav id="site-nav" class="site-nav" aria-label="Main">
      <ul>%s</ul>
    </nav>
  </div>
</header>
""" % (LOGO_MARK, nav_html(pg))


def footer_html():
    def col(title, links):
        return '<div class="foot-col"><h2>%s</h2><ul>%s</ul></div>' % (
            title, "".join('<li><a href="%s">%s</a></li>' % (u, esc(t)) for u, t in links))
    services = [(s["url"], s["label"]) for s in SITE["services"]]
    tools = [(t["url"], t["label"]) for t in SITE["tools"]]
    company = [("/who-we-serve/", "Who we serve"), ("/industries/", "Industries"), ("/results/", "Results"),
               ("/insights/", "Insights"), ("/resources/", "Checklists"), ("/glossary/", "Glossary"),
               ("/faq/", "Questions & answers"), ("/about/", "About ILC"), ("/how-it-works/", "How it works"),
               ("/how-we-charge/", "How we charge"), ("/service-area/", "Where we work"),
               ("/referrals/", "Refer a fleet"), ("/contact/", "Contact")]
    clients = [("/clients/", "Client desk"), ("/request/", "Start a request"), ("/start/", "Start online"),
               ("/free-invoice-audit/", "Free invoice audit"), ("/data-security/", "How we handle your data"),
               ("/search/", "Search this site")]
    social = "".join('<a href="%s" rel="noopener">%s</a>' % (u, n) for n, u in (
        ("LinkedIn", SITE["social"].get("linkedin")), ("Facebook", SITE["social"].get("facebook")),
        ("Google", SITE["social"].get("google_business"))) if u)
    return """<footer class="site-footer">
  <div class="wrap foot-grid">
    <div class="foot-brand">
      <a class="brand brand-light" href="/" aria-label="Independent Lease Consultants home">%s</a>
      <p>Independent fleet lease consultants since %s. Family-owned, based in Northeastern Pennsylvania, working with fleets nationwide.</p>
      <p class="foot-contact">
        {{#phone}}<a href="{{tel}}">{{phone}}</a><br>{{/phone}}
        <a href="mailto:{{email}}">{{email-wbr}}</a><br>
        %s, %s
      </p>
      %s
    </div>
    %s%s%s%s
  </div>
  <div class="wrap foot-base">
    <p>&copy; <span data-year>%s</span> %s All rights reserved. <a href="/privacy/">Privacy</a> &middot; <a href="/terms/">Terms</a> &middot; <a href="/accessibility/">Accessibility</a></p>
    <p class="foot-legal">ILC is an independent consulting firm. We are not affiliated with, endorsed by, or acting on behalf of Ryder System, Inc., Penske Truck Leasing, or any other lessor. Ryder and Penske are trademarks of their respective owners. The tools on this site are estimates for discussion, not legal, tax or accounting advice.</p>
  </div>
</footer>
""" % (LOGO_FULL_WHITE, SITE["founded"], SITE["locality"], SITE["region_name"],
       ('<p class="foot-social">%s</p>' % social) if social else "",
       col("Services", services), col("Free tools", tools), col("Company", company), col("Clients", clients),
       TODAY[:4], esc(SITE["legal_name"]))


# -------------------------------------------------------------------- shortcodes
def render_faq(fm):
    faq = fm.get("faq") or []
    if not faq:
        return ""
    def block(items):
        return '<div class="faq">%s</div>' % "".join(
            '<details class="faq-item"><summary>%s</summary><div class="faq-answer">%s</div></details>' % (esc(q), a)
            for q, a in items)
    if isinstance(faq[0], dict):
        return "".join('<h2 id="%s">%s</h2>%s' % (g.get("id", ""), esc(g["group"]), block(g["items"])) for g in faq)
    return block(faq)


def faq_items(fm):
    faq = fm.get("faq") or []
    if faq and isinstance(faq[0], dict):
        return [qa for g in faq for qa in g["items"]]
    return faq


def crumbs_for(pg, pages):
    parts = [p for p in pg.url.strip("/").split("/") if p]
    trail = [("/", "Home")]
    acc = "/"
    for seg in parts[:-1]:
        acc += seg + "/"
        if acc in pages:
            trail.append((acc, pages[acc].crumb))
    trail.append((pg.url, pg.crumb))
    return trail


def render_crumbs(pg, pages):
    trail = crumbs_for(pg, pages)
    out = '<a href="/">Home</a>'
    for u, name in trail[1:-1]:
        out += '<span><a href="%s">%s</a></span>' % (u, esc(name))
    out += "<span>%s</span>" % esc(trail[-1][1])
    return '<p class="crumbs">%s</p>' % out


def post_cards(pages, limit=None, exclude=None):
    posts = sorted((p for p in pages.values() if p.type == "article" and p.url != exclude),
                   key=lambda p: (p.fm["article"]["date"], -p.fm["article"].get("rank", 50)), reverse=True)
    if limit:
        posts = posts[:limit]
    lis = []
    for p in posts:
        a = p.fm["article"]
        lis.append('<li class="post-card"><a href="%s"><h3>%s</h3><p>%s</p><span class="post-meta">%s &middot; %d min read</span></a></li>'
                   % (p.url, esc(p.fm.get("headline") or p.crumb), esc(p.fm.get("dek") or p.description),
                      nice_date(a["date"]), a.get("read", 4)))
    return '<ul class="post-list">%s</ul>' % "".join(lis)


def service_index(group=None, keys=None):
    lis = []
    for s in SITE["services"]:
        if group and s["group"] != group:
            continue
        flag = ' <span class="flagship">Flagship</span>' if s.get("flagship") else ""
        lis.append("""<li><a href="%s">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">%s</svg>
        <div><h3>%s%s</h3></div>
        <p>%s</p>
        <span class="arrow" aria-hidden="true">&rarr;</span>
      </a></li>""" % (s["url"], s["icon"], esc(s["label"]), flag, s["blurb"]))
    return '<ul class="service-index">%s</ul>' % "".join(lis)


def tool_index(limit=None, exclude=None):
    lis = []
    tools = [t for t in SITE["tools"] if t["url"] != exclude]
    if limit:
        tools = tools[:limit]
    for t in tools:
        lis.append('<li><a href="%s"><span class="tag">%s</span><h3>%s</h3><p>%s</p><span class="go">Open the tool &rarr;</span></a></li>'
                   % (t["url"], esc(t["tag"]), esc(t["label"]), t["blurb"]))
    return '<ul class="tool-index">%s</ul>' % "".join(lis)


def related(args, pages):
    lis = []
    for u in [a.strip() for a in args if a.strip()]:
        p = pages.get(u)
        if not p:
            raise SystemExit("related: no page " + u)
        lis.append('<li><a href="%s"><strong>%s</strong><span>%s</span></a></li>' % (u, esc(p.fm.get("headline") or p.crumb), esc(p.description)))
    return '<ul class="related">%s</ul>' % "".join(lis)


def glossary_html():
    terms = sorted(load_json("glossary.json"), key=lambda t: t["term"].lower())
    letters = sorted({t["term"][0].upper() for t in terms})
    idx = '<p class="az">%s</p>' % " ".join('<a href="#letter-%s">%s</a>' % (l.lower(), l) for l in letters)
    out, cur = [idx], ""
    for t in terms:
        L = t["term"][0].upper()
        if L != cur:
            if cur:
                out.append("</dl>")
            out.append('<h2 id="letter-%s">%s</h2><dl class="glossary">' % (L.lower(), L))
            cur = L
        more = ' <a href="%s">%s &rarr;</a>' % (t["link"][0], esc(t["link"][1])) if t.get("link") else ""
        out.append('<div id="%s"><dt>%s</dt><dd>%s%s</dd></div>' % (t["slug"], esc(t["term"]), t["def"], more))
    out.append("</dl>")
    return "".join(out)


def glossary_ld():
    terms = load_json("glossary.json")
    return {"@type": "DefinedTermSet", "@id": BASE + "/glossary/#terms", "name": "Fleet lease and DOT compliance glossary",
            "hasDefinedTerm": [{"@type": "DefinedTerm", "name": t["term"], "description": strip_tags(t["def"]),
                                "url": BASE + "/glossary/#" + t["slug"]} for t in terms]}


def charges_html():
    data = load_json("charges.json")
    label = {"covered": "Usually the lessor's cost", "yours": "Usually your cost", "depends": "Depends on your schedule"}
    out = []
    for c in data:
        out.append("""<article class="charge" data-cat="%s" data-kind="%s" data-text="%s">
  <header><h3>%s</h3><span class="pill k-%s">%s</span></header>
  <p>%s</p>
  <dl><dt>Check</dt><dd>%s</dd><dt>Ask for</dt><dd>%s</dd></dl>
</article>""" % (esc(c["cat"]), c["kind"], esc((c["name"] + " " + " ".join(c.get("aka", []))).lower()),
                 esc(c["name"]), c["kind"], label[c["kind"]], c["what"], c["check"], c["ask"]))
    return "".join(out)


def industries_index():
    lis = "".join('<li><a href="/industries/%s/"><h3>%s</h3><p>%s</p></a></li>' % (i["slug"], esc(i["name"]), i["card"])
                  for i in load_json("industries.json"))
    return '<ul class="industries linked">%s</ul>' % lis


def facts():
    """Switches for {{#name}}...{{/name}} (shown when set) and {{^name}}...{{/name}} (shown when not set)."""
    return {"phone": bool(SITE.get("phone_display")), "reply": bool(SITE.get("reply_promise"))}


def apply_conditionals(text):
    f = facts()

    def sub(m):
        key = m.group(2)
        if key not in f:
            raise SystemExit("Unknown switch {{%s%s}}" % (m.group(1), key))
        show = f[key] if m.group(1) == "#" else not f[key]
        return m.group(3) if show else ""
    for _ in range(3):
        text, n = re.subn(r"\{\{([#^])([a-z_]+)\}\}(.*?)\{\{/\2\}\}", sub, text, flags=re.S)
        if not n:
            break
    return text


def apply_shortcodes(text, pg, pages):
    text = apply_conditionals(text)

    def sub(m):
        name = m.group(1)
        args = (m.group(2) or "").split("|") if m.group(2) is not None else []
        if name == "phone": return SITE.get("phone_display", "")
        if name == "tel": return ("tel:" + SITE["phone_e164"]) if SITE.get("phone_e164") else "/request/#call-back"
        if name == "email": return SITE["email"]
        if name == "email-wbr": return SITE["email"].replace("@", "@<wbr>")  # lets a long address wrap after the @
        if name == "hours": return SITE["hours"]
        if name == "year": return TODAY[:4]
        if name == "crumbs": return render_crumbs(pg, pages)
        if name == "faq": return render_faq(pg.fm)
        if name == "posts": return post_cards(pages, int(args[0]) if args and args[0] else None)
        if name == "services": return service_index(args[0] if args and args[0] else None)
        if name == "tools": return tool_index(int(args[0]) if args and args[0] else None, pg.url)
        if name == "related": return related(args, pages)
        if name == "glossary": return glossary_html()
        if name == "charges": return charges_html()
        if name == "industries": return industries_index()
        if name == "data": return json.dumps(load_json(args[0]), ensure_ascii=False).replace("</", "<\\/")
        if name == "cta":
            a = args + [""] * 6
            second = '<a class="btn btn-outline-light btn-lg" href="%s">%s</a>' % (a[5], a[4]) if a[4] else CALL_BUTTON
            return """<section class="cta-band"><div class="wrap">
    <div><h2>%s</h2><p>%s</p></div>
    <div class="btn-row"><a class="btn btn-light btn-lg" href="%s">%s</a>%s</div>
  </div></section>""" % (a[0], a[1], a[3], a[2], second)
        if name == "article-head":
            a = pg.fm["article"]
            return """<header class="post-header">
  <p class="post-kicker"><a href="/insights/">Insights</a></p>
  <h1>%s</h1>
  <p class="post-dek">%s</p>
  <p class="post-meta">By Independent Lease Consultants &middot; %s &middot; %d min read</p>
</header>""" % (esc(pg.fm.get("headline") or pg.crumb), esc(pg.fm.get("dek") or pg.description), nice_date(a["date"]), a.get("read", 4))
        raise SystemExit("Unknown shortcode {{%s}} in %s" % (name, pg.src))
    for _ in range(3):  # shortcodes may emit other shortcodes (cta -> phone)
        text, n = re.subn(r"\{\{([a-z-]+)(?:\|([^{}]*))?\}\}", sub, text)
        if not n:
            break
        text = apply_conditionals(text)
    return text


# ------------------------------------------------------------------------- head
def org_node():
    node = {
        "@type": ["Organization", "ProfessionalService"], "@id": BASE + "/#organization",
        "name": SITE["legal_name"], "alternateName": [SITE["short"], SITE["name"]], "url": BASE + "/",
        "logo": BASE + "/assets/img/logo-512.png", "image": BASE + "/assets/img/og-default.png",
        "description": SITE["tagline"], "foundingDate": SITE["founded"],
        "email": SITE["email"],
        "address": {"@type": "PostalAddress", "addressLocality": SITE["locality"], "addressRegion": SITE["region"],
                    "postalCode": SITE["postal"], "addressCountry": "US"},
        "areaServed": {"@type": "Country", "name": "United States"},
        "openingHours": "Mo-Fr 08:00-17:00",
        "knowsAbout": ["Full-service truck lease auditing", "Ryder lease invoices", "Penske lease invoices",
                       "Truck lease negotiation", "DOT compliance", "Driver qualification files", "IFTA fuel tax filing",
                       "Fleet cost analysis", "Fleet maintenance cost control", "Fleet office automation",
                       "Lease turn-in damage disputes"],
        "priceRange": "$$",
    }
    if SITE.get("phone_e164"):
        node["telephone"] = SITE["phone_e164"]
    same = [u for u in SITE["social"].values() if u]
    if same:
        node["sameAs"] = same
    return node


def ld_graph(pg, pages):
    url = BASE + pg.url if pg.url != "/404.html" else BASE + "/404.html"
    graph = []
    if pg.url in ("/", "/about/", "/contact/"):
        graph.append(org_node())
    if pg.url == "/":
        graph.append({"@type": "WebSite", "@id": BASE + "/#website", "url": BASE + "/", "name": SITE["name"],
                      "publisher": {"@id": BASE + "/#organization"}})
    graph.append({"@type": "WebPage", "@id": url + "#webpage", "url": url, "name": pg.title,
                  "description": pg.description, "isPartOf": {"@id": BASE + "/#website"},
                  "about": {"@id": BASE + "/#organization"}})
    if pg.url not in ("/", "/404.html"):
        graph.append({"@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": i + 1, "name": n, "item": BASE + u}
            for i, (u, n) in enumerate(crumbs_for(pg, pages))]})
    sv = pg.fm.get("service")
    if sv:
        graph.append({"@type": "Service", "name": sv["name"], "serviceType": sv.get("serviceType", sv["name"]),
                      "description": pg.description, "provider": {"@id": BASE + "/#organization"},
                      "areaServed": {"@type": "Country", "name": "United States"}, "url": url})
    if pg.type == "article":
        a = pg.fm["article"]
        graph.append({"@type": "Article", "headline": pg.fm.get("headline") or pg.crumb, "description": pg.description,
                      "datePublished": a["date"], "dateModified": a.get("updated", a["date"]),
                      "author": {"@id": BASE + "/#organization"}, "publisher": {"@id": BASE + "/#organization"},
                      "image": share_image(pg), "mainEntityOfPage": url})
    if pg.type == "tool":
        graph.append({"@type": "WebApplication", "name": pg.crumb, "url": url, "description": pg.description,
                      "applicationCategory": "BusinessApplication", "operatingSystem": "Any",
                      "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
                      "provider": {"@id": BASE + "/#organization"}})
    items = faq_items(pg.fm)
    if items:
        graph.append({"@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": strip_tags(a)}} for q, a in items]})
    if pg.url == "/glossary/":
        graph.append(glossary_ld())
    have = {json.dumps(x.get("@type")) for x in graph}
    for extra in pg.fm.get("ld", []):
        if json.dumps(extra.get("@type")) not in have:
            graph.append(extra)
    return {"@context": "https://schema.org", "@graph": graph}


def share_image(pg):
    """An article uses its own share image when tools/make_og.py has made one; every other page uses the default."""
    if pg.type == "article":
        rel = "assets/img/og/%s.png" % pg.url.strip("/").split("/")[-1]
        if os.path.exists(os.path.join(SRC, rel)):
            return BASE + "/" + rel
    return BASE + "/assets/img/og-default.png"


def head_html(pg, pages, ver):
    canon = BASE + pg.url
    og_title = pg.fm.get("og_title") or pg.title
    robots = pg.fm.get("robots", "")
    lines = [
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        "<title>%s</title>" % esc(pg.title),
        '<meta name="claude:search" content="%s">' % esc(
            "A page of the Independent Lease Consultants website preview: " + pg.description) if PREVIEW else "",
        '<meta name="description" content="%s">' % esc(pg.description),
        '<link rel="canonical" href="%s">' % canon,
        '<meta name="robots" content="%s">' % robots if robots else "",
        '<meta property="og:type" content="%s">' % ("article" if pg.type == "article" else "website"),
        '<meta property="og:site_name" content="%s">' % esc(SITE["name"]),
        '<meta property="og:locale" content="en_US">',
        '<meta property="og:title" content="%s">' % esc(og_title),
        '<meta property="og:description" content="%s">' % esc(pg.description),
        '<meta property="og:url" content="%s">' % canon,
        '<meta property="og:image" content="%s">' % share_image(pg),
        '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">',
        '<meta property="og:image:alt" content="%s: %s">' % (
            esc(SITE["name"]), esc((pg.fm.get("headline") or pg.crumb) if pg.type == "article" else SITE["tagline"])),
        '<meta name="twitter:card" content="summary_large_image">',
        '<meta name="twitter:title" content="%s">' % esc(og_title),
        '<meta name="twitter:description" content="%s">' % esc(pg.description),
        '<meta name="twitter:image" content="%s">' % share_image(pg),
        '<meta name="theme-color" content="#0F1C33">',
        '<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">',
        '<link rel="icon" href="/favicon.ico" sizes="32x32">',
        '<link rel="apple-touch-icon" href="/assets/img/apple-touch-icon.png">',
        '<link rel="manifest" href="/site.webmanifest">',
        '<link rel="preload" href="/assets/fonts/IBMPlexSerif-SemiBold.woff2" as="font" type="font/woff2" crossorigin>',
        '<link rel="preload" href="/assets/fonts/IBMPlexSans-Regular.woff2" as="font" type="font/woff2" crossorigin>',
        '<link rel="stylesheet" href="/assets/css/site.css?v=%s">' % ver["css"],
        '<script type="application/ld+json">\n%s\n</script>' % json.dumps(ld_graph(pg, pages), indent=1, ensure_ascii=False).replace("</", "<\\/"),
    ]
    return "\n".join(l for l in lines if l)


def scripts_html(pg, ver, depth):
    root = (("../" * depth) or "./") if PREVIEW else "/"
    out = ['<script>window.ILC_ROOT=%s;window.ILC_PREVIEW=%s;</script>' % (json.dumps(root), "true" if PREVIEW else "false"),
           '<script src="/assets/js/config.js?v=%s"></script>' % ver["config"],
           '<script src="/assets/js/site.js?v=%s" defer></script>' % ver["site"]]
    for s in pg.fm.get("scripts", []):
        out.append('<script src="/assets/js/%s.js?v=%s" defer></script>' % (s, ver[s]))
    return "\n".join(out)


# -------------------------------------------------------------------- link rewriting
def relativize(doc, depth):
    """Preview build: turn root-relative links into relative ones that work from disk."""
    prefix = "../" * depth

    def fix(m):
        attr, val = m.group(1), m.group(2)
        if not val.startswith("/") or val.startswith("//"):
            return m.group(0)
        mm = re.match(r"^([^#?]*)(.*)$", val)
        path, tail = mm.group(1), mm.group(2)
        if path.endswith("/"):
            path += "index.html"
        return '%s="%s%s%s"' % (attr, prefix or "./", path.lstrip("/"), tail)
    return re.sub(r'\b(href|src|action|data-href)="([^"]*)"', fix, doc)


# --------------------------------------------------------------------------- build
def build():
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)
    pages = load_pages()
    pages.update(industry_pages())

    # assets
    shutil.copytree(os.path.join(SRC, "assets"), os.path.join(OUT, "assets"))
    cfg = dict(SITE["config"], fallbackEmail=SITE["email"], phoneDisplay=SITE.get("phone_display", ""),
               phoneHref=("tel:" + SITE["phone_e164"]) if SITE.get("phone_e164") else "",
               replyPromise=SITE.get("reply_promise", ""))
    cfg_js = ("/* Site configuration. Generated from site.json by build.py: edit site.json, not this file.\n"
              " * formEndpoint: where every form POSTs. Empty = forms open a pre-addressed email draft instead.\n"
              " * uploadLinks: Microsoft 365 'Request files' links shown after a request is filed.\n */\n"
              "window.ILC_CONFIG = %s;\n" % json.dumps(cfg, indent=2))
    with open(os.path.join(OUT, "assets/js/config.js"), "w", encoding="utf-8") as fh:
        fh.write(cfg_js)
    ver = {}
    for key, rel in (("css", "assets/css/site.css"), ("config", "assets/js/config.js"), ("site", "assets/js/site.js"),
                     ("tools", "assets/js/tools.js"), ("request", "assets/js/request.js"), ("search", "assets/js/search.js")):
        p = os.path.join(OUT, rel)
        ver[key] = hashlib.sha256(open(p, "rb").read()).hexdigest()[:8] if os.path.exists(p) else "0"
    shutil.copyfile(os.path.join(SRC, "assets/img/favicon.ico"), os.path.join(OUT, "favicon.ico"))

    footer = footer_html()
    index = []
    for url in sorted(pages):
        pg = pages[url]
        body = apply_shortcodes(pg.body, pg, pages)
        chrome_pg = pg
        depth = len([s for s in url.strip("/").split("/") if s]) if url.endswith("/") else 0
        doc = """<!DOCTYPE html>
<html lang="en">
<head>
%s
</head>
<body class="%s">
%s
<main id="main">
%s
</main>
%s
%s
</body>
</html>
""" % (head_html(pg, pages, ver), esc(pg.fm.get("body_class", "page-page")), header_html(chrome_pg), body.strip(),
       footer, scripts_html(pg, ver, depth))
        doc = apply_shortcodes(doc, pg, pages)
        if PREVIEW:
            doc = relativize(doc, depth)
        out = os.path.join(OUT, url.lstrip("/") + ("index.html" if url.endswith("/") else ""))
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(out, "w", encoding="utf-8") as fh:
            fh.write(doc)
        if "noindex" not in pg.fm.get("robots", "") and url != "/404.html":
            text = strip_tags(re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", body, flags=re.S))
            heads = " ".join(strip_tags(h) for h in re.findall(r"<h[1-3][^>]*>(.*?)</h[1-3]>", body, re.S))
            index.append({"u": url, "t": pg.fm.get("headline") or pg.crumb, "d": pg.description, "h": heads[:600],
                          "x": re.sub(r"\s+", " ", text)[:1400]})

    # search index, sitemap, robots, llms.txt, manifest, hosting files
    with open(os.path.join(OUT, "search-index.json"), "w", encoding="utf-8") as fh:
        json.dump(index, fh, ensure_ascii=False)
    listed = [u for u in sorted(pages) if "noindex" not in pages[u].fm.get("robots", "") and u != "/404.html"]
    sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for u in listed:
        pg = pages[u]
        mod = pg.fm.get("updated") or (pg.fm.get("article") or {}).get("date") or TODAY
        pri = "1.0" if u == "/" else ("0.9" if u in ("/services/", "/free-invoice-audit/", "/tools/") else
                                     ("0.8" if u.count("/") == 3 and u.startswith(("/services/", "/tools/")) else "0.6"))
        sm.append("<url><loc>%s%s</loc><lastmod>%s</lastmod><priority>%s</priority></url>" % (BASE, u, mod, pri))
    sm.append("</urlset>")
    open(os.path.join(OUT, "sitemap.xml"), "w", encoding="utf-8").write("\n".join(sm) + "\n")
    open(os.path.join(OUT, "robots.txt"), "w", encoding="utf-8").write(
        "User-agent: *\nAllow: /\nDisallow: /clients/\nDisallow: /request/\nDisallow: /search/\n\nSitemap: %s/sitemap.xml\n" % BASE)
    ll = ["# %s" % SITE["name"], "", "> %s" % SITE["tagline"], "",
          "Independent Lease Consultants (ILC) is a family-owned fleet lease consulting firm in Northeastern Pennsylvania, "
          "founded in %s. ILC audits Ryder and Penske full-service lease invoices and recovers credits, negotiates lease renewals "
          "and replacements, runs DOT driver-qualification compliance, files IFTA and state fuel taxes, operates a QR-code fleet "
          "condition record program, and builds fleet office automation and reporting hubs." % SITE["founded"], ""]
    groups = (("Services", lambda u: u.startswith("/services/")), ("Free tools", lambda u: u.startswith("/tools/")),
              ("Insights", lambda u: u.startswith("/insights/")),
              ("Company", lambda u: not u.startswith(("/services/", "/tools/", "/insights/"))))
    for title, test in groups:
        ll.append("## " + title)
        ll.append("")
        for u in listed:
            if test(u):
                ll.append("- [%s](%s%s): %s" % (pages[u].fm.get("headline") or pages[u].crumb, BASE, u, pages[u].description))
        ll.append("")
    ll += ["## Contact", ""] + (["- Phone: %s" % SITE["phone_display"]] if SITE.get("phone_display") else []) + [
        "- Email: %s" % SITE["email"], "- Start a request: %s/request/" % BASE, ""]
    open(os.path.join(OUT, "llms.txt"), "w", encoding="utf-8").write("\n".join(ll))
    manifest = {"name": SITE["name"], "short_name": SITE["short"], "icons": [
        {"src": "/assets/img/icon-192.png", "sizes": "192x192", "type": "image/png"},
        {"src": "/assets/img/icon-512.png", "sizes": "512x512", "type": "image/png"}],
        "theme_color": "#0F1C33", "background_color": "#FFFFFF", "display": "browser", "start_url": "/"}
    if PREVIEW:
        for ic in manifest["icons"]:
            ic["src"] = ic["src"].lstrip("/")
        manifest["start_url"] = "index.html"
    open(os.path.join(OUT, "site.webmanifest"), "w", encoding="utf-8").write(json.dumps(manifest, indent=2))
    if not PREVIEW:
        for name in ("_headers", "_redirects"):
            p = os.path.join(ROOT, "hosting", name)
            if os.path.exists(p):
                shutil.copyfile(p, os.path.join(OUT, name))
        fn = os.path.join(ROOT, "functions")
        if os.path.isdir(fn):
            pass  # Cloudflare Pages reads /functions from the repo root, not from dist
    print("Built %d pages -> %s (%s)" % (len(pages), os.path.relpath(OUT, ROOT), "preview" if PREVIEW else "production"))
    return pages


if __name__ == "__main__":
    build()
