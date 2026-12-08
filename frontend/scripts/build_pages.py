#!/usr/bin/env python3
"""Сборка HTML лендингов.

  python3 scripts/build_pages.py pages   — подставить общие блоки из partials/ в страницы
  python3 scripts/build_pages.py hash    — проставить ?v=<хэш содержимого> у локальных CSS/JS во всех HTML
  python3 scripts/build_pages.py build   — pages + hash
  python3 scripts/build_pages.py check   — проверить, что всё собрано (ничего не меняет, код выхода 1)

Запускается из frontend/ через make (make pages / make hash / make build / make check).

Общие блоки. Страница остаётся обычным HTML-файлом, который правят как раньше. Общий блок
в ней обрамлён метками:

    <!-- @partial modal-offer.ru-yoga -->
    …содержимое, которое make pages перезапишет…
    <!-- @end -->

Содержимое берётся из partials/modal-offer.ru-yoga.html. Метка может передать переменные:
<!-- @partial form.ru title="Бронирование номера" guests="1" -->. В партиале {{title}} —
подстановка, {{#if guests}}…{{/if}} — кусок, который выводится, только если переменная
задана и не пустая. Править общий блок нужно в партиале: правка внутри меток на странице
пропадёт при следующей сборке (make check об этом предупредит).
"""
import hashlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent  # frontend/

# Каталоги, которые не являются страницами сайта
SKIP_DIRS = {"partials", "scripts", "node_modules"}
PARTIALS = ROOT / "partials"


def html_files():
    for path in sorted(ROOT.rglob("*.html")):
        rel = path.relative_to(ROOT)
        if rel.parts[0] in SKIP_DIRS:
            continue
        yield path


# ── Общие блоки ────────────────────────────────────────────────────────────

PARTIAL_BLOCK = re.compile(
    r'^(?P<indent>[ \t]*)<!-- @partial (?P<name>[\w.-]+)(?P<args>(?:\s+[\w-]+="[^"]*")*)\s*-->\n'
    r'(?P<body>.*?)'
    r'^(?P=indent)<!-- @end -->',
    re.M | re.S,
)
ARG = re.compile(r'([\w-]+)="([^"]*)"')
IF_BLOCK = re.compile(r'^[ \t]*\{\{#if ([\w-]+)\}\}[ \t]*\n(.*?)^[ \t]*\{\{/if\}\}[ \t]*\n', re.M | re.S)
VAR = re.compile(r'\{\{([\w-]+)\}\}')


def render_partial(name: str, variables: dict, where: str) -> str:
    path = PARTIALS / f"{name}.html"
    if not path.is_file():
        raise SystemExit(f"{where}: нет партиала partials/{name}.html")
    text = path.read_text(encoding="utf-8")
    text = IF_BLOCK.sub(lambda m: m.group(2) if variables.get(m.group(1)) else "", text)

    def var(m):
        key = m.group(1)
        if key not in variables:
            raise SystemExit(f"{where}: партиалу {name} нужна переменная {key}")
        return variables[key]

    return VAR.sub(var, text)


def indent_text(text: str, indent: str) -> str:
    return "".join(indent + line if line.strip("\n") else line for line in text.splitlines(keepends=True))


def apply_partials(text: str, html: Path) -> str:
    where = str(html.relative_to(ROOT))

    def repl(m):
        variables = dict(ARG.findall(m.group("args")))
        body = render_partial(m.group("name"), variables, where)
        if not body.endswith("\n"):
            body += "\n"
        indent = m.group("indent")
        head = m.group(0)[: m.start("body") - m.start(0)]
        return f"{head}{indent_text(body, indent)}{indent}<!-- @end -->"

    return PARTIAL_BLOCK.sub(repl, text)


# ── Версии кэша ────────────────────────────────────────────────────────────
# /css/… и /js/… отдаются с Cache-Control: immutable на год, HTML — no-cache.
# Версия = первые 8 символов sha256 содержимого: меняется файл — меняется адрес.

ASSET_REF = re.compile(r'(?P<attr>(?:src|href)=")(?P<path>/?(?:css|js)/[\w.-]+\.(?:css|js))(?:\?v=[^"]*)?"')


def asset_hash(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:8]


def resolve_asset(html: Path, ref: str) -> Path:
    if ref.startswith("/"):
        return ROOT / ref.lstrip("/")
    return html.parent / ref


def apply_hashes(text: str, html: Path, cache: dict) -> str:
    def repl(m):
        asset = resolve_asset(html, m.group("path"))
        if not asset.is_file():
            raise SystemExit(f"{html.relative_to(ROOT)}: нет файла {m.group('path')}")
        key = str(asset)
        if key not in cache:
            cache[key] = asset_hash(asset)
        return f'{m.group("attr")}{m.group("path")}?v={cache[key]}"'

    return ASSET_REF.sub(repl, text)


def cmd_build(write: bool, partials: bool = True, hashes: bool = True) -> int:
    cache = {}
    stale = []
    for html in html_files():
        old = html.read_text(encoding="utf-8")
        new = apply_partials(old, html) if partials else old
        new = apply_hashes(new, html, cache) if hashes else new
        if new != old:
            stale.append(html.relative_to(ROOT))
            if write:
                html.write_text(new, encoding="utf-8")
    if write:
        for rel in stale:
            print(f"✓ собрано: {rel}")
        if not stale:
            print("✓ все страницы актуальны")
        return 0
    for rel in stale:
        print(f"✗ {rel} не собран: общие блоки или ?v= расходятся с partials/ и CSS/JS — запустите make build")
    return 1 if stale else 0


def main(argv):
    cmd = argv[1] if len(argv) > 1 else "build"
    if cmd == "pages":
        return cmd_build(write=True, hashes=False)
    if cmd == "hash":
        return cmd_build(write=True, partials=False)
    if cmd == "build":
        return cmd_build(write=True)
    if cmd == "check":
        return cmd_build(write=False)
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
