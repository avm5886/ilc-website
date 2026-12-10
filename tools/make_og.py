#!/usr/bin/env python3
"""Make the share images (1200 x 630) that show when a page is posted on LinkedIn, in a text or in Teams.

    python3 tools/make_og.py            every article, plus the default image
    python3 tools/make_og.py --missing  only articles that have no image yet

Needs Playwright with Chrome (pip install playwright). The site build itself does not: it only
picks up the finished PNG files from src/assets/img/og/. Run this after adding an article.
"""
import html
import os
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, ROOT)
sys.argv = [a for a in sys.argv if a != "--preview"]
import build  # noqa: E402  (page loader and site facts)

IMG = os.path.join(ROOT, "src", "assets", "img")
FONTS = os.path.join(ROOT, "src", "assets", "fonts")

TEMPLATE = """<!doctype html><html><head><meta charset="utf-8"><style>
@font-face {{ font-family: "Plex Serif"; font-weight: 600; src: url("file://{fonts}/IBMPlexSerif-SemiBold.woff2") format("woff2"); }}
@font-face {{ font-family: "Plex Sans"; font-weight: 400; src: url("file://{fonts}/IBMPlexSans-Regular.woff2") format("woff2"); }}
@font-face {{ font-family: "Plex Sans"; font-weight: 500; src: url("file://{fonts}/IBMPlexSans-Medium.woff2") format("woff2"); }}
@font-face {{ font-family: "Plex Sans"; font-weight: 600; src: url("file://{fonts}/IBMPlexSans-SemiBold.woff2") format("woff2"); }}
* {{ box-sizing: border-box; margin: 0; }}
body {{ width: 1200px; height: 630px; background: #0F1C33; color: #fff; font-family: "Plex Sans", sans-serif; position: relative; overflow: hidden; }}
.rule {{ position: absolute; left: 0; right: 0; bottom: 0; height: 10px; background: #FFE66D; }}
.sheet {{ position: absolute; right: -40px; top: 70px; width: 330px; height: 520px; background: #16284A; border-radius: 4px; transform: rotate(4deg); padding: 34px 30px; }}
.sheet i {{ display: block; height: 10px; border-radius: 5px; background: #2A3E66; margin-bottom: 22px; }}
.sheet i.s {{ width: 55%; }} .sheet i.m {{ width: 78%; }} .sheet i.hi {{ background: #FFE66D; width: 64%; }}
.sheet i.flag {{ background: #C8322B; width: 40%; }}
.top {{ position: absolute; left: 72px; top: 56px; display: flex; align-items: center; gap: 18px; }}
.top img {{ height: 58px; }}
.top span {{ font-size: 25px; font-weight: 500; letter-spacing: 0.01em; }}
.kicker {{ position: absolute; left: 72px; top: 176px; font-size: 21px; font-weight: 600; letter-spacing: 0.16em; text-transform: uppercase; color: #FFE66D; }}
h1 {{ position: absolute; left: 72px; top: 222px; width: 800px; font-family: "Plex Serif", serif; font-weight: 600; font-size: {size}px; line-height: 1.13; letter-spacing: -0.01em; }}
.foot {{ position: absolute; left: 72px; bottom: 52px; font-size: 22px; color: #A9B8D3; }}
</style></head><body>
<div class="sheet"><i class="s"></i><i></i><i class="m"></i><i class="hi"></i><i></i><i class="s"></i><i class="m"></i><i class="flag"></i><i></i><i class="m"></i><i class="s"></i><i></i><i class="m"></i><i class="s"></i></div>
<div class="top"><img src="file://{img}/logo-mark-white.svg" alt=""><span>Independent Lease Consultants</span></div>
<p class="kicker">{kicker}</p>
<h1>{title}</h1>
<p class="foot">{foot}</p>
<div class="rule"></div>
</body></html>"""


def size_for(title):
    n = len(title)
    return 66 if n <= 38 else 58 if n <= 58 else 50 if n <= 80 else 44


def cards():
    pages = build.load_pages()
    host = build.SITE["url"].split("//")[-1].replace("www.", "")
    out = [("og-default.png", "Fleet lease audits · Negotiation · DOT compliance",
            "Your lessor’s invoice is not the last word.", host)]
    for url, pg in sorted(pages.items()):
        if pg.type != "article":
            continue
        slug = url.strip("/").split("/")[-1]
        title = pg.fm.get("headline") or pg.crumb
        out.append((os.path.join("og", slug + ".png"), "Insights", title,
                    "%s · %d min read" % (host, pg.fm["article"].get("read", 4))))
    return out


def main():
    from playwright.sync_api import sync_playwright
    only_missing = "--missing" in sys.argv
    os.makedirs(os.path.join(IMG, "og"), exist_ok=True)
    todo = [c for c in cards() if not (only_missing and os.path.exists(os.path.join(IMG, c[0])))]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", args=["--allow-file-access-from-files"])
        page = browser.new_page(viewport={"width": 1200, "height": 630})
        for rel, kicker, title, foot in todo:
            doc = TEMPLATE.format(fonts=FONTS, img=IMG, size=size_for(title), kicker=html.escape(kicker),
                                  title=html.escape(title), foot=html.escape(foot))
            tmp = os.path.join(ROOT, ".og-card.html")
            open(tmp, "w", encoding="utf-8").write(doc)
            page.goto("file://" + tmp)
            page.evaluate("document.fonts.ready")
            page.wait_for_timeout(150)
            page.screenshot(path=os.path.join(IMG, rel), type="png")
            os.remove(tmp)
            print("made", rel)
        browser.close()
    print("%d share images" % len(todo))


if __name__ == "__main__":
    main()
