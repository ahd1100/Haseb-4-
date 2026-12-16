/* الحساب + المزامنة. بدون إعداد Firebase: حساب محلي فقط. معه: غوغل + إيميل + مزامنة Firestore */
(function () {
  'use strict';
  const H = window.HM; if (!H) return;
  const { $, $$, esc, toast, openSheet, closeSheet, save } = H;
  const S = () => H.S;
  const KEY = 'hasib_almuadalat_v1', STAT = 'hm_sync_stat';
  const CFG = window.HM_CONFIG || {}, NATIVE = window.HM_NATIVE || {};

  const FA = () => { try { return window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform() && Capacitor.Plugins && Capacitor.Plugins.FirebaseAuthentication; } catch (e) { return null; } };
  const cloudReady = () => !!(NATIVE.google && CFG.projectId && FA());
  const signedIn = () => !!(S().cloud && S().cloud.uid);

  async function sha(str) {
    try {
      const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
      return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');
    } catch (e) { let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0; return 'x' + h; }
  }

  let status = ''; try { status = localStorage.getItem(STAT) || ''; } catch (e) { /* ignore */ }
  function setStatus(t) { status = t; try { localStorage.setItem(STAT, t); } catch (e) { /* ignore */ } const el = $('#syncStat'); if (el) el.textContent = t; }
  const nowTxt = () => new Date().toLocaleTimeString('ar-u-nu-latn', { hour: '2-digit', minute: '2-digit' });

  /* ---------- Firestore REST ---------- */
  const docUrl = (uid) => 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(CFG.projectId) + '/databases/(default)/documents/users/' + encodeURIComponent(uid);
  async function token() { const r = await FA().getIdToken({ forceRefresh: false }); return r.token; }
  async function remoteGet() {
    const r = await fetch(docUrl(S().cloud.uid), { headers: { Authorization: 'Bearer ' + (await token()) } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error('GET ' + r.status);
    const j = await r.json(), f = j.fields || {};
    if (!f.data) return null;
    return { data: JSON.parse(f.data.stringValue), updatedAt: parseInt((f.updatedAt && f.updatedAt.integerValue) || '0', 10) };
  }
  function payload() {
    const o = JSON.parse(JSON.stringify(S()));
    ['account', 'cloud', 'session', 'timer'].forEach((k) => delete o[k]);
    return o;
  }
  async function remotePut() {
    const body = { fields: { data: { stringValue: JSON.stringify(payload()) }, updatedAt: { integerValue: String(S().updatedAt || Date.now()) } } };
    const r = await fetch(docUrl(S().cloud.uid) + '?updateMask.fieldPaths=data&updateMask.fieldPaths=updatedAt', {
      method: 'PATCH', headers: { Authorization: 'Bearer ' + (await token()), 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    if (!r.ok) throw new Error('PUT ' + r.status);
  }

  function applyRemote(rem) {
    const keep = { account: S().account, cloud: S().cloud, session: S().session, timer: S().timer };
    H.reload(Object.assign({}, rem.data, keep));
    S().updatedAt = rem.updatedAt;
    try { localStorage.setItem(KEY, JSON.stringify(S())); } catch (e) { /* ignore */ }
    H.applyTheme(); H.rescheduleAll(); H.render();
  }
  const hasLocalData = () => {
    const s = S();
    return s.subjects.some((x) => x.name || x.score !== '') || s.history.length || s.sessions.length || s.events.length || Object.keys(s.log).length || Object.keys(s.plans).length;
  };

  let busy = false;
  async function syncNow(manual) {
    if (!cloudReady() || !signedIn() || busy) return;
    busy = true; setStatus('جاري المزامنة...');
    try {
      const rem = await remoteGet();
      if (!rem) { await remotePut(); setStatus('تمت المزامنة ' + nowTxt()); }
      else if (rem.updatedAt > (S().updatedAt || 0) + 500) { applyRemote(rem); setStatus('تم تحميل بياناتك من الحساب ' + nowTxt()); if (manual) toast('انحدّثت بياناتك من الحساب'); }
      else if ((S().updatedAt || 0) > rem.updatedAt + 500) { await remotePut(); setStatus('تمت المزامنة ' + nowTxt()); if (manual) toast('انرفعت بياناتك ✓'); }
      else setStatus('كل شي محدّث ' + nowTxt());
    } catch (e) { setStatus('تعذّرت المزامنة (تأكد من الإنترنت وإعدادات Firestore)'); }
    busy = false;
  }

  let pushT;
  H.afterSave = function () {
    if (!cloudReady() || !signedIn()) return;
    clearTimeout(pushT);
    pushT = setTimeout(async () => {
      if (busy) return; busy = true;
      try { await remotePut(); setStatus('تمت المزامنة ' + nowTxt()); } catch (e) { setStatus('تعذّرت المزامنة'); }
      busy = false;
    }, 4000);
  };
  H.cloudStart = () => { syncNow(false); };
  H.cloudResume = () => { syncNow(false); };

  /* ---------- الدخول ---------- */
  async function afterLogin(user) {
    const name = user.displayName || (user.email || '').split('@')[0] || 'مستخدم';
    S().cloud = { uid: user.uid, email: user.email || '' };
    S().account = { name, email: user.email || '', hash: '', cloud: true };
    S().session = 'user'; save();
    closeSheet(); setStatus('جاري فحص بيانات حسابك...');
    try {
      const rem = await remoteGet();
      if (!rem) { await remotePut(); setStatus('تمت المزامنة ' + nowTxt()); toast('أهلاً ' + name + ' — انحفظت بياناتك بالحساب'); }
      else if (!hasLocalData()) { applyRemote(rem); toast('رجعنا بياناتك من الحساب ✓'); }
      else chooseSheet(rem);
    } catch (e) { setStatus('تعذّرت المزامنة (راجع إعداد Firestore)'); toast('سجّلت دخولك لكن تعذّرت المزامنة'); }
    H.render();
  }
  function chooseSheet(rem) {
    openSheet(`<h2 style="margin-top:0">لقينا بيانات بحسابك</h2>
      <div class="muted">عندك بيانات على هالجهاز وبيانات محفوظة بالحساب. شو بدك تعتمد؟</div>
      <button class="btn gold block mt" id="cRes">استرجاع بيانات الحساب</button>
      <div class="muted" style="font-size:12px;margin:4px 0 0">بتستبدل بيانات هالجهاز ببيانات الحساب.</div>
      <button class="btn block mt" id="cUp">رفع بيانات هالجهاز</button>
      <div class="muted" style="font-size:12px;margin:4px 0 0">بتستبدل بيانات الحساب ببيانات هالجهاز.</div>`);
    $('#cRes').onclick = () => { closeSheet(); applyRemote(rem); setStatus('تم تحميل بياناتك من الحساب ' + nowTxt()); toast('انسترجعت بياناتك ✓'); };
    $('#cUp').onclick = async () => { closeSheet(); S().updatedAt = Date.now(); save(); try { await remotePut(); setStatus('تمت المزامنة ' + nowTxt()); toast('انرفعت بيانات الجهاز ✓'); } catch (e) { setStatus('تعذّرت المزامنة'); } H.render(); };
  }
  const errTxt = (e) => {
    const m = String((e && (e.message || e.code)) || e);
    if (/cancel/i.test(m)) return '';
    if (/password|credential|invalid|wrong/i.test(m)) return 'الإيميل أو كلمة السر غلط';
    if (/already|in-use/i.test(m)) return 'هالإيميل مسجّل من قبل';
    if (/network/i.test(m)) return 'ما في اتصال بالإنترنت';
    return 'ما زبط الدخول: ' + m.slice(0, 80);
  };
  async function googleLogin() {
    try { const r = await FA().signInWithGoogle(); await afterLogin(r.user); } catch (e) { const t = errTxt(e); if (t) toast(t); }
  }
  function emailSheet() {
    openSheet(`<h2 style="margin-top:0">الدخول بالإيميل</h2>
      <label class="lbl">الإيميل</label><input type="email" id="eMail" dir="ltr">
      <label class="lbl">كلمة السر (6 أحرف على الأقل)</label><input type="password" id="ePass">
      <div class="row mt" style="gap:8px"><button class="btn gold grow" id="eIn">دخول</button><button class="btn grow" id="eNew">حساب جديد</button></div>
      <button class="btn block mt" id="eForgot">نسيت كلمة السر</button>`);
    const vals = () => [$('#eMail').value.trim(), $('#ePass').value];
    $('#eIn').onclick = async () => { const [m, p] = vals(); try { const r = await FA().signInWithEmailAndPassword({ email: m, password: p }); await afterLogin(r.user); } catch (e) { toast(errTxt(e)); } };
    $('#eNew').onclick = async () => { const [m, p] = vals(); if (p.length < 6) return toast('كلمة السر قصيرة'); try { const r = await FA().createUserWithEmailAndPassword({ email: m, password: p }); await afterLogin(r.user); } catch (e) { toast(errTxt(e)); } };
    $('#eForgot').onclick = async () => { const [m] = vals(); if (!m) return toast('اكتب الإيميل أولاً'); try { await FA().sendPasswordResetEmail({ email: m }); toast('بعتنا رابط إعادة التعيين لإيميلك'); } catch (e) { toast(errTxt(e)); } };
  }
  async function logout() {
    if (signedIn()) {
      if (S().updatedAt) { try { await remotePut(); } catch (e) { /* ignore */ } }
      try { await FA().signOut(); } catch (e) { /* ignore */ }
      S().cloud = null; S().account = null;
    }
    S().session = 'guest'; save(); setStatus(''); H.render(); toast('رجعت كضيف');
  }

  /* ---------- حساب محلي (بدون Firebase) ---------- */
  function signupSheet() {
    openSheet(`<h2 style="margin-top:0">إنشاء حساب</h2>
      <label class="lbl">الاسم</label><input type="text" id="aName">
      <label class="lbl">الإيميل</label><input type="email" id="aMail" dir="ltr">
      <label class="lbl">كلمة السر (4 أحرف على الأقل)</label><input type="password" id="aPass">
      <div class="note mt">هذا حساب محلي محفوظ على هاتفك فقط. المزامنة بين الأجهزة وحساب غوغل بيشتغلوا لما يُربط التطبيق بمشروع Firebase (شوف FIREBASE_SETUP.md).</div>
      <div class="row mt" style="gap:8px"><button class="btn gold grow" id="aOk">إنشاء</button><button class="btn" id="aNo">إلغاء</button></div>`);
    $('#aNo').onclick = closeSheet;
    $('#aOk').onclick = async () => {
      const name = $('#aName').value.trim(), mail = $('#aMail').value.trim(), pass = $('#aPass').value;
      if (!name) return toast('اكتب اسمك');
      if (!/^\S+@\S+\.\S+$/.test(mail)) return toast('الإيميل غير صحيح');
      if (pass.length < 4) return toast('كلمة السر قصيرة');
      S().account = { name, email: mail.toLowerCase(), hash: await sha(mail.toLowerCase() + ':' + pass) };
      S().session = 'user'; save(); H.render(); toast('أهلاً ' + name);
    };
  }
  function loginSheet() {
    openSheet(`<h2 style="margin-top:0">تسجيل الدخول</h2>
      <label class="lbl">الإيميل</label><input type="email" id="lMail" dir="ltr" value="${esc(S().account ? S().account.email : '')}">
      <label class="lbl">كلمة السر</label><input type="password" id="lPass">
      <div class="row mt" style="gap:8px"><button class="btn gold grow" id="lOk">دخول</button><button class="btn" id="lNo">إلغاء</button></div>`);
    $('#lNo').onclick = closeSheet;
    $('#lOk').onclick = async () => {
      const mail = $('#lMail').value.trim().toLowerCase(), a = S().account;
      if (a && mail === a.email && (await sha(mail + ':' + $('#lPass').value)) === a.hash) { S().session = 'user'; save(); H.render(); toast('أهلاً ' + a.name); }
      else toast('الإيميل أو كلمة السر غلط');
    };
  }

  /* ---------- بطاقة الحساب في الإعدادات ---------- */
  H.accountHtml = function () {
    const s = S(), ready = cloudReady();
    if (s.session === 'user' && s.account) {
      return `<div class="card"><h2>الحساب</h2>
        <div class="listitem"><div class="ic">${esc(s.account.name.charAt(0))}</div><div class="grow"><b>${esc(s.account.name)}</b><span class="muted">${esc(s.account.email)}</span></div></div>
        ${signedIn() ? `<div class="muted mt">☁️ المزامنة شغالة: <span id="syncStat">${esc(status)}</span></div>
          <button class="btn block mt" id="syncBtn">مزامنة الآن</button>` : '<div class="muted mt">حساب محلي (بدون مزامنة)</div>'}
        <button class="btn block mt" id="logout">تسجيل الخروج (متابعة كضيف)</button></div>`;
    }
    if (ready) {
      return `<div class="card"><h2>الحساب</h2>
        <div class="muted">أنت داخل كضيف. سجّل دخولك لحفظ بياناتك ومزامنتها بين أجهزتك (اختياري).</div>
        <button class="btn gold block mt" id="gLogin">الدخول بحساب غوغل</button>
        <button class="btn block mt" id="eLogin">الدخول بالإيميل</button></div>`;
    }
    return `<div class="card"><h2>الحساب</h2>
      <div class="muted">أنت داخل كضيف وكل ميزات التطبيق شغالة. التسجيل اختياري.</div>
      <div class="row mt" style="gap:8px">
        <button class="btn gold grow" id="signup">إنشاء حساب</button>
        ${s.account ? '<button class="btn grow" id="login">تسجيل الدخول</button>' : ''}
      </div>
      <button class="btn block mt" disabled>حساب غوغل والمزامنة (تحتاج إعداد Firebase)</button>
      <div class="muted" style="font-size:12px;margin-top:6px">الخطوات بملف FIREBASE_SETUP.md بالمشروع.</div>
    </div>`;
  };
  H.bindAccount = function () {
    if ($('#logout')) $('#logout').onclick = logout;
    if ($('#signup')) $('#signup').onclick = signupSheet;
    if ($('#login')) $('#login').onclick = loginSheet;
    if ($('#gLogin')) $('#gLogin').onclick = googleLogin;
    if ($('#eLogin')) $('#eLogin').onclick = emailSheet;
    if ($('#syncBtn')) $('#syncBtn').onclick = () => syncNow(true);
  };
})();
