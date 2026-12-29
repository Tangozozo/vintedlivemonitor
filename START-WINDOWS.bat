@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERREUR] Node.js 20+ est requis mais introuvable dans le PATH.
  echo Telechargez Node.js LTS sur https://nodejs.org/
  pause
  exit /b 1
)

echo Verification rapide de l'environnement...
node scripts\diagnostic.js --quiet
if errorlevel 1 (
  echo [AVERTISSEMENT] Le diagnostic a signale un point d'attention.
)

echo Demarrage de Vinted Monitor Nightshade sur http://127.0.0.1:3002 ...
start "" http://127.0.0.1:3002
node src\server.js
pause
