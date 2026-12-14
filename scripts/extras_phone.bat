@echo off
rem Extras: run Save Garage so the iPhone on the same home Wi-Fi can use the Extras page (engine/extras_phone.py).
rem The PC still does the Xbox sign-in (Xbox app). Scan the QR code on the PC's Extras page with the iPhone camera.
cd /d "%~dp0.."
if not exist .venv\Scripts\python.exe (
  python -m venv .venv || exit /b 1
)
.venv\Scripts\python -c "import psutil, cryptography" 2>nul
if errorlevel 1 (
  .venv\Scripts\python -m pip install -r requirements.txt || exit /b 1
)
rem This PC's home network address (the adapter with a default gateway).
for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "(Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -ne $null -and $_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1).IPv4Address.IPAddress"`) do set EXTRAS_LAN=%%i
if "%EXTRAS_LAN%"=="" (
  echo Couldn't find this PC's Wi-Fi or network address. Is it connected?
  exit /b 1
)
rem One phone code, kept so the iPhone stays signed in. Delete extras-phone-token.txt to make a new one.
set TOKFILE=%LOCALAPPDATA%\extras-phone-token.txt
if not exist "%TOKFILE%" (
  powershell -NoProfile -Command "$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); -join ($b | ForEach-Object { $_.ToString('x2') }) | Set-Content -NoNewline -Encoding ascii '%TOKFILE%'"
)
set /p SAVEGARAGE_TOKEN=<"%TOKFILE%"
set SAVEGARAGE_EXTRAS_PHONE=1
set SAVEGARAGE_EXTRAS_LAN=%EXTRAS_LAN%
for /f "tokens=1-3 delims=." %%a in ("%EXTRAS_LAN%") do set EXTRAS_NET=%%a.%%b.%%c.0/24
echo.
echo  Phone mode on. PC address: %EXTRAS_LAN%
echo  If Windows asks about the firewall, allow Python on PRIVATE networks only.
echo  On the PC page, open Overview and scan the phone code with the iPhone camera.
echo.
start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep 5; Start-Process 'http://127.0.0.1:7283/?sg_token=%SAVEGARAGE_TOKEN%&extras=1'"
.venv\Scripts\python engine\main.py --no-browser --host 0.0.0.0 --allow 127.0.0.0/8,%EXTRAS_NET% %*
