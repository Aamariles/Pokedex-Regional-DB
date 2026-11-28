@rem Enciende la pagina web de la Pokedex y la abre en el navegador.
@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   No se encontro Node.js en este computador.
  echo   Instalalo desde https://nodejs.org ^(version LTS^) y vuelve a ejecutar este archivo.
  echo.
  pause
  exit /b 1
)
if not exist "node_modules\mysql2" (
  echo.
  echo   Instalando las dependencias del proyecto ^(express y mysql2^)...
  call npm install --no-fund --no-audit
  if errorlevel 1 (
    echo.
    echo   No se pudieron instalar las dependencias. Revisa la conexion a internet.
    pause
    exit /b 1
  )
)
if not exist ".env" (
  echo.
  echo   Falta la configuracion. Ejecuta primero instalar.bat
  echo.
  pause
  exit /b 1
)
start "" /b cmd /c "timeout /t 3 /nobreak >nul & start http://localhost:3000"
node src\servidor.js
echo.
pause
