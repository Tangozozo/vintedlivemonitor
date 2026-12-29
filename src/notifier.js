'use strict';

const EventEmitter = require('node:events');
const { redactSecrets } = require('./utils');

class Notifier extends EventEmitter {
  constructor(config = {}, { fetchImpl = globalThis.fetch, timeoutMs = 15000, concurrency = 4, maxQueueSize = 500 } = {}) {
    super();
    this.config = {
      local: true,
      discordWebhookUrl: '',
      telegramBotToken: '',
      telegramChatId: '',
      notifyOnPriceDrop: true,
      minScoreToNotify: 50,
      digestMode: false,
      priorityScore: 75,
      ...config
    };
    this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs;
    this.concurrency = Math.max(1, Number(concurrency) || 4);
    this.maxQueueSize = Math.max(20, Number(maxQueueSize) || 500);
    this.queue = [];
    this.digestBuffer = [];
    this.inFlight = 0;
    this.idleResolvers = [];
    this.stats = {
      attempted: 0,
      delivered: 0,
      sentLocal: 0,
      sentDiscord: 0,
      sentTelegram: 0,
      failed: 0,
      droppedQueueFull: 0,
      lastError: null
    };
  }

  updateConfig(patch = {}) {
    const allowed = [
      'local', 'discordWebhookUrl', 'telegramBotToken', 'telegramChatId',
      'notifyOnPriceDrop', 'minScoreToNotify', 'digestMode', 'priorityScore'
    ];
    for (const key of allowed) {
      if (Object.hasOwn(patch, key)) this.config[key] = patch[key];
    }
  }

  deliveryRatePct() {
    return this.stats.attempted > 0
      ? +((this.stats.delivered / this.stats.attempted) * 100).toFixed(2)
      : 100;
  }

  publicConfig() {
    return {
      local: Boolean(this.config.local),
      discordConfigured: Boolean(this.config.discordWebhookUrl),
      telegramConfigured: Boolean(this.config.telegramBotToken && this.config.telegramChatId),
      notifyOnPriceDrop: Boolean(this.config.notifyOnPriceDrop),
      minScoreToNotify: Number(this.config.minScoreToNotify || 0),
      digestMode: Boolean(this.config.digestMode),
      priorityScore: Number(this.config.priorityScore ?? 75),
      digestPending: this.digestBuffer.length,
      deliveryRatePct: this.deliveryRatePct(),
      stats: { ...this.stats }
    };
  }

  enqueue(notification) {
    if (
      this.config.digestMode &&
      notification.kind !== 'price-drop' &&
      notification.kind !== 'digest' &&
      Number(notification.score || 0) < Number(this.config.priorityScore ?? 75)
    ) {
      this.digestBuffer.push(notification);
      if (this.digestBuffer.length > 50) this.digestBuffer.shift();
      this.emit('digest-queued', { pending: this.digestBuffer.length });
      return Promise.resolve();
    }
    if (this.queue.length >= this.maxQueueSize) {
      this.queue.shift();
      this.stats.droppedQueueFull += 1;
    }
    this.queue.push(notification);
    return this.drain();
  }

  async flushDigest() {
    if (!this.digestBuffer.length) return { flushed: 0 };
    const batch = this.digestBuffer.splice(0, this.digestBuffer.length);
    const top = [...batch].sort((a, b) => (b.score || 0) - (a.score || 0))[0];
    const summaryLines = batch.slice(0, 8).map(it => `• [${it.profileLabel}] ${it.title} — ${it.price} € (${it.score}/100)`);
    await this.enqueue({
      kind: 'digest',
      id: `digest-${Date.now()}`,
      profileId: 'digest',
      profileLabel: `Digest (${batch.length} annonces)`,
      title: `${batch.length} nouvelle(s) annonce(s) regroupée(s)`,
      summary: summaryLines.join('\n'),
      price: top?.price ?? 0,
      score: top?.score ?? 50,
      confidence: 85,
      photo: top?.photo || null,
      url: top?.url || 'https://www.vinted.fr/',
      tags: ['Digest']
    });
    return { flushed: batch.length };
  }

  whenIdle() {
    if (!this.queue.length && this.inFlight === 0) return Promise.resolve();
    return new Promise(resolve => this.idleResolvers.push(resolve));
  }

  async drain() {
    while (this.queue.length && this.inFlight < this.concurrency) {
      const job = this.queue.shift();
      this.inFlight += 1;
      Promise.resolve()
        .then(() => this.deliver(job))
        .catch(() => {})
        .finally(() => {
          this.inFlight -= 1;
          if (this.queue.length) {
            this.drain();
          } else if (this.inFlight === 0) {
            const resolvers = this.idleResolvers.splice(0, this.idleResolvers.length);
            for (const resolve of resolvers) resolve();
          }
        });
    }
    return this.whenIdle();
  }

  async deliver(job) {
    const startNs = process.hrtime.bigint();
    const isDrop = job.kind === 'price-drop';
    if (this.config.local) {
      this.stats.attempted += 1;
      this.stats.delivered += 1;
      this.stats.sentLocal += 1;
      this.emit('local-notification', job);
    }

    const tasks = [];
    if (this.config.discordWebhookUrl) {
      this.stats.attempted += 1;
      tasks.push(this.sendDiscord(job, isDrop).then(() => {
        this.stats.delivered += 1;
        this.stats.sentDiscord += 1;
      }));
    }
    if (this.config.telegramBotToken && this.config.telegramChatId) {
      this.stats.attempted += 1;
      tasks.push(this.sendTelegram(job, isDrop).then(() => {
        this.stats.delivered += 1;
        this.stats.sentTelegram += 1;
      }));
    }

    if (tasks.length) {
      const results = await Promise.allSettled(tasks);
      for (const res of results) {
        if (res.status === 'rejected') {
          this.stats.failed += 1;
          this.stats.lastError = redactSecrets(res.reason?.message || 'Échec notification');
          this.emit('notification-error', { error: this.stats.lastError, itemId: job.id });
        }
      }
    }
    const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    this.emit('delivered', { id: job.id, durationMs: +elapsedMs.toFixed(2) });
  }

  async sendDiscord(job, isDrop) {
    const title = isDrop
      ? `📉 Baisse de prix : ${job.title}`
      : (job.kind === 'digest' ? `📦 ${job.title}` : `✨ ${job.profileLabel} — ${job.title}`);
    const description = isDrop
      ? `Prix : **${job.oldPrice} € → ${job.price} €**\nScore : **${job.score}/100**`
      : (job.summary || `Prix : **${job.price} €** · Score : **${job.score}/100** (${job.confidence}% conf.)`);
    const payload = {
      embeds: [{
        title: title.slice(0, 250),
        url: job.url,
        description,
        color: isDrop ? 16729993 : 16723353,
        thumbnail: job.photo ? { url: job.photo } : undefined,
        fields: (job.tags || []).length ? [{ name: 'Tags', value: job.tags.slice(0, 6).join(' · '), inline: true }] : []
      }]
    };
    const res = await this.fetch(this.config.discordWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(this.timeoutMs)
    });
    if (!res.ok) throw new Error(`Discord HTTP ${res.status}`);
  }

  async sendTelegram(job, isDrop) {
    const header = isDrop ? '📉 Baisse de prix Vinted' : (job.kind === 'digest' ? '📦 Digest Vinted Monitor' : `✨ Nouvelle annonce (${job.profileLabel})`);
    const bodyText = job.summary || `${job.title}\n${isDrop ? `Prix : ${job.oldPrice} € → ${job.price} €` : `Prix : ${job.price} €`}\nScore : ${job.score}/100\n${job.url}`;
    const rawCaption = `${header}\n${bodyText}`;
    const caption = rawCaption.length > 1020 ? `${rawCaption.slice(0, 1019)}…` : rawCaption;
    const base = `https://api.telegram.org/bot${this.config.telegramBotToken}`;

    const endpoint = job.photo ? `${base}/sendPhoto` : `${base}/sendMessage`;
    const body = job.photo
      ? { chat_id: this.config.telegramChatId, photo: job.photo, caption }
      : { chat_id: this.config.telegramChatId, text: caption };

    const res = await this.fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs)
    });
    if (!res.ok) throw new Error(`Telegram HTTP ${res.status}`);
  }
}

module.exports = { Notifier };
