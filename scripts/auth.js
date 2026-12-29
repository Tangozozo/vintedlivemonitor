'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');

(async () => {
  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch {
    console.error('Playwright non installé (projet zéro dépendance).');
    console.error('Option 1 : copie ton cookies.json (ou dossier cookies/) depuis ton ancien dossier Nightshade dans ce projet.');
    console.error('Option 2 : installe playwright localement (npm install playwright) puis relance node scripts/auth.js.');
    process.exitCode = 1;
    return;
  }

  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({ locale: 'fr-FR' });
  const page = await context.newPage();
  console.log('Connecte-toi à ton compte Vinted dans la fenêtre. Délai maximal : 5 minutes.');
  await page.goto('https://www.vinted.fr/member/general/login', { waitUntil: 'domcontentloaded' });

  const deadline = Date.now() + 300000;
  let cookies = [];
  while (Date.now() < deadline) {
    cookies = await context.cookies();
    if (cookies.some(c => ['_vinted_fr_session', 'access_token_web', 'v_udt'].includes(c.name))) break;
    await page.waitForTimeout(1500);
  }
  if (!cookies.length) throw new Error('Connexion non détectée');

  const destination = path.join(__dirname, '..', 'cookies.json');
  await fsp.writeFile(destination, JSON.stringify(cookies, null, 2), { mode: 0o600 });
  console.log(`Session enregistrée (${cookies.length} cookies) dans cookies.json.`);
  await browser.close();
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
