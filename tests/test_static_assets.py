"""
The interface has to work on a network with no way out to the internet.

That is the normal case for a management segment, and it is the one place
where a missing file is silent: the browser cannot fetch the script, the
topology page draws nothing, and nothing in the logs says why. So every
asset the interface needs ships with it, and this file is what stops a
convenient CDN URL from creeping back in.

The second half is about the language switch. The dictionary in
static/js/i18n.js was written for pages that then went on to hard-code
their English anyway, so here we check the other direction too: that every
key the pages ask for exists, in all three languages.
"""
import hashlib
import pathlib
import re

import pytest

REPO = pathlib.Path(__file__).resolve().parent.parent
STATIC = REPO / "static"
PAGES = sorted(STATIC.glob("*.html"))
SCRIPTS = sorted((STATIC / "js").glob("*.js"))
VUE = sorted(p for p in (REPO / "ui" / "src").rglob("*") if p.suffix in (".js", ".vue"))

# static/vendor/README.md records this too, and says how to change it.
D3 = STATIC / "vendor" / "d3-7.9.0.min.js"
D3_SHA256 = "f2094bbf6141b359722c4fe454eb6c4b0f0e42cc10cc7af921fc158fceb86539"

# Example values in form fields (placeholders), not fetches.
ALLOWED_EXTERNAL = {"http://localhost:9200", "https://…", "https://topomon.corp.local"}


def read(path):
    return path.read_text(encoding="utf-8")


# -- nothing is fetched from the internet ----------------------------------


@pytest.mark.parametrize("page", PAGES, ids=lambda p: p.name)
def test_a_page_never_reaches_outside_for_an_asset(page):
    urls = set(re.findall(r"""["'(](https?://[^"')\s]+)""", read(page)))
    assert urls - ALLOWED_EXTERNAL == set(), (
        "%s loads something over the network. A management segment usually "
        "has no route to the internet, and the browser fails quietly. Ship "
        "the file in static/vendor/ instead." % page.name
    )


@pytest.mark.parametrize("script", SCRIPTS + VUE, ids=lambda p: p.name)
def test_a_script_never_reaches_outside_for_an_asset(script):
    urls = set(re.findall(r"""["'`](https?://[^"'`)\s]+)""", read(script)))
    assert urls - ALLOWED_EXTERNAL == set(), (
        "%s fetches from the network at runtime." % script.name
    )


def test_what_was_built_never_reaches_outside():
    # Names, not addresses: of SVG and MathML, and where Vue explains an error
    names = re.compile(r"https?://(www\.w3\.org/|vuejs\.org/error-reference/)")
    for script in (STATIC / "app").glob("*.js"):
        urls = set(re.findall(r"https?://[^\"'`)\s]+", read(script)))
        assert {u for u in urls if not names.match(u)} - ALLOWED_EXTERNAL == set(), script.name
    assert "MIT" in read(STATIC / "app" / "THIRD-PARTY-LICENSES.txt")


def test_the_topology_page_loads_the_d3_that_ships_with_it():
    html = read(STATIC / "index.html")
    src = "/static/vendor/d3-7.9.0.min.js"
    assert '<script src="%s">' % src in html
    assert D3.is_file(), "%s is referenced but not in the repository" % src


def test_the_vendored_d3_is_the_file_we_checked():
    digest = hashlib.sha256(D3.read_bytes()).hexdigest()
    assert digest == D3_SHA256, (
        "static/vendor/d3-7.9.0.min.js is not the npm d3@7.9.0 build any more. "
        "If that is deliberate, follow static/vendor/README.md and update the "
        "hash here as well."
    )
    assert "d3js.org v7.9.0" in read(D3)[:200]


def test_the_vendored_file_ships_its_licence():
    licence = read(STATIC / "vendor" / "LICENSE.d3")
    assert "Mike Bostock" in licence
    assert "Permission to use, copy, modify" in licence


def test_the_server_serves_the_vendored_directory():
    # static/ is mounted whole, but a .gitignore or a stray build step could
    # leave the directory out of the image, so ask the application for it.
    import asyncio

    from tests.conftest import authed_client

    import app.main as main_module

    async def fetch():
        async with authed_client(main_module.app, "viewer") as client:
            return await client.get("/static/vendor/d3-7.9.0.min.js")

    response = asyncio.run(fetch())
    assert response.status_code == 200
    assert hashlib.sha256(response.content).hexdigest() == D3_SHA256


def test_every_font_the_theme_asks_for_ships_and_is_the_one_we_recorded():
    fonts = STATIC / "vendor" / "fonts"
    asked = set(re.findall(r'url\("/static/vendor/fonts/([^"]+)"\)',
                           read(STATIC / "css" / "theme-tactical.css")))
    recorded = dict(re.findall(r"^\| `([\w.-]+\.woff2)` \|.*`([0-9a-f]{64})` \|$",
                               read(STATIC / "vendor" / "README.md"), re.M))
    assert asked == set(recorded) == {p.name for p in fonts.glob("*.woff2")}
    for name, digest in recorded.items():
        assert hashlib.sha256((fonts / name).read_bytes()).hexdigest() == digest, name
        family = name.split("-latin-")[0]
        assert "SIL Open Font License" in read(fonts / ("LICENSE.%s" % family))


# -- the language switch ---------------------------------------------------


def admin_dictionary():
    """
    static/js/i18n-admin.js: one entry per key, the three languages side by
    side - key: ['English', '繁體中文', '简体中文'].
    """
    src = read(STATIC / "js" / "i18n-admin.js")
    entries = {}
    for m in re.finditer(r"^\s{8}'?([A-Za-z0-9_-]+)'?: \[(.*?)\],\s*$", src, re.M | re.S):
        values = re.findall(r"'((?:[^'\\]|\\.)*)'", m.group(2))
        entries[m.group(1)] = values
    return entries


def dictionaries():
    """The three translation tables, as key sets: i18n.js plus i18n-admin.js."""
    src = read(STATIC / "js" / "i18n.js")
    heads = [
        (m.group(1).strip("'"), m.start())
        for m in re.finditer(r"^        ('?[\w-]+'?): \{$", src, re.M)
    ]
    assert [name for name, _ in heads] == ["en", "zh-TW", "zh-CN"], heads
    bounds = [start for _, start in heads] + [len(src)]
    extra = set(admin_dictionary())
    return {
        name: set(re.findall(r"^\s{12}([A-Za-z0-9_]+):", src[start:end], re.M)) | extra
        for (name, start), end in zip(heads, bounds[1:])
    }


def test_every_admin_string_has_all_three_languages():
    entries = admin_dictionary()
    assert len(entries) > 200, "the i18n-admin.js parser found too few entries"
    short = {k: v for k, v in entries.items() if len(v) != 3 or not all(x.strip() for x in v)}
    assert not short, "entries without exactly three non-empty strings: %s" % sorted(short)


# Built from a prefix: t('kind_' + kind) - no search for t('...') finds these
BUILT = {
    "kind_": ["backup", "delete-backup", "restore", "upgrade", "check-update", "tls", "doctor"],
    "ev_": ["alert_new", "alert_resolved", "health_failed", "job_finished"],
    "st_": ["sent", "pending", "failed"],
    "trig_": ["manual", "scheduled", "cli"],
}


def test_every_text_built_from_a_prefix_exists():
    entries = admin_dictionary()
    missing = sorted(p + v for p, values in BUILT.items() for v in values if p + v not in entries)
    assert not missing, "used but not defined: %s" % missing


def test_no_text_is_left_over():
    """A text that no page shows any more is still translated, and read, by the next person."""
    sources = "".join(read(p) for p in VUE + SCRIPTS if not p.name.startswith("i18n"))
    named = set(re.findall(r"'([\w-]+)'", sources))
    built = tuple(BUILT) + ("warn_",)
    left = sorted(k for k in dictionaries()["en"] if k not in named and not k.startswith(built)
                  and not k.endswith("Title"))
    assert not left, "defined but not used: %s" % left


def referenced_keys():
    keys = set()
    for page in PAGES:
        keys |= set(
            re.findall(
                r'data-i18n(?:-placeholder|-title)?="([A-Za-z0-9_]+)"', read(page)
            )
        )
    for script in SCRIPTS:
        keys |= set(re.findall(r"\bt\('([A-Za-z0-9_]+)'\)", read(script)))
    for source in VUE:
        # t('key'), t('key', { n }), t(wrong ? 'key' : 'other')
        for call in re.findall(r"\bt\(([^()]*(?:\([^()]*\)[^()]*)*)\)", read(source)):
            chosen = call.split(", {")[0]
            built = re.match(r"'([a-z]+_)' \+", chosen)
            if built:
                assert built.group(1) in BUILT, "%s: add %s to BUILT" % (source.name, built.group(1))
                continue
            keys |= set(re.findall(r"(?:^|\? |: |\|\| )'([A-Za-z0-9_]+)'", chosen))
    return keys


def test_no_language_shadows_its_own_key():
    # A key written twice in one object literal is not an error in
    # JavaScript - the later one quietly wins. The dictionary had thirteen
    # of them, four with different wording, so the page showed one string
    # while the file suggested another.
    src = read(STATIC / "js" / "i18n.js")
    heads = [
        (m.group(1).strip("'"), m.start())
        for m in re.finditer(r"^        ('?[\w-]+'?): \{$", src, re.M)
    ]
    bounds = [start for _, start in heads] + [len(src)]
    for (name, start), end in zip(heads, bounds[1:]):
        keys = re.findall(r"^\s{12}([A-Za-z0-9_]+):", src[start:end], re.M)
        twice = sorted({key for key in keys if keys.count(key) > 1})
        assert not twice, "%s defines %s more than once" % (name, twice)


def test_the_back_office_does_not_change_the_words_of_other_pages():
    # i18n-admin.js is merged over i18n.js on every page. It had an "all" of
    # its own, and the alerts page's tab read "（全部）".
    src = read(STATIC / "js" / "i18n.js")
    ours = set(re.findall(r"^\s{12}([A-Za-z0-9_]+):", src, re.M))
    both = {k: v for k, v in admin_dictionary().items() if k in ours}
    different = [k for k, texts in both.items()
                 if re.findall(r"^\s{12}%s: '((?:[^'\\]|\\.)*)'" % k, src, re.M) != texts]
    assert not different, "two texts under one name: %s" % different


def test_every_language_has_the_same_keys():
    tables = dictionaries()
    en = tables["en"]
    for lang, keys in tables.items():
        assert keys == en, "%s differs from en: %s" % (
            lang,
            sorted(keys ^ en),
        )


def test_nothing_asks_for_a_key_that_does_not_exist():
    tables = dictionaries()
    wanted = referenced_keys()
    assert wanted, "the parser found no i18n references at all"
    for lang, keys in tables.items():
        assert not (wanted - keys), "%s is missing %s" % (
            lang,
            sorted(wanted - keys),
        )


# -- the Vue pages ---------------------------------------------------------
#
# Strings used to be visible in English on a Chinese page: the dictionary had
# them all along, the page just never asked.

# The same in every language: the product, the community most devices ship with, and a language in its own words
NAMES = {"mf-topomon", "public", "English"}


@pytest.mark.parametrize("source", [p for p in VUE if p.suffix == ".vue"], ids=lambda p: p.name)
def test_every_word_on_a_vue_page_goes_through_the_dictionary(source):
    template = re.search(r"^<template>(.*)^</template>|^<template>(.*)</template>$", read(source), re.S | re.M)
    assert template, "no template found"
    html = re.sub(r"<!--.*?-->", "", template.group(1) or template.group(2) or "", flags=re.S)
    html = re.sub(r"\{\{.*?\}\}", "", html, flags=re.S)
    # The attributes that are read out or shown, written as plain text
    words = set(re.findall(r"""\s(?:title|placeholder|aria-label|alt)="([^"]*[A-Za-z][^"]*)\"""", html))
    # A tag, with the attributes that contain "=>" and ">" inside their quotes
    text = re.sub(r"""<(?:[^<>"']|"[^"]*"|'[^']*')*>""", "\n", html)
    words |= {line.strip() for line in text.splitlines() if re.search(r"[A-Za-z]{2,}", line)}
    assert words - NAMES == set(), "%s: shown in English whatever language is chosen" % source.name
