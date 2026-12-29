'use strict';

const fsp = require('node:fs/promises');
const net = require('node:net');
const path = require('node:path');
const { redactSecrets } = require('../src/utils');

const ROOT = path.join(__dirname, '..');
const quiet = process.argv.includes('--quiet');

function checkPort(port, host = '127.0.0.1') {
  return new Promise(resolve => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => srv.close(() => resolve(true)));
    srv.listen(port, host);
  });
}

async function run() {
  const issues = [];
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 5)) {
    issues.push(`Node.js >= 22.5 requis pour node:sqlite (actuel: ${process.version})`);
  }

  const dataDir = path.join(ROOT, 'data');
  try {
    await fsp.mkdir(dataDir, { recursive: true });
    const probe = path.join(dataDir, `.diag-${process.pid}.tmp`);
    await fsp.writeFile(probe, 'ok', 'utf8');
    await fsp.unlink(probe);
  } catch (err) {
    issues.push(`Droits d'écriture manquants dans data/: ${err.message}`);
  }

  let portFree = true;
  try {
    portFree = await checkPort(Number(process.env.PORT) || 3002);
  } catch {
    portFree = false;
  }

  let configFile = 'config.example.json';
  try {
    await fsp.access(path.join(ROOT, 'config.json'));
    configFile = 'config.json';
  } catch {}

  const cfgRaw = await fsp.readFile(path.join(ROOT, configFile), 'utf8');
  const cfg = JSON.parse(cfgRaw);

  let cookiesLoaded = false;
  try {
    const c = JSON.parse(await fsp.readFile(path.join(ROOT, 'cookies.json'), 'utf8'));
    cookiesLoaded = Array.isArray(c) ? c.length > 0 : Boolean(c?.cookies?.length);
  } catch {}

  const report = {
    nodeVersion: process.version,
    platform: process.platform,
    configFile,
    port3002Available: portFree,
    cookiesPresent: cookiesLoaded,
    sourceMode: cfg.sourceMode || 'vinted',
    issues
  };

  if (!quiet || issues.length) {
    console.log(redactSecrets(JSON.stringify(report, null, 2)));
  }

  if (issues.length) process.exitCode = 1;
}

run().catch(err => {
  console.error(redactSecrets(err.message));
  process.exitCode = 1;
});
