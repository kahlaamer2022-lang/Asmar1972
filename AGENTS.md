# Asmar 1972 — Merge & Deployment Policy (Testnet → Mainnet)

هذه القاعدة ثابتة ويجب تطبيقها قبل أي دمج (`merge`) من فرع `test` إلى فرع `main` وقبل أي `push` إلى `main`:

1. **تثبيت ملفات إعدادات Cloudflare في فرع `main`:**
   - يجب أن يبقى `wrangler.toml` (و`wrangler.jsonc` إن وُجد) في فرع `main` ثابتاً على:
     - `name = "asmar1972-mainnet"`
     - `PI_NETWORK = "mainnet"`
   - لا تُدمج تغييرات `wrangler.toml` أو `wrangler.jsonc` من فرع `test` إلى `main`.
   - تم تفعيل `wrangler.toml merge=ours` و`wrangler.jsonc merge=ours` في `.gitattributes` مع `git config merge.ours.driver true`.
   - ملاحظة: `merge=ours` يمنع استبدال الملف عند حدوث تعارض دمج فقط؛ إذا لم يتغير الملف على `main` منذ نقطة التفرّع، استخدم `git merge --no-commit --no-ff test` ثم أعد `git checkout main -- wrangler.toml` قبل الـ commit.

2. **حماية بيئة الإنتاج على Cloudflare Workers:**
   - يجب إبقاء `PI_NETWORK=mainnet` في إعدادات Production الخاصة بـ `asmar1972-mainnet` على Cloudflare Workers دون تعديله من فرع `test`.

3. **فحص إلزامي قبل أي `Push origin` إلى `main`:**
   - راجع `index.html` و`worker.js` و`wrangler.toml` (و`wrangler.jsonc` إن وُجد) وتأكد من:
     - عدم وجود `sandbox: true` في `index.html` (يجب أن تكون `sandbox: false`).
     - عدم وجود رابط النسخة التجريبية `asmar1972.kahlaamer2022.workers.dev` في `index.html` أو `worker.js` أو `wrangler.toml`.
     - وجود `STORE_URL = "https://asmar1972-mainnet.kahlaamer2022.workers.dev"` و`PI_ECOSYSTEM_URL = "https://asmar6097.pinet.com"` في `index.html`.
     - وجود `name = "asmar1972-mainnet"` و`PI_NETWORK = "mainnet"` في `wrangler.toml`.
   - يتولى الـ hook المحلي `.git/hooks/pre-push` فحص هذه الشروط تلقائياً ومنع الدفع إلى `main` عند وجود أي مخالفة.
