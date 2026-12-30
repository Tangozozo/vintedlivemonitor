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

  let browser;
  try {
    browser = await chromium.launch({ headless: false });
  } catch (err) {
    console.error(`Impossible de lancer Chromium : ${err.message}`);
    console.error('Exécute d’abord : npx.cmd playwright install chromium');
    process.exitCode = 1;
    return;
  }

  let disconnected = false;
  browser.on('disconnected', () => { disconnected = true; });

  const context = await browser.newContext({ locale: 'fr-FR' });
  const page = await context.newPage();
  console.log('Connecte-toi à ton compte Vinted dans la fenêtre. Délai maximal : 5 minutes.');
  await page.goto('https://www.vinted.fr/member/general/login', { waitUntil: 'domcontentloaded' });

  const deadline = Date.now() + 300000;
  let authenticated = false;
  while (Date.now() < deadline && !disconnected && !page.isClosed()) {
    const cookies = await context.cookies();
    const hasAuthCookie = cookies.some(c => c.name === 'access_token_web' || c.name === 'refresh_token_web');
    const url = page.url();
    if (hasAuthCookie && !/\/(login|signup)/i.test(url)) {
      authenticated = true;
      break;
    }
    await page.waitForTimeout(1000);
  }

  if (disconnected || page.isClosed()) {
    console.error('Fenêtre fermée avant la fin de la connexion.');
    process.exitCode = 1;
    return;
  }
  if (!authenticated) {
    await browser.close();
    throw new Error('Connexion non détectée dans le délai de 5 minutes');
  }

  // Laisse le temps aux cookies finaux post-redirection de s'écrire
  await page.waitForTimeout(2000);
  const cookies = await context.cookies();

  const destination = path.join(__dirname, '..', 'cookies.json');
  await fsp.writeFile(destination, JSON.stringify(cookies, null, 2), { mode: 0o600 });
  console.log(`Session enregistrée (${cookies.length} cookies) dans cookies.json.`);
  await browser.close();
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
