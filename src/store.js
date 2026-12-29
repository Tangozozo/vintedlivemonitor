'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

class JsonStore {
  constructor(root) {
    this.root = root;
    this.queues = new Map();
  }

  file(name) {
    const safe = String(name).replace(/[^a-zA-Z0-9._-]/g, '_');
    return path.join(this.root, `${safe}.json`);
  }

  async init() {
    await fsp.mkdir(this.root, { recursive: true });
    try {
      const entries = await fsp.readdir(this.root, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isFile() && entry.name.endsWith('.tmp')) {
          await fsp.unlink(path.join(this.root, entry.name)).catch(() => {});
        }
      }
    } catch {
      // Ignore directory read errors during init
    }
  }

  async read(name, fallback) {
    try {
      const raw = await fsp.readFile(this.file(name), 'utf8');
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  write(name, value, { compact = false } = {}) {
    const previous = this.queues.get(name) || Promise.resolve();
    const task = previous.catch(() => {}).then(async () => {
      await fsp.mkdir(this.root, { recursive: true });
      const target = this.file(name);
      const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
      const payload = compact ? JSON.stringify(value) : JSON.stringify(value, null, 2);
      await fsp.writeFile(temp, payload, { mode: 0o600 });
      await fsp.rename(temp, target);
    });
    this.queues.set(name, task);
    return task;
  }

  exists(name) {
    return fs.existsSync(this.file(name));
  }

  async getStorageBytes() {
    try {
      const entries = await fsp.readdir(this.root, { withFileTypes: true });
      let total = 0;
      for (const entry of entries) {
        if (entry.isFile() && entry.name.endsWith('.json')) {
          const stat = await fsp.stat(path.join(this.root, entry.name));
          total += stat.size;
        }
      }
      return total;
    } catch {
      return 0;
    }
  }
}

module.exports = { JsonStore };
