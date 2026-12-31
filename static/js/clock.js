/**
 * The header clock of the map page: 00:00:00.000 in striped phosphor digits,
 * with the date, the ISO week and the weekday beside it. The look is in
 * theme-tactical.css, "header clock".
 *
 * Every character sits in a cell of its own width, so nothing shifts as the
 * digits change, and only the cells that changed are written.
 */
const HudClock = (() => {
    const pad = (n, width = 2) => String(n).padStart(width, '0');

    // Weeks start on Monday; week 1 is the one with the year's first Thursday
    function isoWeek(date) {
        const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
        d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
        const year = d.getUTCFullYear();
        return { year, week: Math.ceil(((d - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7) };
    }

    function span(className, parent) {
        const el = document.createElement('span');
        el.className = className;
        parent.append(el);
        return el;
    }

    function cells(text, parent) {
        return [...text].map(ch => {
            const kind = ch === ':' ? ' sep' : ch === '.' ? ' sep dot' : '';
            const el = span('hud-c' + kind, parent);
            el.textContent = ch;
            el.classList.toggle('zero', ch === '0');
            return el;
        });
    }

    function mount(root) {
        if (!root) return;
        root.replaceChildren();
        const time = span('hud-time', root);
        time.setAttribute('aria-hidden', 'true');   // sixty changes a second are not for a screen reader
        const digits = [
            ...cells('00:00:00', span('hud-main', time)),
            ...cells('.000', span('hud-ms', time)),
        ];
        const date = span('hud-date', root);
        const ymd = span('hud-ymd', date);
        const week = span('hud-week', date);
        root.dataset.lang = i18n.currentLang;

        const drawTime = () => {
            const d = new Date();
            const text = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
            digits.forEach((el, i) => {
                if (el.textContent === text[i]) return;
                el.textContent = text[i];
                el.classList.toggle('zero', text[i] === '0');
            });
        };

        let shownDay = '';
        const drawDate = () => {
            const d = new Date();
            const day = `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
            if (day === shownDay) return;
            shownDay = day;
            const iso = isoWeek(d);
            const weekday = t('clockDays').split(',')[d.getDay()];
            ymd.textContent = day;
            week.textContent = t('clockWeek').replace('{w}', iso.week).replace('{d}', weekday);
            root.title = t('clockTitle').replace('{day}', day).replace('{d}', weekday)
                .replace('{y}', iso.year).replace('{w}', iso.week);
        };

        // The milliseconds are drawn every frame - unless the stylesheet has
        // put them away (a narrow window, reduced motion), when once a second
        // is enough and nothing runs in between.
        const ms = time.querySelector('.hud-ms');
        let frame = 0;
        const loop = () => {
            drawTime();
            frame = requestAnimationFrame(loop);
        };
        const sync = () => {
            const wanted = getComputedStyle(ms).display !== 'none';
            if (wanted && !frame) loop();
            if (!wanted && frame) {
                cancelAnimationFrame(frame);
                frame = 0;
            }
        };

        // Just after each second begins, re-aimed every time so it never drifts
        const tick = () => {
            drawTime();
            drawDate();
            sync();
            setTimeout(tick, 1002 - new Date().getMilliseconds());
        };
        tick();
        window.addEventListener('resize', sync);
    }

    return { mount, isoWeek };
})();
