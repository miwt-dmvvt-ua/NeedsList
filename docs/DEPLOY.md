# Запуск онлайн (без локального сервера)

Сайт статичний: достатньо хостингу, який віддає файли. Найпростіше — GitHub Pages (workflow вже є).

1. Створіть репозиторій на GitHub і завантажте весь вміст папки `NeedsList-main` (разом із прихованими `.github` та `.nojekyll`).
2. Settings → Pages → Build and deployment → Source: **GitHub Actions**.
3. Після push у гілку `main` workflow `Deploy NeedsList to GitHub Pages` сам опублікує сайт: `https://<користувач>.github.io/<репозиторій>/`.
   Публікуються лише файли сайту (`*.html`, `assets/`, `manifest`, `service-worker.js`); `sql/`, `tests/`, `docs/` не виходять у відкритий доступ.
4. (Рекомендовано) Supabase → Authentication → URL Configuration: вкажіть цю адресу як Site URL.

Альтернативи без змін у коді: Cloudflare Pages, Netlify, Vercel — просто вкажіть папку `NeedsList-main` як корінь, команду збірки не потрібно.

У `assets/js/config.js` має бути лише публічний (anon) ключ Supabase; `service_role` ключ ніколи не публікуйте.
