'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const STATUSES = ['new', 'review', 'favorite', 'ignored', 'purchased', 'listed', 'sold'];
const TRANSITIONS = {
  new: ['review', 'favorite', 'purchased', 'ignored'],
  review: ['new', 'favorite', 'ignored', 'purchased'],
  favorite: ['new', 'review', 'ignored', 'purchased'],
  ignored: ['new', 'review'],
  purchased: ['favorite', 'listed'],
  listed: ['purchased', 'sold'],
  sold: ['listed']
};

function parse(value, fallback = null) {
  if (value == null || value === '') return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}
function stringify(value) { return JSON.stringify(value ?? null); }
function finite(value) {
  if (value == null || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}
function httpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}
function quantile(sorted, q) {
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * q;
  const base = Math.floor(position);
  const rest = position - base;
  return sorted[base + 1] == null ? sorted[base] : sorted[base] + rest * (sorted[base + 1] - sorted[base]);
}

class Repository {
  constructor(file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.file = file;
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=NORMAL;');
    this.migrate();
  }

  migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at INTEGER NOT NULL
      );
    `);
    const current = this.db.prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations').get().version;
    if (current < 1) {
      this.transaction(() => {
        this.db.exec(`
          CREATE TABLE app_settings (
            key TEXT PRIMARY KEY,
            value_json TEXT NOT NULL,
            updated_at INTEGER NOT NULL
          );
          CREATE TABLE side_runtime (
            side TEXT PRIMARY KEY,
            cycle INTEGER NOT NULL DEFAULT 0,
            last_scan_at INTEGER NOT NULL DEFAULT 0,
            last_error TEXT,
            received INTEGER NOT NULL DEFAULT 0,
            accepted INTEGER NOT NULL DEFAULT 0
          );
          CREATE TABLE seen_items (
            side TEXT NOT NULL,
            id TEXT NOT NULL,
            last_price REAL,
            last_seen_at INTEGER NOT NULL,
            PRIMARY KEY (side, id)
          );
          CREATE TABLE listings (
            side TEXT NOT NULL,
            id TEXT NOT NULL,
            title TEXT NOT NULL,
            price REAL NOT NULL,
            currency TEXT NOT NULL DEFAULT 'EUR',
            photo TEXT,
            url TEXT NOT NULL,
            detected_at INTEGER NOT NULL,
            last_seen_at INTEGER NOT NULL,
            score REAL NOT NULL,
            confidence REAL NOT NULL,
            tags_json TEXT NOT NULL DEFAULT '[]',
            attributes_json TEXT NOT NULL DEFAULT '{}',
            recognition_json TEXT,
            comparable_query TEXT,
            status TEXT NOT NULL DEFAULT 'new',
            notes TEXT NOT NULL DEFAULT '',
            purchase_price REAL,
            sale_price REAL,
            purchased_at INTEGER,
            sold_at INTEGER,
            PRIMARY KEY (side, id),
            CHECK (status IN ('new','review','favorite','ignored','purchased','listed','sold'))
          );
          CREATE INDEX idx_listings_side_detected ON listings(side, detected_at DESC);
          CREATE INDEX idx_listings_side_status ON listings(side, status, detected_at DESC);
          CREATE TABLE price_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            side TEXT NOT NULL,
            listing_id TEXT NOT NULL,
            price REAL NOT NULL,
            observed_at INTEGER NOT NULL,
            FOREIGN KEY (side, listing_id) REFERENCES listings(side, id) ON DELETE CASCADE
          );
          CREATE INDEX idx_prices_listing ON price_history(side, listing_id, observed_at);
          CREATE TABLE events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            side TEXT NOT NULL,
            listing_id TEXT,
            type TEXT NOT NULL,
            payload_json TEXT NOT NULL DEFAULT '{}',
            created_at INTEGER NOT NULL
          );
          CREATE INDEX idx_events_listing ON events(side, listing_id, created_at DESC);
          CREATE TABLE comparables (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            side TEXT NOT NULL,
            listing_id TEXT NOT NULL,
            source TEXT NOT NULL DEFAULT 'manual',
            title TEXT NOT NULL,
            price REAL NOT NULL,
            condition_label TEXT,
            url TEXT,
            sold_at INTEGER,
            similarity REAL NOT NULL DEFAULT 1,
            captured_at INTEGER NOT NULL,
            FOREIGN KEY (side, listing_id) REFERENCES listings(side, id) ON DELETE CASCADE
          );
          CREATE INDEX idx_comparables_listing ON comparables(side, listing_id);
          CREATE TABLE reference_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            side TEXT NOT NULL,
            label TEXT NOT NULL,
            aliases_json TEXT NOT NULL DEFAULT '[]',
            attributes_json TEXT NOT NULL DEFAULT '{}',
            photo_url TEXT,
            visual_hash TEXT,
            confirmed_count INTEGER NOT NULL DEFAULT 1,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
          );
          CREATE INDEX idx_references_side ON reference_items(side, label);
        `);
        this.db.prepare('INSERT INTO schema_migrations(version, applied_at) VALUES(1, ?)').run(Date.now());
      });
    }
    if (current < 2) {
      this.transaction(() => {
        this.db.exec(`
          ALTER TABLE reference_items ADD COLUMN edition TEXT;
          ALTER TABLE reference_items ADD COLUMN generation TEXT;
          ALTER TABLE reference_items ADD COLUMN condition_label TEXT;
          ALTER TABLE reference_items ADD COLUMN expected_accessories_json TEXT NOT NULL DEFAULT '[]';
          ALTER TABLE reference_items ADD COLUMN rarity_label TEXT;
          ALTER TABLE reference_items ADD COLUMN product_code TEXT;
          ALTER TABLE reference_items ADD COLUMN release_year INTEGER;
          ALTER TABLE reference_items ADD COLUMN target_low REAL;
          ALTER TABLE reference_items ADD COLUMN target_high REAL;
          ALTER TABLE reference_items ADD COLUMN notes TEXT NOT NULL DEFAULT '';

          CREATE TABLE financial_entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            side TEXT NOT NULL,
            listing_id TEXT NOT NULL,
            direction TEXT NOT NULL CHECK(direction IN ('expense','income')),
            category TEXT NOT NULL,
            label TEXT NOT NULL,
            amount REAL NOT NULL CHECK(amount > 0),
            occurred_at INTEGER NOT NULL,
            note TEXT NOT NULL DEFAULT '',
            source TEXT NOT NULL DEFAULT 'manual',
            linked_key TEXT,
            created_at INTEGER NOT NULL,
            FOREIGN KEY (side, listing_id) REFERENCES listings(side, id) ON DELETE CASCADE,
            UNIQUE(side, listing_id, linked_key)
          );
          CREATE INDEX idx_financial_listing ON financial_entries(side, listing_id, occurred_at);
          CREATE INDEX idx_financial_side ON financial_entries(side, direction, occurred_at);

          CREATE TABLE reference_photos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            reference_id INTEGER NOT NULL,
            url TEXT NOT NULL,
            visual_hash TEXT,
            angle_label TEXT,
            created_at INTEGER NOT NULL,
            FOREIGN KEY (reference_id) REFERENCES reference_items(id) ON DELETE CASCADE
          );
          CREATE INDEX idx_reference_photos ON reference_photos(reference_id);

          CREATE TABLE radar_scans (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            side TEXT NOT NULL,
            query TEXT NOT NULL,
            started_at INTEGER NOT NULL,
            finished_at INTEGER NOT NULL,
            duration_ms INTEGER NOT NULL,
            success INTEGER NOT NULL,
            received INTEGER NOT NULL DEFAULT 0,
            accepted INTEGER NOT NULL DEFAULT 0,
            error_code TEXT,
            error_message TEXT,
            backoff_ms INTEGER NOT NULL DEFAULT 0
          );
          CREATE INDEX idx_radar_scans_side ON radar_scans(side, started_at DESC);

          CREATE TABLE query_health (
            side TEXT NOT NULL,
            query TEXT NOT NULL,
            total_scans INTEGER NOT NULL DEFAULT 0,
            successful_scans INTEGER NOT NULL DEFAULT 0,
            consecutive_failures INTEGER NOT NULL DEFAULT 0,
            consecutive_empty INTEGER NOT NULL DEFAULT 0,
            last_success_at INTEGER,
            last_failure_at INTEGER,
            last_error TEXT,
            last_received INTEGER NOT NULL DEFAULT 0,
            last_accepted INTEGER NOT NULL DEFAULT 0,
            avg_duration_ms REAL NOT NULL DEFAULT 0,
            PRIMARY KEY(side, query)
          );

          CREATE TABLE radar_incidents (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            side TEXT NOT NULL,
            query TEXT,
            severity TEXT NOT NULL CHECK(severity IN ('warning','critical')),
            status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved')),
            code TEXT NOT NULL,
            message TEXT NOT NULL,
            first_seen_at INTEGER NOT NULL,
            last_seen_at INTEGER NOT NULL,
            resolved_at INTEGER,
            occurrences INTEGER NOT NULL DEFAULT 1
          );
          CREATE INDEX idx_incidents_side ON radar_incidents(side, status, last_seen_at DESC);
        `);
        this.db.prepare('INSERT INTO schema_migrations(version, applied_at) VALUES(2, ?)').run(Date.now());
      });
    }
    if (current < 3) {
      this.transaction(() => {
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS release_metadata (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at INTEGER NOT NULL
          );
          INSERT INTO release_metadata(key,value,updated_at)
          VALUES('release','2.0.0',strftime('%s','now')*1000)
          ON CONFLICT(key) DO UPDATE SET
            value=excluded.value,updated_at=excluded.updated_at;
        `);
        this.db.prepare('INSERT INTO schema_migrations(version, applied_at) VALUES(3, ?)').run(Date.now());
      });
    }
  }

  transaction(callback) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = callback();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  getSchemaVersion() {
    return this.db.prepare('SELECT COALESCE(MAX(version),0) AS version FROM schema_migrations').get().version;
  }

  integrityCheck() {
    return this.db.prepare('PRAGMA integrity_check').all().map(row => Object.values(row)[0]);
  }

  rowToListing(row) {
    if (!row) return null;
    return {
      id: row.id, side: row.side, title: row.title, price: row.price, currency: row.currency,
      photo: row.photo, url: row.url, detectedAt: row.detected_at, lastSeenAt: row.last_seen_at,
      score: row.score, confidence: row.confidence, tags: parse(row.tags_json, []),
      attributes: parse(row.attributes_json, {}), recognition: parse(row.recognition_json, null),
      comparableQuery: row.comparable_query, status: row.status, notes: row.notes,
      purchasePrice: row.purchase_price, salePrice: row.sale_price,
      purchasedAt: row.purchased_at, soldAt: row.sold_at
    };
  }

  getListings(side, limit = 500) {
    return this.db.prepare('SELECT * FROM listings WHERE side=? ORDER BY detected_at DESC LIMIT ?').all(side, limit).map(row => this.rowToListing(row));
  }

  saveListing(item) {
    this.saveListingsBatch([item]);
    return this.getListing(item.side, item.id);
  }

  saveListingsBatch(items) {
    if (!Array.isArray(items) || !items.length) return 0;
    const now = Date.now();
    if (!this._batchStmts) {
      this._batchStmts = {
        upsertListing: this.db.prepare(`
          INSERT INTO listings(side,id,title,price,currency,photo,url,detected_at,last_seen_at,score,confidence,tags_json,attributes_json,recognition_json,comparable_query)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(side,id) DO UPDATE SET title=excluded.title,price=excluded.price,currency=excluded.currency,
          photo=excluded.photo,url=excluded.url,last_seen_at=excluded.last_seen_at,score=excluded.score,
          confidence=excluded.confidence,tags_json=excluded.tags_json,attributes_json=excluded.attributes_json,
          recognition_json=excluded.recognition_json,comparable_query=excluded.comparable_query
        `),
        insertPrice: this.db.prepare('INSERT INTO price_history(side,listing_id,price,observed_at) VALUES(?,?,?,?)'),
        upsertSeen: this.db.prepare(`
          INSERT INTO seen_items(side,id,last_price,last_seen_at) VALUES(?,?,?,?)
          ON CONFLICT(side,id) DO UPDATE SET last_price=excluded.last_price,last_seen_at=excluded.last_seen_at
        `),
        insertEvent: this.db.prepare('INSERT INTO events(side,listing_id,type,payload_json,created_at) VALUES(?,?,?,?,?)')
      };
    }
    const { upsertListing, insertPrice, upsertSeen, insertEvent } = this._batchStmts;
    const logEvents = items.length <= 200;

    this.transaction(() => {
      for (const item of items) {
        const side = item.side || item.profileId;
        if (!side || !item.id) continue;
        const id = String(item.id);
        const price = finite(item.price) ?? 0;
        const detectedAt = item.detectedAt || now;
        upsertListing.run(
          side, id, item.title || 'Sans titre', price, item.currency || 'EUR',
          item.photo || null, item.url || `https://www.vinted.fr/items/${id}`,
          detectedAt, now, item.score ?? 0, item.confidence ?? 0,
          stringify(item.tags || []), stringify(item.attributes || {}),
          stringify(item.recognition || null), item.comparableQuery || null
        );
        insertPrice.run(side, id, price, detectedAt);
        upsertSeen.run(side, id, price, now);
        if (logEvents) {
          insertEvent.run(side, id, 'detected', stringify({ score: item.score, confidence: item.confidence }), now);
        }
      }
    });
    return items.length;
  }

  updatePrice(side, id, price, timestamp = Date.now()) {
    this.transaction(() => {
      this.db.prepare('UPDATE listings SET price=?,last_seen_at=? WHERE side=? AND id=?').run(price, timestamp, side, String(id));
      this.db.prepare('INSERT INTO price_history(side,listing_id,price,observed_at) VALUES(?,?,?,?)').run(side, String(id), price, timestamp);
      this.recordEvent(side, id, 'price_changed', { price });
    });
  }

  updateRecognition(side, id, recognition) {
    const result = this.db.prepare('UPDATE listings SET recognition_json=? WHERE side=? AND id=?').run(stringify(recognition), side, String(id));
    if (!result.changes) throw httpError('Annonce introuvable', 404);
    this.recordEvent(side, id, 'recognition_updated', {
      label: recognition?.label,
      confidence: recognition?.confidence
    });
    return this.getListing(side, id);
  }

  recordEvent(side, listingId, type, payload = {}) {
    this.db.prepare('INSERT INTO events(side,listing_id,type,payload_json,created_at) VALUES(?,?,?,?,?)')
      .run(side, listingId == null ? null : String(listingId), type, stringify(payload), Date.now());
  }

  getListing(side, id) {
    return this.rowToListing(this.db.prepare('SELECT * FROM listings WHERE side=? AND id=?').get(side, String(id)));
  }

  getDetail(side, id) {
    const listing = this.getListing(side, id);
    if (!listing) return null;
    listing.prices = this.db.prepare('SELECT price,observed_at AS observedAt FROM price_history WHERE side=? AND listing_id=? ORDER BY observed_at').all(side, String(id));
    listing.events = this.db.prepare('SELECT id,type,payload_json,created_at AS createdAt FROM events WHERE side=? AND listing_id=? ORDER BY created_at DESC LIMIT 100').all(side, String(id))
      .map(row => ({ ...row, payload: parse(row.payload_json, {}), payload_json: undefined }));
    listing.comparables = this.getComparables(side, id);
    listing.financialEntries = this.getFinancialEntries(side, id);
    listing.financialSummary = this.getFinancialSummary(side, id);
    return listing;
  }

  updateWorkflow(side, id, input) {
    const listing = this.getListing(side, id);
    if (!listing) throw httpError('Annonce introuvable', 404);
    const status = input.status || listing.status;
    if (!STATUSES.includes(status)) throw httpError('Statut invalide', 400);
    if (status !== listing.status && !TRANSITIONS[listing.status].includes(status)) {
      throw httpError(`Transition interdite : ${listing.status} → ${status}`, 400);
    }
    const purchasePrice = input.purchasePrice === undefined ? listing.purchasePrice : finite(input.purchasePrice);
    const salePrice = input.salePrice === undefined ? listing.salePrice : finite(input.salePrice);
    if (['purchased', 'listed', 'sold'].includes(status) && !(purchasePrice > 0)) throw httpError("Le prix d'achat est requis", 400);
    if (status === 'sold' && !(salePrice > 0)) throw httpError('Le prix de vente est requis', 400);
    const now = Date.now();
    this.transaction(() => {
      this.db.prepare(`
        UPDATE listings SET status=?,notes=?,purchase_price=?,sale_price=?,
        purchased_at=CASE WHEN ? IN ('purchased','listed','sold') THEN COALESCE(purchased_at,?) ELSE purchased_at END,
        sold_at=CASE WHEN ?='sold' THEN COALESCE(sold_at,?) WHEN ?!='sold' THEN NULL ELSE sold_at END
        WHERE side=? AND id=?
      `).run(status, String(input.notes ?? listing.notes ?? '').slice(0, 10000), purchasePrice, salePrice,
        status, now, status, now, status, side, String(id));
      this.syncWorkflowFinancial(side, id, {
        status,
        purchasePrice,
        salePrice,
        purchasedAt: listing.purchasedAt || now,
        soldAt: listing.soldAt || now
      });
      this.recordEvent(side, id, 'workflow_changed', { from: listing.status, to: status, purchasePrice, salePrice });
    });
    return this.getListing(side, id);
  }

  upsertAutomaticFinancial(side, id, entry) {
    this.db.prepare(`
      INSERT INTO financial_entries(
        side,listing_id,direction,category,label,amount,occurred_at,note,source,linked_key,created_at
      ) VALUES(?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(side,listing_id,linked_key) DO UPDATE SET
        direction=excluded.direction,category=excluded.category,label=excluded.label,
        amount=excluded.amount,occurred_at=excluded.occurred_at
    `).run(
      side, String(id), entry.direction, entry.category, entry.label, entry.amount,
      entry.occurredAt || Date.now(), '', 'workflow', entry.linkedKey, Date.now()
    );
  }

  syncWorkflowFinancial(side, id, workflow) {
    if (workflow.purchasePrice > 0) {
      this.upsertAutomaticFinancial(side, id, {
        direction: 'expense',
        category: 'purchase',
        label: "Prix d'achat",
        amount: workflow.purchasePrice,
        occurredAt: workflow.purchasedAt,
        linkedKey: 'workflow:purchase'
      });
    }
    if (workflow.status === 'sold' && workflow.salePrice > 0) {
      this.upsertAutomaticFinancial(side, id, {
        direction: 'income',
        category: 'sale',
        label: 'Prix de vente',
        amount: workflow.salePrice,
        occurredAt: workflow.soldAt,
        linkedKey: 'workflow:sale'
      });
    } else {
      this.db.prepare("DELETE FROM financial_entries WHERE side=? AND listing_id=? AND linked_key='workflow:sale'").run(side, String(id));
    }
  }

  addFinancialEntry(side, id, input) {
    if (!this.getListing(side, id)) throw httpError('Annonce introuvable', 404);
    const direction = input.direction === 'income' ? 'income' : input.direction === 'expense' ? 'expense' : null;
    if (!direction) throw httpError('Sens financier invalide', 400);
    const amount = finite(input.amount);
    if (!(amount > 0 && amount < 1000000)) throw httpError('Montant invalide', 400);
    const category = String(input.category || 'other').trim().slice(0, 60);
    const label = String(input.label || category).trim().slice(0, 160);
    if (!label) throw httpError('Libellé requis', 400);
    const result = this.db.prepare(`
      INSERT INTO financial_entries(
        side,listing_id,direction,category,label,amount,occurred_at,note,source,linked_key,created_at
      ) VALUES(?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      side, String(id), direction, category, label, amount,
      finite(input.occurredAt) || Date.now(), String(input.note || '').slice(0, 1000),
      'manual', null, Date.now()
    );
    this.recordEvent(side, id, 'financial_entry_added', {
      entryId: Number(result.lastInsertRowid), direction, category, amount
    });
    return Number(result.lastInsertRowid);
  }

  deleteFinancialEntry(side, listingId, entryId) {
    const entry = this.db.prepare('SELECT source FROM financial_entries WHERE id=? AND side=? AND listing_id=?')
      .get(Number(entryId), side, String(listingId));
    if (!entry) return false;
    if (entry.source !== 'manual') throw httpError('Cette écriture est liée au workflow', 400);
    const result = this.db.prepare('DELETE FROM financial_entries WHERE id=? AND side=? AND listing_id=?')
      .run(Number(entryId), side, String(listingId));
    if (result.changes) this.recordEvent(side, listingId, 'financial_entry_deleted', { entryId: Number(entryId) });
    return result.changes > 0;
  }

  getFinancialEntries(side, id) {
    return this.db.prepare(`
      SELECT id,direction,category,label,amount,occurred_at AS occurredAt,note,source,linked_key AS linkedKey
      FROM financial_entries WHERE side=? AND listing_id=?
      ORDER BY occurred_at DESC,id DESC
    `).all(side, String(id));
  }

  getFinancialSummary(side, id) {
    const row = this.db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN direction='expense' THEN amount ELSE 0 END),0) AS expenses,
        COALESCE(SUM(CASE WHEN direction='income' THEN amount ELSE 0 END),0) AS income,
        COUNT(*) AS entryCount
      FROM financial_entries WHERE side=? AND listing_id=?
    `).get(side, String(id));
    const net = row.income - row.expenses;
    return {
      expenses: +row.expenses.toFixed(2),
      income: +row.income.toFixed(2),
      net: +net.toFixed(2),
      roi: row.expenses > 0 ? +(net / row.expenses * 100).toFixed(1) : 0,
      entryCount: row.entryCount
    };
  }

  getPortfolioFinancial(side) {
    const row = this.db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN direction='expense' THEN amount ELSE 0 END),0) AS expenses,
        COALESCE(SUM(CASE WHEN direction='income' THEN amount ELSE 0 END),0) AS income,
        COUNT(DISTINCT listing_id) AS trackedObjects,
        COUNT(*) AS entryCount
      FROM financial_entries WHERE side=?
    `).get(side);
    const net = row.income - row.expenses;
    return {
      expenses: +row.expenses.toFixed(2),
      income: +row.income.toFixed(2),
      net: +net.toFixed(2),
      roi: row.expenses > 0 ? +(net / row.expenses * 100).toFixed(1) : 0,
      trackedObjects: row.trackedObjects,
      entryCount: row.entryCount
    };
  }

  getGlobalPortfolioFinancial() {
    const row = this.db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN direction='expense' THEN amount ELSE 0 END),0) AS expenses,
        COALESCE(SUM(CASE WHEN direction='income' THEN amount ELSE 0 END),0) AS income,
        COUNT(DISTINCT side || ':' || listing_id) AS trackedObjects,
        COUNT(*) AS entryCount
      FROM financial_entries
    `).get();
    const net = row.income - row.expenses;
    return {
      expenses: +row.expenses.toFixed(2),
      income: +row.income.toFixed(2),
      net: +net.toFixed(2),
      roi: row.expenses > 0 ? +(net / row.expenses * 100).toFixed(1) : 0,
      trackedObjects: row.trackedObjects,
      entryCount: row.entryCount
    };
  }

  addComparable(side, id, input) {
    if (!this.getListing(side, id)) throw httpError('Annonce introuvable', 404);
    const price = finite(input.price);
    if (!(price > 0 && price < 100000)) throw httpError('Prix comparable invalide', 400);
    const result = this.db.prepare(`
      INSERT INTO comparables(side,listing_id,source,title,price,condition_label,url,sold_at,similarity,captured_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)
    `).run(side, String(id), String(input.source || 'manual').slice(0, 40),
      String(input.title || 'Comparable manuel').slice(0, 300), price,
      String(input.condition || '').slice(0, 100) || null, String(input.url || '').slice(0, 2000) || null,
      finite(input.soldAt), Math.max(0, Math.min(1, finite(input.similarity) ?? 1)), Date.now());
    this.recordEvent(side, id, 'comparable_added', { comparableId: Number(result.lastInsertRowid), price });
    return Number(result.lastInsertRowid);
  }

  deleteComparable(side, listingId, comparableId) {
    const result = this.db.prepare('DELETE FROM comparables WHERE id=? AND side=? AND listing_id=?').run(Number(comparableId), side, String(listingId));
    return result.changes > 0;
  }

  getComparables(side, id) {
    return this.db.prepare(`
      SELECT id,source,title,price,condition_label AS condition,url,sold_at AS soldAt,
      similarity,captured_at AS capturedAt FROM comparables WHERE side=? AND listing_id=? ORDER BY captured_at DESC
    `).all(side, String(id));
  }

  addReference(side, listing, input, visualHash = null) {
    const label = String(input.label || '').trim().slice(0, 200);
    if (!label) throw httpError('Le libellé de référence est requis', 400);
    const aliases = Array.isArray(input.aliases) ? input.aliases.map(String).map(x => x.trim()).filter(Boolean).slice(0, 30) : [];
    const accessories = Array.isArray(input.expectedAccessories)
      ? input.expectedAccessories.map(String).map(value => value.trim()).filter(Boolean).slice(0, 80)
      : [];
    const metadata = {
      edition: String(input.edition || '').trim().slice(0, 160) || null,
      generation: String(input.generation || '').trim().slice(0, 80) || null,
      condition: String(input.condition || '').trim().slice(0, 100) || null,
      rarity: String(input.rarity || '').trim().slice(0, 80) || null,
      productCode: String(input.productCode || '').trim().slice(0, 100) || null,
      releaseYear: finite(input.releaseYear),
      targetLow: finite(input.targetLow),
      targetHigh: finite(input.targetHigh),
      notes: String(input.notes || '').slice(0, 5000)
    };
    const existing = this.db.prepare('SELECT * FROM reference_items WHERE side=? AND lower(label)=lower(?)').get(side, label);
    const now = Date.now();
    let id;
    if (existing) {
      const merged = [...new Set([...parse(existing.aliases_json, []), ...aliases, listing.title])].slice(0, 40);
      this.db.prepare(`
        UPDATE reference_items SET aliases_json=?,attributes_json=?,photo_url=?,visual_hash=COALESCE(?,visual_hash),
        edition=COALESCE(?,edition),generation=COALESCE(?,generation),
        condition_label=COALESCE(?,condition_label),expected_accessories_json=?,
        rarity_label=COALESCE(?,rarity_label),product_code=COALESCE(?,product_code),
        release_year=COALESCE(?,release_year),target_low=COALESCE(?,target_low),
        target_high=COALESCE(?,target_high),notes=CASE WHEN ?!='' THEN ? ELSE notes END,
        confirmed_count=confirmed_count+1,updated_at=? WHERE id=?
      `).run(
        stringify(merged), stringify(listing.attributes || {}), listing.photo || null, visualHash,
        metadata.edition, metadata.generation, metadata.condition,
        stringify(accessories.length ? accessories : parse(existing.expected_accessories_json, [])),
        metadata.rarity, metadata.productCode, metadata.releaseYear, metadata.targetLow,
        metadata.targetHigh, metadata.notes, metadata.notes, now, existing.id
      );
      id = existing.id;
    } else {
      const result = this.db.prepare(`
        INSERT INTO reference_items(
          side,label,aliases_json,attributes_json,photo_url,visual_hash,created_at,updated_at,
          edition,generation,condition_label,expected_accessories_json,rarity_label,
          product_code,release_year,target_low,target_high,notes
        ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).run(side, label, stringify([...new Set([listing.title, ...aliases])]), stringify(listing.attributes || {}),
        listing.photo || null, visualHash, now, now, metadata.edition, metadata.generation,
        metadata.condition, stringify(accessories), metadata.rarity, metadata.productCode,
        metadata.releaseYear, metadata.targetLow, metadata.targetHigh, metadata.notes);
      id = Number(result.lastInsertRowid);
    }
    if (listing.photo && /^https?:\/\//i.test(listing.photo)) {
      this.addReferencePhoto(id, {
        url: listing.photo,
        visualHash,
        angle: String(input.photoAngle || 'annonce').slice(0, 60)
      }, { silent: true });
    }
    this.recordEvent(side, listing.id, 'reference_confirmed', { referenceId: id, label });
    return this.getReference(id);
  }

  addReferencePhoto(referenceId, input, options = {}) {
    const reference = this.db.prepare('SELECT id,side FROM reference_items WHERE id=?').get(Number(referenceId));
    if (!reference) throw httpError('Référence introuvable', 404);
    const url = String(input.url || '').trim().slice(0, 2000);
    if (!/^https?:\/\//i.test(url)) throw httpError('URL de photo invalide', 400);
    const existing = this.db.prepare('SELECT id FROM reference_photos WHERE reference_id=? AND url=?').get(Number(referenceId), url);
    if (existing) return existing.id;
    const result = this.db.prepare('INSERT INTO reference_photos(reference_id,url,visual_hash,angle_label,created_at) VALUES(?,?,?,?,?)')
      .run(Number(referenceId), url, input.visualHash || null, String(input.angle || '').trim().slice(0, 60) || null, Date.now());
    if (!options.silent) {
      this.recordEvent(reference.side, null, 'reference_photo_added', { referenceId: Number(referenceId), photoId: Number(result.lastInsertRowid) });
    }
    return Number(result.lastInsertRowid);
  }

  getReference(id) {
    const row = this.db.prepare('SELECT * FROM reference_items WHERE id=?').get(Number(id));
    return row && {
      id: row.id, side: row.side, label: row.label, aliases: parse(row.aliases_json, []),
      attributes: parse(row.attributes_json, {}), photoUrl: row.photo_url, visualHash: row.visual_hash,
      confirmedCount: row.confirmed_count, createdAt: row.created_at, updatedAt: row.updated_at,
      edition: row.edition, generation: row.generation, condition: row.condition_label,
      expectedAccessories: parse(row.expected_accessories_json, []), rarity: row.rarity_label,
      productCode: row.product_code, releaseYear: row.release_year,
      targetLow: row.target_low, targetHigh: row.target_high, notes: row.notes,
      photos: this.db.prepare('SELECT id,url,visual_hash AS visualHash,angle_label AS angle,created_at AS createdAt FROM reference_photos WHERE reference_id=? ORDER BY created_at DESC').all(row.id)
    };
  }

  getReferences(side) {
    return this.db.prepare('SELECT id FROM reference_items WHERE side=? ORDER BY confirmed_count DESC,updated_at DESC').all(side).map(row => this.getReference(row.id));
  }

  getAllReferences(profileId = null) {
    if (profileId) return this.getReferences(profileId);
    return this.db.prepare('SELECT id FROM reference_items ORDER BY confirmed_count DESC,updated_at DESC').all().map(row => this.getReference(row.id));
  }

  deleteReference(id) {
    const row = this.db.prepare('SELECT id,side FROM reference_items WHERE id=?').get(Number(id));
    if (!row) return null;
    this.db.prepare('DELETE FROM reference_items WHERE id=?').run(Number(id));
    return row;
  }

  recordRadarScan(side, input) {
    const query = String(input.query || '').trim().slice(0, 500) || 'recherche inconnue';
    const success = Boolean(input.success);
    const received = Math.max(0, Number(input.received) || 0);
    const accepted = Math.max(0, Number(input.accepted) || 0);
    const durationMs = Math.max(0, Math.round(Number(input.durationMs) || 0));
    const now = Date.now();
    this.transaction(() => {
      this.db.prepare(`
        INSERT INTO radar_scans(
          side,query,started_at,finished_at,duration_ms,success,received,accepted,
          error_code,error_message,backoff_ms
        ) VALUES(?,?,?,?,?,?,?,?,?,?,?)
      `).run(
        side, query, input.startedAt || now - durationMs, now, durationMs, success ? 1 : 0,
        received, accepted, input.errorCode || null,
        String(input.errorMessage || '').slice(0, 1000) || null,
        Math.max(0, Number(input.backoffMs) || 0)
      );

      this.db.prepare(`
        INSERT INTO query_health(
          side,query,total_scans,successful_scans,consecutive_failures,consecutive_empty,
          last_success_at,last_failure_at,last_error,last_received,last_accepted,avg_duration_ms
        ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(side,query) DO UPDATE SET
          total_scans=query_health.total_scans+1,
          successful_scans=query_health.successful_scans+excluded.successful_scans,
          consecutive_failures=CASE WHEN excluded.successful_scans=1 THEN 0 ELSE query_health.consecutive_failures+1 END,
          consecutive_empty=CASE
            WHEN excluded.successful_scans=0 OR excluded.last_received>0 THEN 0
            ELSE query_health.consecutive_empty+1
          END,
          last_success_at=COALESCE(excluded.last_success_at,query_health.last_success_at),
          last_failure_at=COALESCE(excluded.last_failure_at,query_health.last_failure_at),
          last_error=CASE WHEN excluded.successful_scans=1 THEN NULL ELSE excluded.last_error END,
          last_received=excluded.last_received,last_accepted=excluded.last_accepted,
          avg_duration_ms=(
            query_health.avg_duration_ms*query_health.total_scans+excluded.avg_duration_ms
          )/(query_health.total_scans+1)
      `).run(
        side, query, 1, success ? 1 : 0, success ? 0 : 1,
        success && received === 0 ? 1 : 0,
        success ? now : null, success ? null : now,
        success ? null : String(input.errorMessage || 'Échec du scan').slice(0, 1000),
        received, accepted, durationMs
      );

      const health = this.db.prepare('SELECT * FROM query_health WHERE side=? AND query=?').get(side, query);
      if (!success) {
        const code = String(input.errorCode || 'SCAN_ERROR').slice(0, 80);
        const severity = code === 'AUTH' || health.consecutive_failures >= 3 ? 'critical' : 'warning';
        this.upsertIncident(side, query, code, String(input.errorMessage || 'Échec du scan'), severity, now);
      } else if (received === 0 && health.consecutive_empty >= 3) {
        this.upsertIncident(side, query, 'EMPTY_RESULTS', `Aucun résultat depuis ${health.consecutive_empty} scans consécutifs`, 'warning', now);
      } else if (received > 0) {
        this.db.prepare("UPDATE radar_incidents SET status='resolved',resolved_at=? WHERE side=? AND query=? AND status='open'").run(now, side, query);
      }
    });
  }

  upsertIncident(side, query, code, message, severity, timestamp = Date.now()) {
    const existing = this.db.prepare(`
      SELECT id FROM radar_incidents WHERE side=? AND query=? AND code=? AND status='open'
      ORDER BY last_seen_at DESC LIMIT 1
    `).get(side, query, code);
    if (existing) {
      this.db.prepare('UPDATE radar_incidents SET severity=?,message=?,last_seen_at=?,occurrences=occurrences+1 WHERE id=?')
        .run(severity, String(message).slice(0, 1000), timestamp, existing.id);
      return existing.id;
    }
    const result = this.db.prepare(`
      INSERT INTO radar_incidents(side,query,severity,status,code,message,first_seen_at,last_seen_at,occurrences)
      VALUES(?,?,?,'open',?,?,?,?,1)
    `).run(side, query, severity, code, String(message).slice(0, 1000), timestamp, timestamp);
    return Number(result.lastInsertRowid);
  }

  getReliability(side) {
    const queries = this.db.prepare(`
      SELECT side,query,total_scans AS totalScans,successful_scans AS successfulScans,
      consecutive_failures AS consecutiveFailures,consecutive_empty AS consecutiveEmpty,
      last_success_at AS lastSuccessAt,last_failure_at AS lastFailureAt,last_error AS lastError,
      last_received AS lastReceived,last_accepted AS lastAccepted,ROUND(avg_duration_ms) AS avgDurationMs
      FROM query_health WHERE side=? ORDER BY last_success_at DESC,query
    `).all(side);
    const incidents = this.db.prepare(`
      SELECT id,side,query,severity,status,code,message,first_seen_at AS firstSeenAt,
      last_seen_at AS lastSeenAt,resolved_at AS resolvedAt,occurrences
      FROM radar_incidents WHERE side=? AND status='open'
      ORDER BY CASE severity WHEN 'critical' THEN 0 ELSE 1 END,last_seen_at DESC
    `).all(side);
    const totals = queries.reduce((s, q) => { s.total += q.totalScans; s.success += q.successfulScans; return s; }, { total: 0, success: 0 });
    const successRate = totals.total ? Math.round(totals.success / totals.total * 100) : 100;
    const status = !totals.total
      ? 'idle'
      : incidents.some(i => i.severity === 'critical') || queries.some(q => q.consecutiveFailures >= 3)
        ? 'critical'
        : incidents.length || successRate < 90 ? 'degraded' : 'healthy';
    const recentScans = this.db.prepare(`
      SELECT id,side,query,started_at AS startedAt,finished_at AS finishedAt,duration_ms AS durationMs,
      success,received,accepted,error_code AS errorCode,error_message AS errorMessage,backoff_ms AS backoffMs
      FROM radar_scans WHERE side=? ORDER BY started_at DESC LIMIT 30
    `).all(side).map(scan => ({ ...scan, success: Boolean(scan.success) }));
    return { status, successRate, totalScans: totals.total, openIncidents: incidents.length, queries, incidents, recentScans };
  }

  getAllReliability(profileId = null) {
    if (profileId) return this.getReliability(profileId);
    const queries = this.db.prepare(`
      SELECT side,query,total_scans AS totalScans,successful_scans AS successfulScans,
      consecutive_failures AS consecutiveFailures,consecutive_empty AS consecutiveEmpty,
      last_success_at AS lastSuccessAt,last_failure_at AS lastFailureAt,last_error AS lastError,
      last_received AS lastReceived,last_accepted AS lastAccepted,ROUND(avg_duration_ms) AS avgDurationMs
      FROM query_health ORDER BY last_success_at DESC,side,query
    `).all();
    const incidents = this.db.prepare(`
      SELECT id,side,query,severity,status,code,message,first_seen_at AS firstSeenAt,
      last_seen_at AS lastSeenAt,resolved_at AS resolvedAt,occurrences
      FROM radar_incidents WHERE status='open'
      ORDER BY CASE severity WHEN 'critical' THEN 0 ELSE 1 END,last_seen_at DESC
    `).all();
    const totals = queries.reduce((s, q) => { s.total += q.totalScans; s.success += q.successfulScans; return s; }, { total: 0, success: 0 });
    const successRate = totals.total ? Math.round(totals.success / totals.total * 100) : 100;
    const status = !totals.total
      ? 'idle'
      : incidents.some(i => i.severity === 'critical') || queries.some(q => q.consecutiveFailures >= 3)
        ? 'critical'
        : incidents.length || successRate < 90 ? 'degraded' : 'healthy';
    const recentScans = this.db.prepare(`
      SELECT id,side,query,started_at AS startedAt,finished_at AS finishedAt,duration_ms AS durationMs,
      success,received,accepted,error_code AS errorCode,error_message AS errorMessage,backoff_ms AS backoffMs
      FROM radar_scans ORDER BY started_at DESC LIMIT 40
    `).all().map(scan => ({ ...scan, success: Boolean(scan.success) }));
    return { status, successRate, totalScans: totals.total, openIncidents: incidents.length, queries, incidents, recentScans };
  }

  backup(destination) {
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    this.db.exec('PRAGMA wal_checkpoint(FULL)');
    fs.copyFileSync(this.file, destination);
    return destination;
  }

  getStats(side) {
    const workflow = Object.fromEntries(STATUSES.map(status => [status, 0]));
    for (const row of this.db.prepare('SELECT status,COUNT(*) AS count FROM listings WHERE side=? GROUP BY status').all(side)) {
      workflow[row.status] = row.count;
    }
    const totals = this.db.prepare(`
      SELECT COUNT(*) AS total,COALESCE(AVG(score),0) AS avgScore,COALESCE(AVG(confidence),0) AS avgConfidence
      FROM listings WHERE side=?
    `).get(side);
    return {
      ...totals,
      workflow,
      references: this.db.prepare('SELECT COUNT(*) AS count FROM reference_items WHERE side=?').get(side).count,
      financial: this.getPortfolioFinancial(side),
      reliability: this.getReliability(side)
    };
  }

  clearSide(side) {
    this.transaction(() => {
      this.db.prepare('DELETE FROM listings WHERE side=?').run(side);
      this.db.prepare('DELETE FROM seen_items WHERE side=?').run(side);
      this.db.prepare('DELETE FROM events WHERE side=?').run(side);
      this.db.prepare('DELETE FROM radar_scans WHERE side=?').run(side);
      this.db.prepare('DELETE FROM query_health WHERE side=?').run(side);
      this.db.prepare('DELETE FROM radar_incidents WHERE side=?').run(side);
    });
  }

  close() {
    this.db.close();
  }
}

module.exports = { Repository, STATUSES, TRANSITIONS, quantile };
