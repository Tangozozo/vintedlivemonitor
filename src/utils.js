'use strict';

function normalize(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, number(value, min)));
}

function priceOf(item) {
  const raw = item?.price?.amount ?? item?.total_item_price?.amount ?? item?.price;
  return number(raw, NaN);
}

function photoOf(item) {
  const raw = item?.photo?.url || item?.photos?.[0]?.url || item?.photoUrl || null;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return /^https?:\/\/\S+$/i.test(trimmed) ? trimmed : null;
}

function randomTriangular(min, max) {
  const u = Math.random();
  const v = Math.random();
  return Math.round(min + ((u + v) / 2) * (max - min));
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function percentile(values, p) {
  if (!Array.isArray(values) || !values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return +sorted[idx].toFixed(2);
}

function redactSecrets(text) {
  if (text === null || text === undefined) return '';
  return String(text)
    .replace(/https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/[^\s"']+/gi, 'https://discord.com/api/webhooks/[REDACTED]')
    .replace(/\b\d{7,12}:[A-Za-z0-9_-]{25,}\b/g, '[TELEGRAM_TOKEN_REDACTED]')
    .replace(/((?:_vinted_fr_session|access_token_web|v_udt|Cookie|Authorization)\s*[:=]\s*)([^\s;"'\r\n]+)/gi, '$1[REDACTED]');
}

function slugifyId(value) {
  return normalize(value).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || `profil-${Date.now()}`;
}

module.exports = {
  normalize,
  number,
  clamp,
  priceOf,
  photoOf,
  randomTriangular,
  csvCell,
  percentile,
  redactSecrets,
  slugifyId
};
