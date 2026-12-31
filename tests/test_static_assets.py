"""
The interface has to work on a network with no way out to the internet.

That is the normal case for a management segment, and it is the one place
where a missing file is silent: the browser cannot fetch the script, the
topology page draws nothing, and nothing in the logs says why. So every
asset the interface needs ships with it, and this file is what stops a
convenient CDN URL from creeping back in.

The interface is written in frontend/ and built into static/app, which is
committed: the servers have no Node, and an upgrade is a `git pull`. So the
build is one more thing that can be missing or half there, and the middle part
checks that what is served is complete. (That it was built from *these*
sources is the `frontend` job in .github/workflows/ci.yml: it builds again and
compares.)

The last part is about the language switch. The dictionary in
static/js/i18n.js was written for pages that then went on to hard-code
their English anyway, so here we check the other direction too: that every
key the pages ask for exists, in all three languages.
"""
import hashlib
import json
import pathlib
import re

import pytest

REPO = pathlib.Path(__file__).resolve().parent.parent
STATIC = REPO / "static"
APP = STATIC / "app"
FRONTEND = REPO / "frontend"
PAGES = [STATIC / "login.html", FRONTEND / "index.html", APP / "index.html"]
COMPONENTS = sorted((FRONTEND / "src").rglob("*.vue"))
SCRIPTS = sorted((STATIC / "js").glob("*.js")) + sorted((FRONTEND / "src").rglob("*.js"))
STYLES = sorted((STATIC / "css").glob("*.css")) + sorted((FRONTEND / "src").rglob("*.css"))
BUILT = sorted((APP / "assets").glob("*"))

# Example values in form fields (placeholders), not fetches.
ALLOWED_EXTERNAL = {"https://…", "https://topomon.corp.local"}
# Names rather than addresses - XML namespaces - and the page Vue prints next
# to an error number. Nothing opens them.
NOT_AN_ADDRESS = ("http://www.w3.org/", "https://vuejs.org/error-reference/")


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


@pytest.mark.parametrize("script", SCRIPTS + COMPONENTS + BUILT, ids=lambda p: p.name)
def test_a_script_never_reaches_outside_for_an_asset(script):
    urls = set(re.findall(r"""["'`(](https?://[^"'`)\s]+)""", read(script)))
    urls = {url for url in urls if not url.startswith(NOT_AN_ADDRESS)}
    assert urls - ALLOWED_EXTERNAL == set(), (
        "%s fetches from the network at runtime." % script.name
    )


@pytest.mark.parametrize("sheet", STYLES, ids=lambda p: p.name)
def test_a_stylesheet_never_reaches_outside_for_an_asset(sheet):
    assert not re.findall(r"(?:url\(|@import)\s*[\"']?(?:https?:)?//", read(sheet))


# -- the build that is served ----------------------------------------------


def _referenced(text):
    """The /static/... files a page or a stylesheet asks the browser to load"""
    return set(re.findall(r"""(?:src=|href=|url\()["']?(/static/[^"')?\s>]+)""", text))


def test_the_build_is_complete_and_nothing_is_left_over():
    page = read(APP / "index.html")
    wanted = _referenced(page)
    for sheet in (p for p in BUILT if p.suffix == ".css"):
        wanted |= _referenced(read(sheet))
    assert any(url.startswith("/static/app/assets/") and url.endswith(".js") for url in wanted)
    missing = sorted(url for url in wanted if not (REPO / url.lstrip("/")).is_file())
    assert not missing, "the page asks for files that are not in the repository: %s" % missing
    unused = sorted(p.name for p in BUILT if "/static/app/assets/" + p.name not in wanted)
    assert not unused, "left over from an earlier build: %s" % unused


def test_the_server_serves_the_page_and_everything_it_asks_for():
    # static/ is mounted whole, but a .gitignore or a stray build step could
    # leave a directory out of the image, so ask the application for it.
    import asyncio

    from tests.conftest import authed_client

    import app.main as main_module

    async def fetch():
        async with authed_client(main_module.app, "viewer") as client:
            pages = [await client.get(p) for p in ("/", "/devices", "/alerts", "/groups", "/settings")]
            files = [await client.get(url) for url in sorted(_referenced(pages[0].text))]
            return pages, files

    pages, files = asyncio.run(fetch())
    for response in pages:
        assert response.status_code == 200
        assert response.text == read(APP / "index.html")
        # The file names carry a hash of what is in them; this page is what
        # names them, so it is the one thing that must never be a stale copy
        assert response.headers["cache-control"] == "no-cache"
    assert {str(r.url).rsplit(".", 1)[-1] for r in files} == {"js", "css"}
    assert {str(r.url): r.status_code for r in files if r.status_code != 200} == {}


def test_what_is_bundled_is_pinned_and_ships_its_licence():
    package = json.loads(read(FRONTEND / "package.json"))
    lock = json.loads(read(FRONTEND / "package-lock.json"))["packages"]
    licences = read(APP / "THIRD-PARTY-LICENSES.txt")
    for name, version in package["dependencies"].items():
        locked = lock["node_modules/" + name]
        assert locked["version"] == version, "%s: an exact version, not a range" % name
        # vue and d3 are each a set of packages, and those used are bundled
        parts = {"vue": "@vue/runtime-core %s" % version, "d3": "d3-selection "}
        assert parts.get(name, "%s %s" % (name, version)) in licences
    assert re.search(r"^d3-\w+ [\d.]+ \(ISC\)$", licences, re.M)
    assert "Permission to use, copy, modify" in licences
    unpinned = [name for name, item in lock.items() if name and not item.get("integrity")]
    assert not unpinned, "installed without a checksum: %s" % unpinned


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


# Keys put together at run time: t('kind_' + job.kind), t(alert.severity)...
# The parser below only sees the half that is written down.
COMPUTED = {
    "kind_": ["backup", "delete-backup", "restore", "upgrade", "check-update", "tls", "doctor"],
    "ev_": ["alert_new", "alert_resolved", "health_failed", "job_finished"],
    "st_": ["sent", "pending", "failed"],
    "trig_": ["manual", "scheduled", "cli"],
}


def referenced_keys():
    keys = {prefix + value for prefix, values in COMPUTED.items() for value in values}
    for page in PAGES:
        keys |= set(
            re.findall(
                r'data-i18n(?:-placeholder|-title)?="([A-Za-z0-9_]+)"', read(page)
            )
        )
    for source in SCRIPTS + COMPONENTS:
        text = read(source)
        keys |= set(re.findall(r"\b[tT]\('([A-Za-z0-9_-]+)'", text))
        # t(open ? 'collapse' : 'expand')
        for pair in re.findall(r"\bt\([^()']*\? '([\w-]+)' : '([\w-]+)'\)", text):
            keys |= set(pair)
    return {key for key in keys if not key.endswith("_")}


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
    assert len(wanted) > 300, "the parser found only %d i18n references" % len(wanted)
    for lang, keys in tables.items():
        assert not (wanted - keys), "%s is missing %s" % (
            lang,
            sorted(wanted - keys),
        )


# -- nothing is written on a page in one language only ----------------------
#
# The topology page once showed "Refresh" and "Active Alerts" on a Chinese
# screen: the dictionary had them all along, the page just never asked.

# Names, units, values as the host reports them, and the languages in their
# own language
SAME_IN_EVERY_LANGUAGE = {
    "mf-topomon", "IP:", "N/A", "CPU:  | MEM:", "SNMP Traps", "HTTP", "STARTTLS", "SSL/TLS",
    "None", "English", "繁體中文", "简体中文", "🌙 Dark · Obsidian", "☀️ Light · Chalk",
    "15s", "30s", "60s", "2m", "me", "remote",
    "path", "free", "unit", "enabled", "PID", "since", "memory", "restarts", "version", "license",
}


def _written_out(component):
    """The words between the tags of a component's template, and in its tooltips"""
    template = re.search(r"<template>(.*)</template>", read(component), re.S)
    if not template:
        return set()
    text = re.sub(r"<!--.*?-->|\{\{.*?\}\}", "", template.group(1), flags=re.S)
    words = re.split(r"""<(?:[^<>"']|"[^"]*"|'[^']*')*>""", text)
    words += re.findall(r"""\s(?:title|aria-label|alt)="([^"]*)\"""", text)
    words = (re.sub(r"&\w+;", "", w).strip() for w in words)
    return {w for w in words if re.search(r"[A-Za-z\u4e00-\u9fff]", w)}


@pytest.mark.parametrize("component", COMPONENTS, ids=lambda p: p.name)
def test_every_word_on_a_page_goes_through_the_dictionary(component):
    left = _written_out(component) - SAME_IN_EVERY_LANGUAGE
    assert not left, (
        "%s shows %s whatever language is chosen" % (component.name, sorted(left))
    )


def test_the_check_above_would_notice(tmp_path):
    page = tmp_path / "Page.vue"
    page.write_text(
        "<template><b :class=\"a > b ? 'x' : 'y'\" title=\"Fit it\">Refresh</b> {{ t('fit') }}</template>",
        encoding="utf-8",
    )
    assert _written_out(page) == {"Refresh", "Fit it"}
