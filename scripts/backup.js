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

async function backup() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = path.join(BACKUPS_DIR, `backup-${stamp}`);
  await fsp.mkdir(path.join(target, 'data'), { recursive: true });

  await copyIfExists(path.join(ROOT, 'config.json'), path.join(target, 'config.json'));

  let filesCopied = 0;
  try {
    const entries = await fsp.readdir(DATA_DIR, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile() && entry.name.endsWith('.json')) {
        await fsp.copyFile(path.join(DATA_DIR, entry.name), path.join(target, 'data', entry.name));
        filesCopied += 1;
      }
    }
  } catch {}

  console.log(`Sauvegarde créée : ${target} (${filesCopied} fichier(s) data)`);
}

async function restore(folderArg) {
  const entries = await fsp.readdir(BACKUPS_DIR, { withFileTypes: true }).catch(() => []);
  const dirs = entries.filter(e => e.isDirectory()).map(e => e.name).sort();
  const chosen = folderArg || dirs[dirs.length - 1];
  if (!chosen) throw new Error('Aucune sauvegarde trouvée dans backups/');

  const source = path.isAbsolute(chosen) ? chosen : path.join(BACKUPS_DIR, chosen);
  await fsp.mkdir(DATA_DIR, { recursive: true });
  await copyIfExists(path.join(source, 'config.json'), path.join(ROOT, 'config.json'));

  let filesRestored = 0;
  const dataEntries = await fsp.readdir(path.join(source, 'data'), { withFileTypes: true }).catch(() => []);
  for (const entry of dataEntries) {
    if (entry.isFile() && entry.name.endsWith('.json')) {
      await fsp.copyFile(path.join(source, 'data', entry.name), path.join(DATA_DIR, entry.name));
      filesRestored += 1;
    }
  }
  console.log(`Restauration terminée depuis ${source} (${filesRestored} fichier(s) data)`);
}

const cmd = process.argv[2] || 'backup';
if (cmd === 'backup') {
  backup().catch(err => { console.error(err.message); process.exitCode = 1; });
} else if (cmd === 'restore') {
  restore(process.argv[3]).catch(err => { console.error(err.message); process.exitCode = 1; });
} else {
  console.error('Usage: node scripts/backup.js [backup|restore <dossier>]');
  process.exitCode = 1;
}
