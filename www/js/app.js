/* حاسب المعدلات - Horizon Myth Studio
   كل البيانات محفوظة على الجهاز (localStorage) والتطبيق يشتغل بدون إنترنت. */
(function () {
  'use strict';

  /* ================= أدوات عامة ================= */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
  const fmt = (n, d = 1) => (n == null ? '-' : (Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).toLocaleString('en', { maximumFractionDigits: d }));
  const pad = (n) => String(n).padStart(2, '0');

  const DAYS = { 1: 'الأحد', 2: 'الإثنين', 3: 'الثلاثاء', 4: 'الأربعاء', 5: 'الخميس', 6: 'الجمعة', 7: 'السبت' };
  const DAY_ORDER = [7, 1, 2, 3, 4, 5, 6]; // نبدأ بالسبت

  /* ================= الحالة والتخزين ================= */
  const KEY = 'hasib_almuadalat_v1';
  const DEFAULT = () => ({
    subjects: [
      { id: 1, name: '', score: '', max: 100, fail: '' },
      { id: 2, name: '', score: '', max: 100, fail: '' },
      { id: 3, name: '', score: '', max: 100, fail: '' }
    ],
    settings: { threshold: 70, failPct: 50, theme: 'navy', sound: true, hpp: 2 },
    account: null,          // {name, email, hash}
    session: 'guest',       // guest | user
    sessions: [],           // حصص الدراسة
    events: [],             // مواعيد أخرى
    results: { date: '', dayBefore: true, onTime: true },
    pomo: { work: 25, rest: 5, doneToday: 0, day: '', total: 0 },
    nextId: 1000,
    targetPct: '',
    plans: {},              // خطة كل يوم: {'2026-12-14': [مهام]}
    log: {},                // سجل الدراسة: {'2026-12-14': {مادة: دقائق}}
    history: [],            // نتائج محفوظة للمقارنة
    ach: {},                // الإنجازات المفتوحة
    timer: null,            // حالة المؤقت (تستمر بالخلفية)
    weeklyGoal: 10,         // هدف الدراسة الأسبوعي بالساعات
    certName: '',           // الاسم على الشهادات
    cloud: null,            // معلومات الحساب السحابي
    updatedAt: 0
  });

  let S;
  try { S = Object.assign(DEFAULT(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { S = DEFAULT(); }
  S.settings = Object.assign({ threshold: 70, failPct: 50, theme: 'navy', sound: true, hpp: 2 }, S.settings);
  S.pomo = Object.assign({ work: 25, rest: 5, doneToday: 0, day: '', total: 0 }, S.pomo);
  S.results = Object.assign({ date: '', dayBefore: true, onTime: true }, S.results);

  const HM = window.HM = { views: {}, more: {} };
  function save() {
    S.updatedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ }
    try { if (HM.afterSave) HM.afterSave(); } catch (e) { /* ignore */ }
  }
  const newId = () => (S.nextId++);

  /* ================= الثيمات (ألوان التطبيق) ================= */
  // [id, الاسم, خلفية, بطاقة, لون التمييز, لون النص, نص فوق التمييز, لون أشرطة النظام, فاتح؟]
  const THEMES = [
    ['navy', 'كحلي وذهبي', '#0a1326', '#14214a', '#f5b81f', '#eef2ff', '#231a00', '#101b38', false],
    ['black', 'أسود وبرتقالي', '#000000', '#15151c', '#ff8a3d', '#f5f5f7', '#1f0d00', '#0b0b10', false],
    ['emerald', 'أخضر زمردي', '#06190f', '#10301f', '#4ade80', '#ecfdf3', '#052e16', '#0b2418', false],
    ['purple', 'بنفسجي', '#120a24', '#241647', '#a78bfa', '#f3eeff', '#1b0a3a', '#1a1033', false],
    ['rose', 'وردي', '#1f0a14', '#3a1426', '#fb7185', '#fff0f4', '#2a0614', '#2b0f1d', false],
    ['ocean', 'أزرق سماوي', '#04202b', '#0b3a4f', '#38bdf8', '#ecf9ff', '#00212f', '#072d3d', false],
    ['sunset', 'غروب', '#1c0f08', '#3a2012', '#fb923c', '#fff3e8', '#2a1000', '#2a170d', false],
    ['light', 'فاتح أزرق', '#eef2fa', '#ffffff', '#2563eb', '#0f1a33', '#ffffff', '#ffffff', true],
    ['warm', 'فاتح دافئ', '#fbf6ee', '#ffffff', '#d97706', '#2b1d0e', '#ffffff', '#fffdf8', true]
  ].map((a) => ({ id: a[0], name: a[1], bg: a[2], card: a[3], accent: a[4], text: a[5], onAccent: a[6], bar: a[7], light: a[8] }));

  let barPlugin;
  function getBarPlugin() {
    if (barPlugin !== undefined) return barPlugin;
    barPlugin = null;
    try {
      if (window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()) {
        barPlugin = (Capacitor.registerPlugin ? Capacitor.registerPlugin('BarColors') : null) || (Capacitor.Plugins && Capacitor.Plugins.BarColors) || null;
      }
    } catch (e) { barPlugin = null; }
    return barPlugin;
  }
  function setBars(t) {
    try {
      const b = getBarPlugin();
      if (b) { const r = b.setColor({ color: t.bar, light: !!t.light }); if (r && r.catch) r.catch(() => {}); }
    } catch (e) { /* ignore */ }
  }
  function applyTheme(id, bars) {
    const t = THEMES.find((x) => x.id === id) || THEMES[0];
    document.documentElement.setAttribute('data-theme', t.id);
    const m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', t.bar);
    if (bars) setBars(t);
  }
  applyTheme(S.settings.theme, false);

  /* ================= واجهة مساعدة ================= */
  let toastT;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600);
  }
  function openSheet(html) {
    $('#sheet').innerHTML = '<div class="grab"></div>' + html;
    $('#sheetBg').classList.add('show');
    requestAnimationFrame(() => $('#sheet').classList.add('show'));
  }
  function closeSheet() { $('#sheet').classList.remove('show'); $('#sheetBg').classList.remove('show'); }
  $('#sheetBg').addEventListener('click', closeSheet);

  function fmtDateTime(d) {
    try {
      return new Intl.DateTimeFormat('ar-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
    } catch (e) { return d.toLocaleString(); }
  }
  function countdownParts(target) {
    let ms = target.getTime() - Date.now();
    if (ms <= 0) return null;
    const m = Math.floor(ms / 60000);
    return { d: Math.floor(m / 1440), h: Math.floor((m % 1440) / 60), m: m % 60 };
  }
  function countdownHtml(target) {
    const c = countdownParts(target);
    if (!c) return '<div class="empty">انتهى الموعد</div>';
    return `<div class="countdown"><div><b>${c.d}</b><span>يوم</span></div><div><b>${c.h}</b><span>ساعة</span></div><div><b>${c.m}</b><span>دقيقة</span></div></div>`;
  }

  /* ================= التنبيهات (Capacitor Local Notifications) ================= */
  const LN = () => {
    try {
      if (window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform() && Capacitor.Plugins && Capacitor.Plugins.LocalNotifications) return Capacitor.Plugins.LocalNotifications;
    } catch (e) { /* ignore */ }
    return null;
  };
  async function notifPermission(ask) {
    const ln = LN(); if (!ln) return false;
    try {
      let p = await ln.checkPermissions();
      if (p.display !== 'granted' && ask) p = await ln.requestPermissions();
      return p.display === 'granted';
    } catch (e) { return false; }
  }
  async function setupChannel() {
    const ln = LN(); if (!ln) return;
    try { await ln.createChannel({ id: 'study', name: 'تنبيهات حاسب المعدلات', importance: 4, vibration: true, visibility: 1 }); } catch (e) { /* ignore */ }
  }
  const NOTIF_KEEP = [3]; // تنبيه المؤقت يُدار بشكل منفصل

  async function rescheduleAll() {
    const ln = LN(); if (!ln) return;
    if (!(await notifPermission(false))) return;
    try {
      const pend = await ln.getPending();
      const old = (pend.notifications || []).filter((n) => NOTIF_KEEP.indexOf(n.id) === -1).map((n) => ({ id: n.id }));
      if (old.length) await ln.cancel({ notifications: old });

      const list = [];
      const now = Date.now();

      // حصص الدراسة (أسبوعياً)
      S.sessions.filter((s) => s.on).forEach((s) => {
        const [h, m] = s.time.split(':').map(Number);
        s.days.forEach((d) => {
          let total = h * 60 + m - (s.before || 0), wd = d;
          if (total < 0) { total += 1440; wd = wd === 1 ? 7 : wd - 1; }
          list.push({
            id: s.id * 10 + d, channelId: 'study',
            title: 'حان وقت الدراسة',
            body: (s.subject || 'حصة دراسة') + (s.before ? ' — بعد ' + s.before + ' دقيقة' : ' — الآن') + ' (' + s.time + ')',
            schedule: { on: { weekday: wd, hour: Math.floor(total / 60), minute: total % 60 }, allowWhileIdle: true }
          });
        });
      });

      // موعد النتائج
      if (S.results.date) {
        const t = new Date(S.results.date).getTime();
        if (S.results.dayBefore && t - 86400000 > now) {
          list.push({ id: 11, channelId: 'study', title: 'النتائج بكرا!', body: 'بكرا موعد استلام النتائج، جهّز حالك.', schedule: { at: new Date(t - 86400000), allowWhileIdle: true } });
        }
        if (S.results.onTime && t > now) {
          list.push({ id: 12, channelId: 'study', title: 'موعد استلام النتائج', body: 'حان موعد استلام النتائج. بالتوفيق!', schedule: { at: new Date(t), allowWhileIdle: true } });
        }
      }

      // مواعيد أخرى
      S.events.forEach((e) => {
        const t = new Date(e.date).getTime();
        const at = t - (e.remind || 0) * 60000;
        if (at > now) {
          list.push({
            id: e.id * 10 + 1, channelId: 'study', title: e.title,
            body: e.remind ? 'تذكير بموعد: ' + e.title : 'حان الموعد: ' + e.title,
            schedule: { at: new Date(at), allowWhileIdle: true }
          });
        }
      });

      if (list.length) await ln.schedule({ notifications: list });
    } catch (e) { /* ignore */ }
  }
  async function needNotif() {
    const ok = await notifPermission(true);
    if (!LN()) toast('التنبيهات بتشتغل داخل تطبيق الأندرويد فقط');
    else if (!ok) toast('فعّل إذن الإشعارات من إعدادات الهاتف حتى توصلك التنبيهات');
    return ok;
  }

  /* ================= منطق الحساب ================= */
  function gradeLabel(p) {
    if (p == null) return { t: '-', c: 'none' };
    if (p >= 90) return { t: 'ممتاز', c: 'good' };
    if (p >= 80) return { t: 'جيد جداً', c: 'good' };
    if (p >= 70) return { t: 'جيد', c: 'warn' };
    if (p >= 60) return { t: 'مقبول', c: 'warn' };
    return { t: 'ضعيف', c: 'bad' };
  }
  const barColor = (p) => (p >= 80 ? 'var(--good)' : p >= 60 ? 'var(--warn)' : 'var(--bad)');

  function subjPct(s) {
    const sc = num(s.score), mx = num(s.max);
    if (sc == null || mx == null || mx <= 0) return null;
    return (sc / mx) * 100;
  }
  // حد الكسر: العلامة الدنيا للنجاح. إذا ما انكتب بتنحسب نسبة افتراضية من العظمى
  const failDefault = (s) => { const mx = num(s.max); return mx != null && mx > 0 ? (mx * (S.settings.failPct || 50)) / 100 : null; };
  const failScore = (s) => { const f = num(s.fail); return f != null ? f : failDefault(s); };
  const isFail = (s) => { const sc = num(s.score), f = failScore(s); return sc != null && f != null && sc < f; };
  const subjName = (s, i) => (s.name && s.name.trim()) || 'مادة ' + (i + 1);

  function compute() {
    let sc = 0, mx = 0, done = 0, fails = 0;
    S.subjects.forEach((s) => {
      const p = subjPct(s);
      if (p == null) return;
      done++; sc += num(s.score); mx += num(s.max);
      if (isFail(s)) fails++;
    });
    const total = mx > 0 ? (sc / mx) * 100 : null;
    return { sc, mx, total, done, fails, main: total };
  }

  // كم لازم أجيب بالمواد المتبقية (اللي علامتها فاضية) لأوصل للمعدل الهدف
  function targetCalc(target) {
    const rem = [], doneS = [];
    S.subjects.forEach((s, i) => {
      const mx = num(s.max);
      if (mx == null || mx <= 0) return;
      (subjPct(s) == null ? rem : doneS).push({ s, i, mx });
    });
    const doneSc = doneS.reduce((a, x) => a + num(x.s.score), 0);
    const doneMx = doneS.reduce((a, x) => a + x.mx, 0);
    const cur = doneMx > 0 ? (doneSc / doneMx) * 100 : null;
    if (!rem.length) return { kind: 'norem', cur, count: doneS.length };
    const remMx = rem.reduce((a, x) => a + x.mx, 0);
    const need = ((target * (doneMx + remMx) / 100 - doneSc) / remMx) * 100;
    return { kind: 'ok', need, rem, cur };
  }

  /* ================= الواجهة: التبويبات ================= */
  const ICONS = {
    calc: '<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M8 7h8M8 12h2M14 12h2M8 16h2M14 16h2"/>',
    study: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M9 2.5h6"/>',
    dates: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    analysis: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    tips: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
    settings: '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 14a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'
  };
  const TABS = [
    ['calc', 'الحاسبة'], ['study', 'الدراسة'], ['analysis', 'التحليل'], ['dates', 'المواعيد'], ['more', 'المزيد']
  ];
  let tab = 'calc';
  let moreSub = null;

  function renderNav() {
    $('#nav').innerHTML = TABS.map(([k, n]) =>
      `<button data-tab="${k}" class="${k === tab ? 'active' : ''}"><svg viewBox="0 0 24 24">${ICONS[k]}</svg>${n}</button>`).join('');
    $$('#nav button').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; moreSub = null; render(); $('#view').scrollTop = 0; }));
  }
  function renderGreet() {
    $('#greet').textContent = S.session === 'user' && S.account ? 'أهلاً ' + S.account.name : 'أهلاً بك (ضيف)';
  }
  let timers = [];
  function clearTimers() { timers.forEach(clearInterval); timers = []; }
  function render() {
    clearTimers(); closeSheet();
    renderNav(); renderGreet();
    const v = $('#view');
    (HM.views[tab] || function () {})(v);
  }

  /* ================= 1) الحاسبة ================= */
  function viewCalc(v) {
    v.innerHTML = `
      <div class="card hero" id="hero"></div>
      <div id="subjList"></div>
      <div class="row" style="gap:8px;margin-bottom:14px">
        <button class="btn gold grow" id="addSubj">+ إضافة مادة</button>
        <button class="btn" id="clearScores">مسح العلامات</button>
      </div>
      <button class="btn block" id="saveRes" style="margin:-4px 0 14px;border-color:var(--gold);color:var(--gold2)">💾 حفظ النتيجة (للمقارنة والإنجازات)</button>
      <div class="card" id="focusCard"></div>
      <div class="card" id="targetCard">
        <h2>كم لازم أجيب؟</h2>
        <div class="muted">اختر المعدل اللي بدك توصله، وبقلك شو لازم تجيب بالمواد اللي لسا ما حطيت علامتها (اتركها فاضية).</div>
        <div class="chips mt" id="targetChips">${[70, 80, 85, 90, 95].map((v) => `<button class="chip" data-v="${v}">${v}%</button>`).join('')}</div>
        <input type="number" inputmode="decimal" id="targetIn" class="mt" placeholder="أو اكتب رقم ثاني" value="">
        <div id="targetOut" class="mt"></div>
      </div>`;
    drawSubjects();
    $('#addSubj').onclick = () => { S.subjects.push({ id: newId(), name: '', score: '', max: 100, fail: '' }); save(); drawSubjects(); setTimeout(() => $('#view').scrollTo({ top: 99999, behavior: 'smooth' }), 50); };
    $('#saveRes').onclick = saveResultSheet;
    $('#clearScores').onclick = () => { S.subjects.forEach((s) => (s.score = '')); save(); drawSubjects(); };
    $('#targetIn').value = S.targetPct || '';
    $('#targetIn').addEventListener('input', () => { S.targetPct = $('#targetIn').value; save(); updateTarget(); });
    $$('#targetChips .chip').forEach((c) => c.addEventListener('click', () => { $('#targetIn').value = c.dataset.v; S.targetPct = c.dataset.v; save(); updateTarget(); }));
    updateAll();
  }

  function drawSubjects() {
    const box = $('#subjList');
    box.innerHTML = S.subjects.map((s, i) => `
      <div class="card subj" data-id="${s.id}">
        <div class="head">
          <input type="text" class="f-name" placeholder="اسم المادة (مثال: رياضيات)" value="${esc(s.name)}">
          <button class="del" aria-label="حذف">✕</button>
        </div>
        <div class="fields">
          <div><label>العلامة</label><input type="number" inputmode="decimal" class="f-score" value="${esc(s.score)}" placeholder="0"></div>
          <div><label>العظمى</label><input type="number" inputmode="decimal" class="f-max" value="${esc(s.max)}" placeholder="100"></div>
          <div><label>حد الكسر</label><input type="number" inputmode="decimal" class="f-fail" value="${esc(s.fail)}" placeholder="50"></div>
        </div>
        <div class="pct-line"><b class="p-val">-</b><span class="tag none p-tag">-</span></div>
        <div class="barwrap"><div class="bar"><i class="p-bar"></i></div><u class="mark"></u></div>
      </div>`).join('') || '<div class="empty">ما في مواد. اضغط "إضافة مادة".</div>';

    $$('.subj', box).forEach((el) => {
      const s = S.subjects.find((x) => x.id === +el.dataset.id);
      el.querySelector('.f-name').addEventListener('input', (e) => { s.name = e.target.value; save(); updateAll(); });
      el.querySelector('.f-score').addEventListener('input', (e) => { s.score = e.target.value; save(); updateAll(); });
      el.querySelector('.f-max').addEventListener('input', (e) => { s.max = e.target.value; save(); updateAll(); });
      el.querySelector('.f-fail').addEventListener('input', (e) => { s.fail = e.target.value; save(); updateAll(); });
      el.querySelector('.del').addEventListener('click', () => {
        S.subjects = S.subjects.filter((x) => x.id !== s.id); save(); drawSubjects(); updateAll();
      });
    });
    updateAll();
  }

  function updateAll() {
    if (!$('#hero')) return;
    // كل مادة
    $$('.subj').forEach((el) => {
      const s = S.subjects.find((x) => x.id === +el.dataset.id); if (!s) return;
      const p = subjPct(s), g = gradeLabel(p), fail = isFail(s);
      el.querySelector('.p-val').textContent = p == null ? '-' : fmt(p) + '%';
      const tag = el.querySelector('.p-tag');
      const over = p != null && p > 100;
      tag.className = 'tag p-tag ' + (over || fail ? 'bad' : g.c);
      tag.textContent = over ? 'العلامة أكبر من العظمى' : fail ? 'تحت حد الكسر' : g.t;
      // خانة حد الكسر بتعرض القيمة الافتراضية، والخط الأبيض على الشريط بيبيّن مكان الحد
      const fd = failDefault(s), fs = failScore(s), mxv = num(s.max);
      el.querySelector('.f-fail').placeholder = fd == null ? '-' : fmt(fd, 1);
      const mark = el.querySelector('.mark');
      if (fs != null && mxv > 0) { mark.style.display = 'block'; mark.style.right = Math.min(100, Math.max(0, (fs / mxv) * 100)) + '%'; } else mark.style.display = 'none';
      const bar = el.querySelector('.p-bar');
      bar.style.width = p == null ? '0%' : Math.min(100, Math.max(0, p)) + '%';
      bar.style.background = p == null ? 'var(--good)' : barColor(p);
    });

    // الملخص
    const c = compute(), g = gradeLabel(c.main);
    $('#hero').innerHTML = `
      <div class="muted">النسبة الكلية</div>
      <div class="big">${c.main == null ? '--' : fmt(c.main) + '%'}</div>
      <span class="grade">${g.t}</span>
      <div class="stats">
        <div><b>${c.done ? fmt(c.sc, 2) + ' / ' + fmt(c.mx, 2) : '-'}</b><span>المجموع</span></div>
        <div><b>${c.done} / ${S.subjects.length}</b><span>المواد المُدخلة</span></div>
        <div><b style="color:${c.fails ? 'var(--bad)' : 'inherit'}">${c.done ? c.fails : '-'}</b><span>تحت حد الكسر</span></div>
      </div>`;

    // مواد تحتاج تركيز
    const th = S.settings.threshold;
    const weak = S.subjects.map((s, i) => ({ n: subjName(s, i), p: subjPct(s), fail: isFail(s) })).filter((x) => x.p != null && (x.fail || x.p < th)).sort((a, b) => (b.fail - a.fail) || (a.p - b.p));
    $('#focusCard').innerHTML = `<h2>مواد تحتاج تركيز</h2>` + (c.done === 0
      ? '<div class="muted">اكتب علامات موادك لتظهر هون المواد الأضعف.</div>'
      : weak.length
        ? `<div class="muted" style="margin-bottom:10px">تحت حد الكسر أو أقل من ${th}% (تقدر تغيّر الحد من الإعدادات)</div><div class="chips">${weak.map((w) => `<span class="chip focus${w.fail ? ' fail' : ''}">${esc(w.n)} · ${fmt(w.p)}%${w.fail ? ' · تحت حد الكسر' : ''}</span>`).join('')}</div>`
        : `<div class="muted">ممتاز! كل موادك فوق ${th}% وفوق حد الكسر.</div>`);
    updateTarget();
  }

  function updateTarget() {
    const out = $('#targetOut'); if (!out) return;
    const t = num($('#targetIn').value);
    $$('#targetChips .chip').forEach((c) => c.classList.toggle('on', t != null && +c.dataset.v === t));
    if (t == null) { out.innerHTML = ''; return; }
    const r = targetCalc(t);
    if (r.kind === 'norem') {
      if (r.cur == null) { out.innerHTML = '<div class="note">أضف موادك وعلاماتها أولاً.</div>'; return; }
      out.innerHTML = r.cur >= t
        ? `<div class="need"><div class="v good">${fmt(r.cur)}%</div><div class="muted">معدلك الحالي، وحققت الهدف ${fmt(t)}%!</div></div>`
        : `<div class="need"><div class="v warn">${fmt(r.cur)}%</div><div class="muted">معدلك الحالي، ما وصلت لـ ${fmt(t)}%.<br>كل موادك إلها علامات، فاترك علامة مادة فاضية إذا بدك تحسب مادة لسا ما أخذتها.</div></div>`;
      return;
    }
    const need = r.need;
    let cls, verdict;
    if (need <= 0) { cls = 'good'; verdict = 'محقق الهدف حتى لو جبت صفر بالباقي!'; }
    else if (need > 100) { cls = 'bad'; verdict = 'مستحيل بالمواد المتبقية، الهدف أعلى من اللي ممكن توصله.'; }
    else if (need >= 90) { cls = 'warn'; verdict = 'صعب شوي، بدك تركيز عالي.'; }
    else { cls = 'good'; verdict = 'ممكن، كمّل!'; }
    const names = r.rem.map((x) => {
      const mark = need > 0 && need <= 100 ? ' · ' + fmt((need / 100) * x.mx, 1) + ' من ' + fmt(x.mx, 1) : '';
      return `<span class="chip">${esc(subjName(x.s, x.i))}${mark}</span>`;
    }).join('');
    out.innerHTML = `<div class="need"><div class="muted">لازم تجيب بالمواد المتبقية</div><div class="v ${cls}">${need <= 0 ? '0%' : fmt(need) + '%'}</div><div class="muted">${verdict}</div></div><div class="chips mt">${names}</div>`;
  }

  /* ================= 3) المواعيد ================= */
  function viewDates(v) {
    const evs = S.events.slice().sort((a, b) => new Date(a.date) - new Date(b.date));
    const rd = S.results.date ? new Date(S.results.date) : null;
    v.innerHTML = `
      <div class="card">
        <h2>موعد استلام النتائج</h2>
        <label class="lbl" style="margin-top:0">التاريخ والوقت</label>
        <input type="datetime-local" id="rDate" value="${esc(S.results.date)}">
        <div class="row mt"><div class="grow">تذكيري قبل يوم</div><label class="switch"><input type="checkbox" id="rDay" ${S.results.dayBefore ? 'checked' : ''}><span></span></label></div>
        <div class="row mt"><div class="grow">تذكيري وقت الموعد</div><label class="switch"><input type="checkbox" id="rTime" ${S.results.onTime ? 'checked' : ''}><span></span></label></div>
        <div id="rCount">${rd ? '<div class="muted mt">' + fmtDateTime(rd) + '</div>' + countdownHtml(rd) : ''}</div>
        <button class="btn gold block mt" id="rSave">حفظ الموعد</button>
      </div>

      <div class="card">
        <div class="row between"><h2 style="margin:0">امتحانات ومواعيد</h2><button class="btn small gold" id="addEv">+ موعد</button></div>
        <div class="mt">${evs.length ? evs.map(evItem).join('') : '<div class="empty">ضيف تواريخ امتحاناتك وبيطلعلك عدّاد تنازلي وتنبيه.</div>'}</div>
      </div>`;

    $('#rSave').onclick = async () => {
      S.results.date = $('#rDate').value; S.results.dayBefore = $('#rDay').checked; S.results.onTime = $('#rTime').checked; save();
      if (S.results.date) await needNotif();
      rescheduleAll(); render(); toast(S.results.date ? 'انحفظ موعد النتائج' : 'انمسح الموعد');
    };
    $('#addEv').onclick = eventSheet;
    $$('.evdel').forEach((b) => b.addEventListener('click', () => { S.events = S.events.filter((x) => x.id !== +b.dataset.id); save(); rescheduleAll(); render(); }));
    timers.push(setInterval(() => {
      if (rd && $('#rCount')) $('#rCount').innerHTML = '<div class="muted mt">' + fmtDateTime(rd) + '</div>' + countdownHtml(rd);
    }, 30000));
  }
  function evItem(e) {
    const d = new Date(e.date), c = countdownParts(d);
    const left = c ? (c.d ? c.d + ' يوم و ' + c.h + ' ساعة' : c.h + ' ساعة و ' + c.m + ' دقيقة') : 'انتهى';
    return `<div class="listitem"><div class="ic">${e.type === 'exam' ? 'ام' : 'م'}</div>
      <div class="grow"><b>${esc(e.title)}</b><span class="muted">${fmtDateTime(d)}</span></div>
      <span class="tag ${c ? 'warn' : 'none'}">${left}</span>
      <button class="btn small danger evdel" data-id="${e.id}">حذف</button></div>`;
  }
  function eventSheet() {
    openSheet(`
      <h2 style="margin-top:0">موعد جديد</h2>
      <label class="lbl">العنوان</label><input type="text" id="eTitle" placeholder="مثال: امتحان الفيزياء">
      <label class="lbl">النوع</label><select id="eType"><option value="exam">امتحان</option><option value="other">موعد آخر</option></select>
      <label class="lbl">التاريخ والوقت</label><input type="datetime-local" id="eDate">
      <label class="lbl">التنبيه</label>
      <select id="eRem"><option value="0">وقت الموعد</option><option value="60">قبل ساعة</option><option value="1440" selected>قبل يوم</option><option value="4320">قبل 3 أيام</option><option value="10080">قبل أسبوع</option></select>
      <div class="row mt" style="gap:8px"><button class="btn gold grow" id="eSave">حفظ</button><button class="btn" id="eCancel">إلغاء</button></div>`);
    $('#eCancel').onclick = closeSheet;
    $('#eSave').onclick = async () => {
      const title = $('#eTitle').value.trim(), date = $('#eDate').value;
      if (!title) return toast('اكتب العنوان'); if (!date) return toast('اختر التاريخ والوقت');
      S.events.push({ id: newId(), title, type: $('#eType').value, date, remind: parseInt($('#eRem').value) || 0 });
      save(); await needNotif(); rescheduleAll(); render(); toast('انحفظ الموعد');
    };
  }

  /* ================= 4) النصائح ================= */
  const TIPS = [
    ['ابدأ بأصعب مادة', 'ركّز بأول ساعة من الدراسة لأن طاقتك بتكون بأعلى مستوى، وخلّي المواد الأسهل للآخر.'],
    ['قاعدة 25 و 5', 'ادرس 25 دقيقة بتركيز كامل ثم استرح 5 دقائق. استخدم مؤقت التركيز بتبويب الدراسة.'],
    ['أبعد الهاتف', 'حط هاتفك بغرفة تانية أو فعّل وضع عدم الإزعاج. مجرد وجوده قدامك بيشتّت انتباهك.'],
    ['هدف واضح لكل جلسة', 'قبل ما تبدأ اكتب شو بدك تخلّص: "أحل 10 مسائل" أحسن من "أدرس فيزياء".'],
    ['اختبر نفسك', 'بدل ما تعيد القراءة، سكّر الكتاب وحاول تتذكر وتحل أسئلة. هاد أقوى طريقة للحفظ.'],
    ['وزّع المراجعة', 'راجع الدرس بعد يوم، وبعد 3 أيام، وبعد أسبوع. المراجعة المتباعدة أفضل من الحشو قبل الامتحان.'],
    ['نوم كافي', 'الدماغ بيثبّت المعلومات وقت النوم. 7 إلى 8 ساعات أهم من سهرة إضافية.'],
    ['اشرب ماي وتحرك', 'قوم كل ساعة وتمدد شوي. شرب الماي والمشي بيرجعوا التركيز.'],
    ['علّم غيرك', 'اشرح الدرس بصوت عالي كأنك بتعلّمه لحدا. اللي ما بتقدر تشرحه معناها لسا ما فهمته منيح.'],
    ['رتّب مكانك', 'طاولة نضيفة وإضاءة منيحة وكرسي مريح. المكان المرتب بيجهّز عقلك للتركيز.'],
    ['ركّز على مواد الضعف', 'استخدم قسم "مواد تحتاج تركيز" بالحاسبة وخصص لها وقت أكتر بجدولك.'],
    ['كافئ حالك', 'بعد ما تخلّص هدف الجلسة، اعمل شي بتحبه. المكافأة بتخلّي الدراسة عادة محببة.']
  ];
  function viewTips(v) {
    const today = TIPS[Math.floor(Date.now() / 86400000) % TIPS.length];
    v.innerHTML = `
      <div class="card" style="background:radial-gradient(circle at 50% 0%,#2a3f80,var(--card) 75%)">
        <div class="muted">نصيحة اليوم</div>
        <h2 style="margin:4px 0 6px;color:var(--gold2)">${esc(today[0])}</h2>
        <div>${esc(today[1])}</div>
      </div>
      ${TIPS.map((t, i) => `<div class="card tip"><div class="tt"><div class="num">${i + 1}</div><b>${esc(t[0])}</b><span class="chev">▾</span></div><p>${esc(t[1])}</p></div>`).join('')}`;
    $$('.tip').forEach((el) => el.addEventListener('click', () => el.classList.toggle('open')));
  }

  /* ================= 5) الإعدادات + الحساب ================= */
  function viewSettings(v) {
    v.innerHTML = `
      ${HM.accountHtml ? HM.accountHtml() : ''}
      <div class="card">
        <h2>حد الكسر والتركيز</h2>
        <label class="lbl" style="margin-top:0">حد الكسر الافتراضي: <b id="fpVal">${S.settings.failPct}%</b> من العظمى</label>
        <input type="range" class="range" id="fp" min="30" max="70" step="5" value="${S.settings.failPct}">
        <div class="muted">أي مادة علامتها تحت هالحد بتنعلّم "تحت حد الكسر". بتقدر تحدد حد مختلف لكل مادة من خانة "حد الكسر" بالحاسبة.</div>
        <label class="lbl">حد المادة اللي بتحتاج تركيز: <b id="thVal">${S.settings.threshold}%</b></label>
        <input type="range" class="range" id="th" min="50" max="95" step="5" value="${S.settings.threshold}">
        <div class="muted mt">التقدير: 90+ ممتاز · 80+ جيد جداً · 70+ جيد · 60+ مقبول · أقل من 60 ضعيف.</div>
      </div>
      <div class="card">
        <h2>التنبيهات</h2>
        <div class="muted">لازم تسمح للتطبيق بالإشعارات حتى توصلك تنبيهات الدراسة والنتائج.</div>
        <div class="row mt" style="gap:8px"><button class="btn gold grow" id="permBtn">تفعيل الإشعارات</button><button class="btn grow" id="testBtn">تجربة تنبيه</button></div>
      </div>
      <div class="card">
        <h2>البيانات</h2>
        <div class="muted">كل بياناتك محفوظة على هاتفك فقط.</div>
        <button class="btn danger block mt" id="resetAll">مسح كل البيانات</button>
      </div>
      <div class="card">
        <label class="lbl" style="margin-top:0">تقدير ساعات الدراسة للتحسّن: <b id="hppVal">${S.settings.hpp || 2}</b> ساعة لكل 1%</label>
        <input type="range" class="range" id="hpp" min="0.5" max="5" step="0.5" value="${S.settings.hpp || 2}">
        <div class="muted" style="font-size:12px;margin-top:4px">يستخدمه محلل الأداء لتقدير كم ساعة تحتاج. عدّله حسب خبرتك.</div>
      </div>
      <div class="card">
        <div class="row"><div class="grow"><b>أصوات التطبيق</b><div class="muted">نغمات بسيطة عند حفظ العلامات وانتهاء المؤقت والإنجازات</div></div>
          <label class="switch"><input type="checkbox" id="soundSw" ${S.settings.sound !== false ? 'checked' : ''}><span></span></label></div>
      </div>
      <div class="card">
        <h2>ألوان التطبيق</h2>
        <div class="muted">اختر الألوان اللي بتريحك، بتنحفظ تلقائياً.</div>
        <div class="themes" id="themes">${THEMES.map((t) => {
          const sel = S.settings.theme === t.id;
          return `<button class="theme${sel ? ' sel' : ''}" data-id="${t.id}" style="background:${t.bg};border-color:${sel ? t.accent : 'transparent'};color:${t.text}">
            <span class="pv" style="background:${t.card}"><i style="background:${t.accent}"></i><b style="background:${t.text}"></b></span>
            <span>${t.name}</span>${sel ? `<em class="chk" style="background:${t.accent};color:${t.onAccent}">✓</em>` : ''}</button>`;
        }).join('')}</div>
      </div>
      <div class="footer">حاسب المعدلات · الإصدار 1.2<br>Horizon Myth Studio</div>`;

    $$('#themes .theme').forEach((b) => b.addEventListener('click', () => {
      S.settings.theme = b.dataset.id; save(); applyTheme(b.dataset.id, true);
      const top = $('#view').scrollTop; render(); $('#view').scrollTop = top;
    }));
    $('#hpp').oninput = (e) => { S.settings.hpp = +e.target.value; $('#hppVal').textContent = e.target.value; save(); };
    $('#soundSw').onchange = (e) => { S.settings.sound = e.target.checked; save(); if (e.target.checked) sound('save'); };
    $('#fp').oninput = (e) => { S.settings.failPct = +e.target.value; $('#fpVal').textContent = e.target.value + '%'; save(); };
    $('#th').oninput = (e) => { S.settings.threshold = +e.target.value; $('#thVal').textContent = e.target.value + '%'; save(); };
    $('#permBtn').onclick = async () => { const ok = await needNotif(); if (ok) toast('الإشعارات مفعّلة'); };
    $('#testBtn').onclick = async () => {
      const ln = LN(); if (!ln) return toast('التجربة بتشتغل داخل تطبيق الأندرويد فقط');
      if (!(await needNotif())) return;
      try { await ln.schedule({ notifications: [{ id: 4, channelId: 'study', title: 'حاسب المعدلات', body: 'التنبيهات شغالة تمام!', schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true } }] }); toast('رح يوصلك تنبيه بعد 5 ثواني'); } catch (e) { toast('تعذر إرسال التنبيه'); }
    };
    $('#resetAll').onclick = () => {
      openSheet(`<h2 style="margin-top:0">مسح كل البيانات؟</h2><div class="muted">رح تنمسح المواد والحصص والمواعيد والحساب. ما في رجعة.</div>
        <div class="row mt" style="gap:8px"><button class="btn danger grow" id="yes">نعم، امسح</button><button class="btn grow" id="no">إلغاء</button></div>`);
      $('#no').onclick = closeSheet;
      $('#yes').onclick = async () => { const ln = LN(); try { ln && await ln.cancel({ notifications: (await ln.getPending()).notifications }); } catch (e) { /* ignore */ } S = DEFAULT(); save(); if (HM.onReset) HM.onReset(); applyTheme(S.settings.theme, true); render(); toast('تم المسح'); };
    };
    if (HM.bindAccount) HM.bindAccount();
  }

  /* ================= الأصوات (بسيطة، بدون ملفات) ================= */
  let actx;
  function audioCtx() {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      return actx;
    } catch (e) { return null; }
  }
  const SOUNDS = {
    save: [[659, 0, .12], [880, .12, .22]],
    great: [[523, 0, .12], [659, .12, .12], [784, .24, .12], [1047, .36, .4]],
    soft: [[392, 0, .18], [330, .18, .3]],
    ach: [[784, 0, .1], [988, .1, .1], [1175, .2, .35]],
    tick: [[880, 0, .06]],
    done: [[880, 0, .18], [880, .3, .18], [1047, .6, .35]]
  };
  function sound(kind) {
    if (S.settings.sound === false) return;
    const ac = audioCtx(); if (!ac) return;
    (SOUNDS[kind] || []).forEach((n) => {
      try {
        const o = ac.createOscillator(), g = ac.createGain(), t0 = ac.currentTime + n[1];
        o.type = 'sine'; o.frequency.value = n[0]; o.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + n[2]);
        o.start(t0); o.stop(t0 + n[2] + 0.03);
      } catch (e) { /* ignore */ }
    });
    if (kind === 'done') { try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) { /* ignore */ } }
  }

  /* ================= حفظ النتيجة (للمقارنة) ================= */
  function saveResultSheet() {
    const c = compute();
    if (!c.done) return toast('اكتب علامة مادة وحدة على الأقل أولاً');
    const def = 'نتيجة ' + (S.history.length + 1);
    openSheet(`<h2 style="margin-top:0">حفظ النتيجة</h2>
      <div class="muted">بتنحفظ نسخة من علاماتك الحالية (${fmt(c.total)}%) حتى نقارن تقدمك ونفتح إنجازاتك.</div>
      <label class="lbl">اسم النتيجة</label><input type="text" id="rName" value="${esc(def)}" placeholder="مثال: اختبار الشهر الأول">
      <div class="row mt" style="gap:8px"><button class="btn gold grow" id="rOk">حفظ</button><button class="btn" id="rNo">إلغاء</button></div>`);
    $('#rNo').onclick = closeSheet;
    $('#rOk').onclick = () => {
      S.history.push({
        id: newId(), ts: Date.now(), name: $('#rName').value.trim() || def, total: c.total,
        subjects: S.subjects.map((x, i) => ({ n: subjName(x, i), p: subjPct(x), sc: num(x.score), mx: num(x.max), fail: isFail(x) })).filter((x) => x.p != null)
      });
      save(); closeSheet();
      sound(c.total >= 90 ? 'great' : c.total >= 60 ? 'save' : 'soft');
      toast(c.total >= 90 ? 'انحفظت، نتيجة رائعة! 🎉' : 'انحفظت النتيجة ✓');
      if (HM.checkAch) HM.checkAch();
    };
  }

  /* ================= المزيد (نصائح + إعدادات + إنجازات) ================= */
  HM.more.tips = ['نصائح للتركيز', '💡', 'نصائح بسيطة تساعدك تركز وتدرس أحسن', viewTips];
  HM.more.settings = ['الإعدادات', '⚙️', 'الحساب والتنبيهات والألوان', viewSettings];
  function viewMore(v) {
    if (moreSub && HM.more[moreSub]) {
      v.innerHTML = `<div class="row between" style="margin-bottom:12px"><button class="btn small" id="moreBack">‹ رجوع</button><b>${esc(HM.more[moreSub][0])}</b><span style="width:64px"></span></div><div id="moreBody"></div>`;
      $('#moreBack').onclick = () => { moreSub = null; render(); };
      HM.more[moreSub][3]($('#moreBody'));
      return;
    }
    v.innerHTML = ['tips', 'settings', 'ach'].filter((k) => HM.more[k]).map((k) =>
      `<button class="card menu-item" data-k="${k}"><span class="mi">${HM.more[k][1]}</span><span class="grow"><b>${esc(HM.more[k][0])}</b><span class="muted">${esc(HM.more[k][2])}</span></span><span class="chev2">‹</span></button>`).join('');
    $$('.menu-item').forEach((b) => b.addEventListener('click', () => { moreSub = b.dataset.k; render(); $('#view').scrollTop = 0; }));
  }
  HM.views.calc = viewCalc;
  HM.views.dates = viewDates;
  HM.views.more = viewMore;

  /* ================= أدوات مشتركة للملفات الثانية ================= */
  const dayKey = (d) => { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  Object.defineProperty(HM, 'S', { get: () => S });
  Object.assign(HM, {
    $, $$, esc, num, fmt, pad, toast, openSheet, closeSheet, save, newId, render, sound, dayKey,
    subjPct, subjName, isFail, failScore, compute, gradeLabel, barColor, DAYS, DAY_ORDER,
    LN, notifPermission, needNotif, rescheduleAll, fmtDateTime, countdownParts, countdownHtml,
    getTab: () => tab,
    go: (t, more) => { tab = t; moreSub = more || null; render(); $('#view').scrollTop = 0; },
    applyTheme: () => applyTheme(S.settings.theme, true),
    reload: (data) => { S = Object.assign(DEFAULT(), data); S.settings = Object.assign({ threshold: 70, failPct: 50, theme: 'navy', sound: true, hpp: 2 }, S.settings); S.pomo = Object.assign({ work: 25, rest: 5, doneToday: 0, day: '', total: 0 }, S.pomo); S.results = Object.assign({ date: '', dayBefore: true, onTime: true }, S.results); }
  });

  /* ================= شاشة البداية ================= */
  function startApp() {
    const splash = $('#splash');
    $('#app').style.visibility = 'visible';
    applyTheme(S.settings.theme, true);
    splash.classList.add('hide');
    setTimeout(() => splash.remove(), 600);
    render();
    setupChannel().then(rescheduleAll);
    if (HM.onStart) HM.onStart();
  }
  let ready = false;
  // نحسب من بداية تحميل الصفحة (مو من لحظة تشغيل السكربت) ونعوّض وقت تشغيل أندرويد، فيطلع "اضغط للمتابعة" بعد ~4 ثواني من فتح التطبيق
  const SPLASH_MS = 3200;
  const elapsed = (window.performance && performance.now) ? performance.now() : 0;
  setTimeout(() => { ready = true; $('#splashTap').classList.add('show'); }, Math.max(300, SPLASH_MS - elapsed));
  $('#splash').addEventListener('click', () => { if (ready) startApp(); });

  // تحديث ما بعد الرجوع للتطبيق
  document.addEventListener('visibilitychange', () => { if (!document.hidden && HM.onResume) HM.onResume(); });
})();
