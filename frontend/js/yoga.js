/* =========================================================
 * Satva Samui — Yoga Tour landing (yoga.html)
 * Vanilla JS, без фреймворков.
 * ========================================================= */

(function () {
    'use strict';

    var HEADER_OFFSET = 80; // высота хедера для smooth scroll и триггера .--scrolled

    var closeYogaLeadModalFn = null;
    var openYogaLeadModalFn = null;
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
        payload.page = currentPage();
    }

    /** Страница формы для заявки: хост + путь (satvasamui.ru/veg/). Сервер сводит её к ключу страницы. */
    function currentPage() {
        return (window.location.hostname || '') + (window.location.pathname || '/');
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
            captchaRequired: 'Поставьте галочку «Подтвердите, что вы человек» ниже — заявка отправится сама.',
            captchaWait: 'Проверяем, что вы не робот…',
            captchaUnavailable: 'Проверка Cloudflare не загрузилась, заявка не отправлена. Обновите страницу или напишите нам в WhatsApp или Telegram.',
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
            captchaRequired: 'Tick “Verify you are human” below — your request will be sent right after.',
            captchaWait: 'Checking that you are not a robot…',
            captchaUnavailable: 'The Cloudflare check did not load, so your request was not sent. Reload the page or message us on WhatsApp or Telegram.',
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

    /** То же событие — в свою статистику (consent.js, POST /api/collect). */
    function collectStats(name, data) {
        if (window.satvaStats) window.satvaStats.collect(name, data);
    }

    /** Заявка и запрос рецептов: сразу в Umami, без очереди, и в свою статистику. */
    function trackResult(name, data) {
        collectStats(name, data);
        try {
            if (window.umami && typeof window.umami.track === 'function') window.umami.track(name, data);
        } catch (e) {
            if (window.console) console.warn('Umami track failed:', e);
        }
    }

    function trackUmamiLead(lead) {
        // campaign и content — метки объявления (utm_*), которые consent.js кладёт в заявку:
        // по ним заявку в Umami связывают с кампанией и креативом, как событие ad-visit.
        // lead_ref — номер заявки (meta_event_id): по нему её находят в админке, письме и CSV.
        // Имя, телефон, e-mail и комментарий гостя сюда не передаём.
        trackResult('lead-submit', {
            lead_ref: String(lead.meta_event_id || ''),
            page: String(lead.page || '').slice(0, 100),
            source: lead.source || '',
            procedure: lead.procedure || '',
            package: lead.package_slug || '',
            lang: lead.lang || '',
            utm_source: String(lead.utm_source || '').slice(0, 100),
            medium: String(lead.utm_medium || '').slice(0, 100),
            campaign: String(lead.utm_campaign || '').slice(0, 100),
            content: String(lead.utm_content || '').slice(0, 100),
            ad_click: lead.fbclid ? 'yes' : 'no',
        });
    }

    // События Umami с метками рекламы этого визита: nav-click, шаги до заявки, клики по контактам, section-view.
    // Содержимое полей (имя, телефон, e-mail, комментарий) сюда не передаём.
    var umamiQueue = [];
    var umamiTimer = 0;
    var umamiTries = 0;
    var stepsSent = {}; // «событие:форма», уже отправленные за это открытие страницы

    function umamiReady() {
        return !!window.umami && typeof window.umami.track === 'function';
    }

    /** Скрипт Umami грузится последним: ждём его до 10 секунд и отправляем события по порядку. */
    function flushUmamiQueue() {
        umamiTimer = 0;
        if (umamiReady()) {
            umamiQueue.splice(0).forEach(function (item) {
                try { window.umami.track(item.name, item.data); } catch (e) { /* noop */ }
            });
            return;
        }
        if (umamiTries < 20) {
            umamiTries += 1;
            umamiTimer = setTimeout(flushUmamiQueue, 500);
        }
    }

    function trackUmamiEvent(name, data) {
        var utm = {};
        try { utm = window.satvaUtm.getParams() || {}; } catch (e) { /* consent.js не загрузился */ }
        data.campaign = String(utm.utm_campaign || '').slice(0, 100);
        data.content = String(utm.utm_content || '').slice(0, 100);
        collectStats(name, data);
        umamiQueue.push({ name: name, data: data });
        // Umami уже загружен — отправляем сразу: после клика по ссылке страница может закрыться
        if (umamiReady() || !umamiTimer) flushUmamiQueue();
    }

    /** form-view, form-open и form-start: не чаще одного раза на форму за открытие страницы. */
    function trackFormStepOnce(name, data) {
        var key = name + ':' + data.form;
        if (stepsSent[key]) return;
        stepsSent[key] = true;
        trackUmamiEvent(name, data);
    }

    /** Кнопка открыла попап с формой: место кнопки — id секции или шапки, в которой она стоит. */
    function trackCtaOpen(btn, target, formKey) {
        var block = btn.closest('section[id], header[id]');
        var place = block ? block.id : '';
        trackUmamiEvent('cta-click', { place: place, target: target });
        trackFormStepOnce('form-open', { form: formKey, place: place });
    }

    function trackFormStart(form, formKey) {
        form.addEventListener('input', function (e) {
            if (e.target && e.target.name === 'website') return; // ловушка для ботов
            trackFormStepOnce('form-start', { form: formKey });
        });
    }

    function trackFormView(form, formKey) {
        if (!('IntersectionObserver' in window)) return;
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting || entry.intersectionRatio < 0.35) return;
                io.disconnect();
                trackFormStepOnce('form-view', { form: formKey });
            });
        }, { threshold: 0.35 });
        io.observe(form);
    }

    /** Отправка не прошла: одна причина на попытку, та, которую видит гость. status — код ответа сервера. */
    function trackFormError(formKey, reason, status) {
        var data = { form: formKey, reason: reason };
        if (status) data.status = status;
        trackUmamiEvent('form-error', data);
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

    // Канал Telegram; остальные ссылки t.me — личный чат
    var TELEGRAM_CHANNEL_PATH = '/satva_samui';

    /** Канал связи по адресу ссылки; '' — ссылка не ведёт на контакт или соцсеть. */
    function contactChannel(link) {
        if (link.protocol === 'mailto:') return 'email';
        var host = (link.hostname || '').replace(/^www\./, '');
        var path = (link.pathname || '').replace(/\/+$/, '');
        if (host === 'wa.me') return 'whatsapp';
        if (host === 't.me' || host === 'telegram.me') {
            return path.toLowerCase() === TELEGRAM_CHANNEL_PATH ? 'telegram-channel' : 'telegram';
        }
        if (host === 'max.ru') return 'max';
        if (host === 'instagram.com') return 'instagram';
        if (host === 'vk.com') return 'vk';
        if (host === 'google.com' && path.indexOf('/maps') === 0) return 'maps';
        return '';
    }

    /** Клики по контактам и соцсетям в Umami: один обработчик на все ссылки страницы.
     *  Переход по ссылке не задерживаем: Umami отправляет событие с keepalive, оно уходит и при смене страницы. */
    function initOutboundTracking() {
        document.addEventListener('click', function (e) {
            var link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
            var channel = link ? contactChannel(link) : '';
            if (!channel) return;
            var block = link.closest('section[id], .yoga-modal[id]');
            var data = { channel: channel, place: block ? block.id : '' };
            // messenger — прежний параметр: по нему построены отчёты до 22.12.2026
            if (channel === 'whatsapp') data.messenger = 'whatsapp';
            if (channel === 'telegram' || channel === 'telegram-channel') data.messenger = 'telegram';
            trackUmamiEvent('outbound-link-click', data);
        }, true);
    }

    /** section-view в Umami: гость дольше секунды видел блок — один раз за открытие страницы.
     *  «Видел» — на экране половина блока. Номера на телефоне выше двух экранов, и половина туда
     *  не помещается никогда, поэтому засчитываем и блок, который занял половину экрана. */
    function initSectionViewTracking() {
        if (!('IntersectionObserver' in window)) return;
        var sections = {
            // На /veg/ yogaRooms — вводный блок, сами номера в yogaRoomTypes
            rooms: document.getElementById('yogaRoomTypes') || document.getElementById('yogaRooms'),
            calc: document.getElementById('yogaCalc'),
            contacts: document.getElementById('yogaContacts'),
        };
        var thresholds = [];
        for (var i = 0; i <= 100; i++) thresholds.push(i / 100);

        Object.keys(sections).forEach(function (name) {
            if (!sections[name]) return;
            var timer = null;
            var observer = new IntersectionObserver(function (entries) {
                var entry = entries[entries.length - 1];
                var screenHeight = entry.rootBounds ? entry.rootBounds.height : window.innerHeight;
                var seen = entry.isIntersecting &&
                    (entry.intersectionRatio >= 0.5 || entry.intersectionRect.height >= screenHeight / 2);
                if (!seen) {
                    window.clearTimeout(timer);
                    timer = null;
                } else if (!timer) {
                    timer = window.setTimeout(function () {
                        observer.disconnect();
                        trackUmamiEvent('section-view', { section: name });
                    }, 1000);
                }
            }, { threshold: thresholds });
            observer.observe(sections[name]);
        });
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

    /** Карусели фото (.sv-carousel[data-carousel]): счётчик «1 / N» и подсказка-«подмигивание»: повторяется всегда, пока карусель на экране
     *  и открыт первый слайд. Касание только ставит её на паузу (сам свайп — CSS scroll-snap). */
    function initCarousels() {
        var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        var NUDGE_PAUSE_MS = 3500;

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

        document.querySelectorAll('[data-carousel]').forEach(function (fig) {
            var track = fig.querySelector('.sv-carousel__track');
            var slides = track ? track.children : [];
            var total = slides.length;
            if (!track || total < 2) return;
            var counter = document.createElement('div');
            counter.className = 'sv-carousel__counter';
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

            if (reduceMotion || !('IntersectionObserver' in window)) return;

            var visible = false;
            var touching = false;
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
                    if (!visible) return;
                    if (touching || track.scrollLeft >= 1) { schedule(NUDGE_PAUSE_MS); return; }
                    cancelNudge = nudge(track, function () {
                        cancelNudge = null;
                        schedule(NUDGE_PAUSE_MS);
                    });
                }, delay);
            }
            // Человек трогает карусель — не мешаем, продолжаем после паузы
            function pause() {
                stopLoop();
                if (visible) schedule(NUDGE_PAUSE_MS);
            }
            track.addEventListener('touchstart', function () { touching = true; pause(); }, { passive: true });
            ['touchend', 'touchcancel'].forEach(function (evt) {
                track.addEventListener(evt, function () { touching = false; pause(); }, { passive: true });
            });
            ['pointerdown', 'wheel'].forEach(function (evt) {
                track.addEventListener(evt, pause, { passive: true });
            });

            new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    visible = entry.isIntersecting;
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
            // Просмотром Umami переход по якорю больше не считает (data-auto-pageview="false")
            if (link.closest('#yogaNav')) trackUmamiEvent('nav-click', { to: href.slice(1) });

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

    // --- 09b-0. Обложки видео ниже первого экрана (data-poster) -------------------
    // У <video poster> нет loading="lazy": обложки всех отзывов грузились сразу и отбирали сеть у первого экрана.
    // Ставим их заранее, за ~1200px до раздела. Следим за разделом, а не за видео: соседние слайды карусели
    // обрезаны её рамкой и до пролистывания «не видны».
    function initLazyPosters() {
        var videos = document.querySelectorAll('video[data-poster]');
        if (!videos.length) return;

        function show(v) {
            v.poster = v.getAttribute('data-poster');
            v.removeAttribute('data-poster');
        }

        if (!('IntersectionObserver' in window)) {
            Array.prototype.forEach.call(videos, show);
            return;
        }

        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                io.unobserve(entry.target);
                Array.prototype.forEach.call(entry.target.querySelectorAll('video[data-poster]'), show);
            });
        }, { rootMargin: '1200px 0px' });

        Array.prototype.forEach.call(videos, function (v) { io.observe(v.closest('section') || v.parentNode); });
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

    // --- 09d. Калькулятор стоимости проживания (блок #yogaCalc, общий партиал partials/calc.*.html) ---
    // Два тарифа, страница выбирает свой атрибутом data-tariff у формы:
    //   retreat — йога-тур (главные RU/EN, партнёрские, /hotel/): проживание, завтрак и обед, йога дважды в день,
    //             от 7 ночей диагностика. Цены — прайс SatvaSamui_рус_2026.pdf.
    //   hotel   — вегетарианский отель (/veg/ RU/EN): только проживание и питание, без йоги.
    //             Цены — от заказчика (50 $ один, 75 $ двое, +25 $ за гостя), см. TARIFFS.hotel.
    // Калькулятор примерный: без услуг, итог «примерно», точную сумму называет менеджер.
    // Меняются цены — правится только TARIFFS; правила (минимум ночей, Новый год, подсказка о скидках)
    // общие для обоих тарифов — RULES. Не входит в расчёт: трансфер, ужин, депозит (по просьбе заказчика).
    function initPriceCalculator() {
        var form = document.getElementById('yogaCalcForm');
        if (!form) return;

        // Номера: подписи на сайте и в заявке (RU, EN)
        var ROOMS = [
            { id: 'standard', name: 'Стандарт', full: 'Номер Стандарт', en: ['Standard', 'Standard room'] },
            { id: 'standard-sea', name: 'Стандарт у моря', full: 'Номер Стандарт у моря', en: ['Standard by the sea', 'Standard room by the sea'] },
            { id: 'house', name: 'Домик Стандарт', full: 'Домик Стандарт', en: ['Standard cottage', 'Standard cottage'] },
            { id: 'villa', name: 'Вилла', full: 'Вилла 2-комнатная', en: ['Villa', 'Two-room villa'] },
            { id: 'bungalow-garden', name: 'Бунгало, сад', full: 'Бунгало с видом в сад', en: ['Bungalow, garden', 'Garden-view bungalow'], bungalow: true },
            { id: 'bungalow-sea', name: 'Бунгало, море', full: 'Бунгало с видом на море', en: ['Bungalow, sea', 'Sea-view bungalow'], bungalow: true }
        ];

        // Цена за номер в сутки по числу гостей
        var TARIFFS = {
            retreat: {
                label: { ru: 'йога-тур', en: 'yoga retreat' },
                prices: {
                    'standard': { 1: 95, 2: 140 },
                    'standard-sea': { 1: 105, 2: 160 },
                    'house': { 1: 105, 2: 160 },
                    'villa': { 2: 195, 3: 240, 4: 280 },
                    'bungalow-garden': { 1: 115, 2: 170 },
                    'bungalow-sea': { 1: 125, 2: 180 }
                }
            },
            // Вегетарианский отель (без йоги), декабрь 2026: Стандарт — 60 $ за одного, 75 $ за двоих,
            // +25 $ за каждого следующего гостя. Остальные номера дороже Стандарта на ту же разницу,
            // что в прайсе 2026: у моря и Домик +10/+20 $, Бунгало в сад +20/+30 $, у моря +30/+40 $,
            // Вилла на двоих +55 $ (дальше +25 $ за гостя).
            hotel: {
                label: { ru: 'отель', en: 'hotel' },
                prices: {
                    'standard': { 1: 60, 2: 75 },
                    'standard-sea': { 1: 70, 2: 95 },
                    'house': { 1: 70, 2: 95 },
                    'villa': { 2: 130, 3: 155, 4: 180 },
                    'bungalow-garden': { 1: 80, 2: 105 },
                    'bungalow-sea': { 1: 90, 2: 115 }
                }
            }
        };

        var RULES = {
            minNights: 3,
            // Новогодний период: ночи с 25 декабря по 15 января включительно (любой год)
            newYear: { from: [12, 25], to: [1, 15] },
            // Надбавка за ночь (за номер): один гость +15 $, двое в номере +10 $ с человека (= +20 $); вилла — +20 $ при любом числе гостей
            newYearSurcharge: { 1: 15, 2: 20 },
            villaNewYearSurcharge: { 2: 20, 3: 20, 4: 20 },
            // Скидки и акции бывают с мая по ноябрь — в расчёт не входят, только подсказка
            discountMonths: [5, 11]
        };

        var tariffKey = TARIFFS[form.getAttribute('data-tariff')] ? form.getAttribute('data-tariff') : 'hotel';
        var tariff = TARIFFS[tariffKey];
        var PRICING = {
            minNights: RULES.minNights,
            newYear: RULES.newYear,
            newYearSurcharge: RULES.newYearSurcharge,
            discountMonths: RULES.discountMonths,
            rooms: ROOMS.map(function (r) {
                return {
                    id: r.id, name: r.name, full: r.full, en: r.en, bungalow: !!r.bungalow,
                    prices: tariff.prices[r.id] || {},
                    newYearSurcharge: r.id === 'villa' ? RULES.villaNewYearSurcharge : null
                };
            }).filter(function (r) { return Object.keys(r.prices).length > 0; })
        };

        // Тексты расчёта: русская и английская (/veg/ на satvasamui.com) версии
        var EN = LANG === 'en';
        if (EN) {
            PRICING.rooms.forEach(function (r) { r.name = r.en[0]; r.full = r.en[1]; });
        }
        var T = EN ? {
            guests: ['guest', 'guests', 'guests'],
            nights: ['night', 'nights', 'nights'],
            pickDates: 'Choose your check-in and check-out dates and we will calculate the price.',
            departureAfter: 'Check-out must be after check-in.',
            minNights: 'The minimum stay is {n} nights.',
            newYear: 'New Year period',
            total: 'Approximate total',
            discount: 'Discounts and offers may be available for these dates — ask our manager.',
            bungalow: 'Bungalow availability is confirmed at booking.',
            estimate: 'The price is approximate — our manager will tell you the exact price for your dates.',
            commentPrefix: 'Website estimate (' + tariff.label.en + ')',
            commentSuffix: '(approximate)'
        } : {
            guests: ['гость', 'гостя', 'гостей'],
            nights: ['ночь', 'ночи', 'ночей'],
            pickDates: 'Выберите даты заезда и выезда, и мы посчитаем стоимость.',
            departureAfter: 'Дата выезда должна быть позже даты заезда.',
            minNights: 'Минимальный срок проживания — {n} ночи.',
            newYear: 'Новогодний период',
            total: 'Примерно',
            discount: 'На эти даты возможны скидки и акции — уточните у менеджера.',
            bungalow: 'Наличие бунгало подтверждаем при бронировании.',
            estimate: 'Стоимость примерная — точную сумму на ваши даты назовёт менеджер.',
            commentPrefix: 'Расчёт с сайта (' + tariff.label.ru + ')',
            commentSuffix: '(примерно)'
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
            if (EN) return n === 1 ? one : many;
            var a = Math.abs(n) % 100;
            var b = a % 10;
            if (a > 10 && a < 20) return many;
            if (b > 1 && b < 5) return few;
            if (b === 1) return one;
            return many;
        }

        function money(n) {
            return EN ? '$' + n.toLocaleString('en-US') : n.toLocaleString('ru-RU') + ' $';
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
                render('<p class="yoga-calc__hint">' + T.pickDates + '</p>');
                return;
            }
            var nights = Math.round((d - a) / DAY);
            if (nights < 1) {
                render('<p class="yoga-calc__warn">' + T.departureAfter + '</p>');
                return;
            }
            if (nights < PRICING.minNights) {
                render('<p class="yoga-calc__warn">' + T.minNights.replace('{n}', PRICING.minNights) + '</p>');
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

            var guestsWord = guests + ' ' + plural(guests, T.guests[0], T.guests[1], T.guests[2]);
            var nightsWord = nights + ' ' + plural(nights, T.nights[0], T.nights[1], T.nights[2]);
            var html = '<p class="yoga-calc__title-line">' + room.full + ' · ' + guestsWord + '</p>' +
                '<p class="yoga-calc__line"><span>' + nightsWord + ' × ' + money(rate) + '</span><b>' + money(base) + '</b></p>';
            var total = base;
            if (nyNights) {
                var sur = (room.newYearSurcharge || PRICING.newYearSurcharge)[guests] || 0;
                var surTotal = nyNights * sur;
                total += surTotal;
                html += '<p class="yoga-calc__line"><span>' + T.newYear + ': ' + nyNights + ' ' +
                    plural(nyNights, T.nights[0], T.nights[1], T.nights[2]) + ' × ' + money(sur) + '</span><b>' + money(surTotal) + '</b></p>';
            }

            html += '<p class="yoga-calc__total"><span>' + T.total + '</span><b>' + money(total) + '</b></p>';
            if (discountPossible) {
                html += '<p class="yoga-calc__note">' + T.discount + '</p>';
            }
            if (room.bungalow) {
                html += '<p class="yoga-calc__note">' + T.bungalow + '</p>';
            }
            html += '<p class="yoga-calc__note">' + T.estimate + '</p>';
            render(html);

            summary = {
                arrival: arrival.value,
                departure: departure.value,
                comment: T.commentPrefix + ': ' + room.full + ', ' + guestsWord + ', ' + nightsWord + ', ' +
                    money(total) + ' ' + T.commentSuffix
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
                    if (onlyIfEmpty && el.value && el.value.indexOf(T.commentPrefix) !== 0) return;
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
            trackCtaOpen(btn, 'modal-lead', 'popup');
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

    // --- 14d. Капча Cloudflare Turnstile -------------------------------------
    // Ключ сайта приходит из /api/public-config. Если ключа нет (локально, сервер без капчи) —
    // формы отправляются без токена. Виджет рисуется в каждый контейнер, какой есть на странице.
    var TURNSTILE_CONTAINERS = ['yogaTurnstileWidget', 'yogaTurnstileWidgetLead', 'yogaTurnstileWidgetRecipes'];
    var turnstileWidgets = {}; // id контейнера → id виджета

    function turnstileToken(containerId) {
        var widgetId = turnstileWidgets[containerId];
        if (!yogaTurnstileSiteKey || widgetId == null || !window.turnstile || !window.turnstile.getResponse) {
            return '';
        }
        return window.turnstile.getResponse(widgetId) || '';
    }

    // Отправка, которая ждёт отметку Cloudflare: id контейнера → функция повторной отправки
    var captchaPending = {};

    /** Нет отметки «не робот»: ждём её и отправляем сами. Через 4 с без отметки — Cloudflare, скорее всего,
     *  просит галочку: показываем подсказку и прокручиваем к виджету (он внизу формы, вне экрана). */
    function waitForCaptcha(containerId, resend, onNeedClick) {
        var waiting = !!captchaPending[containerId];
        captchaPending[containerId] = resend;
        if (waiting) return;
        window.setTimeout(function () {
            if (!captchaPending[containerId]) return;
            var el = document.getElementById(containerId);
            if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
            onNeedClick(turnstileWidgets[containerId] != null ? 'captchaRequired' : 'captchaUnavailable');
        }, 4000);
    }

    function turnstileReset(containerId) {
        var widgetId = turnstileWidgets[containerId];
        if (widgetId != null && window.turnstile && window.turnstile.reset) {
            try {
                window.turnstile.reset(widgetId);
            } catch (e) { /* noop */ }
        }
    }

    /** Скрипт Cloudflare (async) может прийти позже ключа с /public-config — ждём его до минуты.
     *  Раньше виджет в этом случае не рисовался совсем, а форма всё равно требовала отметку. */
    function whenTurnstileReady(callback, tries) {
        if (window.turnstile && window.turnstile.render) {
            callback();
        } else if ((tries || 0) < 300) {
            window.setTimeout(function () { whenTurnstileReady(callback, (tries || 0) + 1); }, 200);
        }
    }

    function renderTurnstileWidgets() {
        TURNSTILE_CONTAINERS.forEach(function (id) {
            var el = document.getElementById(id);
            if (!el) return;
            el.innerHTML = '';
            turnstileWidgets[id] = window.turnstile.render(el, {
                sitekey: yogaTurnstileSiteKey,
                theme: 'light',
                // Отметка получена: если гость уже нажал «Отправить», отправляем заявку сами
                callback: function () {
                    var pending = captchaPending[id];
                    captchaPending[id] = null;
                    if (pending) pending();
                },
            });
        });
        if (turnstileWidgets.yogaTurnstileWidgetRecipes != null) {
            yogaTurnstileRecipesWidgetId = turnstileWidgets.yogaTurnstileWidgetRecipes;
        }
    }

    function initTurnstile() {
        if (!TURNSTILE_CONTAINERS.some(function (id) { return document.getElementById(id); })) return;
        fetch(apiPath('/public-config'))
            .then(function (r) { return r.json(); })
            .then(function (data) {
                yogaTurnstileSiteKey = (data && data.turnstileSiteKey) ? String(data.turnstileSiteKey).trim() : '';
                if (yogaTurnstileSiteKey) whenTurnstileReady(renderTurnstileWidgets);
            })
            .catch(function () { /* noop */ });
    }

    // --- 14e. Форма заявки (POST /api/booking) -------------------------------
    // Одна логика для двух форм: основной внизу страницы (#yogaContactForm) и попапа
    // (#yogaLeadFormModal). Поля различаются только префиксом id: yogaName / yogaLeadModalName.
    var LEAD_FORMS = [
        {
            form: 'yogaContactForm',
            key: 'landing',          // параметр form в событиях Umami
            field: 'yoga',           // yogaName, yogaPhone, yogaNameErr…
            box: 'yogaForm',         // yogaFormError, yogaFormSuccess
            submit: 'yogaSubmitBtn',
            captcha: 'yogaTurnstileWidget',
        },
        {
            form: 'yogaLeadFormModal',
            key: 'popup',
            field: 'yogaLeadModal',
            box: 'yogaLeadForm',
            submit: 'yogaLeadModalSubmit',
            captcha: 'yogaTurnstileWidgetLead',
            // Попап закрывается сам через 2,5 с после успешной отправки
            onSuccess: function () {
                setTimeout(function () {
                    if (closeYogaLeadModalFn) closeYogaLeadModalFn();
                }, 2500);
            },
        },
    ];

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

    function initLeadForm(cfg) {
        var form = document.getElementById(cfg.form);
        if (!form) return;

        function field(name) {
            return document.getElementById(cfg.field + name);
        }

        var nameIn = field('Name');
        var phoneIn = field('Phone');
        var phoneCode = field('PhoneCode');
        var phoneNat = field('PhoneNational');
        var emailIn = field('Email');
        var consent = field('Consent');
        var arrivalDate = field('ArrivalDate');
        var departureDate = field('DepartureDate');
        var guestCount = field('GuestCount');
        var comment = field('Comment');
        var websiteHp = field('Website');
        var nameErr = field('NameErr');
        var phoneErr = field('PhoneErr');
        var emailErr = field('EmailErr');
        var submitBtn = document.getElementById(cfg.submit);
        var errBox = document.getElementById(cfg.box + 'Error');
        var successBox = document.getElementById(cfg.box + 'Success');

        var lastSubmitTime = 0;
        var SUBMIT_COOLDOWN_MS = 5000;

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

        function clearFieldErrors() {
            [nameIn, phoneNat, emailIn].forEach(function (el) {
                if (el) el.classList.remove('yoga-form__input--error');
            });
            [nameErr, phoneErr, emailErr].forEach(function (el) {
                if (el) el.textContent = '';
            });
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

        // Даты необязательны, но если указана одна — нужна и вторая; сообщение — в общем блоке ошибки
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

        function onPhonePartChange() {
            yogaSyncPhoneHidden(phoneCode, phoneNat, phoneIn);
            if (phoneNat) phoneNat.classList.remove('yoga-form__input--error');
            if (phoneErr) phoneErr.textContent = '';
        }
        if (phoneCode) phoneCode.addEventListener('change', onPhonePartChange);
        if (phoneNat) phoneNat.addEventListener('input', onPhonePartChange);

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

        trackFormStart(form, cfg.key);
        if (cfg.key === 'landing') trackFormView(form, cfg.key); // попап виден сразу после form-open

        function trimmed(el) {
            return (el && el.value) ? el.value.trim() : '';
        }

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            showFormError('');

            var now = Date.now();
            if (now - lastSubmitTime < SUBMIT_COOLDOWN_MS) {
                showFormError(t('cooldown'));
                trackFormError(cfg.key, 'cooldown');
                return;
            }

            if (consent && !consent.checked) {
                showFormError(t('consentRequired'));
                trackFormError(cfg.key, 'consent');
                return;
            }

            clearFieldErrors();
            yogaSyncPhoneHidden(phoneCode, phoneNat, phoneIn);
            var okN = validateName();
            var okP = validatePhone();
            var okD = validateStayDates();
            var okE = validateOptionalEmailRow(emailIn ? emailIn.value : '', emailErr, emailIn);
            if (!okN || !okP || !okE || !okD) {
                if (okD) showFormError(t('checkFields'));
                if (!okN && nameIn) nameIn.focus();
                else if (!okP && phoneNat) phoneNat.focus();
                else if (!okE && emailIn) emailIn.focus();
                else if (!okD && arrivalDate) arrivalDate.focus();
                trackFormError(cfg.key, !okN ? 'name' : !okP ? 'phone' : !okE ? 'email' : 'dates');
                return;
            }

            if (yogaTurnstileSiteKey && !turnstileToken(cfg.captcha)) {
                showFormError(t('captchaWait'));
                waitForCaptcha(cfg.captcha, function () {
                    if (form.requestSubmit) form.requestSubmit();
                    else if (submitBtn) submitBtn.click();
                }, function (messageKey) {
                    showFormError(t(messageKey));
                    trackFormError(cfg.key, 'captcha');
                });
                return;
            }

            lastSubmitTime = now;
            setFormLoading(true);

            var procEl = form.querySelector('input[name="procedure"]');
            var payload = {
                name: trimmed(nameIn),
                phone: trimmed(phoneIn),
                consent: consent ? consent.checked : false,
                website: (websiteHp && websiteHp.value) ? websiteHp.value : '',
                captcha_token: turnstileToken(cfg.captcha) || null,
                procedure: trimmed(procEl) || t('defaultProcedure'),
                preferred_date: trimmed(arrivalDate) || null,
                departure_date: trimmed(departureDate) || null,
                guest_count: parseGuestCount(guestCount),
                comment: trimmed(comment) || null,
            };
            var email = trimmed(emailIn);
            if (email) payload.email = email;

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
                    turnstileReset(cfg.captcha);
                    if (r.ok) {
                        trackUmamiLead(payload);
                        trackMetaLead(payload.meta_event_id);
                        setTawkVisitor(payload, r.body && r.body.tawk_login);
                        form.reset();
                        clearFieldErrors();
                        showFormError('');
                        form.classList.add('is-hidden');
                        if (successBox) successBox.classList.remove('is-hidden');
                        if (cfg.onSuccess) cfg.onSuccess();
                    } else {
                        showFormError(msgFromApi(r.status, r.body) || t('genericErr'));
                        trackFormError(cfg.key, 'server', r.status);
                    }
                })
                .catch(function () {
                    setFormLoading(false);
                    turnstileReset(cfg.captcha);
                    showFormError(t('networkError'));
                    trackFormError(cfg.key, 'network');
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
            trackCtaOpen(btn, 'modal-recipes', 'recipes');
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

        trackFormStart(form, 'recipes');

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
                showError(LANG === 'en' ? 'Enter an e-mail or a phone number' : 'Укажите e-mail или телефон');
                trackFormError('recipes', 'email');
                return;
            }
            if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                if (emailIn) {
                    emailIn.classList.add('is-invalid');
                    emailIn.focus();
                }
                showError(LANG === 'en' ? 'Enter a valid e-mail' : 'Введите корректный e-mail');
                trackFormError('recipes', 'email');
                return;
            }
            var digits = phone.replace(/\D/g, '');
            if (phone && (digits.length < 10 || digits.length > 15)) {
                if (phoneIn) {
                    phoneIn.classList.add('is-invalid');
                    phoneIn.focus();
                }
                showError(LANG === 'en' ? 'Enter a phone number with the country code, e.g. +44 20 1234 5678' : 'Введите телефон с кодом страны, например +7 900 123-45-67');
                trackFormError('recipes', 'phone');
                return;
            }
            if (yogaTurnstileSiteKey && !captchaToken()) {
                showError(t('captchaWait'));
                waitForCaptcha('yogaTurnstileWidgetRecipes', function () {
                    if (form.requestSubmit) form.requestSubmit();
                    else if (submitBtn) submitBtn.click();
                }, function (messageKey) {
                    showError(t(messageKey));
                    trackFormError('recipes', 'captcha');
                });
                return;
            }

            var payload = {
                email: email || null,
                phone: phone || null,
                consent: true,
                website: hp && hp.value ? hp.value : '',
                captcha_token: captchaToken() || null,
                lang: LANG,
                page: currentPage(),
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
                        trackResult('recipes-request', {
                            source: 'veg-recipes',
                            utm_source: String(payload.utm_source || '').slice(0, 100),
                            campaign: String(payload.utm_campaign || '').slice(0, 100),
                            content: String(payload.utm_content || '').slice(0, 100),
                            ad_click: payload.fbclid ? 'yes' : 'no',
                        });
                        try {
                            if (window.satvaPixel && window.satvaPixel.trackRecipesRequest) window.satvaPixel.trackRecipesRequest();
                        } catch (err) { /* noop */ }
                        form.reset();
                        form.hidden = true;
                        if (success) success.hidden = false;
                        if (closeBtn) closeBtn.focus();
                        return;
                    }
                    trackFormError('recipes', 'server', r.status);
                    if (r.status === 429) {
                        showError(LANG === 'en' ? 'Too many attempts. Please try again in a minute.' : 'Слишком много попыток. Попробуйте через минуту.');
                    } else if (r.status === 422) {
                        showError(LANG === 'en' ? 'Check your e-mail and phone number and try again.' : 'Проверьте e-mail и телефон и попробуйте ещё раз.');
                    } else {
                        showError((r.data && typeof r.data.detail === 'string') ? r.data.detail : (LANG === 'en' ? 'Could not send. Please try again.' : 'Не удалось отправить. Попробуйте ещё раз.'));
                    }
                })
                .catch(function () {
                    sending = false;
                    if (submitBtn) submitBtn.disabled = false;
                    resetCaptcha();
                    showError(LANG === 'en' ? 'No connection to the server. Please try again.' : 'Нет связи с сервером. Попробуйте ещё раз.');
                    trackFormError('recipes', 'network');
                });
        });
    }

    function boot() {
        initScrollProgress();
        initOutboundTracking();
        initSectionViewTracking();
        initHeader();
        initBurgerMenu();
        initSmoothScroll();
        initFadeIn();
        initLazyPosters();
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
        initCarousels();
        initYogaPanchaInfoModal();
        initTurnstile();
        LEAD_FORMS.forEach(initLeadForm);
        initRecipesModal();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
