// Визуальная проверка лендингов: полностраничные скриншоты на 375px и 1280px.
// Статику раздаёт python http.server из FRONTEND_DIR (по умолчанию — frontend/ этого checkout).
// Эталоны лежат в baseline/ (в git не попадают), отчёт с картинками различий — в report/.
const path = require('path');
const { defineConfig } = require('@playwright/test');

const PORT = Number(process.env.VISUAL_PORT || 8799);
const FRONTEND_DIR = path.resolve(process.env.FRONTEND_DIR || path.join(__dirname, '..', '..', 'frontend'));

module.exports = defineConfig({
    testDir: __dirname,
    testMatch: ['pages.spec.js', 'forms.spec.js', 'stats.spec.js'],
    outputDir: path.join(__dirname, 'results'),
    snapshotPathTemplate: '{testDir}/baseline/{projectName}/{arg}{ext}',
    fullyParallel: true,
    workers: 4,
    retries: 0,
    timeout: 120_000,
    reporter: [['list'], ['html', { outputFolder: path.join(__dirname, 'report'), open: 'never' }]],
    expect: {
        toHaveScreenshot: {
            // Сглаживание шрифтов даёт единичные пиксели шума; сдвиг блока — тысячи.
            threshold: 0.2,
            maxDiffPixels: 200,
            animations: 'disabled',
            caret: 'hide',
        },
    },
    use: {
        baseURL: `http://127.0.0.1:${PORT}`,
        reducedMotion: 'reduce',
        locale: 'ru-RU',
        timezoneId: 'Asia/Bangkok',
    },
    projects: [
        {
            name: 'mobile-375',
            use: {
                browserName: 'chromium',
                viewport: { width: 375, height: 812 },
                // 1x: страница на телефоне длиной 20–30 тыс. px, в 2x снимок упирается в лимит Chromium
                deviceScaleFactor: 1,
                isMobile: true,
                hasTouch: true,
            },
        },
        // /veg/ листается экранами: раскладка зависит от высоты телефона — низкий и высокий
        {
            name: 'mobile-375x667',
            testMatch: 'pages.spec.js',
            grep: /(ru|en)-veg$/,
            use: { browserName: 'chromium', viewport: { width: 375, height: 667 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
        },
        {
            name: 'mobile-412x915',
            testMatch: 'pages.spec.js',
            grep: /(ru|en)-veg$/,
            use: { browserName: 'chromium', viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
        },
        {
            name: 'desktop-1280',
            use: {
                browserName: 'chromium',
                viewport: { width: 1280, height: 800 },
                deviceScaleFactor: 1,
            },
        },
    ],
    webServer: {
        command: `python3 -m http.server ${PORT} --bind 127.0.0.1 --directory "${FRONTEND_DIR}"`,
        url: `http://127.0.0.1:${PORT}/index.html`,
        reuseExistingServer: false,
        stdout: 'ignore',
        stderr: 'ignore',
    },
});
