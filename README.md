# Independent Lease Consultants website

A static website: plain HTML pages, one stylesheet, four small scripts. No framework, no database, no subscription.
Built 2026-12-10. It replaces the November 2026 build, whose source was lost; that source was rebuilt from the published pages.
83 pages: 13 services, 10 free tools, a request desk, 19 articles, 8 industry pages, checklists and a glossary.

## Build it

    python3 build.py              # production site in dist/ (clean addresses such as /services/)
    python3 build.py --preview    # the same site in preview/, with relative links that open from disk
    python3 tools/check.py dist   # every link, title, description, id and JSON block
    node tools/test_tools.js      # the arithmetic behind the free tools (84 checks)

Python 3.8 or later, standard library only. Node is needed only for the tool tests.
`tools/make_brand.py` (logo files; needs Pillow and cairosvg) and `tools/make_og.py` (share images; needs Playwright and Chrome)
are run by hand when the logo or the articles change. Their output is kept in `src/assets/img/`, so the build never needs them.

## Change it

| To change | Edit |
| --- | --- |
| Phone, email, hours, address | `site.json` (top of the file). Every page picks them up on the next build. |
| Show a phone number | Fill `phone_display` and `phone_e164` in `site.json`. While they are empty, every page leaves the phone out and offers a call back instead. |
| Print a reply time on forms | Fill `reply_promise` in `site.json` (for example `one business day`). Empty means no time is promised. |
| The menu, the list of services, the list of tools | `site.json`: `nav`, `services`, `tools` |
| Where forms send, upload links, analytics | `site.json`: `config` |
| A page's words | `src/pages/<address>/index.html`. The block at the top sets the title and description. |
| Request types and their form fields | `src/data/requests.json`, then run `python3 tools/make_field_map.py` |
| Industry pages | `src/data/industries.json` (one entry builds one page) |
| Glossary terms | `src/data/glossary.json` |
| The charge decoder | `src/data/charges.json` |
| Colours, type, layout | `src/assets/css/site.css` (the colour and type tokens are at the top) |
| A new article | Copy a folder in `src/pages/insights/`, change the top block and the text. It appears on the insights page and the home page by date. Then run `python3 tools/make_og.py --missing` for its share image. |
| The logo | Replace `logo-mark.svg` (the truck) and `logo-full.svg` (truck and name) in `src/assets/img/`, then run `python3 tools/make_brand.py`. |
| Remove a page | Delete its folder in `src/pages/`, remove it from `site.json` if listed there, run the build and the check. The check lists any link that now points nowhere. |

Short codes used in pages: `{{phone}}`, `{{tel}}`, `{{email}}`, `{{email-wbr}}`, `{{hours}}`, `{{crumbs}}`, `{{faq}}`, `{{posts|3}}`, `{{services|lease}}`, `{{tools|3}}`,
`{{related|/a/|/b/}}`, `{{industries}}`, `{{glossary}}`, `{{charges}}`, `{{cta|heading|text|button|address|second button|address}}`.

Switches: `{{#phone}}shown when a phone number is set{{/phone}}` and `{{^phone}}shown when it is not{{/phone}}`. The same pair exists for `reply`.

## Put it live

1. Push this folder to a private GitHub repository.
2. Connect the repository to Cloudflare Pages or Netlify. Build command `python3 build.py`, output folder `dist`.
   (Or build locally and upload `dist/`.)
3. `hosting/_headers` and `hosting/_redirects` are copied into `dist/` by the build. Both hosts read them.
4. The intake webhook exists and its address is in `site.json` as `config.formEndpoint` (see `docs/intake.md`). File one test request from the host's test address and check the Front Desk board.
5. Create Microsoft 365 "Request files" links and put them in `config.uploadLinks`.
6. Point the domain at the host. Leave the mail (MX) records as they are.
7. Submit `https://www.independentleaseconsultants.com/sitemap.xml` in Google Search Console.

If `formEndpoint` is emptied, a live form opens a pre-addressed email to the address in `site.json` instead of posting.
In the preview build, forms show a "preview only" notice and send nothing, whatever the setting.

## Rules the site keeps

- No client names, rates or dollar figures. Results and industry examples are anonymized.
- Everything is offered as ILC. No other company's products appear.
- A no-affiliation statement for Ryder and Penske is in the footer and on the lessor pages.
- No third-party scripts unless an analytics key is set in `site.json`.
- Forms refuse text shaped like a Social Security number. Tools keep what is typed in the visitor's own browser.

## What is where

    site.json                 site-wide facts, menus, lists, settings
    build.py                  the builder
    src/pages/                one folder per page
    src/data/                 requests, industries, glossary, charges
    src/assets/               stylesheet, scripts, fonts (IBM Plex, OFL licence), icons
    hosting/                  _headers and _redirects for the host
    intake/                   a copy of the Zapier workflow that files each form on the Front Desk board
    tools/                    check.py, test_tools.js, make_field_map.py, make_brand.py, make_og.py
    docs/                     intake record, intake field map, launch plan pointer
