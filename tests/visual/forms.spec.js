// Формы заявки: основная внизу страницы и попап «Оставить заявку» на шести лендингах.
// Тест заполняет форму, отправляет и сохраняет тело запроса POST /api/booking как эталон
// (baseline/<проект>/form-*.json). После правок JS тело запроса должно совпасть побайтно,
// а на странице — показаться сообщение об успехе. Проверка ошибок: пустое имя не уходит на сервер.
const { test, expect } = require('@playwright/test');

const PAGES = [
    { name: 'en-home', path: '/index.html' },
    { name: 'ru-home', path: '/ru/index.html' },
    { name: 'ru-hotel', path: '/ru/hotel/index.html' },
    { name: 'ru-veg', path: '/ru/veg/index.html' },
    { name: 'en-veg', path: '/veg/index.html' },
    { name: 'en-partners', path: '/partners/index.html' },
    { name: 'ru-partners', path: '/ru/partners/index.html' },
];

const FORMS = [
    { key: 'main', form: '#yogaContactForm', p: 'yoga', success: '#yogaFormSuccess', error: '#yogaFormError' },
    { key: 'popup', form: '#yogaLeadFormModal', p: 'yogaLeadModal', success: '#yogaLeadFormSuccess', error: '#yogaLeadFormError' },
];

test.beforeEach(async ({ page, baseURL }) => {
    await page.clock.setFixedTime(new Date('2026-12-01T10:00:00+07:00'));
    await page.addInitScript(() => {
        let seed = 7;
        Math.random = () => {
            seed = (seed + 0x6d2b79f5) | 0;
            let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        // id события для Meta Pixel — постоянный, чтобы тело запроса совпадало между прогонами
        try { crypto.randomUUID = () => '00000000-0000-4000-8000-000000000000'; } catch (e) { /* ignore */ }
        try {
            localStorage.setItem('satva_consent', JSON.stringify({
                version: '2026-12-22', necessary: true, analytics: false, marketing: false,
                updatedAt: '2026-12-01T00:00:00.000Z',
            }));
        } catch (e) { /* ignore */ }
    });
    const origin = new URL(baseURL).origin;
    await page.route('**/*', (route) => {
        const url = route.request().url();
        if (url.startsWith(origin) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
        return route.abort();
    });
});

async function openForm(page, f) {
    if (f.key === 'popup') {
        await page.evaluate(() => {
            const b = document.querySelector('[data-open-modal="modal-lead"]');
            b.scrollIntoView();
            b.click();
        });
        await expect(page.locator('#modal-lead')).toHaveClass(/is-open/);
    } else {
        await page.locator(f.form).scrollIntoViewIfNeeded();
    }
}

async function fill(page, f, withGuests) {
    await page.locator(`#${f.p}Name`).fill('Анна Тест');
    await page.locator(`#${f.p}PhoneCode`).selectOption('+7');
    await page.locator(`#${f.p}PhoneNational`).fill('9161234567');
    await page.locator(`#${f.p}Email`).fill('anna@example.com');
    await page.locator(`#${f.p}ArrivalDate`).fill('2027-01-10');
    await page.locator(`#${f.p}DepartureDate`).fill('2027-01-20');
    if (withGuests) await page.locator(`#${f.p}GuestCount`).fill('12');
    await page.locator(`#${f.p}Comment`).fill('Комментарий к заявке');
    await page.locator(`#${f.p}Consent`).check();
}

for (const p of PAGES) {
    for (const f of FORMS) {
        test(`${p.name} ${f.key} form`, async ({ page }, testInfo) => {
            test.skip(testInfo.project.name !== 'desktop-1280', 'одного размера экрана достаточно');
            const errors = [];
            page.on('pageerror', (err) => errors.push(String(err)));
            const sent = [];
            await page.route('**/api/public-config', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
            await page.route('**/api/booking', async (r) => {
                sent.push(r.request().postData());
                await r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
            });

            await page.goto(p.path, { waitUntil: 'load' });
            await openForm(page, f);
            const withGuests = await page.locator(`#${f.p}GuestCount`).count() > 0;

            // Пустое имя: запрос не уходит, видна ошибка
            await page.locator(`#${f.p}Consent`).check();
            await page.locator(`${f.form} [type="submit"]`).click();
            await expect(page.locator(`#${f.p}NameErr`)).not.toBeEmpty();
            expect(sent).toHaveLength(0);

            await fill(page, f, withGuests);
            // Отправка, не попадающая на кулдаун 5 с после неудачной попытки: кулдаун ставится только при отправке
            await page.locator(`${f.form} [type="submit"]`).click();
            await expect(page.locator(f.success)).toBeVisible();
            expect(sent).toHaveLength(1);

            const body = JSON.stringify(JSON.parse(sent[0]), null, 2);
            expect(body).toMatchSnapshot(`form-${p.name}-${f.key}.json`);
            expect(errors, 'JS-ошибки на странице').toEqual([]);
        });
    }
}

// Капча включена (в /api/public-config есть ключ): каждая форма отправляет токен своего виджета,
// без токена форма не уходит, а с появлением токена уходит сама. Скрипт Cloudflare здесь приходит позже
// ключа: раньше виджет в таком случае не рисовался, и заявку нельзя было отправить.
for (const f of FORMS) {
    test(`ru-veg ${f.key} form with captcha`, async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'desktop-1280', 'одного размера экрана достаточно');
        await page.addInitScript(() => {
            window.__captchaReady = {};
            window.__captchaCallback = {};
            window.setTimeout(() => {
                window.turnstile = {
                    render: (el, opts) => { window.__captchaCallback[`w-${el.id}`] = opts.callback; return `w-${el.id}`; },
                    getResponse: (id) => (window.__captchaReady[id] ? `tok-${id}` : ''),
                    reset: () => {},
                };
            }, 1500);
        });
        const sent = [];
        await page.route('**/api/public-config', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"turnstileSiteKey":"test-key"}' }));
        await page.route('**/api/booking', async (r) => {
            sent.push(JSON.parse(r.request().postData()));
            await r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
        });
        await page.route('**/turnstile/v0/api.js*', (r) => r.abort()); // вместо него — подмена выше
        await page.goto('/ru/veg/index.html', { waitUntil: 'load' });
        await page.waitForFunction(() => Object.keys(window.__captchaCallback).length > 0);
        await openForm(page, f);
        await fill(page, f, false);

        await page.locator(`${f.form} [type="submit"]`).click();
        await expect(page.locator(f.error)).toContainText('Проверяем');
        await expect(page.locator(f.error)).toContainText('Поставьте галочку', { timeout: 6000 });
        expect(sent).toHaveLength(0);

        const widget = f.key === 'main' ? 'w-yogaTurnstileWidget' : 'w-yogaTurnstileWidgetLead';
        // Отметка получена — второй раз «Отправить» не нажимаем
        await page.evaluate((w) => { window.__captchaReady[w] = true; window.__captchaCallback[w](); }, widget);
        await expect(page.locator(f.success)).toBeVisible();
        expect(sent).toHaveLength(1);
        expect(sent[0].captcha_token).toBe(`tok-${widget}`);
    });
}
