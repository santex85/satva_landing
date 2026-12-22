/* Satva Samui — Meta Pixel: согласие и расширенные события.
   PageView шлёт загрузчик в <head> (partials/head-scripts.html) сразу у всех, кроме отказавшихся.
   Здесь: «Отклонить» сразу останавливает пиксель, «Принять» включает его снова;
   Lead, RecipesRequest, Contact и ViewContent уходят только при согласии на маркетинг в момент события. */
(function () {
    'use strict';

    var marketingReady = false;
    var viewContentSent = false;

    function getFbq() {
        return typeof window.fbq === 'function' ? window.fbq : null;
    }

    function hasMarketingConsent() {
        return !!(window.satvaConsent && window.satvaConsent.isGranted('marketing'));
    }

    /** Удаляет cookie _fbp и _fbc на текущем домене и всех родительских (пиксель ставит их на .satvasamui.ru). */
    function deleteMetaCookies() {
        var parts = window.location.hostname.split('.');
        ['_fbp', '_fbc'].forEach(function (name) {
            if (document.cookie.indexOf(name + '=') === -1) return;
            var expire = name + '=; Max-Age=0; path=/';
            document.cookie = expire;
            for (var i = 0; i < parts.length - 1; i++) {
                var domain = parts.slice(i).join('.');
                document.cookie = expire + '; domain=' + domain;
                document.cookie = expire + '; domain=.' + domain;
            }
        });
    }

    function onConsentChanged(e) {
        var prefs = e && e.detail;
        if (!prefs) return;
        if (prefs.marketing === true) {
            // «Принять» после отказа: пиксель на этой странице не загружен — загружаем
            if (!getFbq() && window.satvaMetaPixel) window.satvaMetaPixel.load();
            var fbq = getFbq();
            if (fbq) fbq('consent', 'grant');
            initMarketingEvents();
        } else {
            var fbqOff = getFbq();
            if (fbqOff) fbqOff('consent', 'revoke');
            deleteMetaCookies();
        }
    }

    function initMarketingEvents() {
        if (marketingReady || !hasMarketingConsent()) return;
        marketingReady = true;
        bindContactTracking();
        bindViewContentTracking();
    }

    function trackLead(eventId, extra) {
        if (!hasMarketingConsent() || !eventId) return;
        var fbq = getFbq();
        if (!fbq) return;
        var custom = extra && typeof extra === 'object' ? extra : {};
        fbq('track', 'Lead', custom, { eventID: String(eventId) });
    }

    /** Запрос рецептов на /veg/ — своё событие, а не Lead: лиды в Meta — только заявки на бронирование. */
    function trackRecipesRequest() {
        if (!hasMarketingConsent()) return;
        var fbq = getFbq();
        if (fbq) fbq('trackCustom', 'RecipesRequest');
    }

    function bindContactTracking() {
        document.addEventListener('click', function (e) {
            if (!hasMarketingConsent()) return; // гость мог отказаться после «Принять»
            var link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
            if (!link) return;
            var href = link.getAttribute('href') || '';
            var isContact =
                href.indexOf('https://wa.me') === 0 ||
                href.indexOf('http://wa.me') === 0 ||
                href.indexOf('tel:') === 0 ||
                href.indexOf('t.me/') !== -1 ||
                href.indexOf('telegram.me/') !== -1 ||
                href.indexOf('https://t.me') === 0;
            if (!isContact) return;
            var fbq = getFbq();
            if (fbq) fbq('track', 'Contact');
        });
    }

    function bindViewContentTracking() {
        var target = document.getElementById('booking');
        if (!target || typeof IntersectionObserver === 'undefined') return;

        var observer = new IntersectionObserver(
            function (entries) {
                entries.forEach(function (entry) {
                    if (!entry.isIntersecting || viewContentSent || !hasMarketingConsent()) return;
                    var fbq = getFbq();
                    if (!fbq) return;
                    viewContentSent = true;
                    fbq('track', 'ViewContent', { content_name: 'booking' });
                    observer.disconnect();
                });
            },
            { threshold: 0.35 }
        );
        observer.observe(target);
    }

    window.satvaPixel = {
        trackLead: trackLead,
        trackRecipesRequest: trackRecipesRequest,
        isReady: function () {
            return marketingReady && hasMarketingConsent() && !!getFbq();
        },
    };

    window.addEventListener('satva-consent-changed', onConsentChanged);

    function scheduleInit() {
        // Отказ при прошлой версии согласия: пиксель не грузился, но cookie Meta могли остаться
        if (window.satvaConsent && window.satvaConsent.marketingRefused && window.satvaConsent.marketingRefused()) {
            deleteMetaCookies();
        }
        initMarketingEvents();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', scheduleInit);
    } else {
        scheduleInit();
    }
    window.addEventListener('load', scheduleInit);
})();
