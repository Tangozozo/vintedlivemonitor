@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERREUR] Node.js 22.5+ est requis mais introuvable dans le PATH.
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
start /b "" node -e "const { spawn } = require('node:child_process'); (async () => { for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:3002/health'); if (r.ok) { spawn('cmd', ['/c', 'start', '', 'http://127.0.0.1:3002'], { stdio: 'ignore', detached: true }).unref(); break; } } catch {} await new Promise(r => setTimeout(r, 250)); } })();"
node src\server.js
pause
