#!/usr/bin/env bash
cd "$(dirname "$0")/.."
PORT=8765
URL="http://127.0.0.1:${PORT}/index.html"

start_server() {
  if command -v python3 >/dev/null 2>&1; then
    python3 -m http.server "$PORT" --bind 127.0.0.1 &
    return 0
  fi
  if command -v python >/dev/null 2>&1; then
    python -m http.server "$PORT" --bind 127.0.0.1 &
    return 0
  fi
  if command -v php >/dev/null 2>&1; then
    php -S "127.0.0.1:${PORT}" &
    return 0
  fi
  return 1
}

if start_server; then
  sleep 1
  if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL"
  elif command -v open >/dev/null 2>&1; then
    open "$URL"
  else
    echo "Відкрийте у браузері: $URL"
  fi
  echo "NeedsList: $URL"
  echo "Зупинити сервер: kill $!"
  wait
else
  echo "Python/PHP не знайдено — відкриваю index.html напряму."
  if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "index.html"
  elif command -v open >/dev/null 2>&1; then
    open "index.html"
  fi
fi
