@rem Comprueba la instalacion: base de datos, consultas, pagina web y multimedia. No modifica nada.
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
  echo   Falta instalar el proyecto. Ejecuta primero instalar.bat
  echo.
  pause
  exit /b 1
)
node etl\4_verificar.js
echo.
pause
