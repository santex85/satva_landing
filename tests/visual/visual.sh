#!/usr/bin/env bash
# Визуальная проверка лендингов (Playwright, 375px и 1280px) и проверка форм заявки:
# тело запроса POST /api/booking с основной формы и попапа на каждой странице сравнивается с эталоном.
#
#   ./visual.sh baseline          — снять эталоны с текущего frontend/ этого checkout
#   ./visual.sh baseline origin/main — снять эталоны с коммита/ветки (через временный git worktree);
#                                   так в эталон не попадут локальные незакоммиченные правки.
#                                   Берите origin/main (сначала git fetch): локальная main может отставать
#   ./visual.sh check             — сравнить текущий frontend/ с эталонами
#   ./visual.sh report            — открыть HTML-отчёт с картинками «было / стало / разница»
#
# Перед check соберите CSS (make css в frontend/), иначе сравнивается старый yoga.css.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(git -C "$HERE" rev-parse --show-toplevel)"
cd "$HERE"

if [ ! -d node_modules/@playwright/test ]; then
    npm install --no-audit --no-fund
fi
npx playwright install chromium >/dev/null

cmd="${1:-check}"
case "$cmd" in
    baseline)
        ref="${2:-}"
        if [ -n "$ref" ]; then
            tmp="$(mktemp -d)"
            trap 'git -C "$REPO" worktree remove --force "$tmp/src" >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
            git -C "$REPO" worktree add --detach "$tmp/src" "$ref" >/dev/null
            echo "Эталоны с $ref ($(git -C "$tmp/src" rev-parse --short HEAD))"
            FRONTEND_DIR="$tmp/src/frontend" npx playwright test --update-snapshots=all
        else
            echo "Эталоны с рабочей копии $REPO/frontend"
            npx playwright test --update-snapshots=all
        fi
        ;;
    check)
        npx playwright test
        ;;
    report)
        npx playwright show-report report
        ;;
    *)
        echo "usage: $0 baseline [git-ref] | check | report" >&2
        exit 2
        ;;
esac
