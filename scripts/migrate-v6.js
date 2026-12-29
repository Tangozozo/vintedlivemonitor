'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { Repository } = require('../src/database');

const ROOT = path.join(__dirname, '..');

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function migrateV6(sourceFile, targetFile = path.join(ROOT, 'data', 'nightshade.db')) {
  const source = path.resolve(sourceFile);
  const target = path.resolve(targetFile);
  if (!fs.existsSync(source)) throw new Error(`Base source introuvable : ${source}`);
  if (fs.existsSync(target)) throw new Error(`La base cible existe déjà (refus d'écrasement) : ${target}`);

  const sourceShaBefore = sha256File(source);
  const ro = new DatabaseSync(source, { readOnly: true });
  try {
    const check = ro.prepare('PRAGMA integrity_check').all().map(r => Object.values(r)[0]);
    if (check.join(',') !== 'ok') throw new Error(`Intégrité source invalide : ${check.join(', ')}`);
  } finally {
    ro.close();
  }

  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);

  const repo = new Repository(target);
  let targetIntegrity;
  let schemaVersion;
  try {
    targetIntegrity = repo.integrityCheck();
    schemaVersion = repo.getSchemaVersion();
  } finally {
    repo.close();
  }

  const sourceShaAfter = sha256File(source);
  if (sourceShaBefore !== sourceShaAfter) {
    throw new Error('Altération détectée sur la base source');
  }

  const receipt = {
    migratedAt: new Date().toISOString(),
    source,
    target,
    sourceSha256: sourceShaBefore,
    targetIntegrity,
    schemaVersion
  };
  const receiptFile = `${target}.migration.json`;
  fs.writeFileSync(receiptFile, JSON.stringify(receipt, null, 2), 'utf8');
  return { ...receipt, receiptFile };
}

if (require.main === module) {
  const srcArg = process.argv[2];
  const dstArg = process.argv[3];
  if (!srcArg) {
    console.error('Usage: node scripts/migrate-v6.js <chemin/nightshade-v6.db> [cible.db]');
    process.exitCode = 1;
  } else {
    try {
      const res = migrateV6(srcArg, dstArg);
      console.log(JSON.stringify(res, null, 2));
    } catch (err) {
      console.error(err.message);
      process.exitCode = 1;
    }
  }
}

module.exports = { migrateV6, sha256File };
