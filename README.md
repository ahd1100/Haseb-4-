# حاسب المعدلات

تطبيق أندرويد لحساب العلامات والمعدلات وتنظيم وقت الدراسة. من تطوير Horizon Myth Studio.

## كيف بتحوله لـ APK (بدون Android Studio)

1. سجّل دخول على github.com واعمل مستودع جديد (New repository)، مثلاً باسم `hasib-almuadalat`.
2. ارفع كل محتويات هاد المجلد للمستودع (Add file ← Upload files). تأكد إنك رفعت المجلدات: `www` و `icons` و `.github`.
   - إذا المجلد `.github` ما انرفع (لأن اسمه مخفي): اضغط Add file ← Create new file، اكتب بخانة الاسم `.github/workflows/build-apk.yml` والصق محتوى الملف `build-apk.yml` وسجّل التغيير.
3. بمجرد الرفع، GitHub بيبدأ البناء لحاله. تابعه من تبويب **Actions** (بياخد 5 إلى 10 دقائق).
4. بعد ما يخلص، روح لتبويب **Releases** (ع يمين صفحة المستودع) ونزّل `Hasib-Almuadalat.apk`. أو من Actions ← آخر عملية ← Artifacts.
5. ثبّت الملف على هاتفك. إذا طلب إذن، فعّل "السماح بالتثبيت من هذا المصدر".

لإعادة البناء بدون تعديل: Actions ← Build APK ← Run workflow.

## معلومات تقنية
- الواجهة: HTML/CSS/JS عادي داخل `www`.
- التغليف: Capacitor 6، والتنبيهات عبر `@capacitor/local-notifications`.
- الأيقونة والشاشة الأولى: `icons` و `www/assets`.
- الخط: Tajawal بينزل تلقائياً أثناء البناء، وإذا فشل التنزيل بيستخدم خط النظام.
- البيانات محفوظة محلياً على الجهاز.
