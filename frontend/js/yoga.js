/* =========================================================
 * Satva Samui — Yoga Tour landing (yoga.html)
 * Vanilla JS, без фреймворков.
 * ========================================================= */

(function () {
    'use strict';

    var HEADER_OFFSET = 80; // высота хедера для smooth scroll и триггера .--scrolled

    var closeYogaLeadModalFn = null;
    var openYogaLeadModalFn = null;
    var yogaTurnstileLeadWidgetId = null;
    var yogaTurnstileInfoWidgetId = null;
    var yogaTurnstileRecipesWidgetId = null;
    var yogaTurnstileSiteKey = '';

    var LANG = (document.documentElement.lang || 'ru').toLowerCase().indexOf('en') === 0 ? 'en' : 'ru';

    /** API: на satvasamui.ru запросы идут cross-origin на .com */
    function apiPath(p) {
        var h = window.location.hostname;
        if (h === 'satvasamui.ru' || h === 'www.satvasamui.ru') {
            return 'https://satvasamui.com/api' + p;
        }
        return (window.location.origin || '') + '/api' + p;
    }

    function isPartnerPage() {
        var path = (window.location.pathname || '').replace(/\/+$/, '') || '/';
        // /partners/ и русская версия /ru/partners/ — заявки уходят во вкладку «Партнёры» (source partner-*)
        return /^\/(ru\/)?partners(\/|$)/.test(path);
    }

    function applyLeadMeta(payload, form) {
        var src = (form.dataset && form.dataset.source) ? String(form.dataset.source).trim() : '';
        if (isPartnerPage()) {
            var base = src.replace(/^partner-/, '') || 'landing';
            payload.source = 'partner-' + base;
        } else if (src) {
            payload.source = src;
        }
        payload.lang = LANG;
    }

    var STRINGS = {
        ru: {
            invalidEmail: 'Некорректный email',
            phoneMinDigits: 'Минимум 10 цифр в номере',
            phoneTooLong: 'Слишком длинный номер',
            phoneThaiInvalid: 'Проверьте тайский номер (+66 …)',
            menuClose: 'Закрыть меню',
            menuOpen: 'Открыть меню',
            roomSlideLabel: 'Показать тип размещения {n} из {total}',
            genericErr: 'Ошибка отправки. Попробуйте позже или напишите в мессенджер.',
            submitting: 'Отправка…',
            submitButton: 'Отправить заявку',
            nameMin: 'Минимум 2 символа',
            nameChars: 'Только буквы, дефис, апостроф и пробел',
            rateLimit: 'Слишком много запросов. Подождите минуту.',
            datesBothOrEmpty: 'Укажите обе даты заезда и выезда или оставьте поля пустыми.',
            datePast: 'Дата заезда не может быть в прошлом.',
            departureBeforeArrival: 'Дата выезда не может быть раньше даты заезда.',
            cooldown: 'Подождите несколько секунд перед повторной отправкой.',
            consentRequired: 'Нужно согласие с политикой конфиденциальности, публичной офертой и условиями отмены бронирования.',
            checkFields: 'Проверьте поля выше.',
            captchaRequired: 'Пройдите проверку «Я не робот».',
            defaultProcedure: 'Йога-тур в Таиланд',
            networkError: 'Не удалось отправить. Проверьте сеть и попробуйте снова.',
        },
        en: {
            invalidEmail: 'Invalid email address',
            phoneMinDigits: 'Enter at least 10 digits',
            phoneTooLong: 'Phone number is too long',
            phoneThaiInvalid: 'Check the Thai number (+66 …)',
            menuClose: 'Close menu',
            menuOpen: 'Open menu',
            roomSlideLabel: 'Show accommodation type {n} of {total}',
            genericErr: 'Something went wrong. Please try again later or message us on WhatsApp.',
            submitting: 'Sending…',
            submitButton: 'Send Enquiry',
            nameMin: 'At least 2 characters',
            nameChars: 'Letters, hyphens, apostrophes and spaces only',
            rateLimit: 'Too many requests. Please wait a minute.',
            datesBothOrEmpty: 'Enter both arrival and departure dates, or leave both empty.',
            datePast: 'Arrival date cannot be in the past.',
            departureBeforeArrival: 'Departure date cannot be before arrival date.',
            cooldown: 'Please wait a few seconds before submitting again.',
            consentRequired: 'Please agree to the Privacy Policy, Terms & Conditions and Cancellation Policy.',
            checkFields: 'Please check the fields above.',
            captchaRequired: 'Please complete the security check.',
            defaultProcedure: 'Yoga Retreat in Thailand',
            networkError: 'Could not send your enquiry. Check your connection and try again.',
        },
    };

    function t(key) {
        var bucket = STRINGS[LANG] || STRINGS.ru;
        return bucket[key] != null ? bucket[key] : (STRINGS.ru[key] || key);
    }

    function tFmt(key, vars) {
        var s = t(key);
        if (!vars) return s;
        return s.replace(/\{(\w+)\}/g, function (_, k) {
            return vars[k] != null ? String(vars[k]) : '';
        });
    }

    /** Необязательный email: пусто допустимо, иначе простая проверка формата */
    function validateOptionalEmailRow(raw, errEl, inputEl) {
        var v = raw ? String(raw).trim() : '';
        if (!v) {
            if (errEl) errEl.textContent = '';
            if (inputEl) inputEl.classList.remove('yoga-form__input--error');
            return true;
        }
        var ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
        if (!ok) {
            if (errEl) errEl.textContent = t('invalidEmail');
            if (inputEl) inputEl.classList.add('yoga-form__input--error');
            return false;
        }
        if (errEl) errEl.textContent = '';
        if (inputEl) inputEl.classList.remove('yoga-form__input--error');
        return true;
    }

    /** E.164 для Tawk.to: только + и цифры, без пробелов. */
    function normalizeTawkPhone(phone) {
        if (!phone) return '';
        var cleaned = String(phone).replace(/[^\d+]/g, '');
        if (!cleaned) return '';
        if (cleaned.charAt(0) !== '+') cleaned = '+' + cleaned.replace(/^\+/, '');
        return cleaned;
    }

    function parseGuestCount(el) {
        if (!el || !el.value) return null;
        var n = parseInt(el.value, 10);
        return n >= 1 && n <= 999 ? n : null;
    }

    /** Метаданные для addEvent — без ключей phone/email (Tawk оборачивает их в HTML). */
    function buildTawkEventMeta(lead) {
        if (!lead || typeof lead !== 'object') return {};
        var meta = {};
        function add(key, val) {
            if (val == null) return;
            var s = String(val).trim();
            if (s) meta[key] = s;
        }
        add('name', lead.name);
        add('phone-number', normalizeTawkPhone(lead.phone) || lead.phone);
        add('email-address', lead.email);
        add('arrival-date', lead.preferred_date);
        add('departure-date', lead.departure_date);
        if (lead.guest_count != null) add('guest-count', lead.guest_count);
        add('comment', lead.comment);
        add('procedure', lead.procedure);
        add('package', lead.package_slug);
        add('source', lead.source);
        add('site-language', lead.lang === 'en' ? 'English site (EN)' : lead.lang === 'ru' ? 'Русский сайт (RU)' : '');
        add('submitted-at', new Date().toISOString());
        return meta;
    }

    function trackTawkLeadEvent(lead) {
        // Чата Tawk может не быть (не загружен, заблокирован, нет согласия на cookies) —
        // без этой проверки заявка без e-mail падала здесь, и посетитель видел «Не удалось отправить»,
        // хотя заявка уже сохранена на сервере.
        if (!window.Tawk_API || typeof window.Tawk_API.addEvent !== 'function') return;
        var eventMeta = buildTawkEventMeta(lead);
        if (!Object.keys(eventMeta).length) return;
        if (typeof window.Tawk_API.addEvent === 'function') {
            window.Tawk_API.addEvent('lead-form-submit', eventMeta, function (err) {
                if (err && window.console) console.warn('Tawk addEvent:', err);
            });
        }
    }

    function trackUmamiLead(lead) {
        try {
            if (window.umami && typeof window.umami.track === 'function') {
                window.umami.track('lead-submit', {
                    source: lead.source || '',
                    procedure: lead.procedure || '',
                    package: lead.package_slug || '',
                    lang: lead.lang || '',
                });
            }
        } catch (e) {
            if (window.console) console.warn('Umami track failed:', e);
        }
    }

    function generateEventId() {
        if (window.crypto && typeof window.crypto.randomUUID === 'function') {
            return window.crypto.randomUUID();
        }
        return 'evt-' + Date.now() + '-' + Math.random().toString(36).slice(2, 11);
    }

    function appendAttributionToPayload(payload) {
        if (window.satvaUtm && typeof window.satvaUtm.mergeIntoPayload === 'function') {
            window.satvaUtm.mergeIntoPayload(payload);
        }
        return payload;
    }

    function trackMetaLead(eventId, extra) {
        try {
            if (window.satvaPixel && typeof window.satvaPixel.trackLead === 'function') {
                window.satvaPixel.trackLead(eventId, extra);
            }
        } catch (e) {
            if (window.console) console.warn('Meta Pixel trackLead failed:', e);
        }
    }

    /** Карусели фото в «Типах размещения»: счётчик «1 / N» и подсказка-«подмигивание», пока человек ни разу не свайпнул (сам свайп — CSS scroll-snap). */
    function initRoomTypeCarousels() {
        var userSwiped = false;
        var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        var NUDGE_PAUSE_MS = 3500;
        var stoppers = [];

        function markSwiped() {
            if (userSwiped) return;
            userSwiped = true;
            stoppers.forEach(function (stop) { stop(); });
        }

        // Один «подмиг»: 0 → dist → 0 плавной волной. Возвращает функцию отмены.
        function nudge(track, onDone) {
            var dist = Math.min(56, track.clientWidth * 0.15);
            var dur = 1000;
            var start = null;
            var cancelled = false;
            track.style.scrollSnapType = 'none';
            function finish() {
                track.style.scrollSnapType = '';
            }
            function step(ts) {
                if (cancelled) return;
                if (start === null) start = ts;
                var t = Math.min((ts - start) / dur, 1);
                track.scrollLeft = dist * Math.sin(Math.PI * t);
                if (t < 1) {
                    requestAnimationFrame(step);
                } else {
                    track.scrollLeft = 0;
                    finish();
                    if (onDone) onDone();
                }
            }
            requestAnimationFrame(step);
            return function cancel() {
                if (cancelled) return;
                cancelled = true;
                finish();
            };
        }

        document.querySelectorAll('[data-room-carousel]').forEach(function (fig) {
            var track = fig.querySelector('.yoga-room-type__track');
            var slides = track ? track.children : [];
            var total = slides.length;
            if (!track || total < 2) return;
            var counter = document.createElement('div');
            counter.className = 'yoga-room-type__counter';
            counter.setAttribute('aria-hidden', 'true');
            counter.textContent = '1 / ' + total;
            fig.appendChild(counter);
            var raf = 0;
            track.addEventListener('scroll', function () {
                if (raf) return;
                raf = requestAnimationFrame(function () {
                    raf = 0;
                    var idx = Math.round(track.scrollLeft / (track.clientWidth || 1));
                    counter.textContent = (Math.min(idx, total - 1) + 1) + ' / ' + total;
                });
            }, { passive: true });

            ['touchstart', 'pointerdown', 'wheel'].forEach(function (evt) {
                track.addEventListener(evt, markSwiped, { passive: true });
            });

            if (reduceMotion || !('IntersectionObserver' in window)) return;

            // Пока карусель на экране и свайпа ещё не было — «подмигиваем» с паузой
            var visible = false;
            var timer = 0;
            var cancelNudge = null;

            function stopLoop() {
                clearTimeout(timer);
                timer = 0;
                if (cancelNudge) { cancelNudge(); cancelNudge = null; }
            }
            function schedule(delay) {
                clearTimeout(timer);
                timer = setTimeout(function () {
                    if (userSwiped || !visible) return;
                    if (track.scrollLeft > 0) { schedule(NUDGE_PAUSE_MS); return; }
                    cancelNudge = nudge(track, function () {
                        cancelNudge = null;
                        schedule(NUDGE_PAUSE_MS);
                    });
                }, delay);
            }
            stoppers.push(stopLoop);

            new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    visible = entry.isIntersecting;
                    if (userSwiped) return;
                    if (visible) {
                        schedule(600);
                    } else {
                        stopLoop();
                    }
                });
            }, { threshold: 0.7 }).observe(fig);
        });
    }

    /** Синхронизирует контакт Tawk (login по email + event). Без email — только addEvent. */
    // Синхронизация с чатом — необязательная: любая её ошибка не должна превращать
    // успешную отправку формы в «Не удалось отправить».
    function setTawkVisitor(lead, tawkLogin) {
        try {
            setTawkVisitorUnsafe(lead, tawkLogin);
        } catch (e) {
            if (window.console) console.warn('Tawk visitor sync failed:', e);
        }
    }

    function setTawkVisitorUnsafe(lead, tawkLogin) {
        if (!lead || typeof lead !== 'object') return;

        if (!lead.email || !String(lead.email).trim()) {
            trackTawkLeadEvent(lead);
            return;
        }

        function applySetAttributes() {
            var attrs = {};
            if (lead.name) attrs.name = String(lead.name).trim();
            if (lead.email) attrs.email = String(lead.email).trim();
            var phone = normalizeTawkPhone(tawkLogin && tawkLogin.phone ? tawkLogin.phone : lead.phone);
            if (phone) attrs.phone = phone;
            if (!Object.keys(attrs).length) {
                trackTawkLeadEvent(lead);
                return;
            }
            if (typeof window.Tawk_API.setAttributes === 'function') {
                window.Tawk_API.setAttributes(attrs, function (err) {
                    if (err && window.console) console.warn('Tawk setAttributes:', err);
                    trackTawkLeadEvent(lead);
                });
            } else {
                trackTawkLeadEvent(lead);
            }
        }

        function apply() {
            if (!window.Tawk_API) return;
            try {
                if (
                    tawkLogin &&
                    tawkLogin.userId &&
                    tawkLogin.hash &&
                    typeof window.Tawk_API.login === 'function'
                ) {
                    var loginData = {
                        userId: String(tawkLogin.userId),
                        hash: String(tawkLogin.hash),
                    };
                    if (tawkLogin.name || lead.name) {
                        loginData.name = String(tawkLogin.name || lead.name).trim();
                    }
                    if (tawkLogin.email || lead.email) {
                        loginData.email = String(tawkLogin.email || lead.email).trim();
                    }
                    var loginPhone = normalizeTawkPhone(tawkLogin.phone || lead.phone);
                    if (loginPhone) loginData.phone = loginPhone;

                    window.Tawk_API.login(loginData, function (err) {
                        if (err && window.console) console.warn('Tawk login:', err);
                        trackTawkLeadEvent(lead);
                    });
                    return;
                }
                applySetAttributes();
            } catch (e) {
                if (window.console) console.warn('Tawk visitor sync failed:', e);
            }
        }

        if (window.Tawk_API && (typeof window.Tawk_API.login === 'function' || typeof window.Tawk_API.setAttributes === 'function')) {
            apply();
            return;
        }
        window.Tawk_API = window.Tawk_API || {};
        var prev = window.Tawk_API.onLoad;
        window.Tawk_API.onLoad = function () {
            if (typeof prev === 'function') {
                try {
                    prev();
                } catch (e) {}
            }
            apply();
        };
    }

    /** Собирает телефон из кода страны и национальной части в скрытое поле (для API и проверки). */
    function yogaSyncPhoneHidden(codeEl, nationalEl, hiddenEl) {
        if (!hiddenEl) return '';
        var code = (codeEl && codeEl.value) ? String(codeEl.value).trim() : '';
        if (!code) code = '+';
        var digitsNat = (nationalEl && nationalEl.value) ? String(nationalEl.value).replace(/\D/g, '') : '';
        if (!digitsNat) {
            hiddenEl.value = '';
            return '';
        }
        hiddenEl.value = code + ' ' + digitsNat;
        return hiddenEl.value;
    }

    /** Проверка номера: минимум 10 цифр суммарно; для +66 — тайское правило. */
    // Имя: буквы любого алфавита (José, Zoë, тайские имена), пробел, дефис, апостроф — как на сервере.
    var YOGA_NAME_RE = /^(?:\p{L}|\p{M}|[ '’-])+$/u;

    /** Вчерашняя дата ГГГГ-ММ-ДД (запас на часовые пояса): заезд раньше неё сервер отклоняет. */
    function yogaYesterdayIso() {
        var d = new Date();
        d.setDate(d.getDate() - 1);
        var m = d.getMonth() + 1;
        var day = d.getDate();
        return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
    }

    function yogaValidateIntlPhone(hiddenVal, phoneErr, errInput) {
        var raw = hiddenVal || '';
        var digits = raw.replace(/\D/g, '');
        if (digits.length < 10) {
            if (phoneErr) phoneErr.textContent = t('phoneMinDigits');
            if (errInput) errInput.classList.add('yoga-form__input--error');
            return false;
        }
        if (digits.length > 15) {
            if (phoneErr) phoneErr.textContent = t('phoneTooLong');
            if (errInput) errInput.classList.add('yoga-form__input--error');
            return false;
        }
        if (/^66/.test(digits) && !/^66[689]\d{8}$/.test(digits)) {
            if (phoneErr) phoneErr.textContent = t('phoneThaiInvalid');
            if (errInput) errInput.classList.add('yoga-form__input--error');
            return false;
        }
        return true;
    }

    // --- 00. Scroll Progress Bar ---------------------------------------------
    function initScrollProgress() {
        var bar = document.getElementById('yogaScrollProgress');
        if (!bar) return;

        var ticking = false;

        function update() {
            var doc = document.documentElement;
            var scrollTop = window.scrollY || doc.scrollTop || 0;
            var max = (doc.scrollHeight || document.body.scrollHeight) - window.innerHeight;
            var pct = max > 0 ? (scrollTop / max) * 100 : 0;
            if (pct < 0) pct = 0;
            if (pct > 100) pct = 100;
            bar.style.transform = 'scaleX(' + (pct / 100) + ')';
            ticking = false;
        }

        function onScroll() {
            if (!ticking) {
                ticking = true;
                window.requestAnimationFrame(update);
            }
        }

        // Пересчёт при resize — только если изменилась ширина: на телефоне адресная строка,
        // пряча себя, шлёт resize по высоте на каждом кадре; прогресс и так обновит scroll
        var lastWidth = window.innerWidth;
        function onResize() {
            if (window.innerWidth === lastWidth) return;
            lastWidth = window.innerWidth;
            onScroll();
        }

        bar.style.width = '100%';
        bar.style.transform = 'scaleX(0)';
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onResize, { passive: true });
        update();
    }

    // --- 01. Header — затемнение после 80px ----------------------------------
    function initHeader() {
        var header = document.getElementById('yogaHeader');
        if (!header) return;

        var ticking = false;

        function update() {
            var scrolled = (window.scrollY || 0) > HEADER_OFFSET;
            header.classList.toggle('yoga-header--scrolled', scrolled);
            ticking = false;
        }

        function onScroll() {
            if (!ticking) {
                ticking = true;
                window.requestAnimationFrame(update);
            }
        }

        window.addEventListener('scroll', onScroll, { passive: true });
        update();
    }

    // --- 01b. Бургер-меню ----------------------------------------------------
    function initBurgerMenu() {
        var burger = document.getElementById('yogaBurger');
        var nav = document.getElementById('yogaNav');
        if (!burger || !nav) return;

        function open() {
            nav.classList.add('is-open');
            burger.classList.add('is-open');
            burger.setAttribute('aria-expanded', 'true');
            burger.setAttribute('aria-label', t('menuClose'));
        }

        function close() {
            nav.classList.remove('is-open');
            burger.classList.remove('is-open');
            burger.setAttribute('aria-expanded', 'false');
            burger.setAttribute('aria-label', t('menuOpen'));
        }

        function toggle() {
            if (nav.classList.contains('is-open')) close(); else open();
        }

        burger.addEventListener('click', function (e) {
            e.stopPropagation();
            toggle();
        });

        // Автозакрытие при клике по ссылке внутри меню
        nav.addEventListener('click', function (e) {
            var target = e.target;
            while (target && target !== nav) {
                if (target.tagName === 'A') {
                    close();
                    break;
                }
                if (target.tagName === 'BUTTON' && target.hasAttribute('data-open-modal')) {
                    close();
                    break;
                }
                target = target.parentNode;
            }
        });

        // Закрытие по Esc (capture: раньше всплытия, пока фокус внутри выезжающего меню)
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape') return;
            if (!nav.classList.contains('is-open')) return;
            e.preventDefault();
            close();
            if (burger.focus) burger.focus();
        }, true);
    }

    // --- 01c. Плавный скролл по якорям ---------------------------------------
    function initSmoothScroll() {
        document.addEventListener('click', function (e) {
            var link = e.target.closest ? e.target.closest('a[href^="#"]') : null;
            if (!link) return;

            var href = link.getAttribute('href');
            if (!href || href === '#' || href.length < 2) return;

            var target = document.querySelector(href);
            if (!target) return;

            e.preventDefault();
            var top = target.getBoundingClientRect().top + window.scrollY - HEADER_OFFSET;
            window.scrollTo({ top: top, behavior: 'smooth' });

            // Обновим hash без прыжка
            if (history.replaceState) {
                history.replaceState(null, '', href);
            }
        });
    }

    function initFadeIn() {
        var els = document.querySelectorAll('.yoga-fade-in');
        var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        if (reduceMotion) {
            els.forEach(function (el) { el.classList.add('is-visible'); });
        } else if ('IntersectionObserver' in window) {
            var io = new IntersectionObserver(function (entries, observer) {
                entries.forEach(function (entry) {
                    if (entry.isIntersecting) {
                        entry.target.classList.add('is-visible');
                        observer.unobserve(entry.target);
                    }
                });
            }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });

            els.forEach(function (el) { io.observe(el); });
        } else {
            els.forEach(function (el) { el.classList.add('is-visible'); });
        }

        // Hero — показываем контент сразу, без ожидания скролла
        if (!reduceMotion) {
            var hero = document.querySelector('.yoga-hero');
            if (hero) {
                var heroFades = hero.querySelectorAll('.yoga-fade-in');
                heroFades.forEach(function (el) { el.classList.add('is-visible'); });
            }
        }

        // Hero zoom-out — после полной загрузки картинки (LCP: <img> внутри .yoga-hero__bg)
        var heroBg = document.querySelector('.yoga-hero__bg');
        if (heroBg) {
            var activate = function () { heroBg.classList.add('is-loaded'); };
            var heroImg = heroBg.querySelector('img');
            if (heroImg) {
                if (heroImg.complete) {
                    activate();
                } else {
                    heroImg.addEventListener('load', activate, { once: true });
                    heroImg.addEventListener('error', activate, { once: true });
                }
            } else if (document.readyState === 'complete') {
                activate();
            } else {
                window.addEventListener('load', activate, { once: true });
            }
        }
    }

    // --- 09. Превью видео через canvas (кадр на ~1 с) -------------------------
    function initVideoThumbnails() {
        var videos = document.querySelectorAll(
            '#yogaReviews .yoga-reviews__card video, #yogaPromo .yoga-promo__thumb video'
        );
        if (!videos.length) return;

        var canvas = document.createElement('canvas');
        var ctx = canvas.getContext('2d');

        function finishVideo(v) {
            try {
                v.pause();
                v.currentTime = 0;
            } catch (e) { /* noop */ }
        }

        function snapFrame(v) {
            v.addEventListener('seeked', function onSeeked() {
                v.removeEventListener('seeked', onSeeked);
                if (!ctx) {
                    finishVideo(v);
                    return;
                }
                try {
                    var w = v.videoWidth;
                    var h = v.videoHeight;
                    if (w > 0 && h > 0) {
                        canvas.width = w;
                        canvas.height = h;
                        ctx.drawImage(v, 0, 0, w, h);
                        v.poster = canvas.toDataURL('image/jpeg', 0.8);
                    }
                } catch (e) {
                    /* tainted canvas / Safari */
                }
                finishVideo(v);
            });

            var t = 1;
            try {
                if (v.duration && !isNaN(v.duration) && v.duration < 1.5) {
                    t = Math.max(0.08, v.duration * 0.25);
                }
            } catch (e) { /* noop */ }
            try {
                v.currentTime = t;
            } catch (e) {
                finishVideo(v);
            }
        }

        for (var i = 0; i < videos.length; i++) {
            (function (v) {
                if (v.readyState >= 1) {
                    snapFrame(v);
                } else {
                    v.addEventListener('loadedmetadata', function onMetaOnce() {
                        v.removeEventListener('loadedmetadata', onMetaOnce);
                        snapFrame(v);
                    });
                }
            }(videos[i]));
        }
    }

    // --- 09b. Фоновые видео-«гифки» (блок йоги на /veg/) -------------------------
    // Без звука, по кругу. Начинают грузиться и играть, только когда видны на экране,
    // и встают на паузу, когда ушли с экрана. При «уменьшении движения» остаётся постер.
    function initAmbientVideos() {
        var videos = document.querySelectorAll('video[data-ambient-video]');
        if (!videos.length) return;
        var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduce) return;

        function play(v) {
            v.muted = true;
            var p = v.play();
            if (p && typeof p.catch === 'function') p.catch(function () { /* автозапуск запрещён — остаётся постер */ });
        }

        if (!('IntersectionObserver' in window)) {
            Array.prototype.forEach.call(videos, play);
            return;
        }

        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                var v = entry.target;
                // data-ambient-min: какая доля видео должна быть видна, чтобы оно играло
                // (видео во втором слайде карусели не должно стартовать от «подмига» в 56px)
                var min = parseFloat(v.getAttribute('data-ambient-min')) || 0.01;
                if (entry.isIntersecting && entry.intersectionRatio >= min) {
                    play(v);
                } else if (!v.paused) {
                    v.pause();
                }
            });
        }, { rootMargin: '200px 0px', threshold: [0.01, 0.25, 0.5, 0.75] });

        Array.prototype.forEach.call(videos, function (v) { io.observe(v); });
    }

    // --- 09d. Калькулятор стоимости проживания (/veg/, блок #yogaCalc) -------------
    // Тарифы — из прайса SatvaSamui_рус_2026.pdf, правила — от менеджера (декабрь 2026).
    // Меняются цены или правила — правится только объект PRICING ниже.
    // Не входит в расчёт: трансфер, ужин, депозит (по просьбе заказчика).
    function initPriceCalculator() {
        var form = document.getElementById('yogaCalcForm');
        if (!form) return;

        var PRICING = {
            minNights: 3,
            // Новогодний период: ночи с 25 декабря по 15 января включительно (любой год)
            newYear: { from: [12, 25], to: [1, 15] },
            // Надбавка за ночь (за номер): один гость +15 $, двое в номере +10 $ с человека (= +20 $); вилла — +20 $ при любом числе гостей
            newYearSurcharge: { 1: 15, 2: 20 },
            // Скидки и акции бывают с мая по ноябрь — в расчёт не входят, только подсказка
            discountMonths: [5, 11],
            // Цена за номер в сутки по числу гостей
            rooms: [
                { id: 'standard', name: 'Стандарт', full: 'Номер Стандарт', prices: { 1: 95, 2: 140 } },
                { id: 'standard-sea', name: 'Стандарт у моря', full: 'Номер Стандарт у моря', prices: { 1: 105, 2: 160 } },
                { id: 'house', name: 'Домик Стандарт', full: 'Домик Стандарт', prices: { 1: 105, 2: 160 } },
                { id: 'villa', name: 'Вилла', full: 'Вилла 2-комнатная', prices: { 2: 195, 3: 240, 4: 280 }, newYearSurcharge: { 2: 20, 3: 20, 4: 20 } },
                { id: 'bungalow-garden', name: 'Бунгало, сад', full: 'Бунгало с видом в сад', prices: { 1: 115, 2: 170 }, bungalow: true },
                { id: 'bungalow-sea', name: 'Бунгало, море', full: 'Бунгало с видом на море', prices: { 1: 125, 2: 180 }, bungalow: true }
            ]
        };

        var arrival = document.getElementById('yogaCalcArrival');
        var departure = document.getElementById('yogaCalcDeparture');
        var guestsEl = document.getElementById('yogaCalcGuests');
        var roomEl = document.getElementById('yogaCalcRoom');
        var resultEl = document.getElementById('yogaCalcResult');
        var cta = document.getElementById('yogaCalcCta');
        if (!arrival || !departure || !guestsEl || !roomEl || !resultEl) return;

        var DAY = 86400000;
        var summary = null; // что подставить в форму заявки

        function parseDate(v) {
            var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
            return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
        }

        function toIso(ms) {
            return new Date(ms).toISOString().slice(0, 10);
        }

        function plural(n, one, few, many) {
            var a = Math.abs(n) % 100;
            var b = a % 10;
            if (a > 10 && a < 20) return many;
            if (b > 1 && b < 5) return few;
            if (b === 1) return one;
            return many;
        }

        function money(n) {
            return n.toLocaleString('ru-RU') + ' $';
        }

        function isNewYearNight(ms) {
            var d = new Date(ms);
            var m = d.getUTCMonth() + 1;
            var day = d.getUTCDate();
            var ny = PRICING.newYear;
            return (m === ny.from[0] && day >= ny.from[1]) || (m === ny.to[0] && day <= ny.to[1]);
        }

        function roomsFor(guests) {
            return PRICING.rooms.filter(function (r) { return r.prices[guests] != null; });
        }

        function fillRooms() {
            var guests = +guestsEl.value;
            var prev = roomEl.value;
            var list = roomsFor(guests);
            roomEl.innerHTML = '';
            list.forEach(function (r) {
                var o = document.createElement('option');
                o.value = r.id;
                o.textContent = r.name;
                roomEl.appendChild(o);
            });
            if (list.some(function (r) { return r.id === prev; })) roomEl.value = prev;
        }

        function setMins() {
            var today = new Date();
            var todayMs = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
            arrival.min = toIso(todayMs);
            var a = parseDate(arrival.value);
            departure.min = toIso((a || todayMs) + PRICING.minNights * DAY);
        }

        function render(html) {
            resultEl.innerHTML = html;
        }

        function recalc() {
            summary = null;
            var a = parseDate(arrival.value);
            var d = parseDate(departure.value);
            var guests = +guestsEl.value;
            var room = PRICING.rooms.filter(function (r) { return r.id === roomEl.value; })[0];

            if (!a || !d) {
                render('<p class="yoga-calc__hint">Выберите даты заезда и выезда, и мы посчитаем стоимость.</p>');
                return;
            }
            var nights = Math.round((d - a) / DAY);
            if (nights < 1) {
                render('<p class="yoga-calc__warn">Дата выезда должна быть позже даты заезда.</p>');
                return;
            }
            if (nights < PRICING.minNights) {
                render('<p class="yoga-calc__warn">Минимальный срок проживания — ' + PRICING.minNights + ' ночи.</p>');
                return;
            }
            if (!room) return;

            var rate = room.prices[guests];
            var base = nights * rate;
            var nyNights = 0;
            var discountPossible = false;
            for (var t = a; t < d; t += DAY) {
                if (isNewYearNight(t)) nyNights++;
                var month = new Date(t).getUTCMonth() + 1;
                if (month >= PRICING.discountMonths[0] && month <= PRICING.discountMonths[1]) discountPossible = true;
            }

            var guestsWord = guests + ' ' + plural(guests, 'гость', 'гостя', 'гостей');
            var nightsWord = nights + ' ' + plural(nights, 'ночь', 'ночи', 'ночей');
            var html = '<p class="yoga-calc__title-line">' + room.full + ' · ' + guestsWord + '</p>' +
                '<p class="yoga-calc__line"><span>' + nightsWord + ' × ' + money(rate) + '</span><b>' + money(base) + '</b></p>';
            var total = base;
            if (nyNights) {
                var sur = (room.newYearSurcharge || PRICING.newYearSurcharge)[guests] || 0;
                var surTotal = nyNights * sur;
                total += surTotal;
                html += '<p class="yoga-calc__line"><span>Новогодний период: ' + nyNights + ' ' +
                    plural(nyNights, 'ночь', 'ночи', 'ночей') + ' × ' + money(sur) + '</span><b>' + money(surTotal) + '</b></p>';
            }

            html += '<p class="yoga-calc__total"><span>Итого</span><b>' + money(total) + '</b></p>';
            if (discountPossible) {
                html += '<p class="yoga-calc__note">На эти даты возможны скидки и акции — уточните у менеджера.</p>';
            }
            if (room.bungalow) {
                html += '<p class="yoga-calc__note">Наличие бунгало подтверждаем при бронировании.</p>';
            }
            html += '<p class="yoga-calc__note">Расчёт предварительный, окончательную стоимость подтвердит менеджер.</p>';
            render(html);

            summary = {
                arrival: arrival.value,
                departure: departure.value,
                comment: 'Расчёт с сайта: ' + room.full + ', ' + guestsWord + ', ' + nightsWord + ', ' +
                    money(total) + ' (предварительно)'
            };
        }

        arrival.addEventListener('change', function () {
            var a = parseDate(arrival.value);
            var d = parseDate(departure.value);
            if (a && (!d || d - a < PRICING.minNights * DAY)) {
                departure.value = toIso(a + PRICING.minNights * DAY);
            }
            setMins();
            recalc();
        });
        departure.addEventListener('change', recalc);
        roomEl.addEventListener('change', recalc);
        guestsEl.addEventListener('change', function () {
            fillRooms();
            recalc();
        });

        // Кнопка открывает форму заявки (общий обработчик [data-open-modal]); даты и расчёт подставляем до открытия
        if (cta) {
            cta.addEventListener('click', function () {
                if (!summary) return;
                var set = function (id, value, onlyIfEmpty) {
                    var el = document.getElementById(id);
                    if (!el) return;
                    if (onlyIfEmpty && el.value && el.value.indexOf('Расчёт с сайта') !== 0) return;
                    el.value = value;
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                    el.dispatchEvent(new Event('change', { bubbles: true }));
                };
                set('yogaLeadModalArrivalDate', summary.arrival);
                set('yogaLeadModalDepartureDate', summary.departure);
                set('yogaLeadModalComment', summary.comment, true);
            });
        }

        fillRooms();
        setMins();
        recalc();
    }

    // --- 09a. Просмотр фото питания -------------------------------------------
    function initFoodLightbox() {
        var modal = document.getElementById('yogaFoodLightbox');
        var grid = document.querySelector('.yoga-food__photos--grid');
        if (!modal || !grid) return;

        var triggers = Array.prototype.slice.call(grid.querySelectorAll('[data-food-zoom]'));
        var img = modal.querySelector('.yoga-food-lightbox__img');
        var count = modal.querySelector('.yoga-food-lightbox__count');
        var dialog = modal.querySelector('.yoga-food-lightbox__dialog');
        var closeBtn = modal.querySelector('.yoga-food-lightbox__close');
        if (!triggers.length || !img || !dialog) return;

        var index = 0;
        var previousActive = null;
        var touchStartX = 0;

        function show(i) {
            var total = triggers.length;
            index = (i + total) % total;
            var thumb = triggers[index].querySelector('img');
            if (!thumb) return;
            img.src = thumb.currentSrc || thumb.src;
            img.alt = thumb.alt || '';
            if (count) count.textContent = (index + 1) + ' / ' + total;
            dialog.setAttribute('aria-label', img.alt || 'Food photo');
        }

        function openAt(i, trigger) {
            previousActive = trigger || document.activeElement;
            show(i);
            modal.removeAttribute('hidden');
            modal.classList.add('is-open');
            modal.setAttribute('aria-hidden', 'false');
            document.body.style.overflow = 'hidden';
            if (closeBtn) closeBtn.focus();
        }

        function close() {
            modal.classList.remove('is-open');
            modal.setAttribute('hidden', '');
            modal.setAttribute('aria-hidden', 'true');
            document.body.style.overflow = '';
            img.removeAttribute('src');
            if (previousActive && previousActive.focus) previousActive.focus();
        }

        grid.addEventListener('click', function (e) {
            var trigger = e.target.closest('[data-food-zoom]');
            if (!trigger || !grid.contains(trigger)) return;
            openAt(triggers.indexOf(trigger), trigger);
        });

        modal.addEventListener('click', function (e) {
            if (e.target.closest('[data-food-lightbox-close]')) {
                close();
                return;
            }
            if (e.target.closest('[data-food-lightbox-prev]')) {
                show(index - 1);
                return;
            }
            if (e.target.closest('[data-food-lightbox-next]')) {
                show(index + 1);
            }
        });

        dialog.addEventListener('touchstart', function (e) {
            if (!e.changedTouches || !e.changedTouches.length) return;
            touchStartX = e.changedTouches[0].clientX;
        }, { passive: true });

        dialog.addEventListener('touchend', function (e) {
            if (!modal.classList.contains('is-open') || !e.changedTouches || !e.changedTouches.length) return;
            var dx = e.changedTouches[0].clientX - touchStartX;
            if (Math.abs(dx) < 40) return;
            show(dx < 0 ? index + 1 : index - 1);
        }, { passive: true });

        document.addEventListener('keydown', function (e) {
            if (!modal.classList.contains('is-open')) return;
            if (e.key === 'Escape') close();
            else if (e.key === 'ArrowLeft') show(index - 1);
            else if (e.key === 'ArrowRight') show(index + 1);
        });
    }

    // --- 09b. Модалка видео-отзыва --------------------------------------------
    function initVideoModal() {
        var modal = document.getElementById('yogaVideoModal');
        var player = document.getElementById('yogaVideoPlayer');
        if (!modal || !player) return;

        var overlay = modal.querySelector('.yoga-video-modal__overlay');
        var closeBtn = modal.querySelector('.yoga-video-modal__close');
        var landscapeClass = 'yoga-video-modal__player--landscape';

        function openModal(src, landscape) {
            player.src = src;
            if (landscape) {
                player.classList.add(landscapeClass);
            }
            modal.removeAttribute('hidden');
            modal.classList.add('is-open');
            modal.setAttribute('aria-hidden', 'false');
            document.body.style.overflow = 'hidden';
            var p = player.play();
            if (p && typeof p.catch === 'function') p.catch(function () {});
        }

        function closeModal() {
            player.pause();
            player.removeAttribute('src');
            player.classList.remove(landscapeClass);
            try { player.load(); } catch (e) { /* noop */ }
            modal.classList.remove('is-open');
            modal.setAttribute('hidden', '');
            modal.setAttribute('aria-hidden', 'true');
            document.body.style.overflow = '';
        }

        function onVideoClick(e) {
            var trigger = e.target.closest('[data-video]');
            if (!trigger) return;
            var src = trigger.getAttribute('data-video');
            if (!src) return;
            var isPromo = !!trigger.closest('#yogaPromo');
            openModal(src, isPromo);
        }

        var reviews = document.getElementById('yogaReviews');
        var promo = document.getElementById('yogaPromo');
        if (reviews) reviews.addEventListener('click', onVideoClick);
        if (promo) promo.addEventListener('click', onVideoClick);

        if (overlay) overlay.addEventListener('click', closeModal);
        if (closeBtn) closeBtn.addEventListener('click', closeModal);

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && modal.classList.contains('is-open')) {
                closeModal();
            }
        });
    }

    // --- 13. Год в подвале ---------------------------------------------------
    function initCopyrightYear() {
        var el = document.getElementById('yogaFooterYear');
        if (!el) return;
        el.textContent = String(new Date().getFullYear());
    }

    function initPrivacyModal() {
        var modal = document.getElementById('yogaModalPrivacy');
        if (!modal) return;
        var overlay = modal.querySelector('.yoga-modal__overlay');
        var closeBtn = modal.querySelector('.yoga-modal__close');
        var panel = modal.querySelector('.yoga-modal__content');
        var previousActive = null;
        var trapHandler = null;

        function getFocusable() {
            if (!panel) return [];
            return panel.querySelectorAll(
                'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
            );
        }

        function openModal() {
            previousActive = document.activeElement;
            modal.removeAttribute('hidden');
            modal.classList.add('is-open');
            modal.setAttribute('aria-hidden', 'false');
            document.body.style.overflow = 'hidden';
            var list = getFocusable();
            if (list.length) {
                list[0].focus();
            }
            var first = list[0];
            var last = list[list.length - 1];
            trapHandler = function (e) {
                if (e.key !== 'Tab' || !list.length) return;
                if (e.shiftKey) {
                    if (document.activeElement === first) {
                        e.preventDefault();
                        last.focus();
                    }
                } else {
                    if (document.activeElement === last) {
                        e.preventDefault();
                        first.focus();
                    }
                }
            };
            modal.addEventListener('keydown', trapHandler);
        }

        function closeModal() {
            if (trapHandler) {
                modal.removeEventListener('keydown', trapHandler);
                trapHandler = null;
            }
            modal.classList.remove('is-open');
            modal.setAttribute('hidden', '');
            modal.setAttribute('aria-hidden', 'true');
            document.body.style.overflow = '';
            if (previousActive && previousActive.focus) {
                previousActive.focus();
            }
        }

        document.addEventListener('click', function (e) {
            var t = e.target;
            var opener = t.closest ? t.closest('.js-open-yoga-privacy') : null;
            if (!opener) return;
            e.preventDefault();
            e.stopPropagation();
            openModal();
        });

        if (overlay) {
            overlay.addEventListener('click', closeModal);
        }
        if (closeBtn) {
            closeBtn.addEventListener('click', closeModal);
        }

        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape') return;
            if (!modal.classList.contains('is-open')) return;
            closeModal();
        });
    }

    /** Модалки: публичная оферта и условия отмены (тот же UX, что у политики). */
    function initYogaOfferCancellationModals() {
        var configs = [
            ['yogaModalOffer', '.js-open-yoga-offer'],
            ['yogaModalCancellation', '.js-open-yoga-cancellation'],
        ];
        configs.forEach(function (cfg) {
            (function () {
                var modal = document.getElementById(cfg[0]);
                var openerSel = cfg[1];
                if (!modal) return;
                var overlay = modal.querySelector('.yoga-modal__overlay');
                var closeBtn = modal.querySelector('.yoga-modal__close');
                var panel = modal.querySelector('.yoga-modal__content');
                var previousActive = null;
                var trapHandler = null;

                function getFocusable() {
                    if (!panel) return [];
                    return panel.querySelectorAll(
                        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
                    );
                }

                function openModal() {
                    previousActive = document.activeElement;
                    modal.removeAttribute('hidden');
                    modal.classList.add('is-open');
                    modal.setAttribute('aria-hidden', 'false');
                    document.body.style.overflow = 'hidden';
                    var list = getFocusable();
                    if (list.length) list[0].focus();
                    var first = list[0];
                    var last = list[list.length - 1];
                    trapHandler = function (e) {
                        if (e.key !== 'Tab' || !list.length) return;
                        if (e.shiftKey) {
                            if (document.activeElement === first) {
                                e.preventDefault();
                                last.focus();
                            }
                        } else if (document.activeElement === last) {
                            e.preventDefault();
                            first.focus();
                        }
                    };
                    modal.addEventListener('keydown', trapHandler);
                }

                function closeModal() {
                    if (trapHandler) {
                        modal.removeEventListener('keydown', trapHandler);
                        trapHandler = null;
                    }
                    modal.classList.remove('is-open');
                    modal.setAttribute('hidden', '');
                    modal.setAttribute('aria-hidden', 'true');
                    document.body.style.overflow = '';
                    if (previousActive && previousActive.focus) previousActive.focus();
                }

                document.addEventListener('click', function (e) {
                    var opener = e.target.closest ? e.target.closest(openerSel) : null;
                    if (!opener) return;
                    e.preventDefault();
                    e.stopPropagation();
                    openModal();
                });

                if (overlay) overlay.addEventListener('click', closeModal);
                if (closeBtn) closeBtn.addEventListener('click', closeModal);
                document.addEventListener('keydown', function (e) {
                    if (e.key !== 'Escape') return;
                    if (!modal.classList.contains('is-open')) return;
                    closeModal();
                });
            }());
        });
    }

    function initTextReviewsShuffle() {
        var root = document.getElementById('yogaTextReviews');
        if (!root) return;
        var nodes = Array.prototype.slice.call(root.querySelectorAll('[data-text-review]'));
        for (var i = nodes.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var t = nodes[i];
            nodes[i] = nodes[j];
            nodes[j] = t;
        }
        nodes.forEach(function (n) {
            root.appendChild(n);
        });
    }

    function initFaqAccordion() {
        var root = document.getElementById('yogaFaq');
        if (!root) return;
        var toggles = root.querySelectorAll('.yoga-faq__question');
        toggles.forEach(function (btn) {
            btn.addEventListener('click', function () {
                var isOpen = btn.getAttribute('aria-expanded') === 'true';
                var open = !isOpen;
                btn.setAttribute('aria-expanded', open ? 'true' : 'false');
                var panelId = btn.getAttribute('aria-controls');
                var panel = panelId ? document.getElementById(panelId) : null;
                if (panel) panel.hidden = !open;
            });
        });
    }

    function initRoomsCarousel() {
        var root = document.getElementById('yogaRoomsCarousel');
        if (!root) return;
        var viewport = root.querySelector('.yoga-rooms-carousel__viewport');
        var slides = Array.prototype.slice.call(root.querySelectorAll('.yoga-rooms-carousel__slide'));
        var prevBtn = root.querySelector('.yoga-rooms-carousel__btn--prev');
        var nextBtn = root.querySelector('.yoga-rooms-carousel__btn--next');
        var dotsRoot = root.querySelector('.yoga-rooms-carousel__dots');
        var idx = 0;
        var total = slides.length;
        if (!total || !dotsRoot) return;

        slides.forEach(function (_, i) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'yoga-rooms-carousel__dot' + (i === 0 ? ' is-active' : '');
            b.setAttribute('role', 'tab');
            b.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
            b.textContent = String(i + 1);
            b.setAttribute('aria-label', tFmt('roomSlideLabel', { n: i + 1, total: total }));
            (function (slideIndex) {
                b.addEventListener('click', function () {
                    go(slideIndex, true);
                });
            }(i));
            dotsRoot.appendChild(b);
        });
        var dots = dotsRoot.querySelectorAll('.yoga-rooms-carousel__dot');

        function go(i, scrollDot) {
            idx = (i + total) % total;
            slides.forEach(function (s, j) {
                var on = j === idx;
                s.classList.toggle('is-active', on);
                s.hidden = !on;
                s.setAttribute('aria-hidden', on ? 'false' : 'true');
                if (dots[j]) {
                    dots[j].classList.toggle('is-active', on);
                    dots[j].setAttribute('aria-selected', on ? 'true' : 'false');
                    // scrollIntoView только по действию пользователя — иначе при go(0) на загрузке страница прыгает к номерам
                    if (on && scrollDot && dots[j].scrollIntoView) {
                        dots[j].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
                    }
                }
            });
        }

        if (prevBtn) {
            prevBtn.addEventListener('click', function () {
                go(idx - 1, true);
            });
        }
        if (nextBtn) {
            nextBtn.addEventListener('click', function () {
                go(idx + 1, true);
            });
        }
        var startX = null;
        var swipeStartedOnGalleryStage = false;
        if (viewport) {
            viewport.addEventListener('touchstart', function (e) {
                startX = e.changedTouches[0].screenX;
                swipeStartedOnGalleryStage = !!(
                    e.target &&
                    typeof e.target.closest === 'function' &&
                    e.target.closest('[data-room-gallery]')
                );
            }, { passive: true });
            viewport.addEventListener('touchend', function (e) {
                if (startX == null) return;
                var fromGalleryStage = swipeStartedOnGalleryStage;
                swipeStartedOnGalleryStage = false;
                var dx = e.changedTouches[0].screenX - startX;
                startX = null;
                if (Math.abs(dx) < 45) return;
                if (fromGalleryStage) return;
                if (dx < 0) go(idx + 1, true);
                else go(idx - 1, true);
            }, { passive: true });
        }
        go(0);
    }

    function initRoomsInnerGalleries() {
        var car = document.getElementById('yogaRoomsCarousel');
        if (!car) return;
        var galleries = car.querySelectorAll('[data-room-gallery]');
        if (!galleries.length) return;

        galleries.forEach(function (root) {
            var stage = root.querySelector('.yoga-rooms-gallery__stage');
            var panes = Array.prototype.slice.call(root.querySelectorAll('[data-gallery-pane]'));
            var thumbs = Array.prototype.slice.call(root.querySelectorAll('[data-gallery-thumb]'));
            var prevBtn = root.querySelector('[data-gallery-prev]');
            var nextBtn = root.querySelector('[data-gallery-next]');
            var n = panes.length;
            if (!n || !thumbs.length) return;

            var gi = 0;

            function goInner(i) {
                gi = (i + n) % n;
                panes.forEach(function (p, j) {
                    var on = j === gi;
                    p.classList.toggle('is-active', on);
                    p.setAttribute('aria-hidden', on ? 'false' : 'true');
                });
                thumbs.forEach(function (t, j) {
                    var on = j === gi;
                    t.classList.toggle('is-active', on);
                    t.setAttribute('aria-selected', on ? 'true' : 'false');
                    t.setAttribute('tabindex', on ? '0' : '-1');
                });
            }

            thumbs.forEach(function (t, j) {
                t.addEventListener('click', function () {
                    goInner(j);
                });
            });

            var tablist = root.querySelector('.yoga-rooms-gallery__thumbs');
            if (tablist) {
                tablist.addEventListener('keydown', function (e) {
                    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                    var fi = thumbs.indexOf(document.activeElement);
                    if (fi < 0) return;
                    e.preventDefault();
                    if (e.key === 'ArrowLeft') goInner(fi - 1);
                    else goInner(fi + 1);
                    if (thumbs[gi]) thumbs[gi].focus();
                });
            }

            if (prevBtn) {
                prevBtn.addEventListener('click', function () {
                    goInner(gi - 1);
                });
            }
            if (nextBtn) {
                nextBtn.addEventListener('click', function () {
                    goInner(gi + 1);
                });
            }

            var sx = null;
            if (stage) {
                stage.addEventListener('touchstart', function (e) {
                    sx = e.changedTouches[0].screenX;
                }, { passive: true });
                stage.addEventListener('touchend', function (e) {
                    if (sx == null) return;
                    var dx = e.changedTouches[0].screenX - sx;
                    sx = null;
                    if (Math.abs(dx) < 45) return;
                    e.stopPropagation();
                    if (dx < 0) goInner(gi + 1);
                    else goInner(gi - 1);
                }, { passive: true });

                stage.addEventListener('keydown', function (e) {
                    if (e.key === 'ArrowLeft') {
                        e.preventDefault();
                        goInner(gi - 1);
                    } else if (e.key === 'ArrowRight') {
                        e.preventDefault();
                        goInner(gi + 1);
                    }
                });
            }

            goInner(0);
        });
    }

    // --- 14c. Модалка быстрой заявки (#modal-lead) ----------------------------
    function initYogaLeadModal() {
        var modal = document.getElementById('modal-lead');
        if (!modal || !modal.classList.contains('yoga-modal')) return;

        var overlay = modal.querySelector('.yoga-modal__overlay');
        var closeBtn = modal.querySelector('.yoga-modal__close');
        var panel = modal.querySelector('.yoga-modal__content');
        var previousActive = null;
        var trapHandler = null;

        function getFocusable() {
            if (!panel) return [];
            return panel.querySelectorAll(
                'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
            );
        }

        function resetLeadModalFormState() {
            var leadForm = document.getElementById('yogaLeadFormModal');
            var leadSuccess = document.getElementById('yogaLeadFormSuccess');
            var leadError = document.getElementById('yogaLeadFormError');
            if (leadForm) leadForm.classList.remove('is-hidden');
            if (leadSuccess) leadSuccess.classList.add('is-hidden');
            if (leadError) {
                leadError.textContent = '';
                leadError.classList.add('is-hidden');
            }
        }

        function openModal() {
            previousActive = document.activeElement;
            resetLeadModalFormState();
            modal.removeAttribute('hidden');
            modal.classList.add('is-open');
            modal.setAttribute('aria-hidden', 'false');
            document.body.style.overflow = 'hidden';
            var list = getFocusable();
            if (list.length) {
                list[0].focus();
            }
            var first = list[0];
            var last = list[list.length - 1];
            trapHandler = function (e) {
                if (e.key !== 'Tab' || !list.length) return;
                if (e.shiftKey) {
                    if (document.activeElement === first) {
                        e.preventDefault();
                        last.focus();
                    }
                } else {
                    if (document.activeElement === last) {
                        e.preventDefault();
                        first.focus();
                    }
                }
            };
            modal.addEventListener('keydown', trapHandler);
        }

        function closeModal() {
            if (trapHandler) {
                modal.removeEventListener('keydown', trapHandler);
                trapHandler = null;
            }
            modal.classList.remove('is-open');
            modal.setAttribute('hidden', '');
            modal.setAttribute('aria-hidden', 'true');
            document.body.style.overflow = '';
            if (previousActive && previousActive.focus) {
                previousActive.focus();
            }
        }

        closeYogaLeadModalFn = closeModal;
        openYogaLeadModalFn = openModal;

        document.addEventListener('click', function (e) {
            var btn = e.target.closest ? e.target.closest('[data-open-modal]') : null;
            if (!btn || btn.getAttribute('data-open-modal') !== 'modal-lead') return;
            e.preventDefault();
            openModal();
        });

        if (overlay) {
            overlay.addEventListener('click', closeModal);
        }
        if (closeBtn) {
            closeBtn.addEventListener('click', closeModal);
        }

        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape') return;
            if (!modal.classList.contains('is-open')) return;
            e.preventDefault();
            closeModal();
        }, true);
    }

    // --- 14ca. Модалка «Подробнее» о Панчакарме ------------------------------
    function initYogaPanchaInfoModal() {
        var modal = document.getElementById('modal-pancha-info');
        if (!modal || !modal.classList.contains('yoga-modal')) return;

        var overlay = modal.querySelector('.yoga-modal__overlay');
        var closeBtn = modal.querySelector('.yoga-modal__close');
        var panel = modal.querySelector('.yoga-modal__content');
        var previousActive = null;
        var trapHandler = null;

        function getFocusable() {
            if (!panel) return [];
            return panel.querySelectorAll(
                'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
            );
        }

        function openModal() {
            previousActive = document.activeElement;
            modal.removeAttribute('hidden');
            modal.classList.add('is-open');
            modal.setAttribute('aria-hidden', 'false');
            document.body.style.overflow = 'hidden';
            var list = getFocusable();
            if (list.length) {
                list[0].focus();
            }
            var first = list[0];
            var last = list[list.length - 1];
            trapHandler = function (e) {
                if (e.key !== 'Tab' || !list.length) return;
                if (e.shiftKey) {
                    if (document.activeElement === first) {
                        e.preventDefault();
                        last.focus();
                    }
                } else {
                    if (document.activeElement === last) {
                        e.preventDefault();
                        first.focus();
                    }
                }
            };
            modal.addEventListener('keydown', trapHandler);
        }

        function closeModal() {
            if (trapHandler) {
                modal.removeEventListener('keydown', trapHandler);
                trapHandler = null;
            }
            modal.classList.remove('is-open');
            modal.setAttribute('hidden', '');
            modal.setAttribute('aria-hidden', 'true');
            document.body.style.overflow = '';
            if (previousActive && previousActive.focus) {
                previousActive.focus();
            }
        }

        document.addEventListener('click', function (e) {
            var btn = e.target.closest ? e.target.closest('[data-open-modal]') : null;
            if (!btn || btn.getAttribute('data-open-modal') !== 'modal-pancha-info') return;
            e.preventDefault();
            openModal();
        });

        if (overlay) {
            overlay.addEventListener('click', closeModal);
        }
        if (closeBtn) {
            closeBtn.addEventListener('click', closeModal);
        }

        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape') return;
            if (!modal.classList.contains('is-open')) return;
            e.preventDefault();
            closeModal();
        }, true);
    }

    // --- 14d. Форма в модалке быстрой заявки ---------------------------------
    function initYogaLeadForm() {
        var form = document.getElementById('yogaLeadFormModal');
        if (!form) return;

        var nameIn = document.getElementById('yogaLeadModalName');
        var phoneIn = document.getElementById('yogaLeadModalPhone');
        var phoneCode = document.getElementById('yogaLeadModalPhoneCode');
        var phoneNat = document.getElementById('yogaLeadModalPhoneNational');
        var emailIn = document.getElementById('yogaLeadModalEmail');
        var consent = document.getElementById('yogaLeadModalConsent');
        var websiteHp = document.getElementById('yogaLeadModalWebsite');
        var submitBtn = document.getElementById('yogaLeadModalSubmit');
        var errBox = document.getElementById('yogaLeadFormError');
        var successBox = document.getElementById('yogaLeadFormSuccess');
        var nameErr = document.getElementById('yogaLeadModalNameErr');
        var phoneErr = document.getElementById('yogaLeadModalPhoneErr');
        var emailErr = document.getElementById('yogaLeadModalEmailErr');
        var arrivalDate = document.getElementById('yogaLeadModalArrivalDate');
        var departureDate = document.getElementById('yogaLeadModalDepartureDate');
        var guestCount = document.getElementById('yogaLeadModalGuestCount');
        var comment = document.getElementById('yogaLeadModalComment');

        var lastSubmitTime = 0;
        var SUBMIT_COOLDOWN_MS = 5000;

        var GENERIC_ERR = t('genericErr');

        function setFormLoading(loading) {
            if (!submitBtn) return;
            submitBtn.disabled = loading;
            submitBtn.textContent = loading ? t('submitting') : t('submitButton');
        }

        function showFormError(msg) {
            if (!errBox) return;
            errBox.textContent = msg || '';
            errBox.classList.toggle('is-hidden', !msg);
        }

        function clearNamePhoneErrors() {
            if (nameIn) nameIn.classList.remove('yoga-form__input--error');
            if (phoneNat) phoneNat.classList.remove('yoga-form__input--error');
            if (emailIn) emailIn.classList.remove('yoga-form__input--error');
            if (nameErr) nameErr.textContent = '';
            if (phoneErr) phoneErr.textContent = '';
            if (emailErr) emailErr.textContent = '';
        }

        function validateName() {
            var v = (nameIn && nameIn.value) ? nameIn.value.trim() : '';
            if (v.length < 2) {
                if (nameErr) nameErr.textContent = t('nameMin');
                if (nameIn) nameIn.classList.add('yoga-form__input--error');
                return false;
            }
            if (!YOGA_NAME_RE.test(v)) {
                if (nameErr) nameErr.textContent = t('nameChars');
                if (nameIn) nameIn.classList.add('yoga-form__input--error');
                return false;
            }
            return true;
        }

        function validatePhone() {
            yogaSyncPhoneHidden(phoneCode, phoneNat, phoneIn);
            return yogaValidateIntlPhone(phoneIn && phoneIn.value, phoneErr, phoneNat);
        }

        function getCaptchaToken() {
            if (yogaTurnstileLeadWidgetId == null || !window.turnstile || !window.turnstile.getResponse) {
                return '';
            }
            return window.turnstile.getResponse(yogaTurnstileLeadWidgetId) || '';
        }

        function resetTurnstileLead() {
            if (yogaTurnstileLeadWidgetId != null && window.turnstile && window.turnstile.reset) {
                try {
                    window.turnstile.reset(yogaTurnstileLeadWidgetId);
                } catch (e) { /* noop */ }
            }
        }

        function msgFromApi(status, body) {
            if (status === 429) {
                return t('rateLimit');
            }
            if (!body || typeof body !== 'object') return null;
            var d = body.detail;
            if (typeof d === 'string' && d.trim()) return d;
            if (Array.isArray(d)) {
                var parts = [];
                for (var i = 0; i < d.length; i++) {
                    if (d[i] && typeof d[i].msg === 'string') parts.push(d[i].msg.replace(/^Value error,\s*/, ''));
                }
                if (parts.length) return parts.join(' ');
            }
            return null;
        }

        function validateStayDates() {
            var a = (arrivalDate && arrivalDate.value) ? arrivalDate.value.trim() : '';
            var d = (departureDate && departureDate.value) ? departureDate.value.trim() : '';
            if (!a && !d) return true;
            if ((a && !d) || (!a && d)) {
                showFormError(t('datesBothOrEmpty'));
                return false;
            }
            if (d < a) {
                showFormError(t('departureBeforeArrival'));
                return false;
            }
            if (a < yogaYesterdayIso()) {
                showFormError(t('datePast'));
                return false;
            }
            return true;
        }

        function bindLeadPhoneSync() {
            function onPhonePartChange() {
                yogaSyncPhoneHidden(phoneCode, phoneNat, phoneIn);
                if (phoneNat) phoneNat.classList.remove('yoga-form__input--error');
                if (phoneErr) phoneErr.textContent = '';
            }
            if (phoneCode) phoneCode.addEventListener('change', onPhonePartChange);
            if (phoneNat) phoneNat.addEventListener('input', onPhonePartChange);
        }
        bindLeadPhoneSync();

        if (nameIn) {
            nameIn.addEventListener('input', function () {
                nameIn.classList.remove('yoga-form__input--error');
                if (nameErr) nameErr.textContent = '';
            });
        }
        if (emailIn) {
            emailIn.addEventListener('input', function () {
                emailIn.classList.remove('yoga-form__input--error');
                if (emailErr) emailErr.textContent = '';
            });
        }

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            showFormError('');

            var now = Date.now();
            if (now - lastSubmitTime < SUBMIT_COOLDOWN_MS) {
                showFormError(t('cooldown'));
                return;
            }

            if (consent && !consent.checked) {
                showFormError(t('consentRequired'));
                return;
            }

            clearNamePhoneErrors();
            yogaSyncPhoneHidden(phoneCode, phoneNat, phoneIn);
            var okN = validateName();
            var okP = validatePhone();
            var okD = validateStayDates();
            var rawEmailLead = emailIn ? emailIn.value : '';
            var okE = validateOptionalEmailRow(rawEmailLead, emailErr, emailIn);
            if (!okN || !okP || !okE || !okD) {
                if (okD) {
                    showFormError(t('checkFields'));
                }
                if (!okN && nameIn) nameIn.focus();
                else if (!okP && phoneNat) phoneNat.focus();
                else if (!okE && emailIn) emailIn.focus();
                else if (!okD && arrivalDate) arrivalDate.focus();
                return;
            }

            if (yogaTurnstileSiteKey && !getCaptchaToken()) {
                showFormError(t('captchaRequired'));
                return;
            }

            lastSubmitTime = now;
            setFormLoading(true);

            var pDate = (arrivalDate && arrivalDate.value) ? arrivalDate.value.trim() : '';
            var depDate = (departureDate && departureDate.value) ? departureDate.value.trim() : '';
            var guests = parseGuestCount(guestCount);
            var cmt = (comment && comment.value) ? comment.value.trim() : '';
            var procEl = form.querySelector('input[name="procedure"]');
            var procedure = (procEl && procEl.value) ? procEl.value.trim() : t('defaultProcedure');

            var payload = {
                name: (nameIn && nameIn.value) ? nameIn.value.trim() : '',
                phone: (phoneIn && phoneIn.value) ? phoneIn.value.trim() : '',
                consent: consent ? consent.checked : false,
                website: (websiteHp && websiteHp.value) ? websiteHp.value : '',
                captcha_token: getCaptchaToken() || null,
                procedure: procedure,
                preferred_date: pDate || null,
                departure_date: depDate || null,
                guest_count: guests,
                comment: cmt || null,
            };
            var emLeadTrim = (emailIn && emailIn.value) ? emailIn.value.trim() : '';
            if (emLeadTrim) payload.email = emLeadTrim;

            applyLeadMeta(payload, form);
            payload.meta_event_id = generateEventId();
            appendAttributionToPayload(payload);

            fetch(apiPath('/booking'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            })
                .then(function (response) {
                    return response.text().then(function (text) {
                        var body = null;
                        if (text) {
                            try {
                                body = JSON.parse(text);
                            } catch (err) {
                                body = null;
                            }
                        }
                        return { ok: response.ok, status: response.status, body: body };
                    });
                })
                .then(function (r) {
                    setFormLoading(false);
                    resetTurnstileLead();
                    if (r.ok) {
                        trackUmamiLead(payload);
                        trackMetaLead(payload.meta_event_id);
                        setTawkVisitor(payload, r.body && r.body.tawk_login);
                        form.reset();
                        clearNamePhoneErrors();
                        showFormError('');
                        if (consent) consent.checked = false;
                        form.classList.add('is-hidden');
                        if (successBox) successBox.classList.remove('is-hidden');
                        setTimeout(function () {
                            if (closeYogaLeadModalFn) closeYogaLeadModalFn();
                        }, 2500);
                    } else {
                        showFormError(msgFromApi(r.status, r.body) || GENERIC_ERR);
                    }
                })
                .catch(function () {
                    setFormLoading(false);
                    resetTurnstileLead();
                    showFormError(t('networkError'));
                });
        });
    }

    // --- 14b. Форма бронирования (POST /api/booking) -------------------------
    function initForm() {
        var form = document.getElementById('yogaContactForm');
        if (!form) return;

        var nameIn = document.getElementById('yogaName');
        var phoneIn = document.getElementById('yogaPhone');
        var phoneCode = document.getElementById('yogaPhoneCode');
        var phoneNat = document.getElementById('yogaPhoneNational');
        var emailIn = document.getElementById('yogaEmail');
        var consent = document.getElementById('yogaConsent');
        var arrivalDate = document.getElementById('yogaArrivalDate');
        var departureDate = document.getElementById('yogaDepartureDate');
        var guestCount = document.getElementById('yogaGuestCount');
        var comment = document.getElementById('yogaComment');
        var websiteHp = document.getElementById('yogaWebsite');
        var submitBtn = document.getElementById('yogaSubmitBtn');
        var errBox = document.getElementById('yogaFormError');
        var successBox = document.getElementById('yogaFormSuccess');
        var turnstileEl = document.getElementById('yogaTurnstileWidget');
        var nameErr = document.getElementById('yogaNameErr');
        var phoneErr = document.getElementById('yogaPhoneErr');
        var emailErr = document.getElementById('yogaEmailErr');

        var lastSubmitTime = 0;
        var SUBMIT_COOLDOWN_MS = 5000;
        var turnstileWidgetId = null;
        var turnstileSiteKey = '';

        var GENERIC_ERR = t('genericErr');

        function setFormLoading(loading) {
            if (!submitBtn) return;
            submitBtn.disabled = loading;
            submitBtn.textContent = loading ? t('submitting') : t('submitButton');
        }

        function showFormError(msg) {
            if (!errBox) return;
            errBox.textContent = msg || '';
            errBox.classList.toggle('is-hidden', !msg);
        }

        function clearNamePhoneErrors() {
            if (nameIn) {
                nameIn.classList.remove('yoga-form__input--error');
            }
            if (phoneNat) {
                phoneNat.classList.remove('yoga-form__input--error');
            }
            if (emailIn) {
                emailIn.classList.remove('yoga-form__input--error');
            }
            if (nameErr) nameErr.textContent = '';
            if (phoneErr) phoneErr.textContent = '';
            if (emailErr) emailErr.textContent = '';
        }

        function validateName() {
            var v = (nameIn && nameIn.value) ? nameIn.value.trim() : '';
            if (v.length < 2) {
                if (nameErr) nameErr.textContent = t('nameMin');
                if (nameIn) nameIn.classList.add('yoga-form__input--error');
                return false;
            }
            if (!YOGA_NAME_RE.test(v)) {
                if (nameErr) nameErr.textContent = t('nameChars');
                if (nameIn) nameIn.classList.add('yoga-form__input--error');
                return false;
            }
            return true;
        }

        function validatePhone() {
            yogaSyncPhoneHidden(phoneCode, phoneNat, phoneIn);
            return yogaValidateIntlPhone(phoneIn && phoneIn.value, phoneErr, phoneNat);
        }

        function validateStayDates() {
            var a = (arrivalDate && arrivalDate.value) ? arrivalDate.value.trim() : '';
            var d = (departureDate && departureDate.value) ? departureDate.value.trim() : '';
            if (!a && !d) return true;
            if ((a && !d) || (!a && d)) {
                showFormError(t('datesBothOrEmpty'));
                return false;
            }
            if (d < a) {
                showFormError(t('departureBeforeArrival'));
                return false;
            }
            if (a < yogaYesterdayIso()) {
                showFormError(t('datePast'));
                return false;
            }
            return true;
        }

        function getCaptchaToken() {
            if (!turnstileSiteKey) return '';
            if (turnstileWidgetId == null || !window.turnstile || !window.turnstile.getResponse) {
                return '';
            }
            return window.turnstile.getResponse(turnstileWidgetId) || '';
        }

        function resetTurnstile() {
            if (turnstileWidgetId != null && window.turnstile && window.turnstile.reset) {
                try {
                    window.turnstile.reset(turnstileWidgetId);
                } catch (e) { /* noop */ }
            }
        }

        function msgFromApi(status, body) {
            if (status === 429) {
                return t('rateLimit');
            }
            if (!body || typeof body !== 'object') return null;
            var d = body.detail;
            if (typeof d === 'string' && d.trim()) return d;
            if (Array.isArray(d)) {
                var parts = [];
                for (var i = 0; i < d.length; i++) {
                    if (d[i] && typeof d[i].msg === 'string') parts.push(d[i].msg.replace(/^Value error,\s*/, ''));
                }
                if (parts.length) return parts.join(' ');
            }
            return null;
        }

        fetch(apiPath('/public-config'))
            .then(function (r) { return r.json(); })
            .then(function (data) {
                turnstileSiteKey = (data && data.turnstileSiteKey) ? String(data.turnstileSiteKey).trim() : '';
                yogaTurnstileSiteKey = turnstileSiteKey;
                if (!turnstileSiteKey || !window.turnstile) return;
                if (turnstileEl) {
                    turnstileEl.innerHTML = '';
                    turnstileWidgetId = window.turnstile.render(turnstileEl, {
                        sitekey: turnstileSiteKey,
                        theme: 'light',
                    });
                }
                var turnstileInfoEl = document.getElementById('yogaTurnstileWidgetInfo');
                if (turnstileInfoEl) {
                    turnstileInfoEl.innerHTML = '';
                    yogaTurnstileInfoWidgetId = window.turnstile.render(turnstileInfoEl, {
                        sitekey: turnstileSiteKey,
                        theme: 'light',
                    });
                }
                var turnstileRecipesEl = document.getElementById('yogaTurnstileWidgetRecipes');
                if (turnstileRecipesEl) {
                    turnstileRecipesEl.innerHTML = '';
                    yogaTurnstileRecipesWidgetId = window.turnstile.render(turnstileRecipesEl, {
                        sitekey: turnstileSiteKey,
                        theme: 'light',
                    });
                }
                var turnstileLeadEl = document.getElementById('yogaTurnstileWidgetLead');
                if (turnstileLeadEl) {
                    turnstileLeadEl.innerHTML = '';
                    yogaTurnstileLeadWidgetId = window.turnstile.render(turnstileLeadEl, {
                        sitekey: turnstileSiteKey,
                        theme: 'light',
                    });
                }
            })
            .catch(function () { /* noop */ });

        function bindMainPhoneSync() {
            function onPhonePartChange() {
                yogaSyncPhoneHidden(phoneCode, phoneNat, phoneIn);
                if (phoneNat) phoneNat.classList.remove('yoga-form__input--error');
                if (phoneErr) phoneErr.textContent = '';
            }
            if (phoneCode) phoneCode.addEventListener('change', onPhonePartChange);
            if (phoneNat) phoneNat.addEventListener('input', onPhonePartChange);
        }
        bindMainPhoneSync();

        if (nameIn) {
            nameIn.addEventListener('input', function () {
                nameIn.classList.remove('yoga-form__input--error');
                if (nameErr) nameErr.textContent = '';
            });
        }
        if (emailIn) {
            emailIn.addEventListener('input', function () {
                emailIn.classList.remove('yoga-form__input--error');
                if (emailErr) emailErr.textContent = '';
            });
        }

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            showFormError('');

            var now = Date.now();
            if (now - lastSubmitTime < SUBMIT_COOLDOWN_MS) {
                showFormError(t('cooldown'));
                return;
            }

            if (consent && !consent.checked) {
                showFormError(t('consentRequired'));
                return;
            }

            clearNamePhoneErrors();
            yogaSyncPhoneHidden(phoneCode, phoneNat, phoneIn);
            var okN = validateName();
            var okP = validatePhone();
            var okD = validateStayDates();
            var rawEmailMain = emailIn ? emailIn.value : '';
            var okE = validateOptionalEmailRow(rawEmailMain, emailErr, emailIn);
            if (!okN || !okP || !okE || !okD) {
                if (!okD) {
                    /* сообщение уже в showFormError */
                } else {
                    showFormError(t('checkFields'));
                }
                if (!okN && nameIn) nameIn.focus();
                else if (!okP && phoneNat) phoneNat.focus();
                else if (!okE && emailIn) emailIn.focus();
                else if (!okD && arrivalDate) arrivalDate.focus();
                return;
            }

            if (turnstileSiteKey && !getCaptchaToken()) {
                showFormError(t('captchaRequired'));
                return;
            }

            lastSubmitTime = now;
            setFormLoading(true);

            var pDate = (arrivalDate && arrivalDate.value) ? arrivalDate.value.trim() : '';
            var depDate = (departureDate && departureDate.value) ? departureDate.value.trim() : '';
            var guests = parseGuestCount(guestCount);
            var cmt = (comment && comment.value) ? comment.value.trim() : '';
            var procEl = form.querySelector('input[name="procedure"]');
            var procedure = (procEl && procEl.value) ? procEl.value.trim() : t('defaultProcedure');
            var payload = {
                name: (nameIn && nameIn.value) ? nameIn.value.trim() : '',
                phone: (phoneIn && phoneIn.value) ? phoneIn.value.trim() : '',
                consent: consent ? consent.checked : false,
                website: (websiteHp && websiteHp.value) ? websiteHp.value : '',
                captcha_token: getCaptchaToken() || null,
                procedure: procedure,
                preferred_date: pDate || null,
                departure_date: depDate || null,
                guest_count: guests,
                comment: cmt || null,
            };
            var emMainTrim = (emailIn && emailIn.value) ? emailIn.value.trim() : '';
            if (emMainTrim) payload.email = emMainTrim;
            applyLeadMeta(payload, form);
            payload.meta_event_id = generateEventId();
            appendAttributionToPayload(payload);

            fetch(apiPath('/booking'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            })
                .then(function (response) {
                    return response.text().then(function (text) {
                        var body = null;
                        if (text) {
                            try {
                                body = JSON.parse(text);
                            } catch (err) {
                                body = null;
                            }
                        }
                        return { ok: response.ok, status: response.status, body: body };
                    });
                })
                .then(function (r) {
                    setFormLoading(false);
                    resetTurnstile();
                    if (r.ok) {
                        trackUmamiLead(payload);
                        trackMetaLead(payload.meta_event_id);
                        setTawkVisitor(payload, r.body && r.body.tawk_login);
                        if (successBox) successBox.classList.remove('is-hidden');
                        form.classList.add('is-hidden');
                        form.reset();
                        clearNamePhoneErrors();
                    } else {
                        showFormError(msgFromApi(r.status, r.body) || GENERIC_ERR);
                    }
                })
                .catch(function () {
                    setFormLoading(false);
                    resetTurnstile();
                    showFormError(t('networkError'));
                });
        });
    }

    // /veg/: бордовая панель «Получить всю информацию» — отправляет только e-mail
    function initInfoRequestForm() {
        var form = document.getElementById('yogaInfoForm');
        if (!form) return;
        var emailIn = document.getElementById('yogaInfoEmail');
        var submitBtn = document.getElementById('yogaInfoSubmit');
        var errorEl = document.getElementById('yogaInfoError');
        var body = document.getElementById('yogaInfoFormBody');
        var success = document.getElementById('yogaInfoSuccess');
        var hp = form.querySelector('input[name="website"]');
        var sending = false;

        function showError(msg) {
            if (!errorEl) return;
            errorEl.textContent = msg || '';
            errorEl.hidden = !msg;
        }

        function captchaToken() {
            if (yogaTurnstileInfoWidgetId == null || !window.turnstile || !window.turnstile.getResponse) return '';
            return window.turnstile.getResponse(yogaTurnstileInfoWidgetId) || '';
        }

        function resetCaptcha() {
            if (yogaTurnstileInfoWidgetId != null && window.turnstile && window.turnstile.reset) {
                try { window.turnstile.reset(yogaTurnstileInfoWidgetId); } catch (e) { /* noop */ }
            }
        }

        if (emailIn) {
            emailIn.addEventListener('input', function () {
                emailIn.classList.remove('is-invalid');
                showError('');
            });
        }

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            if (sending) return;
            var email = emailIn && emailIn.value ? emailIn.value.trim() : '';
            if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                if (emailIn) {
                    emailIn.classList.add('is-invalid');
                    emailIn.focus();
                }
                showError('Введите корректный e-mail');
                return;
            }
            if (yogaTurnstileSiteKey && !captchaToken()) {
                showError('Подтвердите, что вы не робот');
                return;
            }

            var payload = {
                email: email,
                consent: true,
                website: hp && hp.value ? hp.value : '',
                captcha_token: captchaToken() || null,
                lang: 'ru',
            };
            appendAttributionToPayload(payload);

            sending = true;
            showError('');
            if (submitBtn) submitBtn.disabled = true;

            fetch(apiPath('/info-request'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            })
                .then(function (response) {
                    return response.json().catch(function () { return null; }).then(function (data) {
                        return { ok: response.ok, status: response.status, data: data };
                    });
                })
                .then(function (r) {
                    sending = false;
                    if (submitBtn) submitBtn.disabled = false;
                    resetCaptcha();
                    if (r.ok) {
                        try {
                            if (window.umami && typeof window.umami.track === 'function') {
                                window.umami.track('info-request', { source: 'veg-info' });
                            }
                        } catch (err) { /* noop */ }
                        trackMetaLead(generateEventId(), { content_category: 'info_request' });
                        form.reset();
                        if (body) body.hidden = true;
                        if (success) success.hidden = false;
                        return;
                    }
                    if (r.status === 429) {
                        showError('Слишком много попыток. Попробуйте через минуту.');
                    } else if (r.status === 422) {
                        showError('Проверьте e-mail и попробуйте ещё раз.');
                    } else {
                        showError((r.data && typeof r.data.detail === 'string') ? r.data.detail : 'Не удалось отправить. Попробуйте ещё раз.');
                    }
                })
                .catch(function () {
                    sending = false;
                    if (submitBtn) submitBtn.disabled = false;
                    resetCaptcha();
                    showError('Нет связи с сервером. Попробуйте ещё раз.');
                });
        });
    }

    // /veg/: попап «Рецепты от шеф-повара» — e-mail или телефон (хотя бы одно) → /api/recipes-request
    function initRecipesModal() {
        var modal = document.getElementById('modal-recipes');
        var form = document.getElementById('yogaRecipesForm');
        if (!modal || !form) return;

        var overlay = modal.querySelector('.yoga-modal__overlay');
        var closeBtn = modal.querySelector('.yoga-modal__close');
        var panel = modal.querySelector('.yoga-modal__content');
        var emailIn = document.getElementById('yogaRecipesEmail');
        var phoneIn = document.getElementById('yogaRecipesPhone');
        var submitBtn = document.getElementById('yogaRecipesSubmit');
        var errorEl = document.getElementById('yogaRecipesError');
        var success = document.getElementById('yogaRecipesSuccess');
        var hp = form.querySelector('input[name="website"]');
        var previousActive = null;
        var trapHandler = null;
        var sending = false;

        function showError(msg) {
            if (!errorEl) return;
            errorEl.textContent = msg || '';
            errorEl.hidden = !msg;
        }

        function getFocusable() {
            if (!panel) return [];
            return Array.prototype.filter.call(
                panel.querySelectorAll('button, [href], input:not([tabindex="-1"]), select, textarea, [tabindex]:not([tabindex="-1"])'),
                function (el) { return el.offsetParent !== null; }
            );
        }

        function openModal() {
            previousActive = document.activeElement;
            modal.removeAttribute('hidden');
            modal.classList.add('is-open');
            modal.setAttribute('aria-hidden', 'false');
            document.body.style.overflow = 'hidden';
            var list = getFocusable();
            if (emailIn && !form.hidden) {
                emailIn.focus();
            } else if (list.length) {
                list[0].focus();
            }
            trapHandler = function (e) {
                if (e.key !== 'Tab') return;
                var items = getFocusable();
                if (!items.length) return;
                var first = items[0];
                var last = items[items.length - 1];
                if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                }
            };
            modal.addEventListener('keydown', trapHandler);
        }

        function closeModal() {
            if (trapHandler) {
                modal.removeEventListener('keydown', trapHandler);
                trapHandler = null;
            }
            modal.classList.remove('is-open');
            modal.setAttribute('hidden', '');
            modal.setAttribute('aria-hidden', 'true');
            document.body.style.overflow = '';
            if (previousActive && previousActive.focus) {
                previousActive.focus();
            }
        }

        document.addEventListener('click', function (e) {
            var btn = e.target.closest ? e.target.closest('[data-open-modal]') : null;
            if (!btn || btn.getAttribute('data-open-modal') !== 'modal-recipes') return;
            e.preventDefault();
            openModal();
        });
        if (overlay) overlay.addEventListener('click', closeModal);
        if (closeBtn) closeBtn.addEventListener('click', closeModal);
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape') return;
            if (!modal.classList.contains('is-open')) return;
            var privacy = document.getElementById('yogaModalPrivacy');
            if (privacy && privacy.classList.contains('is-open')) return;
            e.preventDefault();
            closeModal();
        }, true);

        function captchaToken() {
            if (yogaTurnstileRecipesWidgetId == null || !window.turnstile || !window.turnstile.getResponse) return '';
            return window.turnstile.getResponse(yogaTurnstileRecipesWidgetId) || '';
        }

        function resetCaptcha() {
            if (yogaTurnstileRecipesWidgetId != null && window.turnstile && window.turnstile.reset) {
                try { window.turnstile.reset(yogaTurnstileRecipesWidgetId); } catch (e) { /* noop */ }
            }
        }

        [emailIn, phoneIn].forEach(function (el) {
            if (!el) return;
            el.addEventListener('input', function () {
                el.classList.remove('is-invalid');
                showError('');
            });
        });

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            if (sending) return;
            var email = emailIn && emailIn.value ? emailIn.value.trim() : '';
            var phone = phoneIn && phoneIn.value ? phoneIn.value.trim() : '';
            if (!email && !phone) {
                if (emailIn) {
                    emailIn.classList.add('is-invalid');
                    emailIn.focus();
                }
                showError('Укажите e-mail или телефон');
                return;
            }
            if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                if (emailIn) {
                    emailIn.classList.add('is-invalid');
                    emailIn.focus();
                }
                showError('Введите корректный e-mail');
                return;
            }
            var digits = phone.replace(/\D/g, '');
            if (phone && (digits.length < 10 || digits.length > 15)) {
                if (phoneIn) {
                    phoneIn.classList.add('is-invalid');
                    phoneIn.focus();
                }
                showError('Введите телефон с кодом страны, например +7 900 123-45-67');
                return;
            }
            if (yogaTurnstileSiteKey && !captchaToken()) {
                showError('Подтвердите, что вы не робот');
                return;
            }

            var payload = {
                email: email || null,
                phone: phone || null,
                consent: true,
                website: hp && hp.value ? hp.value : '',
                captcha_token: captchaToken() || null,
                lang: 'ru',
            };
            appendAttributionToPayload(payload);

            sending = true;
            showError('');
            if (submitBtn) submitBtn.disabled = true;

            fetch(apiPath('/recipes-request'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            })
                .then(function (response) {
                    return response.json().catch(function () { return null; }).then(function (data) {
                        return { ok: response.ok, status: response.status, data: data };
                    });
                })
                .then(function (r) {
                    sending = false;
                    if (submitBtn) submitBtn.disabled = false;
                    resetCaptcha();
                    if (r.ok) {
                        try {
                            if (window.umami && typeof window.umami.track === 'function') {
                                window.umami.track('recipes-request', { source: 'veg-recipes' });
                            }
                        } catch (err) { /* noop */ }
                        trackMetaLead(generateEventId(), { content_category: 'recipes_request' });
                        form.reset();
                        form.hidden = true;
                        if (success) success.hidden = false;
                        if (closeBtn) closeBtn.focus();
                        return;
                    }
                    if (r.status === 429) {
                        showError('Слишком много попыток. Попробуйте через минуту.');
                    } else if (r.status === 422) {
                        showError('Проверьте e-mail и телефон и попробуйте ещё раз.');
                    } else {
                        showError((r.data && typeof r.data.detail === 'string') ? r.data.detail : 'Не удалось отправить. Попробуйте ещё раз.');
                    }
                })
                .catch(function () {
                    sending = false;
                    if (submitBtn) submitBtn.disabled = false;
                    resetCaptcha();
                    showError('Нет связи с сервером. Попробуйте ещё раз.');
                });
        });
    }

    function boot() {
        initScrollProgress();
        initHeader();
        initBurgerMenu();
        initSmoothScroll();
        initFadeIn();
        initVideoThumbnails();
        initAmbientVideos();
        initPriceCalculator();
        initFoodLightbox();
        initVideoModal();
        initTextReviewsShuffle();
        initFaqAccordion();
        initRoomsCarousel();
        initRoomsInnerGalleries();
        initCopyrightYear();
        initPrivacyModal();
        initYogaOfferCancellationModals();
        initYogaLeadModal();
        initRoomTypeCarousels();
        initYogaPanchaInfoModal();
        initForm();
        initYogaLeadForm();
        initInfoRequestForm();
        initRecipesModal();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
