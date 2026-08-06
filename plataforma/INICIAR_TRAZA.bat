@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo TRAZA necesita Node.js 22.13 o superior.
  echo Descargalo desde https://nodejs.org/ y vuelve a ejecutar este archivo.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo Instalando dependencias de TRAZA. Esto se realiza una sola vez...
  call npm install
  if errorlevel 1 (
    echo.
    echo No se pudieron instalar las dependencias. Revisa tu conexion y vuelve a intentar.
    pause
    exit /b 1
  )
)

echo.
echo Iniciando TRAZA en http://localhost:3000
echo Mantén esta ventana abierta mientras usas la plataforma.
echo Para detenerla, presiona Ctrl+C.
echo.

start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 8; Start-Process 'http://localhost:3000'"
call npm run dev
