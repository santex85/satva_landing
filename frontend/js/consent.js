/* Satva Samui — cookie consent banner + UTM capture */
(function () {
    'use strict';

    var STORAGE_KEY = 'satva_consent';
    var UTM_STORAGE_KEY = 'satva_utm';
    var CONSENT_VERSION = '2026-12-22';
    // gclid, gbraid, wbraid — клик Google Ads; yclid — Яндекс Директ
    var UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid', 'gbraid', 'wbraid', 'yclid'];
    var VISIT_STORAGE_KEY = 'satva_visit';

    var LANG = (document.documentElement.lang || 'ru').toLowerCase().indexOf('en') === 0 ? 'en' : 'ru';

    var STRINGS = {
        ru: {
            bannerTitle: 'Мы используем cookies',
            bannerText: 'Мы собираем обезличенную статистику и измеряем рекламу через Meta Pixel. Он уже работает. Чтобы выключить его, нажмите «Отклонить».',
            acceptAll: 'Принять',
            rejectAll: 'Отклонить',
            configure: 'Настроить',
            save: 'Сохранить',
            settingsTitle: 'Настройки cookies',
            necessary: 'Необходимые',
            necessaryDesc: 'Формы, безопасность, сохранение ваших настроек.',
            analytics: 'Аналитика',
            analyticsDesc: 'Umami и наша обезличенная статистика посещений: без cookies и рекламных профилей.',
            marketing: 'Маркетинг',
            marketingDesc: 'Meta Pixel и передача заявок в Meta для измерения рекламы Facebook и Instagram. Работает, пока вы не выключите.',
            footerLink: 'Настроить cookies',
            alwaysOn: 'Всегда включено',
        },
        en: {
            bannerTitle: 'We use cookies',
            bannerText: 'We collect anonymous statistics and measure our ads with Meta Pixel. It is already on. To turn it off, click Reject.',
            acceptAll: 'Accept',
            rejectAll: 'Reject',
            configure: 'Configure',
            save: 'Save',
            settingsTitle: 'Cookie settings',
            necessary: 'Strictly necessary',
            necessaryDesc: 'Forms, security, and saving your preferences.',
            analytics: 'Analytics',
            analyticsDesc: 'Umami and our own anonymous visit statistics: no cookies, no ad profiles.',
            marketing: 'Marketing',
            marketingDesc: 'Meta Pixel and sharing enquiries with Meta to measure Facebook and Instagram ads. On until you switch it off.',
            footerLink: 'Cookie settings',
            alwaysOn: 'Always on',
        },
    };

    function t(key) {
        var bucket = STRINGS[LANG] || STRINGS.ru;
        return bucket[key] != null ? bucket[key] : key;
    }

    // До выбора гостя пиксель уже работает, поэтому «Маркетинг» в настройках включён.
    // Исключение — гость, отказавшийся при прошлой версии согласия: пиксель у него не грузится.
    function defaultPreferences() {
        return { necessary: true, analytics: true, marketing: !marketingRefused() };
    }

    /** Гость нажал «Отклонить» или выключил маркетинг. Версию согласия не смотрим:
     *  старый отказ действует и после смены версии (так же проверяет загрузчик пикселя в head). */
    function marketingRefused() {
        if (currentPrefs) return currentPrefs.marketing === false;
        try {
            var raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
            return !!raw && raw.marketing === false;
        } catch (e) {
            return false;
        }
    }

    function readStoredConsent() {
        try {
            var raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return null;
            var data = JSON.parse(raw);
            if (!data || data.version !== CONSENT_VERSION) return null;
            return {
                necessary: true,
                analytics: data.analytics !== false,
                marketing: data.marketing === true,
                updatedAt: data.updatedAt || null,
            };
        } catch (e) {
            return null;
        }
    }

    function writeConsent(prefs) {
        var record = {
            version: CONSENT_VERSION,
            necessary: true,
            analytics: prefs.analytics !== false,
            marketing: prefs.marketing === true,
            updatedAt: new Date().toISOString(),
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
        return record;
    }

    function dispatchConsentChanged(prefs) {
        try {
            window.dispatchEvent(new CustomEvent('satva-consent-changed', { detail: prefs }));
        } catch (e) {
            /* IE11 fallback not required */
        }
    }

    // Копия меток этой страницы в памяти. Встроенные браузеры приложений (Threads, Instagram на iOS)
    // иногда не отдают sessionStorage: 19.12 заявка из Threads пришла без utm и fbclid, хотя страница
    // открылась по рекламной ссылке и не перезагружалась. Без хранилища метки берём отсюда.
    var memoryUtm = {};

    function captureUtmFromUrl() {
        var stored = readJson('sessionStorage') || {};
        var changed = false;
        try {
            var params = new URLSearchParams(window.location.search);
            UTM_KEYS.forEach(function (key) {
                var val = params.get(key);
                if (val && String(val).trim()) {
                    if (key === 'fbclid' && stored.fbclid !== String(val).trim()) stored.fbclid_at = Date.now();
                    stored[key] = String(val).trim().slice(0, 512);
                    changed = true;
                }
            });
        } catch (e) { /* нет URLSearchParams */ }
        memoryUtm = stored;
        if (changed) {
            try {
                sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(stored));
            } catch (e) { /* хранилище недоступно — останется копия в памяти */ }
        }
    }

    // Первая страница визита (хост + путь) и сайт-источник (только домен). Хранятся отдельно от меток
    // и только до закрытия вкладки: иначе satva_utm никогда не был бы пустым и метки,
    // сохранённые на 90 дней с согласием, не подставлялись бы вернувшемуся гостю.
    var visit = null;

    function captureVisit() {
        try {
            visit = JSON.parse(sessionStorage.getItem(VISIT_STORAGE_KEY) || 'null');
        } catch (e) { /* хранилище недоступно или запись испорчена */ }
        if (visit && visit.first_page) return;
        var host = window.location.hostname || '';
        var from = '';
        try {
            from = document.referrer ? new URL(document.referrer).hostname : '';
        } catch (e) { /* непонятный referrer */ }
        visit = {
            first_page: (host + (window.location.pathname || '/')).slice(0, 300),
            referrer_host: from === host ? '' : from.slice(0, 253),
        };
        try {
            sessionStorage.setItem(VISIT_STORAGE_KEY, JSON.stringify(visit));
        } catch (e) { /* останется копия в памяти */ }
    }

    // Метки рекламы живут в sessionStorage (до закрытия вкладки). С согласием на маркетинг —
    // ещё и в localStorage на 90 дней: человек пришёл по рекламе, ушёл и вернулся позже — заявка
    // всё равно получит utm и fbclid (Meta связывает лид с кликом по объявлению).
    var UTM_KEEP_MS = 90 * 24 * 3600 * 1000;

    /** storageName — 'sessionStorage' или 'localStorage'; само обращение к ним в webview может бросить ошибку. */
    function readJson(storageName) {
        try {
            var raw = window[storageName].getItem(UTM_STORAGE_KEY);
            var data = raw ? JSON.parse(raw) : null;
            return data && typeof data === 'object' ? data : null;
        } catch (e) {
            return null;
        }
    }

    function hasKeys(obj) {
        return !!obj && Object.keys(obj).length > 0;
    }

    function persistUtmIfAllowed() {
        if (!isGranted('marketing')) return;
        var data = readJson('sessionStorage');
        if (!hasKeys(data)) data = hasKeys(memoryUtm) ? Object.assign({}, memoryUtm) : null;
        if (!data) return;
        try {
            data._saved_at = Date.now();
            localStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(data));
        } catch (e) { /* private mode */ }
    }

    function getUtmParams() {
        var data = readJson('sessionStorage');
        if (hasKeys(data)) return data;
        if (hasKeys(memoryUtm)) return memoryUtm;
        if (!isGranted('marketing')) return {};
        var saved = readJson('localStorage');
        if (!saved || !saved._saved_at || Date.now() - saved._saved_at > UTM_KEEP_MS) return {};
        return saved;
    }

    function readCookie(name) {
        var m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
        return m ? decodeURIComponent(m[1]) : '';
    }

    function mergeUtmIntoPayload(payload) {
        if (!payload || typeof payload !== 'object') return payload;
        var utm = getUtmParams();
        UTM_KEYS.forEach(function (key) {
            if (utm[key]) payload[key] = utm[key];
        });
        if (visit && visit.first_page) payload.first_page = visit.first_page;
        if (visit && visit.referrer_host) payload.referrer_host = visit.referrer_host;
        // Идентификаторы Meta для серверного события «Лид» (CAPI) — только с согласием на маркетинг.
        // _fbc и _fbp ставит пиксель; без куки _fbc собираем его из fbclid и времени первого визита.
        // После отказа сервер сохранит заявку, но не сообщит о ней в Meta (Conversions API)
        if (marketingRefused()) payload.marketing_opt_out = true;
        if (isGranted('marketing')) {
            var fbc = readCookie('_fbc');
            if (!fbc && utm.fbclid) fbc = 'fb.1.' + (utm.fbclid_at || Date.now()) + '.' + utm.fbclid;
            var fbp = readCookie('_fbp');
            if (fbc) payload.fbc = fbc.slice(0, 512);
            if (fbp) payload.fbp = fbp.slice(0, 256);
        }
        return payload;
    }

    var currentPrefs = readStoredConsent();
    var bannerEl = null;
    var settingsEl = null;

    function isGranted(category) {
        if (category === 'necessary') return true;
        if (!currentPrefs) return false;
        if (category === 'analytics') return currentPrefs.analytics !== false;
        if (category === 'marketing') return currentPrefs.marketing === true;
        return false;
    }

    /** Событие в Umami; скрипт Umami грузится последним — ждём его до 10 секунд. */
    function trackUmami(name, data, tries) {
        tries = tries || 0;
        if (window.umami && typeof window.umami.track === 'function') {
            try { window.umami.track(name, data); } catch (e) { /* noop */ }
            return;
        }
        if (tries < 20) window.setTimeout(function () { trackUmami(name, data, tries + 1); }, 500);
    }

    // ---- Своя статистика (POST /api/collect) ----
    // Те же события, что в Umami, плюс pageview и page-leave. Новых cookies не ставим, рекламные коды
    // (fbclid, gclid…) не отправляем — только название сети. Поля события сервер принимает
    // по списку EVENT_FIELDS (server/app/services/site_stats.py): новое поле добавить и туда.
    var STATS_URL = (/^(www\.)?satvasamui\.ru$/.test(window.location.hostname) ? 'https://satvasamui.com' : '') + '/api/collect';

    /** «Аналитика» выключена. Версию согласия не смотрим: старый отказ действует, пока гость не выберет заново. */
    function analyticsRefused() {
        if (currentPrefs) return currentPrefs.analytics === false;
        try {
            var raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
            return !!raw && raw.analytics === false;
        } catch (e) {
            return false;
        }
    }

    function adNetwork(utm) {
        if (utm.fbclid) return 'meta';
        if (utm.gclid || utm.gbraid || utm.wbraid) return 'google';
        return utm.yclid ? 'yandex' : '';
    }

    /** leaving — страница закрывается: sendBeacon дойдёт и после закрытия. Ошибки статистики странице не мешают. */
    function collect(name, data, leaving) {
        try {
            if (analyticsRefused()) return;
            // Метки только этого визита: сохранённые на 90 дней нужны заявке, а не статистике посещений
            var utm = readJson('sessionStorage');
            if (!hasKeys(utm)) utm = memoryUtm;
            var body = JSON.stringify({
                name: name,
                path: window.location.pathname || '/',
                referrer: (visit && visit.referrer_host) || '',
                utm_source: String(utm.utm_source || '').slice(0, 100),
                utm_medium: String(utm.utm_medium || '').slice(0, 100),
                utm_campaign: String(utm.utm_campaign || '').slice(0, 100),
                utm_content: String(utm.utm_content || '').slice(0, 100),
                utm_term: String(utm.utm_term || '').slice(0, 100),
                ad_click: adNetwork(utm),
                lang: LANG,
                data: data || {},
            });
            if (leaving && navigator.sendBeacon) {
                navigator.sendBeacon(STATS_URL, body);
                return;
            }
            // Тело — обычный текст: такой запрос с .ru на .com идёт без предварительной проверки CORS
            window.fetch(STATS_URL, { method: 'POST', body: body, keepalive: true, credentials: 'omit' })
                .catch(function () { /* сервис недоступен */ });
        } catch (e) { /* noop */ }
    }

    /** pageview и page-leave. active_s — секунды на экране после прошлой такой записи:
     *  гость может уйти на другую вкладку и вернуться, время страницы — сумма её записей. */
    function initPageStats() {
        var shownAt = document.visibilityState === 'hidden' ? 0 : Date.now();
        var sent = false;

        function show() {
            if (!shownAt) shownAt = Date.now();
        }
        function hide() {
            if (!shownAt) return;
            var seconds = Math.round((Date.now() - shownAt) / 1000);
            shownAt = 0;
            if (sent && !seconds) return;
            sent = true;
            collect('page-leave', { active_s: seconds }, true);
        }

        collect('pageview');
        document.addEventListener('visibilitychange', function () {
            if (document.visibilityState === 'hidden') hide();
            else show();
        });
        window.addEventListener('pagehide', hide);
        window.addEventListener('pageshow', function (e) { if (e.persisted) show(); });
    }

    function applyConsent(prefs, choice) {
        currentPrefs = {
            necessary: true,
            analytics: prefs.analytics !== false,
            marketing: prefs.marketing === true,
        };
        writeConsent(currentPrefs);
        if (choice) {
            // Доля посетителей, у которых пиксель Meta может отправлять события (marketing: true)
            var choiceData = { choice: choice, marketing: currentPrefs.marketing };
            trackUmami('consent', choiceData);
            collect('consent', choiceData);
        }
        if (!currentPrefs.marketing) {
            // Метки рекламы, сохранённые на 90 дней с согласием, после отказа не храним
            try { localStorage.removeItem(UTM_STORAGE_KEY); } catch (e) { /* private mode */ }
        }
        persistUtmIfAllowed();
        dispatchConsentChanged(currentPrefs);
        hideBanner();
        hideSettings();
    }

    function hideBanner() {
        if (bannerEl && bannerEl.parentNode) bannerEl.parentNode.removeChild(bannerEl);
        bannerEl = null;
    }

    function hideSettings() {
        if (settingsEl && settingsEl.parentNode) settingsEl.parentNode.removeChild(settingsEl);
        settingsEl = null;
        document.documentElement.classList.remove('satva-consent-modal-open');
    }

    function buildToggleRow(id, label, desc, checked, disabled) {
        var row = document.createElement('div');
        row.className = 'satva-consent__row';
        row.innerHTML =
            '<div class="satva-consent__row-text">' +
            '<strong>' + label + '</strong>' +
            '<span>' + desc + '</span>' +
            (disabled ? '<em class="satva-consent__always">' + t('alwaysOn') + '</em>' : '') +
            '</div>' +
            '<label class="satva-consent__switch">' +
            '<input type="checkbox" id="' + id + '"' + (checked ? ' checked' : '') + (disabled ? ' disabled' : '') + '>' +
            '<span class="satva-consent__switch-ui" aria-hidden="true"></span>' +
            '</label>';
        return row;
    }

    function openSettings() {
        hideBanner();
        hideSettings();

        var prefs = currentPrefs || defaultPreferences();
        settingsEl = document.createElement('div');
        settingsEl.className = 'satva-consent satva-consent--settings';
        settingsEl.setAttribute('role', 'dialog');
        settingsEl.setAttribute('aria-modal', 'true');
        settingsEl.setAttribute('aria-labelledby', 'satvaConsentSettingsTitle');

        var panel = document.createElement('div');
        panel.className = 'satva-consent__panel';
        panel.innerHTML = '<h2 id="satvaConsentSettingsTitle" class="satva-consent__title">' + t('settingsTitle') + '</h2>';

        panel.appendChild(buildToggleRow('satvaConsentNecessary', t('necessary'), t('necessaryDesc'), true, true));
        panel.appendChild(buildToggleRow('satvaConsentAnalytics', t('analytics'), t('analyticsDesc'), prefs.analytics !== false, false));
        panel.appendChild(buildToggleRow('satvaConsentMarketing', t('marketing'), t('marketingDesc'), prefs.marketing === true, false));

        var actions = document.createElement('div');
        actions.className = 'satva-consent__actions';
        var saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'satva-consent__btn satva-consent__btn--primary';
        saveBtn.textContent = t('save');
        saveBtn.addEventListener('click', function () {
            var analyticsEl = document.getElementById('satvaConsentAnalytics');
            var marketingEl = document.getElementById('satvaConsentMarketing');
            applyConsent({
                analytics: analyticsEl ? analyticsEl.checked : true,
                marketing: marketingEl ? marketingEl.checked : false,
            }, 'custom');
        });
        actions.appendChild(saveBtn);
        panel.appendChild(actions);

        var overlay = document.createElement('button');
        overlay.type = 'button';
        overlay.className = 'satva-consent__overlay';
        overlay.setAttribute('aria-label', t('save'));
        overlay.addEventListener('click', hideSettings);

        settingsEl.appendChild(overlay);
        settingsEl.appendChild(panel);
        document.body.appendChild(settingsEl);
        document.documentElement.classList.add('satva-consent-modal-open');
        saveBtn.focus();
    }

    function showBanner() {
        if (bannerEl || currentPrefs) return;

        bannerEl = document.createElement('div');
        bannerEl.className = 'satva-consent satva-consent--banner';
        bannerEl.setAttribute('role', 'dialog');
        bannerEl.setAttribute('aria-labelledby', 'satvaConsentBannerTitle');
        bannerEl.setAttribute('aria-describedby', 'satvaConsentBannerText');

        var inner = document.createElement('div');
        inner.className = 'satva-consent__inner';
        inner.innerHTML =
            '<div class="satva-consent__content">' +
            '<h2 id="satvaConsentBannerTitle" class="satva-consent__title">' + t('bannerTitle') + '</h2>' +
            '<p id="satvaConsentBannerText" class="satva-consent__text">' + t('bannerText') + '</p>' +
            '</div>' +
            '<div class="satva-consent__actions"></div>';

        var actions = inner.querySelector('.satva-consent__actions');

        var acceptBtn = document.createElement('button');
        acceptBtn.type = 'button';
        acceptBtn.className = 'satva-consent__btn satva-consent__btn--primary';
        acceptBtn.textContent = t('acceptAll');
        acceptBtn.addEventListener('click', function () {
            applyConsent({ analytics: true, marketing: true }, 'accept');
        });

        var rejectBtn = document.createElement('button');
        rejectBtn.type = 'button';
        rejectBtn.className = 'satva-consent__btn satva-consent__btn--ghost';
        rejectBtn.textContent = t('rejectAll');
        rejectBtn.addEventListener('click', function () {
            applyConsent({ analytics: true, marketing: false }, 'decline');
        });

        var configBtn = document.createElement('button');
        configBtn.type = 'button';
        configBtn.className = 'satva-consent__btn satva-consent__btn--ghost';
        configBtn.textContent = t('configure');
        configBtn.addEventListener('click', openSettings);

        actions.appendChild(acceptBtn);
        actions.appendChild(rejectBtn);
        actions.appendChild(configBtn);
        bannerEl.appendChild(inner);
        document.body.appendChild(bannerEl);
    }

    function bindFooterLinks() {
        document.addEventListener('click', function (e) {
            var btn = e.target && e.target.closest ? e.target.closest('.js-open-cookie-settings') : null;
            if (!btn) return;
            e.preventDefault();
            openSettings();
        });
    }

    window.satvaConsent = {
        isGranted: isGranted,
        marketingRefused: marketingRefused,
        getPreferences: function () {
            return currentPrefs ? Object.assign({}, currentPrefs) : null;
        },
        openSettings: openSettings,
    };

    window.satvaUtm = {
        getParams: getUtmParams,
        mergeIntoPayload: mergeUtmIntoPayload,
    };

    window.satvaStats = { collect: collect };

    captureUtmFromUrl();
    captureVisit();
    initPageStats();
    persistUtmIfAllowed();
    bindFooterLinks();

    // Заход по объявлению Meta (в адресе fbclid): число таких визитов в Umami сравнивают с
    // «Просмотрами целевой страницы» в Ads Manager.
    try {
        var landing = new URLSearchParams(window.location.search);
        if (landing.get('fbclid')) {
            var adVisit = {
                source: 'meta',
                campaign: (landing.get('utm_campaign') || '').slice(0, 100),
                content: (landing.get('utm_content') || '').slice(0, 100),
            };
            trackUmami('ad-visit', adVisit);
            collect('ad-visit', adVisit);
        }
    } catch (e) { /* noop */ }

    if (currentPrefs) {
        dispatchConsentChanged(currentPrefs);
        window.addEventListener('load', function () {
            dispatchConsentChanged(currentPrefs);
        });
    } else {
        showBanner();
    }
})();
