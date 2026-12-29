'use strict';

const { percentile, clamp } = require('./utils');

function pushBounded(arr, value, max = 1000) {
  if (!Number.isFinite(value)) return;
  arr.push(Math.max(0, value));
  if (arr.length > max) arr.shift();
}

class MetricsCollector {
  constructor(store) {
    this.store = store;
    this.startedAt = Date.now();
    this.latenciesMs = [];
    this.receptionTimesMs = [];
    this.classificationTimesMs = [];
    this.displayTimesMs = [];
    this.queueLagsMs = [];
    this.notificationTimesMs = [];
    this.uiResponseTimesMs = [];

    this.counters = {
      processed: 0,
      accepted: 0,
      duplicatesAvoided: 0,
      errors: 0,
      relevantReports: 0,
      misclassifiedReports: 0,
      missedNotifications: 0
    };

    this.errorsByCode = {};
    this.storageBytes = 0;
    this.deliveryRatePct = 100;
    this.auditHistory = [];
  }

  async init() {
    const saved = await this.store.read('metrics-history', {});
    this.auditHistory = Array.isArray(saved.auditHistory) ? saved.auditHistory.slice(-100) : [];
    this.storageBytes = await this.store.getStorageBytes();
  }

  recordReception(ms) { pushBounded(this.receptionTimesMs, ms); }
  recordClassification(ms) { pushBounded(this.classificationTimesMs, ms); }
  recordDisplay(ms) { pushBounded(this.displayTimesMs, ms); }
  recordQueueLag(ms) { pushBounded(this.queueLagsMs, ms); }
  recordNotification(ms) { pushBounded(this.notificationTimesMs, ms); }
  recordUiResponse(ms) { pushBounded(this.uiResponseTimesMs, ms, 500); }

  recordProcessed(latencyMs, accepted) {
    this.counters.processed += 1;
    if (accepted) this.counters.accepted += 1;
    pushBounded(this.latenciesMs, latencyMs);
  }

  recordDuplicate() { this.counters.duplicatesAvoided += 1; }

  recordError(code = 'UNKNOWN') {
    this.counters.errors += 1;
    this.errorsByCode[code] = (this.errorsByCode[code] || 0) + 1;
  }

  recordRelevant() { this.counters.relevantReports += 1; }
  recordMisclassified() { this.counters.misclassifiedReports += 1; }
  recordMissedNotification() { this.counters.missedNotifications += 1; }
  updateStorageBytes(bytes) { this.storageBytes = Number(bytes) || 0; }
  updateDeliveryRate(ratePct) { this.deliveryRatePct = Number.isFinite(ratePct) ? ratePct : 100; }

  precisionRatePct() {
    const total = this.counters.relevantReports + this.counters.misclassifiedReports;
    return total > 0 ? +((this.counters.relevantReports / total) * 100).toFixed(2) : 100;
  }

  snapshot() {
    const mem = process.memoryUsage();
    const totalOps = this.counters.processed + this.counters.errors;
    const errorRate = totalOps > 0 ? +((this.counters.errors / totalOps) * 100).toFixed(2) : 0;

    return {
      uptimeSec: Math.round((Date.now() - this.startedAt) / 1000),
      processed: this.counters.processed,
      accepted: this.counters.accepted,
      duplicatesAvoided: this.counters.duplicatesAvoided,
      errors: this.counters.errors,
      errorRatePct: errorRate,
      errorsByCode: { ...this.errorsByCode },
      relevantReports: this.counters.relevantReports,
      misclassifiedReports: this.counters.misclassifiedReports,
      precisionRatePct: this.precisionRatePct(),
      missedNotifications: this.counters.missedNotifications,
      deliveryRatePct: this.deliveryRatePct,
      latencyMedianMs: percentile(this.latenciesMs, 50),
      latencyP95Ms: percentile(this.latenciesMs, 95),
      latencyP99Ms: percentile(this.latenciesMs, 99),
      receptionMedianMs: percentile(this.receptionTimesMs, 50),
      receptionP95Ms: percentile(this.receptionTimesMs, 95),
      classificationMedianMs: percentile(this.classificationTimesMs, 50),
      classificationP95Ms: percentile(this.classificationTimesMs, 95),
      classificationP99Ms: percentile(this.classificationTimesMs, 99),
      displayMedianMs: percentile(this.displayTimesMs, 50),
      displayP95Ms: percentile(this.displayTimesMs, 95),
      queueLagMedianMs: percentile(this.queueLagsMs, 50),
      queueLagP95Ms: percentile(this.queueLagsMs, 95),
      queueLagP99Ms: percentile(this.queueLagsMs, 99),
      notificationMedianMs: percentile(this.notificationTimesMs, 50),
      notificationP95Ms: percentile(this.notificationTimesMs, 95),
      notificationP99Ms: percentile(this.notificationTimesMs, 99),
      throughputPerSec: this.uptimeSecVal ? Math.round(this.counters.processed / this.uptimeSecVal) : this.counters.processed,
      uiResponseMedianMs: percentile(this.uiResponseTimesMs, 50),
      memoryRssMb: +(mem.rss / (1024 * 1024)).toFixed(2),
      memoryHeapMb: +(mem.heapUsed / (1024 * 1024)).toFixed(2),
      storageKb: +(this.storageBytes / 1024).toFixed(2)
    };
  }

  async runAudit({ manager = null, autoTuning = {} } = {}) {
    const current = this.snapshot();
    const previous = this.auditHistory[this.auditHistory.length - 1]?.metrics || null;
    const regressions = [];
    const improvements = [];

    if (previous) {
      if (current.latencyP95Ms > previous.latencyP95Ms * 1.25 + 15) {
        regressions.push(`Latence p95 en hausse (${previous.latencyP95Ms} ms → ${current.latencyP95Ms} ms)`);
      }
      if (previous.latencyP99Ms && current.latencyP99Ms > previous.latencyP99Ms * 1.3 + 20) {
        regressions.push(`Latence p99 en hausse (${previous.latencyP99Ms} ms → ${current.latencyP99Ms} ms)`);
      }
      if (current.errorRatePct > previous.errorRatePct + 2) {
        regressions.push(`Taux d'erreur en hausse (${previous.errorRatePct}% → ${current.errorRatePct}%)`);
      }
      if (current.misclassifiedReports > previous.misclassifiedReports) {
        regressions.push(`Nouveaux signalements de mauvais classement (+${current.misclassifiedReports - previous.misclassifiedReports})`);
      }
      if (current.deliveryRatePct < 95 && current.deliveryRatePct < previous.deliveryRatePct) {
        regressions.push(`Taux de livraison notifications en baisse (${previous.deliveryRatePct}% → ${current.deliveryRatePct}%)`);
      }
      if (current.memoryHeapMb > previous.memoryHeapMb * 1.3 + 20) {
        regressions.push(`Empreinte heap en hausse (${previous.memoryHeapMb} Mo → ${current.memoryHeapMb} Mo)`);
      }
    }

    if (current.errorRatePct > 5) {
      improvements.push({ priority: 'Haute', impact: 'Élevé', effort: 'Faible', action: 'Vérifier les cookies/sources et augmenter minDelayMs pour réduire les 429.' });
    }
    if (current.deliveryRatePct < 95) {
      improvements.push({ priority: 'Haute', impact: 'Élevé', effort: 'Faible', action: 'Vérifier la configuration Discord/Telegram suite aux échecs de livraison.' });
    }
    if (current.precisionRatePct < 80) {
      improvements.push({ priority: 'Haute', impact: 'Élevé', effort: 'Moyen', action: 'Enrichir les mots-clés exclus et vendeurs bloqués sur les profils concernés.' });
    }
    if (current.queueLagP95Ms > 500) {
      improvements.push({ priority: 'Moyenne', impact: 'Moyen', effort: 'Faible', action: 'Fractionner les lots entrants ou espacer les scans parallèles.' });
    }
    if (!improvements.length) {
      improvements.push({ priority: 'Info', impact: 'Stable', effort: 'Aucun', action: 'Aucune dérive détectée — paramètres actuels optimaux.' });
    }

    const localAdjustments = [];
    if (manager && autoTuning.enabled && current.queueLagP95Ms > Number(autoTuning.queueLagHighMs || 1500)) {
      const floor = Number(autoTuning.minDelayFloorMs || 30000);
      const ceil = Number(autoTuning.maxDelayCeilMs || 600000);
      for (const profile of manager.profiles.values()) {
        const nextMin = clamp(Math.round(profile.minDelayMs * 1.15), floor, ceil);
        if (nextMin !== profile.minDelayMs) {
          profile.minDelayMs = nextMin;
          profile.maxDelayMs = Math.max(profile.maxDelayMs, nextMin);
          localAdjustments.push(`Délai min de ${profile.label} ajusté à ${Math.round(nextMin / 1000)}s`);
        }
      }
    }

    const report = { ts: Date.now(), metrics: current, regressions, improvements, localAdjustments };
    this.auditHistory.push(report);
    this.auditHistory = this.auditHistory.slice(-100);
    await this.store.write('metrics-history', { auditHistory: this.auditHistory });
    return report;
  }
}

module.exports = { MetricsCollector };
