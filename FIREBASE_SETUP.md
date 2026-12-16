# ربط التطبيق بحساب غوغل والمزامنة (Firebase) — اختياري

بدون هالخطوات التطبيق يشتغل 100% (حساب محلي). هالخطوات بتفعّل: **الدخول بحساب غوغل + الدخول بالإيميل + مزامنة البيانات**.

1. ادخل https://console.firebase.google.com وأنشئ مشروع جديد (Add project).
2. من Project settings ← Your apps ← أيقونة Android:
   - **Package name:** `com.horizonmyth.hasibalmuadalat`
   - **SHA-1:** `CB:71:35:79:68:25:51:53:19:89:9B:50:1D:FE:6F:07:ED:3D:29:91`
   - اضغط Register app ثم نزّل ملف **google-services.json**.
3. من Build ← Authentication ← Sign-in method: فعّل **Google** و **Email/Password**.
4. من Build ← Firestore Database ← Create database (أي منطقة). بعدين من تبويب Rules الصق:
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{uid} {
         allow read, write: if request.auth != null && request.auth.uid == uid;
       }
     }
   }
   ```
5. ارفع ملف `google-services.json` على GitHub **بالمجلد الرئيسي للمشروع** (جنب package.json) واعمل Commit.
6. انتظر بناء GitHub Actions الجديد ونزّل الـ APK. بتلاقي بالإعدادات ← الحساب أزرار غوغل والإيميل.

ملاحظات:
- الـ SHA-1 أعلاه من مفتاح التوقيع الموجود بالمشروع (`keystore/debug.keystore`) وهو ثابت لكل النسخ.
- كل مستخدم بيشوف بياناته فقط (حسب القواعد أعلاه).
