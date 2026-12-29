'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const BACKUPS_DIR = path.join(ROOT, 'backups');

async function copyIfExists(src, dest) {
  try {
    await fsp.access(src);
    await fsp.copyFile(src, dest);
    return true;
  } catch {
    return false;
  }
}

async function rotateBackups(backupsDir = BACKUPS_DIR, keep = 10) {
  const limit = Math.max(1, Number(keep) || 10);
  const entries = await fsp.readdir(backupsDir, { withFileTypes: true }).catch(() => []);
  const dirs = entries
    .filter(e => e.isDirectory() && e.name.startsWith('backup-'))
    .map(e => e.name)
    .sort();

  const toDelete = dirs.length > limit ? dirs.slice(0, dirs.length - limit) : [];
  for (const name of toDelete) {
    await fsp.rm(path.join(backupsDir, name), { recursive: true, force: true });
  }
  return { kept: Math.min(dirs.length, limit), removed: toDelete.length };
}

async function backup({ root = ROOT, dataDir = DATA_DIR, backupsDir = BACKUPS_DIR, keep = 10 } = {}) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = path.join(backupsDir, `backup-${stamp}`);
  await fsp.mkdir(path.join(target, 'data'), { recursive: true });

  await copyIfExists(path.join(root, 'config.json'), path.join(target, 'config.json'));

  let filesCopied = 0;
  try {
    const entries = await fsp.readdir(dataDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile() && entry.name.endsWith('.json')) {
        await fsp.copyFile(path.join(dataDir, entry.name), path.join(target, 'data', entry.name));
        filesCopied += 1;
      }
    }
  } catch {}

  const rotation = await rotateBackups(backupsDir, keep);
  console.log(`Sauvegarde créée : ${target} (${filesCopied} fichier(s) data, rotation: ${rotation.kept} conservée(s), ${rotation.removed} supprimée(s))`);
  return { target, filesCopied, rotation };
}

async function restore(folderArg, { root = ROOT, dataDir = DATA_DIR, backupsDir = BACKUPS_DIR } = {}) {
  const entries = await fsp.readdir(backupsDir, { withFileTypes: true }).catch(() => []);
  const dirs = entries.filter(e => e.isDirectory() && e.name.startsWith('backup-')).map(e => e.name).sort();
  const chosen = folderArg || dirs[dirs.length - 1];
  if (!chosen) throw new Error('Aucune sauvegarde trouvée dans backups/');

  const source = path.isAbsolute(chosen) ? chosen : path.join(backupsDir, chosen);
  await fsp.mkdir(dataDir, { recursive: true });
  await copyIfExists(path.join(source, 'config.json'), path.join(root, 'config.json'));

  let filesRestored = 0;
  const dataEntries = await fsp.readdir(path.join(source, 'data'), { withFileTypes: true }).catch(() => []);
  for (const entry of dataEntries) {
    if (entry.isFile() && entry.name.endsWith('.json')) {
      await fsp.copyFile(path.join(source, 'data', entry.name), path.join(dataDir, entry.name));
      filesRestored += 1;
    }
  }
  console.log(`Restauration terminée depuis ${source} (${filesRestored} fichier(s) data)`);
  return { source, filesRestored };
}

function parseKeepFlag(argv) {
  const idx = argv.indexOf('--keep');
  if (idx !== -1 && argv[idx + 1]) {
    const val = Number(argv[idx + 1]);
    if (Number.isFinite(val) && val >= 1) return Math.floor(val);
  }
  return 10;
}

if (require.main === module) {
  const cmd = process.argv[2] || 'backup';
  if (cmd === 'backup') {
    backup({ keep: parseKeepFlag(process.argv) }).catch(err => { console.error(err.message); process.exitCode = 1; });
  } else if (cmd === 'restore') {
    restore(process.argv[3]).catch(err => { console.error(err.message); process.exitCode = 1; });
  } else {
    console.error('Usage: node scripts/backup.js [backup [--keep N]|restore <dossier>]');
    process.exitCode = 1;
  }
}

module.exports = { backup, restore, rotateBackups };
