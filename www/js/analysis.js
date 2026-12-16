/* المساعد الدراسي + محلل الأداء */
(function () {
  'use strict';
  const H = window.HM; if (!H) return;
  const { $, $$, esc, fmt, toast, openSheet, closeSheet, save } = H;
  const S = () => H.S;
  let target = 0; // 0 = تلقائي

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  /* ---------- ترتيب المواد حسب الأولوية ---------- */
  H.ranking = function () {
    const out = [], now = Date.now();
    S().subjects.forEach((s, i) => {
      const p = H.subjPct(s); if (p == null) return;
      const name = H.subjName(s, i), fail = H.isFail(s);
      let pr = (100 - p) / 100 + (fail ? 0.4 : 0);
      let why = fail ? 'راسب فيها' : p < S().settings.threshold ? 'تحت مستوى التركيز (' + S().settings.threshold + '%)' : 'مستواك فيها جيد';
      const ex = S().events.filter((e) => e.type === 'exam' && e.title && (e.title.indexOf(name) > -1) && new Date(e.date).getTime() > now)
        .sort((a, b) => new Date(a.date) - new Date(b.date))[0];
      if (ex) {
        const days = (new Date(ex.date).getTime() - now) / 86400000;
        if (days <= 14) { pr += 0.3; why += ' · امتحانها بعد ' + Math.max(1, Math.ceil(days)) + ' يوم'; }
      }
      const rec = H.subjectMinutes(name, 14);
      if (rec < 60 && p < 90) { pr += 0.1; why += ' · ما درستها مؤخراً'; }
      out.push({ name, pct: p, fail, priority: clamp(pr, 0, 1.5), why, min: Math.round((40 + clamp(pr, 0, 1.2) * 50) / 5) * 5 });
    });
    return out.sort((a, b) => b.priority - a.priority);
  };

  /* ---------- مساعدات التحليل ---------- */
  const hist = () => S().history.slice().sort((a, b) => a.ts - b.ts);
  function nearestDeadline() {
    const now = Date.now(); let best = null;
    S().events.forEach((e) => { const t = new Date(e.date).getTime(); if (t > now && (!best || t < best.t)) best = { t, title: e.title }; });
    if (S().results.date) { const t = new Date(S().results.date).getTime(); if (t > now && (!best || t < best.t)) best = { t, title: 'موعد النتائج' }; }
    return best;
  }
  function chart(list) {
    const W = 300, Hh = 120, pad = 14;
    const pts = list.map((r, i) => [list.length === 1 ? W / 2 : pad + (i * (W - 2 * pad)) / (list.length - 1), pad + (1 - clamp(r.total, 0, 100) / 100) * (Hh - 2 * pad), r]);
    const th = S().settings.threshold, ty = pad + (1 - th / 100) * (Hh - 2 * pad);
    return `<svg viewBox="0 0 ${W} ${Hh}" class="trend" role="img" aria-label="تطور معدلك">
      <line x1="${pad}" x2="${W - pad}" y1="${ty}" y2="${ty}" stroke="var(--line)" stroke-dasharray="4 4"/>
      <text x="${W - pad}" y="${ty - 3}" text-anchor="end" font-size="9" fill="var(--muted)">${th}%</text>
      <polyline fill="none" stroke="var(--gold)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${pts.map((p) => p[0] + ',' + p[1]).join(' ')}"/>
      ${pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="var(--gold2)"/><text x="${p[0]}" y="${p[1] - 8}" text-anchor="middle" font-size="10" fill="var(--text2)">${fmt(p[2].total, 0)}</text>`).join('')}
    </svg>`;
  }

  function viewAnalysis(v) {
    const rank = H.ranking(), c = H.compute(), hs = hist();
    v.innerHTML = assistantCard(rank) + analyzerCard(rank, c, hs) + savedCard(hs);
    const q = $('#asPlan');
    if (q) q.onclick = () => {
      H.openQuickPlan(rank.slice(0, 3).map((r) => ({ subject: r.name, min: r.min })));
      toast('انضافت للائحة مهام اليوم'); H.go('study');
    };
    $$('.tgt').forEach((b) => b.addEventListener('click', () => { target = +b.dataset.t; H.render(); }));
    $$('.hdel').forEach((b) => b.addEventListener('click', () => { S().history = S().history.filter((x) => x.id !== +b.dataset.id); save(); H.render(); }));
    if ($('#goCalc')) $('#goCalc').onclick = () => H.go('calc');
    $$('.goCalc').forEach((b) => b.addEventListener('click', () => H.go('calc')));
  }
  H.views.analysis = viewAnalysis;

  /* ---------- المساعد الدراسي ---------- */
  function assistantCard(rank) {
    if (!rank.length) {
      return `<div class="card"><h2>🧭 المساعد الدراسي</h2><div class="empty">اكتب علاماتك بالحاسبة وبقترح عليك أي مادة تبدأ فيها.<br><button class="btn small gold goCalc" style="margin-top:10px">روح للحاسبة</button></div></div>`;
    }
    const top = rank[0];
    return `<div class="card">
      <h2>🧭 المساعد الدراسي</h2>
      <div class="assist-top"><span class="muted">ابدأ بـ</span><b>${esc(top.name)}</b><span class="muted">${esc(top.why)} · حوالي ${H.hm(top.min)}</span></div>
      <div class="mt">${rank.map((r, i) => `<div class="rk"><span class="n">${i + 1}</span><div class="grow"><b>${esc(r.name)}</b><span class="muted">${fmt(r.pct, 0)}% · ${esc(r.why)}</span></div>
        <div class="pbar"><i style="width:${clamp(r.priority / 1.2 * 100, 8, 100)}%;background:${r.priority > 0.6 ? 'var(--bad)' : r.priority > 0.35 ? 'var(--warn)' : 'var(--good)'}"></i></div></div>`).join('')}</div>
      <button class="btn gold block mt" id="asPlan">أضف خطة اليوم من هالاقتراح</button>
    </div>`;
  }

  /* ---------- محلل الأداء ---------- */
  function analyzerCard(rank, c, hs) {
    const hpp = S().settings.hpp || 2;
    const cur = hs.length ? hs[hs.length - 1].total : c.total;
    let h = '<div class="card"><h2>📈 محلل الأداء</h2>';
    if (cur == null) return h + '<div class="empty">ما في بيانات بعد. اكتب علاماتك واضغط «حفظ النتيجة» كل ما جاك اختبار، وبحلل لك تقدمك.<br><button class="btn small gold goCalc" style="margin-top:10px">روح للحاسبة</button></div></div>';

    // الاتجاه
    if (hs.length >= 2) {
      const a = hs[hs.length - 2], b = hs[hs.length - 1], d = b.total - a.total;
      const first = hs[0], overall = b.total - first.total;
      const st = d > 1 ? ['good', '📈 عم تتحسن', 'بزيادة ' + fmt(d) + '% عن النتيجة السابقة'] : d < -1 ? ['bad', '📉 عم تتراجع', 'بنقص ' + fmt(-d) + '% عن النتيجة السابقة'] : ['warn', '➖ ثابت تقريباً', 'تغيّر بسيط عن النتيجة السابقة'];
      h += `<div class="verdict ${st[0]}"><b>${st[1]}</b><span>${st[2]}</span></div>`;
      if (hs.length > 2) h += `<div class="muted">من أول نتيجة: ${overall >= 0 ? '+' : ''}${fmt(overall)}%</div>`;
      h += chart(hs.slice(-8));
      // تغيّر كل مادة
      const rows = [];
      b.subjects.forEach((s) => { const o = a.subjects.find((x) => x.n === s.n); if (o) rows.push({ n: s.n, d: s.p - o.p }); });
      if (rows.length) h += `<div class="chips mt">${rows.map((r) => `<span class="chip ${r.d > 1 ? '' : r.d < -1 ? 'fail' : ''}">${esc(r.n)} ${r.d > 0 ? '▲' : r.d < 0 ? '▼' : '='} ${fmt(Math.abs(r.d), 0)}%</span>`).join('')}</div>`;
    } else {
      h += `<div class="muted">محفوظ عندك ${hs.length} نتيجة. احفظ نتيجة ثانية بعد الاختبار القادم وبقلك إذا عم تتحسن أو تتراجع.</div>`;
      if (hs.length === 1) h += chart(hs);
    }

    // كم ساعة لازم؟
    const auto = cur >= 85 ? 90 : cur >= 70 ? 85 : 70;
    const tg = target || Math.max(auto, S().settings.threshold);
    const gap = Math.max(0, tg - cur);
    const hours = gap * hpp;
    h += `<h3 class="mt">كم ساعة لازم أدرس؟</h3>
      <div class="muted">الهدف:</div>
      <div class="chips" style="margin:6px 0">${[70, 80, 90, 95].map((t) => `<button class="chip tgt ${tg === t ? 'on' : ''}" data-t="${t}">${t}%</button>`).join('')}</div>`;
    if (gap <= 0) {
      h += `<div class="verdict good"><b>🎉 وصلت للهدف</b><span>معدلك ${fmt(cur)}% — حافظ على دراستك المنتظمة.</span></div>`;
    } else {
      h += `<div class="verdict"><b>≈ ${H.hm(hours * 60)} إضافية</b><span>لترفع معدلك من ${fmt(cur)}% إلى ${tg}%</span></div>`;
      const dl = nearestDeadline();
      if (dl) {
        const days = Math.max(1, Math.ceil((dl.t - Date.now()) / 86400000));
        const perDay = hours * 60 / days;
        h += `<div class="muted">أقرب موعد: ${esc(dl.title)} بعد ${days} يوم → حوالي <b>${H.hm(perDay)}</b> باليوم.</div>`;
      }
      const wk = H.weekTotal();
      h += `<div class="muted">دراستك هالأسبوع: <b>${H.hm(wk)}</b>${S().weeklyGoal ? ' من هدفك ' + S().weeklyGoal + ' ساعة' : ''}.</div>`;
      const weak = rank.filter((r) => r.pct < tg).slice(0, 4);
      if (weak.length) h += `<div class="mt muted">التركيز الأكبر على:</div><div class="chips" style="margin-top:6px">${weak.map((r) => `<span class="chip focus">${esc(r.name)} · ${fmt(r.pct, 0)}%</span>`).join('')}</div>`;
    }
    h += `<div class="note-s">⚠️ هذا تقدير تقريبي (حوالي ${hpp} ساعة تركيز لكل 1% تحسّن). نتيجتك الفعلية بتختلف حسب طريقة دراستك. بتقدر تعدّل الرقم من الإعدادات.</div>`;
    return h + '</div>';
  }

  /* ---------- النتائج المحفوظة ---------- */
  function savedCard(hs) {
    if (!hs.length) return '';
    return `<div class="card"><h2>🗂 النتائج المحفوظة</h2>${hs.slice().reverse().map((r) =>
      `<div class="listitem"><div class="ic">${fmt(r.total, 0)}%</div><div class="grow"><b>${esc(r.name)}</b><span class="muted">${new Date(r.ts).toLocaleDateString('ar-u-nu-latn')} · ${r.subjects.length} مواد</span></div><button class="btn small danger hdel" data-id="${r.id}">حذف</button></div>`).join('')}</div>`;
  }
})();
