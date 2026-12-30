'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
const readline = require('node:readline');

function waitForEnter(promptText, browser) {
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const onDisconnect = () => {
      rl.close();
      reject(new Error('Fenêtre fermée avant l’enregistrement de la session.'));
    };
    browser.once('disconnected', onDisconnect);
    rl.question(promptText, () => {
      browser.off('disconnected', onDisconnect);
      rl.close();
      resolve();
    });
  });
}

(async () => {
  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch {
    console.error('Playwright non installé (projet zéro dépendance).');
    console.error('Option 1 : copie ton cookies.json (ou dossier cookies/) depuis ton ancien dossier Nightshade dans ce projet.');
    console.error('Option 2 : installe playwright localement (npm.cmd install --no-save playwright) puis relance node scripts/auth.js.');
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

  const context = await browser.newContext({ locale: 'fr-FR' });
  const page = await context.newPage();
  await page.goto('https://www.vinted.fr/', { waitUntil: 'domcontentloaded' });

  await waitForEnter(
    'Connecte-toi à ton compte Vinted dans la fenêtre, puis appuie sur Entrée ici pour enregistrer cookies.json : ',
    browser
  );

  const cookies = await context.cookies();
  if (!cookies.length) {
    await browser.close();
    throw new Error('Aucun cookie capturé');
  }

  const destination = path.join(__dirname, '..', 'cookies.json');
  await fsp.writeFile(destination, JSON.stringify(cookies, null, 2), { mode: 0o600 });
  console.log(`Session enregistrée (${cookies.length} cookies) dans cookies.json.`);
  await browser.close();
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
