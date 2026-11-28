@rem Descarga las imagenes y voces a la carpeta public\media. Se puede repetir sin problema.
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
node etl\3_descargar_multimedia.js
echo.
pause
