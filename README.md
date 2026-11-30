# NeedsList

Статичний багатосторінковий застосунок (Supabase + GitHub Pages / будь-який статичний хостинг).

## Структура

```
index.html … reports.html     сторінки застосунку (залишені в корені: URL, PWA, GitHub Pages)
service-worker.js             PWA-кеш (має лежати в корені, щоб керувати всім сайтом)
manifest.webmanifest          PWA-маніфест
assets/
  css/style.css               стилі
  js/config.js                ← тут URL і публічний ключ Supabase
  js/common.js                спільні функції
  js/pwa.js                   реєстрація service worker
  icons/                      іконки PWA
sql/needslist_full.sql         повна схема БД + RLS (один файл)
tests/                        smoke-check.py, RLS-тести (rls-test.sh)
scripts/                      локальний запуск: open-needslist.sh / .bat
docs/                         DEPLOY.md (запуск онлайн), README, журнали змін
.github/workflows/pages.yml   автодеплой на GitHub Pages
package.json, vite.config.js  опційно: npm run dev
```

## Швидкий старт

- Windows: `scripts\open-needslist.bat` · macOS/Linux: `scripts/open-needslist.sh`
- База даних: один раз виконайте `sql/needslist_full.sql` у Supabase SQL Editor (схема + RLS + перевірка).
- Перевірка: `python3 tests/smoke-check.py`; RLS: `PGHOST=… tests/rls-test.sh` (потрібен локальний Postgres ≥ 14).

Деталі — у `docs/`.
