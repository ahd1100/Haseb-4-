/* إنجازاتي وشهاداتي */
(function () {
  'use strict';
  const H = window.HM; if (!H) return;
  const { $, $$, esc, fmt, toast, openSheet, closeSheet, save } = H;
  const S = () => H.S;

  const hs = () => S().history;
  const bestTotal = () => hs().reduce((m, r) => Math.max(m, r.total), H.compute().total || 0);
  const improved = () => { const a = hs().slice().sort((x, y) => x.ts - y.ts); for (let i = 1; i < a.length; i++) if (a[i].total - a[i - 1].total > 1) return true; return false; };
  const fullDay = () => Object.keys(S().plans).some((k) => { const st = S().plans[k].filter((x) => x.kind === 'study'); return st.length >= 2 && st.every((x) => x.done); });

  const LIST = [
    ['first', '🌱', 'البداية', 'احفظ أول نتيجة', () => hs().length >= 1],
    ['save5', '📚', 'متابع', 'احفظ 5 نتائج', () => hs().length >= 5],
    ['top90', '🥇', 'متفوق', 'معدل 90% أو أكثر', () => bestTotal() >= 90],
    ['nofail', '🛡️', 'بدون رسوب', 'نتيجة محفوظة بدون أي مادة راسبة', () => hs().some((r) => r.subjects.length && r.subjects.every((s) => !s.fail))],
    ['improve', '🚀', 'تحسّن', 'ارفع معدلك عن النتيجة السابقة', improved],
    ['perfect', '💯', 'علامة كاملة', 'خذ 100% بمادة', () => hs().some((r) => r.subjects.some((s) => s.p >= 100))],
    ['h1', '⏱️', 'ساعة تركيز', 'ادرس ساعة بالمجموع', () => H.totalMinutes() >= 60],
    ['h10', '🔥', '10 ساعات', 'ادرس 10 ساعات بالمجموع', () => H.totalMinutes() >= 600],
    ['h50', '🏔️', '50 ساعة', 'ادرس 50 ساعة بالمجموع', () => H.totalMinutes() >= 3000],
    ['s3', '📅', '3 أيام متتالية', 'ادرس 3 أيام ورا بعض', () => H.streak() >= 3],
    ['s7', '🗓️', 'أسبوع كامل', 'ادرس 7 أيام ورا بعض', () => H.streak() >= 7],
    ['p10', '🍅', '10 جلسات', 'أكمل 10 جلسات بالمؤقت', () => (S().pomo.total || 0) >= 10],
    ['day', '✅', 'يوم مكتمل', 'خلّص كل مهام دراسة يوم كامل (مهمتين أو أكثر)', fullDay]
  ];

  H.checkAch = function () {
    const fresh = [];
    LIST.forEach((a) => { if (!S().ach[a[0]]) { let ok = false; try { ok = a[4](); } catch (e) { /* ignore */ } if (ok) { S().ach[a[0]] = Date.now(); fresh.push(a); } } });
    if (fresh.length) {
      save();
      setTimeout(() => { H.sound('ach'); toast('🏆 إنجاز جديد: ' + fresh[0][2]); }, 900);
      if (H.getTab() === 'more') H.render();
    }
  };

  /* ---------- الصفحة ---------- */
  function viewAch(v) {
    H.checkAch();
    const got = LIST.filter((a) => S().ach[a[0]]).length;
    const mins = H.totalMinutes();
    const certs = certList();
    v.innerHTML = `
      <div class="card hero" style="padding:14px"><div class="muted">إنجازاتك</div><div class="big" style="font-size:44px">${got}<span style="font-size:20px;color:var(--muted)"> / ${LIST.length}</span></div></div>
      <div class="stats">
        <div><b>${H.hm(mins)}</b><span>وقت الدراسة</span></div>
        <div><b>${H.streak()}</b><span>أيام متتالية</span></div>
        <div><b>${hs().length}</b><span>نتائج محفوظة</span></div>
        <div><b>${S().pomo.total || 0}</b><span>جلسات مؤقت</span></div>
      </div>
      <div class="card"><h2>🏆 الأوسمة</h2><div class="achgrid">${LIST.map((a) => {
        const on = S().ach[a[0]];
        return `<div class="ach ${on ? 'on' : ''}"><div class="ico">${on ? a[1] : '🔒'}</div><b>${esc(a[2])}</b><span>${esc(a[3])}</span></div>`;
      }).join('')}</div></div>
      <div class="card"><h2>📜 شهاداتي</h2><div class="muted">الشهادات بتنفتح لما تحقق شروطها، وبتقدر تشاركها كصورة.</div>
        <div class="mt">${certs.map((c) => `<div class="listitem ${c.ok ? '' : 'locked'}"><div class="ic">${c.icon}</div><div class="grow"><b>${esc(c.title)}</b><span class="muted">${esc(c.ok ? c.desc : c.need)}</span></div>
          <button class="btn small ${c.ok ? 'gold' : ''} cert" data-k="${c.k}" ${c.ok ? '' : 'disabled'}>${c.ok ? 'عرض' : '🔒'}</button></div>`).join('')}</div></div>`;
    $$('.cert').forEach((b) => b.addEventListener('click', () => certSheet(b.dataset.k)));
  }
  H.more.ach = ['إنجازاتي وشهاداتي', '🏆', 'أوسمتك وشهاداتك', viewAch];

  function certList() {
    const best = bestTotal();
    return [
      { k: 'excel', icon: '🥇', title: 'شهادة تفوق', ok: best >= 85, desc: 'لأفضل معدل: ' + fmt(best) + '%', need: 'تحتاج معدل 85% أو أكثر', line: 'لتحقيقه معدلاً قدره ' + fmt(best) + '%' },
      { k: 'improve', icon: '🚀', title: 'شهادة تحسّن', ok: !!S().ach.improve, desc: 'لتحسّن نتائجك', need: 'ارفع معدلك عن نتيجة سابقة محفوظة', line: 'لتحسّن ملحوظ في نتائجه الدراسية' },
      { k: 'commit', icon: '🔥', title: 'شهادة التزام', ok: !!(S().ach.s3 || S().ach.h10), desc: 'لالتزامك بالدراسة (' + H.hm(H.totalMinutes()) + ')', need: 'ادرس 3 أيام متتالية أو 10 ساعات', line: 'لالتزامه بالدراسة المنتظمة (' + H.hm(H.totalMinutes()) + ')' }
    ];
  }

  /* ---------- رسم الشهادة ---------- */
  async function drawCert(c, name) {
    try { await document.fonts.load('700 40px Tajawal'); await document.fonts.load('400 30px Tajawal'); } catch (e) { /* ignore */ }
    const W = 1200, Hh = 850, cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
    const x = cv.getContext('2d');
    const g = x.createLinearGradient(0, 0, W, Hh); g.addColorStop(0, '#0A1326'); g.addColorStop(1, '#16213F');
    x.fillStyle = g; x.fillRect(0, 0, W, Hh);
    x.strokeStyle = '#E8B84B'; x.lineWidth = 8; x.strokeRect(40, 40, W - 80, Hh - 80);
    x.lineWidth = 2; x.strokeRect(62, 62, W - 124, Hh - 124);
    x.direction = 'rtl'; x.textAlign = 'center';
    const T = (t, y, size, col, w) => { x.font = (w || 700) + ' ' + size + 'px Tajawal, sans-serif'; x.fillStyle = col; x.fillText(t, W / 2, y); };
    x.font = '120px sans-serif'; x.fillStyle = '#E8B84B'; x.fillText(c.icon, W / 2, 200);
    T('شهادة تقدير', 290, 78, '#F3D27A');
    T(c.title, 350, 40, '#C9D3EA', 500);
    T('تُمنح هذه الشهادة إلى', 430, 32, '#C9D3EA', 400);
    T(name || 'الطالب المجتهد', 520, 84, '#FFFFFF');
    x.strokeStyle = '#E8B84B'; x.lineWidth = 2; x.beginPath(); x.moveTo(380, 548); x.lineTo(820, 548); x.stroke();
    T(c.line, 620, 36, '#E8EEFF', 500);
    T('نتمنى لك دوام التفوق والنجاح', 690, 30, '#C9D3EA', 400);
    T(new Date().toLocaleDateString('ar-u-nu-latn', { year: 'numeric', month: 'long', day: 'numeric' }), 770, 26, '#8EA0C8', 400);
    T('حاسب المعدلات — Horizon Myth Studio', 808, 22, '#8EA0C8', 400);
    return cv;
  }

  async function certSheet(k) {
    const c = certList().find((z) => z.k === k); if (!c || !c.ok) return;
    openSheet(`<h2 style="margin-top:0">${esc(c.title)}</h2>
      <label class="lbl">الاسم على الشهادة</label><input type="text" id="cName" placeholder="اكتب اسمك" value="${esc(S().certName || '')}">
      <div class="certprev mt" id="cPrev"><div class="empty">...</div></div>
      <div class="row mt" style="gap:8px"><button class="btn gold grow" id="cShare">مشاركة / حفظ</button><button class="btn" id="cClose">إغلاق</button></div>`);
    let cv = null, t;
    const redraw = async () => {
      cv = await drawCert(c, ($('#cName') || {}).value && $('#cName').value.trim());
      const p = $('#cPrev'); if (!p) return;
      p.innerHTML = ''; cv.style.width = '100%'; cv.style.height = 'auto'; cv.style.borderRadius = '10px'; p.appendChild(cv);
    };
    redraw();
    $('#cName').addEventListener('input', () => { S().certName = $('#cName').value.trim(); save(); clearTimeout(t); t = setTimeout(redraw, 250); });
    $('#cClose').onclick = closeSheet;
    $('#cShare').onclick = async () => {
      if (!cv) return;
      const data = cv.toDataURL('image/png'), b64 = data.split(',')[1];
      try {
        const P = window.Capacitor && Capacitor.Plugins;
        if (P && P.Filesystem && P.Share && Capacitor.isNativePlatform()) {
          const f = await P.Filesystem.writeFile({ path: 'certificate-' + k + '.png', data: b64, directory: 'CACHE' });
          await P.Share.share({ title: c.title, text: c.title + ' — حاسب المعدلات', url: f.uri, dialogTitle: 'مشاركة الشهادة' });
          return;
        }
      } catch (e) { if (e && /cancel/i.test(String(e.message || e))) return; }
      const a = document.createElement('a'); a.href = data; a.download = 'certificate-' + k + '.png';
      document.body.appendChild(a); a.click(); a.remove();
      toast('اضغط مطولاً على الصورة لحفظها إذا ما انحفظت');
    };
  }
})();
