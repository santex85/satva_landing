#!/usr/bin/env python3
"""Сборка HTML лендингов.

  python3 scripts/build_pages.py hash    — проставить ?v=<хэш содержимого> у локальных CSS/JS во всех HTML
  python3 scripts/build_pages.py check   — проверить, что версии актуальны (ничего не меняет, код выхода 1)

Запускается из frontend/ через make (make hash / make build / make check).
"""
import hashlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent  # frontend/

# Каталоги, которые не являются страницами сайта
SKIP_DIRS = {"partials", "scripts", "node_modules"}


def html_files():
    for path in sorted(ROOT.rglob("*.html")):
        rel = path.relative_to(ROOT)
        if rel.parts[0] in SKIP_DIRS:
            continue
        yield path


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


def cmd_hash(write: bool) -> int:
    cache = {}
    stale = []
    for html in html_files():
        old = html.read_text(encoding="utf-8")
        new = apply_hashes(old, html, cache)
        if new != old:
            stale.append(html.relative_to(ROOT))
            if write:
                html.write_text(new, encoding="utf-8")
    if write:
        for rel in stale:
            print(f"✓ версии обновлены: {rel}")
        if not stale:
            print("✓ версии CSS/JS актуальны")
        return 0
    for rel in stale:
        print(f"✗ устаревшие ?v= в {rel} — запустите make build")
    return 1 if stale else 0


def main(argv):
    cmd = argv[1] if len(argv) > 1 else "hash"
    if cmd == "hash":
        return cmd_hash(write=True)
    if cmd == "check":
        return cmd_hash(write=False)
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
