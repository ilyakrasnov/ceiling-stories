(function () {
  'use strict';

  const $ = (sel, el) => (el || document).querySelector(sel);
  const app = $('#app');

  // ---- storage (may be unavailable; the app works without it) ----
  function load(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) { return fallback; }
  }
  function save(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* ignore */ }
  }

  // ---- settings ----
  const DEFAULTS = { boy: 'דני', girl: 'נועה', scale: 1, bright: 1, sleepMin: 10, fullscreen: true };
  const STORY_DEFAULTS = { pet: 'הַדְּרָקוֹן' };
  const firstRun = load('settings', null) === null;
  let settings = Object.assign({}, DEFAULTS, load('settings', {}));

  function applySettings() {
    const root = document.documentElement.style;
    root.setProperty('--scale', settings.scale);
    root.setProperty('--bright', settings.bright);
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fill(text, vars) {
    const val = (k) => (vars && vars[k]) || settings[k] || STORY_DEFAULTS[k] || '';
    return text
      // "and" is וּ before ב/ו/מ/פ (וּמַאיָה), otherwise וְ (וְנוֹעָה)
      .replace(/וְ\{(\w+)\}/g, (m, k) => (/^[בומפ]/.test(val(k)) ? 'וּ' : 'וְ') + val(k))
      .replace(/\{(\w+)\}/g, (m, k) => val(k));
  }
  const t = (text, vars) => esc(fill(text, vars));

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function burst() {
    const n = 14;
    for (let i = 0; i < n; i++) {
      const s = document.createElement('span');
      s.className = 'burst';
      s.textContent = i % 3 ? '⭐' : '✨';
      const ang = (i / n) * Math.PI * 2;
      s.style.left = '50vw';
      s.style.top = '45vh';
      s.style.setProperty('--dx', Math.cos(ang) * 35 + 'vw');
      s.style.setProperty('--dy', Math.sin(ang) * 35 + 'vh');
      document.body.appendChild(s);
      setTimeout(() => s.remove(), 1300);
    }
  }

  const homeBtn = (to) => `<button class="corner" data-act="go" data-to="${to || '#home'}" aria-label="חזרה">🏠</button>`;

  // ---- screens ----
  // Each screen sets `screen` to an object with optional:
  //   next()   click / space / swipe
  //   prev()   right-click / back arrow
  //   up       route to go to on Escape
  //   cleanup()
  let screen = null;

  function openHome() {
    const stars = Object.keys(load('stars', {})).length;
    app.innerHTML = `
      <button class="corner" data-act="settings" aria-label="הגדרות">⚙️</button>
      <div class="menu fade">
        <h1>תקרת סיפורים</h1>
        <div class="tiles">
          <button class="tile" data-act="go" data-to="#stories">
            <span class="emo">📖</span><span class="lbl">סיפורים ל${t('{boy}')}</span>
            ${stars ? `<span class="sub">${'⭐'.repeat(stars)}</span>` : ''}
          </button>
          <button class="tile" data-act="go" data-to="#girl">
            <span class="emo">🧸</span><span class="lbl">משחקים ל${t('{girl}')}</span>
          </button>
          <button class="tile" data-act="go" data-to="#night">
            <span class="emo">🌙</span><span class="lbl">לילה טוב</span>
          </button>
        </div>
      </div>`;
    screen = {};
  }

  function openStories() {
    const stars = load('stars', {});
    const progress = load('progress', {});
    app.innerHTML = `${homeBtn()}
      <div class="menu fade">
        <h1>איזה סיפור?</h1>
        <div class="tiles${STORIES.length > 3 ? ' many' : ''}">
          ${STORIES.map((s) => `
            <div class="tile-wrap">
              <button class="tile" data-act="go" data-to="#read/${s.id}">
                <span class="emo">${s.cover}</span>
                <span class="lbl">${esc(s.title)}</span>
                <span class="sub">${stars[s.id] ? '⭐ קראת!' : progress[s.id] ? 'להמשיך' : 'חדש'}</span>
              </button>
              ${progress[s.id] ? `<button class="small-btn" data-act="restart" data-id="${s.id}">↺ מההתחלה</button>` : ''}
            </div>`).join('')}
        </div>
      </div>`;
    screen = { up: '#home' };
  }

  function openStory(id) {
    const story = STORIES.find((s) => s.id === id);
    if (!story) { location.hash = '#stories'; return; }
    const labels = {};
    story.pages.forEach((p, i) => { if (p.label) labels[p.label] = i; });

    let st = load('progress', {})[id] || { stack: [0], vars: {} };
    // Saved progress from an older version of the story may point past the end.
    if (!st.stack.length || st.stack.some((i) => i >= story.pages.length)) st = { stack: [0], vars: {} };
    let finished = false;

    const cur = () => st.stack[st.stack.length - 1];
    function persist() {
      const all = load('progress', {});
      if (finished) delete all[id]; else all[id] = st;
      save('progress', all);
    }

    function render(anim) {
      const p = story.pages[cur()];
      let body;
      if (finished) {
        body = `<div class="page celebrate fade"><div class="pic">⭐</div>
          <div class="page-text">כָּל הַכָּבוֹד, ${t('{boy}')}!<br>קָרָאתָ אֶת כָּל הַסִּפּוּר.</div></div>`;
      } else if (p.ch) {
        body = `<div class="page chapter ${anim}"><div class="ch-num">${esc(p.ch)}</div>
          <div class="ch-title">${t(p.title, st.vars)}</div></div>`;
      } else {
        body = `<div class="page ${anim}">
          ${p.pic ? `<div class="pic">${p.pic}</div>` : ''}
          <div class="page-text">${t(p.t, st.vars)}</div>
          ${p.choice ? `<div class="choices">${p.choice.map((c, i) =>
            `<button class="choice" data-act="choice" data-i="${i}">${t(c.label, st.vars)}</button>`).join('')}</div>` : ''}
        </div>`;
      }
      const pct = finished ? 100 : Math.round((cur() / (story.pages.length - 1)) * 100);
      app.innerHTML = `${homeBtn('#stories')}<div class="reader">${body}</div>
        <div class="progress"><div style="width:${pct}%"></div></div>`;
    }

    function goTo(idx) {
      st.stack.push(idx);
      persist();
      render('fade');
    }

    screen = {
      up: '#stories',
      next() {
        if (finished) { location.hash = '#stories'; return; }
        const p = story.pages[cur()];
        if (p.choice) { const c = $('.choices'); if (c) { c.classList.remove('wiggle'); void c.offsetWidth; c.classList.add('wiggle'); } return; }
        if (p.end) {
          finished = true;
          const stars = load('stars', {}); stars[id] = true; save('stars', stars);
          persist();
          render('');
          burst();
          return;
        }
        goTo(p.goto ? labels[p.goto] : cur() + 1);
      },
      prev() {
        if (finished) return;
        if (st.stack.length > 1) { st.stack.pop(); persist(); render('fade'); }
        else location.hash = '#stories';
      },
      choose(i) {
        const c = story.pages[cur()].choice[i];
        Object.assign(st.vars, c.set || {});
        goTo(labels[c.goto]);
      },
    };
    render('fade');
  }

  function openGirl() {
    app.innerHTML = `${homeBtn()}
      <div class="menu fade">
        <h1>מה משחקים, ${t('{girl}')}?</h1>
        <div class="tiles">
          <button class="tile" data-act="go" data-to="#letters"><span class="emo" style="color:var(--accent)">אב</span><span class="lbl">אותיות</span></button>
          <button class="tile" data-act="go" data-to="#find"><span class="emo">🔍</span><span class="lbl">איפה?</span></button>
          <button class="tile" data-act="go" data-to="#starts"><span class="emo">🧩</span><span class="lbl">מה מתחיל ב...?</span></button>
        </div>
      </div>`;
    screen = { up: '#home' };
  }

  // First letter plus its nikud marks, so the highlight covers the whole sound.
  function splitFirst(word) {
    const m = word.match(/^.[֑-ׇ]*/);
    return [m[0], word.slice(m[0].length)];
  }

  function openLetters() {
    let i = load('letterIdx', 0) % LETTERS.length;
    let step = 0; // 0 = letter only, 1 = picture + word

    function render() {
      const L = LETTERS[i];
      let body;
      if (step === 0) {
        body = `<div class="big-letter">${L.l}</div><div class="letter-name nikud">${L.name}</div>`;
      } else {
        const [first, rest] = splitFirst(L.word);
        body = `<div class="pic">${L.pic}</div>
          <div class="word nikud"><span class="first">${first}</span>${rest}</div>`;
      }
      app.innerHTML = `${homeBtn('#girl')}<div class="reader"><div class="page fade">${body}</div></div>
        <div class="progress"><div style="width:${Math.round(((i * 2 + step) / (LETTERS.length * 2 - 1)) * 100)}%"></div></div>`;
      save('letterIdx', i);
    }

    screen = {
      up: '#girl',
      next() {
        if (step === 0) step = 1;
        else { step = 0; i = (i + 1) % LETTERS.length; if (i === 0) burst(); }
        render();
      },
      prev() {
        if (step === 1) step = 0;
        else if (i > 0) { i -= 1; step = 1; }
        else { location.hash = '#girl'; return; }
        render();
      },
    };
    render();
  }

  // mode 'find': "where is the X?"  mode 'starts': "what starts with letter Y?"
  function openGame(mode) {
    let items, target, solved;

    function newRound() {
      solved = false;
      if (mode === 'find') {
        items = shuffle(LETTERS).slice(0, 6);
        target = items[Math.floor(Math.random() * items.length)];
      } else {
        target = LETTERS[Math.floor(Math.random() * LETTERS.length)];
        const others = shuffle(LETTERS.filter((x) => x.l !== target.l)).slice(0, 2);
        items = shuffle([target].concat(others));
      }
      render();
    }

    function render() {
      const prompt = mode === 'find'
        ? `<div class="prompt nikud">אֵיפֹה <b>${target.word}</b>?</div>`
        : `<div class="prompt nikud">מָה מַתְחִיל בָּאוֹת <b>${target.l}</b>?</div>`;
      app.innerHTML = `${homeBtn('#girl')}<div class="reader"><div class="page fade">
        ${prompt}
        <div class="grid" style="grid-template-columns:repeat(${Math.min(3, items.length)}, auto)">${items.map((x, i) =>
          `<button class="item" data-act="pick" data-i="${i}">${x.pic}</button>`).join('')}</div>
      </div></div>`;
    }

    function reveal(win) {
      solved = true;
      document.querySelectorAll('.item').forEach((b, i) => {
        b.classList.add(items[i] === target ? 'right' : 'faded');
      });
      if (win) burst();
    }

    screen = {
      up: '#girl',
      next() { if (solved) newRound(); else reveal(false); },
      pick(i) {
        if (solved) { newRound(); return; }
        const b = document.querySelectorAll('.item')[i];
        if (items[i] === target) reveal(true);
        else b.classList.add('wrong');
      },
    };
    newRound();
  }

  function openNight() {
    app.innerHTML = `${homeBtn()}<canvas id="sky"></canvas><div class="night-hint" id="hint"></div>`;
    const c = $('#sky');
    const ctx = c.getContext('2d');
    const W = (c.width = window.innerWidth);
    const H = (c.height = window.innerHeight);
    const stars = Array.from({ length: 110 }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      r: Math.random() * 1.6 + 0.4, p: Math.random() * 6.28, s: 0.4 + Math.random() * 1.2,
    }));
    const start = Date.now();
    const total = settings.sleepMin * 60000;
    const fadeMs = Math.min(60000, total / 3);
    let timer = null;
    let hintTimer = null;

    function frame() {
      const el = Date.now() - start;
      const a = el > total - fadeMs ? Math.max(0, (total - el) / fadeMs) : 1;
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
      if (a <= 0) return; // fully dark: stop drawing

      // moon: a lit disc with a dark disc over it makes a crescent
      const mx = W * 0.8, my = H * 0.22, mr = H * 0.07;
      ctx.globalAlpha = a * 0.15;
      ctx.fillStyle = '#f4e9c8';
      ctx.beginPath(); ctx.arc(mx, my, mr * 2, 0, 6.283); ctx.fill();
      ctx.globalAlpha = a * 0.85;
      ctx.beginPath(); ctx.arc(mx, my, mr, 0, 6.283); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.arc(mx + mr * 0.45, my - mr * 0.2, mr * 0.9, 0, 6.283); ctx.fill();

      ctx.fillStyle = '#fff6dc';
      for (const s of stars) {
        const tw = 0.5 + 0.5 * Math.sin(s.p + (el / 1000) * s.s);
        ctx.globalAlpha = a * (0.2 + 0.8 * tw);
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.283); ctx.fill();
      }

      // a little dragon drifts across every 50 seconds
      const cyc = el % 50000;
      if (cyc < 20000) {
        const x = W + 80 - (W + 160) * (cyc / 20000);
        const y = H * 0.35 + Math.sin(cyc / 1500) * H * 0.03;
        ctx.globalAlpha = a * 0.45;
        ctx.font = Math.round(H * 0.08) + 'px sans-serif';
        ctx.fillText('🐉', x, y);
      }
      timer = setTimeout(frame, 70);
    }
    frame();

    screen = {
      up: '#home',
      next() {
        const left = Math.max(0, Math.ceil((total - (Date.now() - start)) / 60000));
        const h = $('#hint');
        h.textContent = left ? `לילה טוב · עוד ${left} דק׳` : 'לילה טוב';
        h.classList.add('show');
        clearTimeout(hintTimer);
        hintTimer = setTimeout(() => h.classList.remove('show'), 2500);
      },
      cleanup() { clearTimeout(timer); clearTimeout(hintTimer); },
    };
  }

  // ---- settings dialog ----
  function openSettings(welcome) {
    const m = document.createElement('div');
    m.className = 'modal';
    m.innerHTML = `<div class="sheet">
      <h2>${welcome ? 'ברוכים הבאים!' : 'הגדרות'}</h2>
      ${welcome ? '<p>כתבו את שמות הילדים. הם יהיו הגיבורים של הסיפורים.</p>' : ''}
      <label>שם הבן <input type="text" id="s-boy" value="${esc(settings.boy)}"></label>
      <label>שם הבת <input type="text" id="s-girl" value="${esc(settings.girl)}"></label>
      <label>גודל טקסט <input type="range" id="s-scale" min="0.7" max="1.5" step="0.1" value="${settings.scale}"></label>
      <label>בהירות <input type="range" id="s-bright" min="0.3" max="1" step="0.1" value="${settings.bright}"></label>
      <label>לילה טוב (דקות)
        <select id="s-sleep">${[5, 10, 15, 20, 30].map((n) =>
          `<option value="${n}" ${n === Number(settings.sleepMin) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>מסך מלא בלחיצה <input type="checkbox" id="s-fs" ${settings.fullscreen ? 'checked' : ''}></label>
      <button class="save" data-act="save-settings">שמירה</button>
    </div>`;
    document.body.appendChild(m);
    // live preview of size and brightness
    m.addEventListener('input', () => {
      settings.scale = Number($('#s-scale').value);
      settings.bright = Number($('#s-bright').value);
      applySettings();
    });
    $('#s-boy').focus();
  }

  function saveSettings() {
    settings.boy = $('#s-boy').value.trim() || DEFAULTS.boy;
    settings.girl = $('#s-girl').value.trim() || DEFAULTS.girl;
    settings.scale = Number($('#s-scale').value);
    settings.bright = Number($('#s-bright').value);
    settings.sleepMin = Number($('#s-sleep').value);
    settings.fullscreen = $('#s-fs').checked;
    save('settings', settings);
    applySettings();
    closeSettings();
    route();
  }
  const modalOpen = () => !!$('.modal');
  function closeSettings() { const m = $('.modal'); if (m) m.remove(); }

  // ---- input ----
  function goUp() { if (screen && screen.up) location.hash = screen.up; }

  function maybeFullscreen() {
    const de = document.documentElement;
    if (settings.fullscreen && !document.fullscreenElement && de.requestFullscreen) {
      de.requestFullscreen().catch(() => {});
    }
  }

  document.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]');
    if (act) {
      const d = act.dataset;
      if (d.act === 'save-settings') { saveSettings(); maybeFullscreen(); return; }
      maybeFullscreen();
      if (d.act === 'go') location.hash = d.to;
      else if (d.act === 'settings') openSettings(false);
      else if (d.act === 'choice' && screen.choose) screen.choose(Number(d.i));
      else if (d.act === 'pick' && screen.pick) screen.pick(Number(d.i));
      else if (d.act === 'restart') {
        const p = load('progress', {}); delete p[d.id]; save('progress', p);
        location.hash = '#read/' + d.id;
      }
      return;
    }
    if (modalOpen()) return;
    maybeFullscreen();
    if (screen && screen.next) screen.next();
  });

  // Right-click (two-finger click on a trackpad) = previous page.
  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (modalOpen()) { closeSettings(); return; }
    if (screen && screen.prev) screen.prev(); else goUp();
  });

  document.addEventListener('keydown', (e) => {
    if (modalOpen()) {
      if (e.key === 'Escape') closeSettings();
      if (e.key === 'Enter' && e.target.tagName === 'INPUT') saveSettings();
      return;
    }
    const onButton = e.target.tagName === 'BUTTON';
    switch (e.key) {
      // Hebrew reads right to left, so "forward" is the left arrow.
      case 'ArrowLeft': case 'ArrowDown': case 'PageDown':
        e.preventDefault(); if (screen && screen.next) screen.next(); break;
      case ' ': case 'Enter':
        if (onButton) return;
        e.preventDefault(); if (screen && screen.next) screen.next(); break;
      case 'ArrowRight': case 'ArrowUp': case 'PageUp': case 'Backspace':
        e.preventDefault(); if (screen && screen.prev) screen.prev(); else goUp(); break;
      case 'Escape':
        goUp(); break;
    }
  });

  // Two-finger swipe on the trackpad turns pages.
  let wheelAcc = 0, wheelLock = 0;
  document.addEventListener('wheel', (e) => {
    if (modalOpen() || !screen || !screen.next) return;
    const now = Date.now();
    if (now < wheelLock) return;
    wheelAcc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (wheelAcc > 80) { wheelAcc = 0; wheelLock = now + 800; screen.next(); }
    else if (wheelAcc < -80) { wheelAcc = 0; wheelLock = now + 800; if (screen.prev) screen.prev(); }
  }, { passive: true });

  // Hide the pointer when it isn't moving, so it doesn't sit on the ceiling.
  let idleTimer = null;
  document.addEventListener('mousemove', () => {
    document.body.classList.remove('idle');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => document.body.classList.add('idle'), 2500);
  });

  // ---- routing ----
  function route() {
    if (screen && screen.cleanup) screen.cleanup();
    screen = null;
    const [name, arg] = (location.hash.slice(1) || 'home').split('/');
    const routes = {
      home: openHome,
      stories: openStories,
      read: () => openStory(arg),
      girl: openGirl,
      letters: openLetters,
      find: () => openGame('find'),
      starts: () => openGame('starts'),
      night: openNight,
    };
    (routes[name] || openHome)();
  }

  window.addEventListener('hashchange', route);
  applySettings();
  route();
  if (firstRun) openSettings(true);
})();
