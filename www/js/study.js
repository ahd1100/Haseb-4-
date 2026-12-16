/* قسم الدراسة: مهام اليوم + البرنامج الأسبوعي + مؤقت يستمر بالخلفية */
(function () {
  'use strict';
  const H = window.HM; if (!H) return;
  const { $, $$, esc, fmt, pad, toast, openSheet, closeSheet, save, newId, sound, dayKey, DAYS, DAY_ORDER } = H;
  const S = () => H.S;

  let sub = 'today';

  /* ---------- أدوات ---------- */
  const subjectNames = () => H.S.subjects.map((s, i) => (s.name || '').trim()).filter(Boolean);
  H.subjectNames = subjectNames;
  const wdayOf = (d) => d.getDay() + 1;                 // 1=الأحد .. 7=السبت
  const hm = (min) => { min = Math.round(min); const h = Math.floor(min / 60), m = min % 60; return (h ? h + ' س' : '') + (h && m ? ' و ' : '') + (m || !h ? m + ' د' : ''); };
  H.hm = hm;
  const plan = (k) => { const P = S().plans; if (!P[k]) P[k] = []; return P[k]; };
  const weekStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 1) % 7)); return d; }; // السبت
  H.weekStart = weekStart;

  function addLog(subject, min, key) {
    if (!(min > 0)) return;
    key = key || dayKey();
    const L = S().log; if (!L[key]) L[key] = {};
    const n = subject || 'عام';
    L[key][n] = Math.round(((L[key][n] || 0) + min) * 10) / 10;
  }
  H.addLog = addLog;
  const dayTotal = (key) => { const o = S().log[key] || {}; return Object.keys(o).reduce((a, k) => a + o[k], 0); };
  H.dayTotal = dayTotal;
  H.weekTotal = () => { let t = 0; const d = weekStart(); for (let i = 0; i < 7; i++) { t += dayTotal(dayKey(d)); d.setDate(d.getDate() + 1); } return t; };
  H.totalMinutes = () => Object.keys(S().log).reduce((a, k) => a + dayTotal(k), 0);
  H.subjectMinutes = (name, days) => {
    let t = 0; const lim = days ? Date.now() - days * 86400000 : 0;
    Object.keys(S().log).forEach((k) => { if (!lim || new Date(k).getTime() >= lim) t += (S().log[k][name] || 0); });
    return t;
  };
  H.streak = () => { let n = 0; const d = new Date(); if (dayTotal(dayKey(d)) <= 0) d.setDate(d.getDate() - 1); while (dayTotal(dayKey(d)) > 0) { n++; d.setDate(d.getDate() - 1); } return n; };

  /* ---------- المؤقت (يُحفظ كوقت انتهاء، فيكمل حتى لو التطبيق انغلق) ---------- */
  // S.timer = { kind:'work'|'rest', subject, total(sec), endAt(ms)|null, left(sec), taskId }
  const T = () => S().timer;
  function defTimer(kind, subject, min, taskId) {
    const total = Math.max(1, Math.round(min * 60));
    return { kind, subject: subject || '', total, endAt: null, left: total, taskId: taskId || null };
  }
  const timerLeft = () => { const t = T(); if (!t) return 0; return t.endAt ? Math.max(0, Math.round((t.endAt - Date.now()) / 1000)) : t.left; };

  async function notifTimer(on) {
    const ln = H.LN(); if (!ln) return;
    try {
      await ln.cancel({ notifications: [{ id: 3 }] });
      const t = T();
      if (on && t && t.endAt && (await H.notifPermission(false))) {
        await ln.schedule({ notifications: [{
          id: 3, channelId: 'study',
          title: t.kind === 'work' ? 'خلصت جلسة الدراسة 🎉' : 'خلصت الاستراحة',
          body: t.kind === 'work' ? ((t.subject ? t.subject + ' — ' : '') + 'أحسنت! خذ استراحة.') : 'يلا نرجع للدراسة.',
          schedule: { at: new Date(t.endAt), allowWhileIdle: true }
        }] });
      }
    } catch (e) { /* ignore */ }
  }

  async function startTimer(kind, subject, min, taskId) {
    S().timer = defTimer(kind, subject, min, taskId);
    await resumeTimer();
  }
  async function resumeTimer() {
    const t = T(); if (!t) return;
    if (!t.endAt) t.endAt = Date.now() + t.left * 1000;
    save();
    if (await H.notifPermission(true)) notifTimer(true);
    draw(); H.render && refreshIfStudy();
  }
  function pauseTimer() {
    const t = T(); if (!t || !t.endAt) return;
    t.left = timerLeft(); t.endAt = null; save(); notifTimer(false); draw();
  }
  function stopTimer(creditPartial) {
    const t = T(); if (!t) return;
    if (creditPartial && t.kind === 'work') {
      const done = (t.total - timerLeft()) / 60;
      if (done >= 1) { addLog(t.subject, done); toast('انسجلت ' + hm(done) + ' من دراستك'); }
    }
    S().timer = null; save(); notifTimer(false); refreshIfStudy();
  }

  function finishTimer() {
    const t = T(); if (!t) return;
    const was = t.kind;
    if (was === 'work') {
      const mins = t.total / 60;
      addLog(t.subject, mins);
      const p = S().pomo, day = new Date().toDateString();
      if (p.day !== day) { p.day = day; p.doneToday = 0; }
      p.doneToday++; p.total = (p.total || 0) + 1;
      if (t.taskId) {
        const it = plan(dayKey()).find((x) => x.id === t.taskId);
        if (it) { it.done = true; it.credited = true; }
      }
    }
    S().timer = null; save();
    sound('done');
    toast(was === 'work' ? 'خلصت الجلسة! أحسنت 🎉' : 'خلصت الاستراحة، يلا نكمل');
    // بعد الدراسة: اقترح الاستراحة التالية من الخطة
    if (H.checkAch) H.checkAch();
    refreshIfStudy();
  }

  function tick() {
    const t = T();
    if (t && t.endAt && Date.now() >= t.endAt) finishTimer();
    draw();
  }
  setInterval(tick, 1000);
  H.onResume = () => { tick(); if (H.cloudResume) H.cloudResume(); };

  function refreshIfStudy() { if (H.getTab() === 'study') H.render(); }
  H.onReset = () => { notifTimer(false); };

  const clock = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h > 0 ? h + ':' + pad(m) + ':' + pad(x) : pad(m) + ':' + pad(x); };

  function draw() {
    const t = T(), left = timerLeft();
    const big = $('#tmTime');
    if (big) {
      const total = t ? t.total : S().pomo.work * 60;
      const L = t ? left : total;
      big.textContent = clock(L); big.classList.toggle('long', L >= 3600);
      const circ = 2 * Math.PI * 80, fg = $('#tmFg');
      fg.style.strokeDasharray = circ; fg.style.strokeDashoffset = circ * (1 - (total ? L / total : 1));
      $('#tmMode').textContent = !t ? 'جاهز' : (t.kind === 'work' ? 'وقت التركيز' + (t.subject ? ' — ' + t.subject : '') : 'استراحة');
      $('#tmStart').textContent = !t ? 'ابدأ' : (t.endAt ? 'إيقاف مؤقت' : 'متابعة');
      const day = new Date().toDateString();
      $('#tmDone').textContent = 'جلسات اليوم: ' + (S().pomo.day === day ? S().pomo.doneToday : 0) + ' · دراسة اليوم: ' + hm(dayTotal(dayKey()));
    }
    const mini = $('#miniTime');
    if (mini) mini.textContent = clock(left);
  }

  function miniCard() {
    const t = T(); if (!t) return '';
    return `<div class="card mini"><div class="grow"><b>${t.kind === 'work' ? '⏱ ' + esc(t.subject || 'جلسة دراسة') : '☕ استراحة'}</b><div class="muted">${t.endAt ? 'شغّال بالخلفية' : 'متوقف مؤقتاً'}</div></div>
      <div class="mt-time" id="miniTime">${clock(timerLeft())}</div>
      <button class="btn small" id="miniGo">فتح</button></div>`;
  }

  /* ---------- الواجهة الرئيسية ---------- */
  function viewStudy(v) {
    v.innerHTML = `<div class="seg" id="seg">
        <button data-s="today" class="${sub === 'today' ? 'on' : ''}">اليوم</button>
        <button data-s="week" class="${sub === 'week' ? 'on' : ''}">الأسبوع</button>
        <button data-s="timer" class="${sub === 'timer' ? 'on' : ''}">المؤقت</button></div>
      ${sub !== 'timer' ? miniCard() : ''}
      <div id="studyBody"></div>`;
    $$('#seg button').forEach((b) => b.addEventListener('click', () => { sub = b.dataset.s; H.render(); }));
    if ($('#miniGo')) $('#miniGo').onclick = () => { sub = 'timer'; H.render(); };
    const body = $('#studyBody');
    (sub === 'week' ? viewWeek : sub === 'timer' ? viewTimer : viewToday)(body);
    draw();
  }
  H.views.study = viewStudy;

  /* ---------- مهام اليوم ---------- */
  function viewToday(b) {
    const key = dayKey(), items = plan(key);
    const studyMin = items.filter((x) => x.kind === 'study').reduce((a, x) => a + x.min, 0);
    const doneMin = items.filter((x) => x.kind === 'study' && x.done).reduce((a, x) => a + x.min, 0);
    const pct = studyMin ? Math.round((doneMin / studyMin) * 100) : 0;
    b.innerHTML = `
      <div class="card">
        <div class="row between"><h2 style="margin:0">مهام اليوم</h2><span class="muted">${DAYS[wdayOf(new Date())]}</span></div>
        ${items.length ? `<div class="muted mt">مخطط: <b>${hm(studyMin)}</b> دراسة · خلصت: <b>${hm(doneMin)}</b> (${pct}%)</div>
        <div class="bar mt"><i style="width:${pct}%"></i></div>` : ''}
        <div class="mt" id="taskList">${items.length ? items.map(taskRow).join('') : '<div class="empty">ما في مهام لليوم. أضف مهمة أو استخدم الخطة السريعة وبنرتّب لك يومك.</div>'}</div>
        <div class="row mt" style="gap:8px;flex-wrap:wrap">
          <button class="btn small gold" id="tAdd">+ مهمة</button>
          <button class="btn small" id="tQuick">⚡ خطة سريعة</button>
          <button class="btn small" id="tWeek">📋 من برنامج الأسبوع</button>
          ${items.length ? '<button class="btn small danger" id="tClear">مسح</button>' : ''}
        </div>
      </div>`;
    $('#tAdd').onclick = () => taskSheet();
    $('#tQuick').onclick = quickSheet;
    $('#tWeek').onclick = fromWeek;
    if ($('#tClear')) $('#tClear').onclick = () => { S().plans[key] = []; save(); H.render(); };
    $$('#taskList .chk').forEach((c) => c.addEventListener('click', (e) => { e.stopPropagation(); toggleTask(+c.dataset.id); }));
    $$('#taskList .go').forEach((c) => c.addEventListener('click', (e) => { e.stopPropagation(); runTask(+c.dataset.id); }));
    $$('#taskList .trow').forEach((c) => c.addEventListener('click', () => taskSheet(+c.dataset.id)));
  }
  function taskRow(x) {
    return `<div class="trow ${x.done ? 'done' : ''} ${x.kind}" data-id="${x.id}">
      <button class="chk" data-id="${x.id}" aria-label="تم">${x.done ? '✓' : ''}</button>
      <div class="grow"><b>${x.kind === 'break' ? '☕ استراحة' : esc(x.subject || 'دراسة')}</b>
        <span class="muted">${hm(x.min)}${x.time ? ' · ' + esc(x.time) : ''}</span></div>
      ${!x.done ? `<button class="btn small go" data-id="${x.id}">▶</button>` : ''}
    </div>`;
  }
  function toggleTask(id) {
    const it = plan(dayKey()).find((x) => x.id === id); if (!it) return;
    it.done = !it.done;
    if (it.kind === 'study') {
      if (it.done && !it.credited) { addLog(it.subject, it.min); it.credited = true; sound('save'); }
      else if (!it.done && it.credited) { addLog(it.subject, -it.min); it.credited = false; }
    } else if (it.done) sound('tick');
    save(); H.render();
    if (it.done && H.checkAch) H.checkAch();
  }
  function runTask(id) {
    const it = plan(dayKey()).find((x) => x.id === id); if (!it) return;
    if (T() && !confirm('في مؤقت شغّال. بدك تستبدله؟')) return;
    sub = 'timer';
    startTimer(it.kind === 'break' ? 'rest' : 'work', it.subject, it.min, it.id);
    H.render();
  }

  function taskSheet(id) {
    const key = dayKey(), it = id ? plan(key).find((x) => x.id === id) : null;
    const names = subjectNames();
    openSheet(`<h2 style="margin-top:0">${it ? 'تعديل المهمة' : 'مهمة جديدة'}</h2>
      <div class="chips" id="kSeg"><button class="chip ${!it || it.kind === 'study' ? 'on' : ''}" data-k="study">📚 دراسة</button><button class="chip ${it && it.kind === 'break' ? 'on' : ''}" data-k="break">☕ استراحة</button></div>
      <div id="subjWrap"><label class="lbl">المادة</label>
      <input type="text" id="tSubj" list="tNames" placeholder="مثال: عربي" value="${esc(it ? it.subject : '')}">
      <datalist id="tNames">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist></div>
      <div class="row mt" style="gap:10px">
        <div class="grow"><label class="lbl" style="margin-top:0">المدة (دقيقة)</label><input type="number" inputmode="numeric" id="tMin" value="${it ? it.min : 60}"></div>
        <div class="grow"><label class="lbl" style="margin-top:0">الوقت (اختياري)</label><input type="time" id="tTime" value="${esc(it && it.time || '')}"></div>
      </div>
      <div class="chips mt">${[5, 10, 15, 30, 45, 60, 90, 120].map((m) => `<button class="chip qm" data-m="${m}">${m}</button>`).join('')}</div>
      <div class="row mt" style="gap:8px"><button class="btn gold grow" id="tSave">حفظ</button>${it ? '<button class="btn danger" id="tDel">حذف</button>' : ''}<button class="btn" id="tNo">إلغاء</button></div>`);
    let kind = it ? it.kind : 'study';
    const sync = () => { $('#subjWrap').style.display = kind === 'break' ? 'none' : ''; };
    sync();
    $$('#kSeg .chip').forEach((c) => c.addEventListener('click', () => { kind = c.dataset.k; $$('#kSeg .chip').forEach((x) => x.classList.toggle('on', x === c)); if (kind === 'break' && !it) $('#tMin').value = 5; sync(); }));
    $$('.qm').forEach((c) => c.addEventListener('click', () => { $('#tMin').value = c.dataset.m; }));
    $('#tNo').onclick = closeSheet;
    if ($('#tDel')) $('#tDel').onclick = () => { S().plans[key] = plan(key).filter((x) => x.id !== id); save(); closeSheet(); H.render(); };
    $('#tSave').onclick = () => {
      const min = Math.max(1, parseInt($('#tMin').value) || 0);
      if (!min) return toast('اكتب المدة');
      const o = { kind, subject: kind === 'break' ? '' : $('#tSubj').value.trim(), min, time: $('#tTime').value || '' };
      if (it) Object.assign(it, o); else plan(key).push(Object.assign({ id: newId(), done: false, credited: false }, o));
      if (kind === 'study' && !o.subject) return toast('اكتب اسم المادة');
      save(); closeSheet(); H.render();
    };
  }

  /* ---------- الخطة السريعة ---------- */
  function quickSheet() {
    const names = subjectNames();
    const rank = H.ranking ? H.ranking() : [];
    const hasRank = rank.length > 0;
    openSheet(`<h2 style="margin-top:0">⚡ خطة سريعة لليوم</h2>
      <div class="muted">اكتب كم ساعة بدك تدرس واختار المواد، وبنوزع الوقت مع استراحات.</div>
      <label class="lbl">كم ساعة اليوم؟</label>
      <input type="number" inputmode="decimal" id="qH" value="3" step="0.5">
      <label class="lbl">المواد</label>
      <div class="chips" id="qSubj">${names.map((n) => `<button class="chip on" data-n="${esc(n)}">${esc(n)}</button>`).join('') || '<span class="muted">أضف أسماء المواد بالحاسبة أو اكتبها هون</span>'}</div>
      <input type="text" id="qExtra" class="mt" placeholder="مواد ثانية؟ افصل بينها بفاصلة">
      <div class="row mt" style="gap:10px">
        <div class="grow"><label class="lbl" style="margin-top:0">أقصى مدة جلسة (د)</label><input type="number" inputmode="numeric" id="qBlk" value="50"></div>
        <div class="grow"><label class="lbl" style="margin-top:0">الاستراحة (د)</label><input type="number" inputmode="numeric" id="qBrk" value="10"></div>
      </div>
      ${hasRank ? `<div class="row mt"><div class="grow">وزّع أكثر على المواد الأضعف</div><label class="switch"><input type="checkbox" id="qW" checked><span></span></label></div>` : ''}
      <div class="row mt" style="gap:8px"><button class="btn gold grow" id="qGo">أنشئ الخطة</button><button class="btn" id="qNo">إلغاء</button></div>`);
    $$('#qSubj .chip').forEach((c) => c.addEventListener('click', () => c.classList.toggle('on')));
    $('#qNo').onclick = closeSheet;
    $('#qGo').onclick = () => {
      const subs = $$('#qSubj .chip.on').map((c) => c.dataset.n).concat(($('#qExtra').value || '').split(/[,،]/).map((x) => x.trim()).filter(Boolean));
      const hrs = parseFloat($('#qH').value);
      if (!subs.length) return toast('اختر مادة وحدة على الأقل');
      if (!(hrs > 0)) return toast('اكتب عدد الساعات');
      const blk = Math.max(10, parseInt($('#qBlk').value) || 50), brk = Math.max(0, parseInt($('#qBrk').value) || 0);
      const useW = $('#qW') && $('#qW').checked;
      const total = Math.round(hrs * 60);
      const w = subs.map((n) => { const r = rank.find((x) => x.name === n); return useW && r ? 0.5 + r.priority : 1; });
      const sw = w.reduce((a, b) => a + b, 0);
      let shares = w.map((x) => Math.max(5, Math.round((total * x / sw) / 5) * 5));
      const out = [];
      subs.forEach((n, i) => {
        let left = shares[i];
        while (left > 0) {
          const m = left > blk * 1.4 ? blk : left;       // لا نخلّي فتات صغيرة
          out.push({ id: newId(), kind: 'study', subject: n, min: m, done: false, credited: false, time: '' });
          left -= m;
          if (brk && (left > 0 || i < subs.length - 1)) out.push({ id: newId(), kind: 'break', subject: '', min: brk, done: false, credited: false, time: '' });
        }
      });
      S().plans[dayKey()] = plan(dayKey()).concat(out);
      save(); closeSheet(); sub = 'today'; H.render(); toast('جهزنا يومك ✓');
    };
  }
  H.openQuickPlan = (list) => { // المساعد الدراسي يستدعيها
    const k = dayKey(); const P = plan(k);
    list.forEach((o) => { P.push({ id: newId(), kind: 'study', subject: o.subject, min: o.min, done: false, credited: false, time: '' }); P.push({ id: newId(), kind: 'break', subject: '', min: 5, done: false, credited: false, time: '' }); });
    if (P.length && P[P.length - 1].kind === 'break') P.pop();
    save();
  };

  function fromWeek() {
    const wd = wdayOf(new Date()), list = S().sessions.filter((s) => s.days.indexOf(wd) > -1).sort((a, b) => a.time.localeCompare(b.time));
    if (!list.length) return toast('ما في حصص بالبرنامج الأسبوعي لليوم');
    const P = plan(dayKey());
    list.forEach((s) => P.push({ id: newId(), kind: 'study', subject: s.subject || 'دراسة', min: s.duration || 60, done: false, credited: false, time: s.time }));
    save(); H.render(); toast('انضافت ' + list.length + ' حصص');
  }

  /* ---------- البرنامج الأسبوعي ---------- */
  function viewWeek(b) {
    const goal = S().weeklyGoal || 0, got = H.weekTotal() / 60, pct = goal ? Math.min(100, Math.round(got / goal * 100)) : 0;
    const today = wdayOf(new Date());
    const wkMin = DAY_ORDER.reduce((a, d) => a + S().sessions.filter((s) => s.days.indexOf(d) > -1).reduce((x, s) => x + (s.duration || 0), 0), 0);
    b.innerHTML = `
      <div class="card">
        <div class="row between"><h2 style="margin:0">هدف الأسبوع</h2><button class="btn small" id="gEdit">تعديل</button></div>
        <div class="muted mt">درست <b>${fmt(got)}</b> من <b>${goal}</b> ساعة · البرنامج المخطط: ${hm(wkMin)}</div>
        <div class="bar mt"><i style="width:${pct}%"></i></div>
      </div>
      ${DAY_ORDER.map((d) => {
        const ss = S().sessions.filter((s) => s.days.indexOf(d) > -1).sort((a, c) => a.time.localeCompare(c.time));
        return `<div class="card day ${d === today ? 'today' : ''}">
          <div class="row between"><b>${DAYS[d]}${d === today ? ' <span class="tag">اليوم</span>' : ''}</b><button class="btn small addd" data-d="${d}">+ حصة</button></div>
          ${ss.length ? ss.map((s) => `<div class="listitem" data-id="${s.id}"><div class="ic">${esc(s.time)}</div><div class="grow"><b>${esc(s.subject || 'حصة دراسة')}</b><span class="muted">${hm(s.duration || 60)}${s.before ? ' · تنبيه قبل ' + s.before + ' د' : ''}</span></div>
            <label class="switch"><input type="checkbox" data-id="${s.id}" ${s.on ? 'checked' : ''}><span></span></label></div>`).join('') : '<div class="muted" style="padding:4px 0">يوم فاضي</div>'}
        </div>`;
      }).join('')}`;
    $('#gEdit').onclick = () => {
      openSheet(`<h2 style="margin-top:0">هدف الدراسة الأسبوعي</h2><label class="lbl">كم ساعة بالأسبوع؟</label><input type="number" inputmode="decimal" id="gIn" value="${goal}">
        <div class="row mt" style="gap:8px"><button class="btn gold grow" id="gOk">حفظ</button><button class="btn" id="gNo">إلغاء</button></div>`);
      $('#gNo').onclick = closeSheet;
      $('#gOk').onclick = () => { S().weeklyGoal = Math.max(0, parseFloat($('#gIn').value) || 0); save(); closeSheet(); H.render(); };
    };
    $$('.addd').forEach((x) => x.addEventListener('click', () => sessionSheet(null, +x.dataset.d)));
    $$('.day .listitem .grow').forEach((x) => x.addEventListener('click', () => sessionSheet(+x.parentNode.dataset.id)));
    $$('.day .switch input').forEach((i) => i.addEventListener('change', async () => {
      const s = S().sessions.find((x) => x.id === +i.dataset.id); s.on = i.checked; save();
      if (s.on) await H.needNotif(); H.rescheduleAll();
    }));
  }

  function sessionSheet(id, day) {
    const s = id ? S().sessions.find((x) => x.id === id) : null;
    const names = subjectNames();
    const days = s ? s.days : (day ? [day] : []);
    openSheet(`<h2 style="margin-top:0">${s ? 'تعديل الحصة' : 'حصة دراسة جديدة'}</h2>
      <label class="lbl">المادة</label>
      <input type="text" id="sSubj" list="sNames" placeholder="اسم المادة" value="${esc(s ? s.subject : '')}">
      <datalist id="sNames">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      <label class="lbl">الأيام</label>
      <div class="chips" id="sDays">${DAY_ORDER.map((d) => `<button class="chip ${days.indexOf(d) > -1 ? 'on' : ''}" data-d="${d}">${DAYS[d]}</button>`).join('')}</div>
      <div class="row mt" style="gap:10px">
        <div class="grow"><label class="lbl" style="margin-top:0">الوقت</label><input type="time" id="sTime" value="${s ? s.time : '17:00'}"></div>
        <div class="grow"><label class="lbl" style="margin-top:0">المدة (دقيقة)</label><input type="number" inputmode="numeric" id="sDur" value="${s ? s.duration : 60}"></div>
      </div>
      <label class="lbl">التنبيه قبل الحصة</label>
      <select id="sBefore">${[[0, 'وقت الحصة بالضبط'], [5, 'قبل 5 دقائق'], [10, 'قبل 10 دقائق'], [15, 'قبل 15 دقيقة'], [30, 'قبل 30 دقيقة'], [60, 'قبل ساعة']].map((o) => `<option value="${o[0]}" ${(s ? s.before : 10) === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select>
      <div class="row mt" style="gap:8px"><button class="btn gold grow" id="sSave">حفظ</button>${s ? '<button class="btn danger" id="sDel">حذف</button>' : ''}<button class="btn" id="sCancel">إلغاء</button></div>`);
    $$('#sDays .chip').forEach((c) => c.addEventListener('click', () => c.classList.toggle('on')));
    $('#sCancel').onclick = closeSheet;
    if ($('#sDel')) $('#sDel').onclick = () => { S().sessions = S().sessions.filter((x) => x.id !== id); save(); closeSheet(); H.rescheduleAll(); H.render(); };
    $('#sSave').onclick = async () => {
      const dd = $$('#sDays .chip.on').map((c) => +c.dataset.d);
      if (!dd.length) return toast('اختر يوم واحد على الأقل');
      if (!$('#sTime').value) return toast('اختر الوقت');
      const o = { subject: $('#sSubj').value.trim(), days: dd, time: $('#sTime').value, duration: parseInt($('#sDur').value) || 60, before: parseInt($('#sBefore').value) || 0 };
      if (s) Object.assign(s, o); else S().sessions.push(Object.assign({ id: newId(), on: true }, o));
      save(); closeSheet(); await H.needNotif(); H.rescheduleAll(); H.render(); toast('انحفظت الحصة');
    };
  }

  /* ---------- شاشة المؤقت ---------- */
  function viewTimer(b) {
    const names = subjectNames(), t = T(), P = S().pomo;
    const lastSubj = (t && t.subject) || S().lastSubj || '';
    b.innerHTML = `
      <div class="card timer">
        <h2>مؤقت الدراسة</h2>
        <span class="mode" id="tmMode"></span>
        <div class="ring">
          <svg viewBox="0 0 190 190"><circle class="bg" cx="95" cy="95" r="80"/><circle class="fg" id="tmFg" cx="95" cy="95" r="80"/></svg>
          <div class="inner"><div class="time" id="tmTime">25:00</div></div>
        </div>
        <div class="muted" style="margin-bottom:8px">المؤقت يكمل بالخلفية وبيبعتلك تنبيه لما يخلص 🔔</div>
        <div class="row" style="justify-content:center;gap:8px">
          <button class="btn gold" id="tmStart" style="min-width:130px">ابدأ</button>
          <button class="btn" id="tmStop">إنهاء</button>
          <button class="btn" id="tmSkip">${t && t.kind === 'rest' ? 'تخطي' : '☕ استراحة'}</button>
        </div>
        ${t ? '' : `
        <label class="lbl">المادة</label>
        <input type="text" id="tmSubj" list="tmNames" placeholder="شو عم تدرس؟" value="${esc(lastSubj)}">
        <datalist id="tmNames">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
        <div class="row mt" style="gap:10px">
          <div class="grow"><label class="lbl" style="margin-top:0">دقائق التركيز</label><input type="number" inputmode="numeric" id="tmWork" value="${P.work}"></div>
          <div class="grow"><label class="lbl" style="margin-top:0">دقائق الاستراحة</label><input type="number" inputmode="numeric" id="tmRest" value="${P.rest}"></div>
        </div>
        <div class="chips mt">${[15, 25, 45, 60, 90, 120].map((m) => `<button class="chip pm" data-m="${m}">${m} د</button>`).join('')}</div>`}
        <div class="muted mt" id="tmDone"></div>
      </div>`;
    const readDur = () => {
      const w = Math.max(1, parseInt($('#tmWork').value) || 25), r = Math.max(1, parseInt($('#tmRest').value) || 5);
      P.work = w; P.rest = r; save(); return { w, r };
    };
    $('#tmStart').onclick = () => {
      const cur = T();
      if (cur) { cur.endAt ? pauseTimer() : resumeTimer(); return; }
      const d = readDur(), subj = ($('#tmSubj').value || '').trim();
      S().lastSubj = subj; startTimer('work', subj, d.w, null); H.render();
    };
    $('#tmStop').onclick = () => {
      if (!T()) return;
      if (T().kind === 'work' && (T().total - timerLeft()) >= 60) { stopTimer(true); } else stopTimer(false);
    };
    $('#tmSkip').onclick = () => {
      const cur = T();
      if (cur && cur.kind === 'rest') { stopTimer(false); return; }
      if (cur) stopTimer(true);
      startTimer('rest', '', S().pomo.rest, null).then(() => H.render());
    };
    $$('.pm').forEach((c) => c.addEventListener('click', () => { $('#tmWork').value = c.dataset.m; }));
    ['#tmWork', '#tmRest'].forEach((q) => { if ($(q)) $(q).addEventListener('change', readDur); });
  }

  H.onStart = () => { tick(); if (H.cloudStart) H.cloudStart(); };
})();
