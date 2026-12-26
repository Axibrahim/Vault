"""Cheap guards for the browser code, so a renamed element does not break a screen silently."""
import json
import re
from pathlib import Path

STATIC = Path(__file__).resolve().parent.parent / "static"
HTML = (STATIC / "templates" / "index.html").read_text(encoding="utf-8")
JS_FILES = sorted((STATIC / "js").rglob("*.js"))


def html_ids():
    return set(re.findall(r'\bid="([\w-]+)"', HTML))


def test_every_element_the_javascript_looks_up_exists_in_the_page():
    wanted = {}
    for path in JS_FILES:
        for found in re.findall(r"""(?:\$|getElementById)\(\s*["']([\w-]+)["']\s*\)""", path.read_text(encoding="utf-8")):
            wanted.setdefault(found, path.name)
    missing = {name: file for name, file in wanted.items() if name not in html_ids()}
    assert not missing, f"ids used in JavaScript but missing from index.html: {missing}"


def test_every_screen_has_its_container_in_the_page():
    dom = (STATIC / "js" / "ui" / "dom.js").read_text(encoding="utf-8")
    views = re.search(r"const VIEWS = \[(.*?)\]", dom).group(1)
    for name in re.findall(r'"(\w+)"', views):
        assert f"{name}-view" in html_ids(), f"screen '{name}' has no #{name}-view in index.html"


def test_javascript_modules_import_files_that_exist():
    for path in JS_FILES:
        for target in re.findall(r"""from\s+["'](\.{1,2}/[^"']+)["']""", path.read_text(encoding="utf-8")):
            assert (path.parent / target).resolve().is_file(), f"{path.name} imports missing file {target}"


def test_static_assets_in_the_page_exist():
    missing = [t for t in re.findall(r"filename='([^']+)'", HTML) if not (STATIC / t).is_file()]
    assert not missing, f"index.html references files that are not in the repo: {missing}"


def test_app_icons_in_the_manifest_exist():
    manifest = json.loads((STATIC / "manifest.webmanifest").read_text(encoding="utf-8"))
    missing = [i["src"] for i in manifest["icons"] if not (STATIC.parent / i["src"].lstrip("/")).is_file()]
    assert not missing, f"manifest.webmanifest references icons that are not in the repo: {missing}"


def test_service_worker_precache_files_exist():
    sw = (STATIC / "sw.js").read_text(encoding="utf-8")
    missing = [p for p in re.findall(r'"(/static/[^"]+)"', sw) if not (STATIC.parent / p.lstrip("/")).is_file()]
    assert not missing, f"sw.js pre-caches files that are not in the repo: {missing}"


def test_page_has_no_inline_styles_or_scripts_the_csp_would_block():
    # The CSP only allows files from this site, so an inline style, inline script or on* handler would silently do nothing.
    assert not re.search(r"<style\b", HTML), "inline <style> blocks are blocked by the CSP"
    assert not re.search(r'\sstyle="', HTML), "style attributes are blocked by the CSP; use a class"
    assert not re.search(r"<script(?![^>]*\bsrc=)", HTML), "inline <script> blocks are blocked by the CSP"
    assert not re.search(r'\son[a-z]+="', HTML), "inline event handlers are blocked by the CSP"


def test_every_sidebar_item_has_a_handler():
    shell = (STATIC / "js" / "ui" / "shell.js").read_text(encoding="utf-8")
    handled = set(re.findall(r"^\s+(\w+): \(\) =>", re.search(r"const NAV = \{(.*?)\n\};", shell, re.S).group(1), re.M))
    in_page = set(re.findall(r'data-nav="(\w+)"', HTML))
    assert in_page and in_page == handled, f"sidebar items {in_page} vs handlers {handled}"


def test_every_home_tab_has_a_button_and_every_pane_a_tab():
    tabs = set(re.findall(r'data-home="(\w+)"', HTML))
    shell = (STATIC / "js" / "ui" / "shell.js").read_text(encoding="utf-8")
    listed = set(re.findall(r'"(\w+)"', re.search(r"const HOME_TABS = \[(.*?)\]", shell).group(1)))
    assert tabs == listed, f"tabs in the page {tabs} vs tabs in shell.js {listed}"
    for pane in ("pane-send", "pane-receive", "pane-send-phone", "pane-receive-phone"):
        assert pane in html_ids(), f"#{pane} is missing; selectHome() shows and hides it"


def test_files_the_stylesheets_point_to_exist():
    for css in sorted((STATIC / "css").glob("*.css")):
        for target in re.findall(r"url\(\s*[\"']?([^)\"']+)[\"']?\s*\)", css.read_text(encoding="utf-8")):
            if target.startswith(("data:", "#")):
                continue
            assert (css.parent / target).resolve().is_file(), f"{css.name} points to missing file {target}"


def test_the_page_loads_every_stylesheet_in_the_folder():
    linked = set(re.findall(r"filename='css/([\w.-]+)'", HTML))
    on_disk = {p.name for p in (STATIC / "css").glob("*.css")}
    assert linked == on_disk, f"stylesheets linked {linked} vs in the folder {on_disk}"