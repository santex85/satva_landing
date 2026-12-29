// Своя статистика (consent.js → POST /api/collect): те же события, что в Umami, плюс pageview и page-leave.
const { test, expect } = require('@playwright/test');

const UMAMI_STUB = () => {
    window.__umami = [];
    window.umami = { track: (name, data) => window.__umami.push({ name, data }) };
};

async function open(page, { path = '/ru/veg/index.html?utm_source=test&utm_campaign=c1&fbclid=SECRETCLICK', consent, down } = {}) {
    const own = [];
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.addInitScript(UMAMI_STUB);
    if (consent) await page.addInitScript((c) => localStorage.setItem('satva_consent', JSON.stringify(c)), consent);
    await page.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.pathname === '/api/collect') {
            own.push(JSON.parse(route.request().postData()));
            return down ? route.abort() : route.fulfill({ status: 204 });
        }
        if (url.pathname === '/api/public-config') return route.fulfill({ status: 200, json: {} });
        if (url.pathname === '/api/booking') return route.fulfill({ status: 200, json: { ok: true } });
        if (url.hostname === '127.0.0.1') return route.continue();
        return route.abort();
    });
    await page.goto(path);
    return { own, errors, names: () => own.map((e) => e.name), umami: () => page.evaluate(() => window.__umami) };
}

async function sendLead(page) {
    await page.locator('#yogaName').fill('Иван Тест');
    await page.locator('#yogaPhoneCode').selectOption('+7');
    await page.locator('#yogaPhoneNational').fill('9990001122');
    await page.locator('#yogaConsent').check();
    await page.locator('#yogaContactForm [type="submit"]').click();
    await expect(page.locator('#yogaFormSuccess')).toBeVisible();
}

test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1280', 'одного размера экрана достаточно');
    test.setTimeout(20_000);
});

test('события совпадают с Umami, без контактов и рекламных кодов', async ({ page }) => {
    const s = await open(page);
    await sendLead(page);
    await expect.poll(s.names).toContain('lead-submit');
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    await expect.poll(s.names).toContain('page-leave');

    expect(s.own[0]).toMatchObject({ name: 'pageview', path: '/ru/veg/index.html', utm_source: 'test', utm_campaign: 'c1', ad_click: 'meta', lang: 'ru' });
    const shared = s.own.filter((e) => e.name !== 'pageview' && e.name !== 'page-leave').map(({ name, data }) => ({ name, data }));
    expect(shared).toEqual(await s.umami());
    expect(shared.map((e) => e.name)).toEqual(expect.arrayContaining(['ad-visit', 'form-start', 'lead-submit']));
    expect(JSON.stringify(s.own)).not.toMatch(/SECRETCLICK|Иван|9990001122/);
    expect(typeof s.own.find((e) => e.name === 'page-leave').data.active_s).toBe('number');
    expect(s.errors).toEqual([]);
});

// version — прошлая: отказ действует и после смены версии согласия
test('«Аналитика» выключена: к себе ничего, в Umami как раньше', async ({ page }) => {
    const s = await open(page, { consent: { version: '2026-01-01', analytics: false, marketing: false } });
    await sendLead(page);
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    expect((await s.umami()).map((e) => e.name)).toContain('lead-submit');
    expect(s.own).toEqual([]);
});

test('выключение «Аналитики» в настройках останавливает запись сразу', async ({ page }) => {
    const s = await open(page);
    await expect.poll(s.names).toContain('pageview');
    await page.evaluate(() => window.satvaConsent.openSettings());
    await page.locator('#satvaConsentAnalytics').uncheck({ force: true });
    const before = s.own.length;
    await page.locator('.satva-consent--settings .satva-consent__btn--primary').click();
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    expect((await s.umami()).map((e) => e.name)).toContain('consent');
    expect(s.own.length).toBe(before);
});

test('приём статистики не работает: форма отправляется, ошибок нет', async ({ page }) => {
    const s = await open(page, { down: true });
    await sendLead(page);
    expect(s.errors).toEqual([]);
});

test('страница документа тоже считается', async ({ page }) => {
    const s = await open(page, { path: '/privacy.html' });
    await expect.poll(s.names).toEqual(['pageview']);
    expect(s.own[0]).toMatchObject({ path: '/privacy.html', lang: 'en', ad_click: '' });
});
