// Полностраничные скриншоты шести лендингов. Всё, что меняется от запуска к запуску,
// зафиксировано: случайный порядок отзывов, дата, внешние скрипты, баннер cookies,
// анимации появления, кадры видео.
const { test, expect } = require('@playwright/test');

const PAGES = [
    { name: 'en-home', path: '/index.html' },
    { name: 'ru-home', path: '/ru/index.html' },
    { name: 'ru-hotel', path: '/ru/hotel/index.html' },
    { name: 'ru-veg', path: '/ru/veg/index.html' },
    { name: 'en-partners', path: '/partners/index.html' },
    { name: 'ru-partners', path: '/ru/partners/index.html' },
];

const FIXED_NOW = new Date('2026-12-01T10:00:00+07:00');

test.beforeEach(async ({ page, baseURL }) => {
    await page.clock.setFixedTime(FIXED_NOW);

    await page.addInitScript(() => {
        // Детерминированный Math.random (перемешивание отзывов и т.п.)
        let seed = 42;
        Math.random = () => {
            seed = (seed + 0x6d2b79f5) | 0;
            let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        // Баннер cookies уже «принят» — не перекрывает низ экрана
        try {
            localStorage.setItem('satva_consent', JSON.stringify({
                version: '2026-06-11', necessary: true, analytics: false, marketing: false,
                updatedAt: '2026-12-01T00:00:00.000Z',
            }));
        } catch (e) { /* ignore */ }
    });

    // Только локальная статика: аналитика, чат, капча, пиксели — мимо
    const origin = new URL(baseURL).origin;
    await page.route('**/*', (route) => {
        const url = route.request().url();
        if (url.startsWith(origin) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
        return route.abort();
    });
    // API на статическом сервере нет — отвечаем пустым, чтобы не висели запросы
    await page.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
});

async function settle(page) {
    await page.evaluate(async () => {
        // Пролистать страницу, чтобы подгрузились loading="lazy" картинки
        const step = Math.max(200, Math.floor(window.innerHeight * 0.8));
        document.documentElement.style.scrollSnapType = 'none';
        document.documentElement.style.scrollBehavior = 'auto';
        for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
            window.scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 40));
        }
        window.scrollTo(0, 0);
        document.querySelectorAll('img[loading="lazy"]').forEach((img) => { img.loading = 'eager'; });
        await Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((r) => {
            img.addEventListener('load', r, { once: true });
            img.addEventListener('error', r, { once: true });
        }))));
        // Декодировать все картинки синхронно: иначе на длинной странице Chromium
        // перекодирует их между двумя кадрами снимка и тот «не стабилизируется»
        document.querySelectorAll('img').forEach((img) => { img.decoding = 'sync'; });
        await Promise.all([...document.images].map((img) => img.decode().catch(() => null)));
        await document.fonts.ready;
        // Анимации появления — сразу в конечном состоянии
        document.querySelectorAll('.yoga-fade-in').forEach((el) => el.classList.add('is-visible'));
        document.documentElement.style.scrollSnapType = '';
        document.documentElement.style.scrollBehavior = '';
        window.scrollTo(0, 0);
    });
    await page.waitForTimeout(300);
}

for (const p of PAGES) {
    test(p.name, async ({ page }) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(String(err)));

        await page.goto(p.path, { waitUntil: 'load' });
        await settle(page);

        await expect(page).toHaveScreenshot(`${p.name}.png`, {
            fullPage: true,
            mask: [page.locator('video'), page.locator('iframe')],
        });

        expect(errors, 'JS-ошибки на странице').toEqual([]);
    });
}
