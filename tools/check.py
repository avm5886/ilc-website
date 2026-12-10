#!/usr/bin/env python3
"""Checks a build: every internal link resolves, titles and descriptions are unique and a sane length,
every page has one h1, ids are unique, no shortcode or placeholder leaked. Usage: python tools/check.py [dist|preview]"""
import os, re, sys, json, posixpath, html
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, sys.argv[1] if len(sys.argv) > 1 else "dist")
preview = os.path.basename(OUT) == "preview"
problems, warnings, titles, descs, pages = [], [], {}, {}, 0
for root, _, files in os.walk(OUT):
    for f in files:
        if not f.endswith(".html"): continue
        p = os.path.join(root, f); rel = os.path.relpath(p, OUT).replace(os.sep, "/"); pages += 1
        t = open(p, encoding="utf-8").read()
        title = html.unescape((re.search(r"<title>(.*?)</title>", t, re.S) or [0, ""])[1])
        desc = html.unescape((re.search(r'<meta name="description" content="(.*?)">', t) or [0, ""])[1])
        if not title: problems.append("%s: no title" % rel)
        if len(title) > 62: warnings.append("%s: title is %d characters" % (rel, len(title)))
        if not (50 <= len(desc) <= 165): warnings.append("%s: description is %d characters" % (rel, len(desc)))
        if title in titles: problems.append("%s: same title as %s" % (rel, titles[title]))
        titles[title] = rel
        if desc in descs: problems.append("%s: same description as %s" % (rel, descs[desc]))
        descs[desc] = rel
        if len(re.findall(r"<h1[ >]", t)) != 1: problems.append("%s: %d h1 elements" % (rel, len(re.findall(r"<h1[ >]", t))))
        if re.search(r"\{\{[a-z-]+", t): problems.append("%s: unprocessed shortcode" % rel)
        ids = re.findall(r'\bid="([^"]+)"', t)
        dup = sorted({i for i in ids if ids.count(i) > 1})
        if dup: problems.append("%s: duplicate ids %s" % (rel, dup[:5]))
        for m in re.finditer(r"<label[^>]*\bfor=\"([^\"]+)\"", t):
            if m.group(1) not in ids: problems.append("%s: label for missing id %s" % (rel, m.group(1)))
        try:
            for block in re.findall(r'<script type="application/(?:ld\+)?json"[^>]*>(.*?)</script>', t, re.S): json.loads(block)
        except ValueError as e: problems.append("%s: bad JSON block (%s)" % (rel, e))
        for attr, url in re.findall(r'\b(href|src)="([^"]*)"', t):
            if re.match(r"^(https?:|mailto:|tel:|data:|#)", url) or url == "": continue
            path = re.sub(r"[#?].*$", "", url)
            if preview:
                target = posixpath.normpath(posixpath.join(posixpath.dirname(rel), path))
            else:
                if not path.startswith("/"): problems.append("%s: relative link %s" % (rel, url)); continue
                target = path.lstrip("/")
                if path.endswith("/"): target += "index.html"
            if target in ("", "."): target = "index.html"
            if not os.path.exists(os.path.join(OUT, target)): problems.append("%s: broken link %s" % (rel, url))
            frag = re.search(r"#([\w-]+)$", url)
            if frag and target.endswith(".html") and os.path.exists(os.path.join(OUT, target)) and "request/" not in target:
                tt = open(os.path.join(OUT, target), encoding="utf-8").read()
                if 'id="%s"' % frag.group(1) not in tt: problems.append("%s: no #%s on %s" % (rel, frag.group(1), target))
req = os.path.join(ROOT, "src/data/requests.json")
types = {t["id"] for t in json.load(open(req, encoding="utf-8"))["types"]}
for root, _, files in os.walk(OUT):
    for f in files:
        if f.endswith((".html", ".js")):
            t = open(os.path.join(root, f), encoding="utf-8").read()
            for m in re.finditer(r'request/(?:index\.html)?#([\w-]+)', t):
                if m.group(1) not in types and m.group(1) != "webpage": problems.append("%s: unknown request type #%s" % (f, m.group(1)))
            for m in re.finditer(r'data-type="([\w-]+)"|handoff\("([\w-]+)"', t):
                v = m.group(1) or m.group(2)
                if v and v not in types and v != "' + t.id + '": problems.append("%s: unknown request type %s" % (f, v))
print("%d pages checked in %s" % (pages, os.path.basename(OUT)))
for w in warnings: print("  note:", w)
for p in problems: print("  PROBLEM:", p)
print("%d problems, %d notes" % (len(problems), len(warnings)))
sys.exit(1 if problems else 0)
