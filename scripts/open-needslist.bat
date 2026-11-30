@echo off
chcp 65001 >nul
cd /d "%~dp0.."
set PORT=8765
set URL=http://127.0.0.1:%PORT%/index.html

echo.
echo  NeedsList — запуск...
echo.

where py >nul 2>&1
if %ERRORLEVEL%==0 (
  start "NeedsList Server" /min cmd /c "py -3 -m http.server %PORT% --bind 127.0.0.1"
  goto OPEN
)

where python >nul 2>&1
if %ERRORLEVEL%==0 (
  start "NeedsList Server" /min cmd /c "python -m http.server %PORT% --bind 127.0.0.1"
  goto OPEN
)

where python3 >nul 2>&1
if %ERRORLEVEL%==0 (
  start "NeedsList Server" /min cmd /c "python3 -m http.server %PORT% --bind 127.0.0.1"
  goto OPEN
)

where php >nul 2>&1
if %ERRORLEVEL%==0 (
  start "NeedsList Server" /min cmd /c "php -S 127.0.0.1:%PORT%"
  goto OPEN
)

echo  [!] Не знайдено Python або PHP.
echo      Відкриваю файли напряму (обмежений режим).
echo      Для повної роботи встановіть Python: https://www.python.org/downloads/
echo      (під час встановлення увімкніть "Add python.exe to PATH")
timeout /t 3 >nul
start "" "%~dp0..\index.html"
exit /b 1

:OPEN
rem Даємо серверу час піднятися
timeout /t 1 /nobreak >nul
start "" "%URL%"
echo  Відкрито: %URL%
echo  Сервер працює у згорнутому вікні "NeedsList Server".
echo  Закрийте те вікно, коли закінчите роботу.
echo.
exit /b 0
