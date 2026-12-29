'use strict';

let state = {
  csrfToken: '',
  theme: 'nightshade-y2k',
  sourceMode: 'vinted',
  profiles: [],
  items: [],
  rejectedItems: [],
  favorites: [],
  sources: [],
  notifications: {},
  metrics: {},
  lastAudit: null,
  activity: []
};

let savedOnly = false;
let loading = false;
let lastModalTrigger = null;
let pendingRender = false;
let activeDetailKey = null;

function isUserBusy() {
  if ($('.modal.open')) return true;
  const active = document.activeElement;
  return Boolean(active && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName));
}

function updateTopCounters() {
  const activeCount = state.profiles.filter(p => p.state?.status === 'running').length;
  $('#liveGem').classList.toggle('on', activeCount > 0);
  $('#topItems').textContent = state.items.length;
  $('#topActive').textContent = activeCount;
  $('#topLatency').textContent = `${state.metrics.latencyP95Ms || 0} ms`;
  $('#topDedup').textContent = state.metrics.duplicatesAvoided || 0;
}

const $ = sel => document.querySelector(sel);
const $$ = sel => [...document.querySelectorAll(sel)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = v => Number(v || 0).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

function fmtTime(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function fmtCountdown(ts) {
  if (!ts) return '—';
  const sec = Math.max(0, Math.ceil((ts - Date.now()) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 3000);
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': state.csrfToken,
      ...(options.headers || {})
    }
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function isFavorite(item) {
  return state.favorites.includes(`${item.profileId}:${item.id}`);
}

function filteredItems() {
  const q = ($('#globalSearch').value || '').trim().toLowerCase();
  const prof = $('#profileFilter').value;
  const st = $('#statusFilter').value;
  const minScore = Number($('#scoreSelect').value || 0);
  const sort = $('#sortSelect').value;

  const list = state.items.filter(item => {
    if (prof !== 'all' && item.profileId !== prof) return false;
    if (st !== 'all' && item.status !== st) return false;
    if (item.score < minScore) return false;
    if (savedOnly && !isFavorite(item)) return false;
    if (q) {
      const hay = `${item.title} ${item.description} ${(item.tags || []).join(' ')} ${item.profileLabel}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...list].sort((a, b) => {
    if (sort === 'score') return b.score - a.score;
    if (sort === 'priceAsc') return a.price - b.price;
    if (sort === 'priceDesc') return b.price - a.price;
    return b.detectedAt - a.detectedAt;
  });
}

function domainClass(profileId = '') {
  const id = String(profileId).toLowerCase();
  if (id.includes('gunpla')) return 'domain-gunpla';
  if (id.includes('monster')) return 'domain-monster-high';
  if (id.includes('lot')) return 'domain-lots';
  if (id.includes('limited')) return 'domain-limited';
  return 'domain-custom';
}

function renderProfiles() {
  const select = $('#profileFilter');
  const current = select.value;
  select.innerHTML = '<option value="all">Tous les profils</option>' +
    state.profiles.map(p => `<option value="${esc(p.id)}">${esc(p.label)}</option>`).join('');
  if ([...select.options].some(o => o.value === current)) select.value = current;

  $('#profilesGrid').innerHTML = state.profiles.map(p => {
    const st = p.state || {};
    const statusLabel = st.status === 'running' ? 'Actif' : st.status === 'paused' ? 'En pause' : st.status === 'suspended' ? 'Suspendu' : 'Arrêté';
    return `<article class="panel profile-card ${domainClass(p.type || p.id)}">
      <div class="profile-top">
        <span class="profile-title">${esc(p.label)}</span>
        <span class="badge ${esc(st.status || 'stopped')}">${statusLabel}</span>
      </div>
      <div class="profile-meta">
        <span>Cycle #${st.cycle || 0} · Reçues ${st.received || 0} · Retenues ${st.accepted || 0}</span>
        <span>Dernier : ${fmtTime(st.lastScanAt)} · Prochain : <b data-countdown="${esc(p.id)}">${st.status === 'running' ? fmtCountdown(st.nextScanAt) : '—'}</b></span>
        ${st.lastError ? `<span class="err-text">${esc(st.lastError)}</span>` : ''}
      </div>
      <div class="profile-actions">
        ${st.status !== 'running' ? `<button class="goth-btn" data-prof-action="start" data-id="${esc(p.id)}">Démarrer</button>` : ''}
        ${st.status === 'running' ? `<button class="goth-btn" data-prof-action="pause" data-id="${esc(p.id)}">Pause</button>` : ''}
        ${st.status !== 'stopped' ? `<button class="goth-btn danger" data-prof-action="stop" data-id="${esc(p.id)}">Arrêter</button>` : ''}
        <button class="goth-btn" data-prof-action="scan" data-id="${esc(p.id)}">Scanner</button>
        <button class="goth-btn" data-prof-action="preview" data-id="${esc(p.id)}">Aperçu</button>
        <button class="goth-btn" data-prof-action="edit" data-id="${esc(p.id)}">Régler</button>
      </div>
    </article>`;
  }).join('');
}

function renderCardHtml(item, compact = false, animate = false) {
  const fav = isFavorite(item);
  const priceHtml = item.priceDrop && item.oldPrice
    ? `<div class="price-row"><span class="old-price">${money(item.oldPrice)}</span><span class="price">${money(item.price)}</span><span class="drop-badge">BAISSE</span></div>`
    : `<div class="price-row"><span class="price">${money(item.price)}</span></div>`;

  const historyHtml = !compact && Array.isArray(item.priceHistory) && item.priceHistory.length > 1
    ? `<div class="hint">Historique prix : ${item.priceHistory.map(h => money(h.price)).join(' → ')}</div>`
    : '';

  const valuationHtml = item.valuation
    ? `<div class="valuation-box">Marge nette est. : <b>${money(item.valuation.netProfit)}</b> (ROI ${item.valuation.roi}%, conf. ${item.valuation.confidence}%) · ${esc(item.valuation.referenceSource)}</div>`
    : '';

  const uncertainHtml = item.uncertainReasons?.length
    ? `<div class="uncertain-box">À vérifier : ${esc(item.uncertainReasons.join(' · '))}</div>`
    : '';

  const breakdownHtml = !compact && item.breakdown?.length
    ? `<details class="breakdown-details"><summary>Détail du score</summary><div class="breakdown-list">${item.breakdown.map(b => `${esc(b.label)}: ${b.points >= 0 ? '+' : ''}${b.points}`).join(' · ')}</div></details>`
    : '';

  const wfLabel = item.workflowStatus && item.workflowStatus !== 'new'
    ? `<span class="workflow-pill">${esc(item.workflowStatus)}</span>`
    : '';

  const mediaHtml = item.photo
    ? `<img src="${esc(item.photo)}" alt="${esc(item.title)}" data-domain-label="${esc(item.profileLabel)}" loading="lazy" decoding="async">`
    : `<div class="img-placeholder">${esc(item.profileLabel)}<br>Aperçu indisponible</div>`;

  return `<article class="${compact ? 'hunt-card' : 'result-card'} ${domainClass(item.profileId)} ${animate ? 'card-enter' : ''}">
    <div class="media-wrap">${mediaHtml}</div>
    <div class="result-body">
      <div class="card-head">
        <span class="domain-pill">${esc(item.profileLabel)}</span>
        <span class="score-pill">${item.score}/100 · ${item.confidence}%</span>
      </div>
      <h4>${esc(item.title)}</h4>
      ${priceHtml}
      ${historyHtml}
      <div class="tags">${wfLabel}${(item.tags || []).slice(0, 4).map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>
      ${uncertainHtml}
      ${valuationHtml}
      ${breakdownHtml}
      <div class="profile-actions">
        <a class="goth-btn" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Ouvrir</a>
        <button class="goth-btn" data-item-detail="${esc(item.id)}" data-prof="${esc(item.profileId)}">Dossier</button>
        <button class="goth-btn ${fav ? 'primary' : ''}" data-item-fav="${esc(item.id)}" data-prof="${esc(item.profileId)}">${fav ? '♥ Favori' : '♡ Favori'}</button>
        ${!compact ? `<button class="goth-btn ${item.feedback?.verdict === 'relevant' ? 'primary' : ''}" data-item-good="${esc(item.id)}" data-prof="${esc(item.profileId)}" title="Confirmer pertinent">👍 Pertinent</button>` : ''}
        ${!compact ? `<button class="goth-btn ${item.feedback?.verdict === 'misclassified' ? 'danger' : ''}" data-item-bad="${esc(item.id)}" data-prof="${esc(item.profileId)}" title="Signaler non pertinent">⚑ Non pertinent</button>` : ''}
      </div>
    </div>
  </article>`;
}

function renderOps() {
  $('#sourcesPanel').innerHTML = state.sources.map(s => `<div class="kv">
    <span>${esc(s.label)}${typeof s.cookiesLoaded === 'number' ? ` (${s.cookiesLoaded} cookies)` : ''}</span>
    <b>${s.suspended ? `Suspendue (${esc(s.reason || 'limite')})` : esc(s.status || 'ok')}</b>
  </div>`).join('');

  const n = state.notifications;
  $('#notifPanel').innerHTML = `
    <div class="kv"><span>Notifications locales</span><b>${n.local ? 'Actives' : 'Inactives'}</b></div>
    <div class="kv"><span>Discord webhook</span><b>${n.discordConfigured ? 'Configuré' : 'Non configuré'}</b></div>
    <div class="kv"><span>Telegram bot</span><b>${n.telegramConfigured ? 'Configuré' : 'Non configuré'}</b></div>
    <div class="kv"><span>Mode regroupé (digest)</span><b>${n.digestMode ? `Actif (${n.digestPending || 0} en attente)` : 'Désactivé'}</b></div>
    <div class="kv"><span>Livraison / Échecs</span><b>${n.deliveryRatePct ?? 100}% · ${n.stats?.failed || 0} échec(s)</b></div>
  `;

  $('#rejectedPanel').innerHTML = (state.rejectedItems || []).slice(0, 12).map(r => `
    <div class="activity-item rej-row">
      <div><b>${esc(r.title)}</b> (${money(r.price)})<br><span class="hint">${esc(r.profileLabel)} · ${esc(r.rejectedReason)}</span></div>
      <button class="goth-btn" data-rescue-id="${esc(r.id)}" data-prof="${esc(r.profileId)}">Repêcher</button>
    </div>
  `).join('') || '<div class="hint">Aucun rejet récent.</div>';

  const m = state.metrics;
  $('#metricsPanel').innerHTML = `
    <div class="kv"><span>Annonces traitées</span><b>${m.processed || 0} (${m.accepted || 0} retenues)</b></div>
    <div class="kv"><span>Réception médiane / p95</span><b>${m.receptionMedianMs || 0} ms / ${m.receptionP95Ms || 0} ms</b></div>
    <div class="kv"><span>Classement médian / p95</span><b>${m.classificationMedianMs || 0} ms / ${m.classificationP95Ms || 0} ms</b></div>
    <div class="kv"><span>File médiane / p95</span><b>${m.queueLagMedianMs || 0} ms / ${m.queueLagP95Ms || 0} ms</b></div>
    <div class="kv"><span>Notification médiane / p95</span><b>${m.notificationMedianMs || 0} ms / ${m.notificationP95Ms || 0} ms</b></div>
    <div class="kv"><span>Précision retours / Livraison</span><b>${m.precisionRatePct ?? 100}% / ${m.deliveryRatePct ?? 100}%</b></div>
    <div class="kv"><span>Mémoire RSS / Stockage</span><b>${m.memoryRssMb || 0} Mo / ${m.storageKb || 0} Ko</b></div>
  `;

  const a = state.lastAudit;
  $('#auditSummary').innerHTML = a
    ? `<b>Dernier audit (${fmtTime(a.ts)}) :</b> ${a.regressions.length ? esc(a.regressions.join(' ; ')) : 'Aucune régression.'}<br>Prochaine action : ${esc(a.improvements?.[0]?.action || 'RAS')}`
    : 'Aucun audit exécuté pour le moment.';

  const fin = state.portfolioFinancial || { expenses: 0, income: 0, net: 0, roi: 0, trackedObjects: 0 };
  const rel = state.reliability || { status: 'idle', successRate: 100, openIncidents: 0 };
  $('#financePanel').innerHTML = `
    <div class="kv"><span>Dépenses / Recettes</span><b>${money(fin.expenses)} / ${money(fin.income)}</b></div>
    <div class="kv"><span>Net réel portefeuille</span><b class="${fin.net >= 0 ? 'pos-val' : 'neg-val'}">${money(fin.net)} (ROI ${fin.roi}%)</b></div>
    <div class="kv"><span>Références Sanctuaire</span><b>${state.referencesCount || 0} modèle(s)</b></div>
    <div class="kv"><span>Santé radar</span><b>${esc(rel.status)} (${rel.successRate}% · ${rel.openIncidents} incident(s))</b></div>
  `;

  $('#activityPanel').innerHTML = state.activity.slice(0, 20).map(ev =>
    `<div class="activity-item">[${fmtTime(ev.ts)}] <b>${esc(ev.type)}</b> — ${esc(ev.message)}</div>`
  ).join('') || '<div class="hint">Aucune activité enregistrée.</div>';
}

function render() {
  document.documentElement.setAttribute('data-theme', state.theme || 'nightshade-y2k');
  $('#themeSelect').value = state.theme || 'nightshade-y2k';
  $('#sourceModeSelect').value = state.sourceMode || 'vinted';

  const activeCount = state.profiles.filter(p => p.state?.status === 'running').length;
  $('#liveGem').classList.toggle('on', activeCount > 0);
  $('#topItems').textContent = state.items.length;
  $('#topActive').textContent = activeCount;
  $('#topLatency').textContent = `${state.metrics.latencyP95Ms || 0} ms`;
  $('#topDedup').textContent = state.metrics.duplicatesAvoided || 0;

  renderProfiles();

  const best = [...state.items].sort((a, b) => b.score - a.score).slice(0, 8);
  $('#featureStrip').innerHTML = best.length
    ? best.map(it => renderCardHtml(it, true)).join('')
    : '<div class="empty">Aucune correspondance pour le moment. Démarrez un profil ou basculez sur le simulateur.</div>';

  const items = filteredItems();
  $('#resultsGrid').innerHTML = items.length
    ? items.map(it => renderCardHtml(it, false)).join('')
    : '<div class="empty">Aucune annonce ne correspond aux filtres sélectionnés.</div>';

  $('#savedToggle').setAttribute('aria-pressed', String(savedOnly));
  $('#savedToggle').classList.toggle('primary', savedOnly);

  renderOps();
}

function openProfileModal(profile = null) {
  $('#profileModalTitle').textContent = profile ? `Régler — ${profile.label}` : 'Nouveau profil personnalisé';
  $('#pfId').value = profile ? profile.id : '';
  $('#pfLabel').value = profile ? profile.label : '';
  $('#pfType').value = profile ? profile.type : 'custom';
  $('#pfType').disabled = Boolean(profile?.builtin);
  $('#pfMinPrice').value = profile ? profile.minPrice : 0;
  $('#pfMaxPrice').value = profile ? profile.maxPrice : 200;
  $('#pfMinScore').value = profile ? profile.minScore : 45;
  $('#pfDelayMin').value = Math.round((profile?.minDelayMs || 90000) / 1000);
  $('#pfDelayMax').value = Math.round((profile?.maxDelayMs || 180000) / 1000);
  $('#pfBrands').value = (profile?.brands || []).join(', ');
  $('#pfSizes').value = (profile?.sizes || []).join(', ');
  $('#pfConditions').value = (profile?.conditions || []).join(', ');
  $('#pfCountries').value = (profile?.countries || []).join(', ');
  $('#pfBlockedSellers').value = (profile?.blockedSellers || []).join(', ');
  $('#pfIncludeBuyerFee').checked = Boolean(profile?.maxPriceIncludesBuyerFee);
  $('#pfSearches').value = (profile?.searches || []).join('\n');
  $('#pfKeywords').value = (profile?.keywords || []).join(', ');
  $('#pfExclude').value = (profile?.excludeKeywords || []).join(', ');
  $('#pfDeleteBtn').classList.toggle('is-hidden', !(profile && !profile.builtin));
  openModal($('#profileModal'), $('#pfLabel'));
}

function openNotifModal() {
  const n = state.notifications;
  $('#nfLocal').checked = Boolean(n.local);
  $('#nfDrops').checked = Boolean(n.notifyOnPriceDrop);
  $('#nfMinScore').value = n.minScoreToNotify ?? 50;
  $('#nfPriorityScore').value = n.priorityScore ?? 75;
  $('#nfDigestMode').checked = Boolean(n.digestMode);
  $('#nfDiscord').value = '';
  $('#nfTgToken').value = '';
  $('#nfTgChat').value = '';
  openModal($('#notifModal'), $('#nfMinScore'));
}

function getFocusable(container) {
  return [...container.querySelectorAll('button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    .filter(el => el.offsetParent !== null);
}

function openModal(modalEl, focusTarget = null) {
  if (!modalEl) return;
  lastModalTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  modalEl.classList.add('open');
  const target = focusTarget || getFocusable(modalEl)[0];
  if (target) target.focus();
}

function closeModals() {
  $$('.modal').forEach(m => m.classList.remove('open'));
  if (lastModalTrigger && document.contains(lastModalTrigger)) {
    lastModalTrigger.focus();
  }
  lastModalTrigger = null;
  if (pendingRender) {
    pendingRender = false;
    render();
  }
}

async function loadState() {
  if (loading) return;
  loading = true;
  try {
    state = await fetch('/api/state').then(r => r.json());
    render();
  } finally {
    loading = false;
  }
}

document.addEventListener('click', async e => {
  const scrollTarget = e.target.closest('[data-scroll]')?.dataset.scroll;
  if (scrollTarget) {
    document.getElementById(scrollTarget)?.scrollIntoView({ behavior: 'smooth' });
    return;
  }

  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action) {
    try {
      if (action === 'openProfileModal') openProfileModal(null);
      else if (action === 'openNotifModal') openNotifModal();
      else if (action === 'openSanctuaryModal') await openSanctuaryModal();
      else if (action === 'openHealthModal') await openHealthModal();
      else if (action === 'backupDb') {
        const res = await api('/api/backup', { method: 'POST', body: '{}' });
        toast(`Sauvegarde SQLite créée (${res.file}).`);
      } else if (action === 'reloadCookies') {
        const res = await api('/api/sources/reload-cookies', { method: 'POST', body: '{}' });
        toast(res.loaded ? `Session rechargée (${res.loaded} cookies).` : 'Aucun cookies.json détecté.');
        await loadState();
      } else if (action === 'closeModals') closeModals();
      else if (action === 'exportCsv') window.location.assign('/api/export.csv');
      else if (action === 'exportProfiles') window.location.assign('/api/profiles/export');
      else if (action === 'flushDigest') {
        const res = await api('/api/notifications/flush-digest', { method: 'POST', body: '{}' });
        toast(res.flushed ? `Digest envoyé (${res.flushed} annonces).` : 'Aucune notification en attente dans le digest.');
        await loadState();
      } else if (action === 'testNotif') {
        await api('/api/notifications/test', { method: 'POST', body: '{}' });
        toast('Notification de test envoyée.');
      } else if (action === 'runAudit') {
        await api('/api/audit/run', { method: 'POST', body: '{}' });
        toast('Auto-audit exécuté.');
        await loadState();
      }
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  const profBtn = e.target.closest('[data-prof-action]');
  if (profBtn) {
    const id = profBtn.dataset.id;
    const act = profBtn.dataset.profAction;
    try {
      if (act === 'edit') {
        openProfileModal(state.profiles.find(p => p.id === id));
      } else if (act === 'preview') {
        const pv = await api(`/api/profiles/${encodeURIComponent(id)}/preview`, { method: 'POST', body: '{}' });
        $('#previewModalTitle').textContent = `Aperçu — ${pv.profileLabel}`;
        $('#previewBody').innerHTML = `
          <div class="kv"><span>Échantillon testé</span><b>${pv.total} annonce(s)</b></div>
          <div class="kv"><span>Correspondances sûres</span><b>${pv.matches}</b></div>
          <div class="kv"><span>Incertains</span><b>${pv.uncertain}</b></div>
          <div class="kv"><span>Rejetés</span><b>${pv.rejected}</b></div>
          ${pv.samples.map(s => `<div class="kv"><span>${esc(s.title)} (${money(s.price)})</span><b>${esc(s.status)} ${s.rejectedReason ? `— ${esc(s.rejectedReason)}` : `(${s.score}/100)`}</b></div>`).join('')}
        `;
        $('#previewModal').classList.contains('open') ? null : openModal($('#previewModal'));
      } else {
        await api(`/api/profiles/${encodeURIComponent(id)}/${act}`, { method: 'POST', body: '{}' });
        await loadState();
      }
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  const detailBtn = e.target.closest('[data-item-detail]');
  if (detailBtn) {
    try {
      await openDetailModal(detailBtn.dataset.prof, detailBtn.dataset.itemDetail);
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  const delCompBtn = e.target.closest('[data-del-comp]');
  if (delCompBtn && activeDetailKey) {
    try {
      const [side, id] = activeDetailKey;
      const d = await api(`/api/listings/${encodeURIComponent(side)}/${encodeURIComponent(id)}/comparables/${encodeURIComponent(delCompBtn.dataset.delComp)}/delete`, { method: 'POST', body: '{}' });
      renderDetailModal(d);
      await loadState();
    } catch (err) { toast(err.message); }
    return;
  }

  const delFinBtn = e.target.closest('[data-del-fin]');
  if (delFinBtn && activeDetailKey) {
    try {
      const [side, id] = activeDetailKey;
      const d = await api(`/api/listings/${encodeURIComponent(side)}/${encodeURIComponent(id)}/financial/${encodeURIComponent(delFinBtn.dataset.delFin)}/delete`, { method: 'POST', body: '{}' });
      renderDetailModal(d);
      await loadState();
    } catch (err) { toast(err.message); }
    return;
  }

  const delRefBtn = e.target.closest('[data-del-ref]');
  if (delRefBtn) {
    try {
      await api(`/api/references/${encodeURIComponent(delRefBtn.dataset.delRef)}`, { method: 'DELETE' });
      toast('Référence supprimée du Sanctuaire.');
      await openSanctuaryModal($('#sanctuaryProfileFilter').value);
      await loadState();
    } catch (err) { toast(err.message); }
    return;
  }

  const favBtn = e.target.closest('[data-item-fav]');
  if (favBtn) {
    try {
      await api(`/api/items/${encodeURIComponent(favBtn.dataset.itemFav)}/favorite`, {
        method: 'POST',
        body: JSON.stringify({ profileId: favBtn.dataset.prof })
      });
      await loadState();
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  const rescueBtn = e.target.closest('[data-rescue-id]');
  if (rescueBtn) {
    try {
      await api(`/api/rejected/${encodeURIComponent(rescueBtn.dataset.rescueId)}/rescue`, {
        method: 'POST',
        body: JSON.stringify({ profileId: rescueBtn.dataset.prof })
      });
      toast('Annonce repêchée dans le flux.');
      await loadState();
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  const goodBtn = e.target.closest('[data-item-good]');
  if (goodBtn) {
    try {
      await api(`/api/items/${encodeURIComponent(goodBtn.dataset.itemGood)}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ profileId: goodBtn.dataset.prof, verdict: 'relevant' })
      });
      toast('Retour positif enregistré.');
      await loadState();
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  const badBtn = e.target.closest('[data-item-bad]');
  if (badBtn) {
    try {
      await api(`/api/items/${encodeURIComponent(badBtn.dataset.itemBad)}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ profileId: badBtn.dataset.prof, verdict: 'misclassified' })
      });
      toast('Annonce signalée comme mal classée pour le prochain auto-audit.');
      await loadState();
    } catch (err) {
      toast(err.message);
    }
  }
});

$('#profileForm').addEventListener('submit', async e => {
  e.preventDefault();
  const id = $('#pfId').value;
  const payload = {
    label: $('#pfLabel').value,
    type: $('#pfType').value,
    minPrice: Number($('#pfMinPrice').value),
    maxPrice: Number($('#pfMaxPrice').value),
    minScore: Number($('#pfMinScore').value),
    minDelayMs: Number($('#pfDelayMin').value) * 1000,
    maxDelayMs: Number($('#pfDelayMax').value) * 1000,
    brands: $('#pfBrands').value,
    sizes: $('#pfSizes').value,
    conditions: $('#pfConditions').value,
    countries: $('#pfCountries').value,
    blockedSellers: $('#pfBlockedSellers').value,
    maxPriceIncludesBuyerFee: $('#pfIncludeBuyerFee').checked,
    searches: $('#pfSearches').value.split('\n'),
    keywords: $('#pfKeywords').value,
    excludeKeywords: $('#pfExclude').value
  };
  try {
    if (id) await api(`/api/profiles/${encodeURIComponent(id)}/config`, { method: 'POST', body: JSON.stringify(payload) });
    else await api('/api/profiles', { method: 'POST', body: JSON.stringify(payload) });
    closeModals();
    toast('Profil enregistré.');
    await loadState();
  } catch (err) {
    toast(err.message);
  }
});

$('#pfDeleteBtn').addEventListener('click', async () => {
  const id = $('#pfId').value;
  if (!id) return;
  try {
    await api(`/api/profiles/${encodeURIComponent(id)}`, { method: 'DELETE' });
    closeModals();
    toast('Profil supprimé.');
    await loadState();
  } catch (err) {
    toast(err.message);
  }
});

$('#notifForm').addEventListener('submit', async e => {
  e.preventDefault();
  const payload = {
    local: $('#nfLocal').checked,
    notifyOnPriceDrop: $('#nfDrops').checked,
    minScoreToNotify: Number($('#nfMinScore').value),
    priorityScore: Number($('#nfPriorityScore').value),
    digestMode: $('#nfDigestMode').checked
  };
  if ($('#nfDiscord').value.trim()) payload.discordWebhookUrl = $('#nfDiscord').value.trim();
  if ($('#nfTgToken').value.trim()) payload.telegramBotToken = $('#nfTgToken').value.trim();
  if ($('#nfTgChat').value.trim()) payload.telegramChatId = $('#nfTgChat').value.trim();

  try {
    if (payload.local && 'Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission().catch(() => {});
    }
    await api('/api/notifications/config', { method: 'POST', body: JSON.stringify(payload) });
    closeModals();
    toast('Notifications mises à jour.');
    await loadState();
  } catch (err) {
    toast(err.message);
  }
});

$('#themeSelect').addEventListener('change', async e => {
  await api('/api/theme', { method: 'POST', body: JSON.stringify({ theme: e.target.value }) });
  await loadState();
});

$('#sourceModeSelect').addEventListener('change', async e => {
  await api('/api/source-mode', { method: 'POST', body: JSON.stringify({ mode: e.target.value }) });
  await loadState();
});

['#globalSearch', '#profileFilter', '#statusFilter', '#sortSelect', '#scoreSelect'].forEach(sel => {
  $(sel).addEventListener('input', render);
  $(sel).addEventListener('change', render);
});

$('#savedToggle').addEventListener('click', () => {
  savedOnly = !savedOnly;
  render();
});

document.addEventListener('error', e => {
  const img = e.target;
  if (img && img.tagName === 'IMG' && img.parentElement?.classList.contains('media-wrap')) {
    const label = img.dataset.domainLabel || 'Vinted Monitor';
    const placeholder = document.createElement('div');
    placeholder.className = 'img-placeholder';
    placeholder.textContent = `${label} · Aperçu indisponible`;
    img.replaceWith(placeholder);
  }
}, true);

document.addEventListener('click', e => {
  if (e.target.classList?.contains('modal')) closeModals();
});

$('#importProfilesBtn').addEventListener('click', () => {
  $('#importProfilesInput').click();
});

$('#importProfilesInput').addEventListener('change', async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const res = await api('/api/profiles/import', { method: 'POST', body: JSON.stringify({ profiles: parsed }) });
    toast(`${res.imported} profil(s) importé(s).`);
    await loadState();
  } catch (err) {
    toast(err.message);
  } finally {
    e.target.value = '';
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeModals();
    return;
  }
  if (e.key === 'Tab') {
    const activeModal = $('.modal.open');
    if (!activeModal) return;
    const focusable = getFocusable(activeModal);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
});

loadState();

const events = new EventSource('/api/stream');
events.addEventListener('state', e => {
  try {
    state = JSON.parse(e.data);
    if (isUserBusy()) {
      pendingRender = true;
      updateTopCounters();
    } else {
      pendingRender = false;
      render();
    }
  } catch {
    loadState();
  }
});
events.addEventListener('item', e => {
  try {
    const item = JSON.parse(e.data);
    if (!state.items.some(it => it.profileId === item.profileId && it.id === item.id)) {
      state.items.unshift(item);
      if (state.items.length > 600) state.items.pop();
      if (isUserBusy()) {
        pendingRender = true;
        updateTopCounters();
      } else {
        pendingRender = false;
        render();
      }
    }
  } catch {
    loadState();
  }
});
events.addEventListener('notification', e => {
  try {
    const n = JSON.parse(e.data);
    toast(`${n.profileLabel}: ${n.title} (${n.price} €)`);
    if (state.notifications.local && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(`${n.profileLabel} — ${n.price} €`, { body: n.title });
    }
  } catch {}
});

setInterval(() => {
  for (const p of state.profiles) {
    if (p.state?.status === 'running') {
      const node = document.querySelector(`[data-countdown="${CSS.escape(p.id)}"]`);
      if (node) node.textContent = fmtCountdown(p.state.nextScanAt);
    }
  }
}, 1000);

function renderDetailModal(d) {
  activeDetailKey = [d.side, d.id];
  $('#detailModalTitle').textContent = `${d.title} (${money(d.price)})`;
  const v = d.valuation;
  const valHtml = v && v.sampleCount > 0
    ? `<div class="kv"><span>Verdict (${v.sampleCount} comp., conf. ${v.confidence}%)</span><b>${esc(v.verdict)} · Médiane ${money(v.market?.median)}</b></div>
       <div class="kv"><span>Net médian estimé</span><b class="${v.median?.netProfit >= 0 ? 'pos-val' : 'neg-val'}">${money(v.median?.netProfit)} (ROI ${v.median?.roi}%)</b></div>`
    : `<div class="hint">${esc(v?.reasons?.[0] || 'Ajoute au moins 3 comparables pour estimer la marge.')}</div>`;

  const rec = d.recognition || { label: 'Non identifié', confidence: 0, status: 'unknown', method: 'règles', signals: [] };
  const f = d.financialSummary || { expenses: 0, income: 0, net: 0, roi: 0 };

  $('#detailBody').innerHTML = `
    <section class="detail-section">
      <h4>Workflow &amp; Notes</h4>
      <form id="wfForm" class="detail-inline-form">
        <select id="wfStatus">
          ${['new', 'review', 'favorite', 'ignored', 'purchased', 'listed', 'sold'].map(s => `<option value="${s}" ${d.status === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
        <input id="wfPurchase" type="number" step="0.01" placeholder="Achat €" value="${d.purchasePrice ?? ''}">
        <input id="wfSale" type="number" step="0.01" placeholder="Vente €" value="${d.salePrice ?? ''}">
        <input id="wfNotes" placeholder="Notes" value="${esc(d.notes || '')}">
        <button type="submit" class="goth-btn primary">Enregistrer</button>
      </form>
      <div class="hint">Historique prix : ${(d.prices || []).map(p => money(p.price)).join(' → ') || money(d.price)}</div>
      <div class="stack-list">
        ${(d.events || []).slice(0, 8).map(ev => `<div class="kv"><span>[${fmtTime(ev.createdAt)}] ${esc(ev.type)}</span><b>${esc(ev.payload?.to || ev.payload?.label || (ev.payload?.price ? money(ev.payload.price) : ''))}</b></div>`).join('')}
      </div>
    </section>

    <section class="detail-section">
      <h4>Reconnaissance &amp; Sanctuaire</h4>
      <div class="kv"><span>Modèle détecté</span><b>${esc(rec.label)} (${rec.confidence}% · ${esc(rec.status)})</b></div>
      <div class="hint">${esc((rec.signals || []).join(' · '))}</div>
      <form id="refConfirmForm" class="detail-inline-form">
        <input id="refLabel" placeholder="Nom officiel de référence" value="${esc(rec.label && rec.label !== 'Modèle non identifié' ? rec.label : d.title)}" required>
        <input id="refCode" placeholder="Code / Réf (optionnel)">
        <button type="submit" class="goth-btn">Confirmer dans le Sanctuaire</button>
      </form>
    </section>

    <section class="detail-section">
      <h4>Comparables &amp; Valorisation</h4>
      ${valHtml}
      <form id="compForm" class="detail-inline-form">
        <input id="compTitle" placeholder="Titre comparable" required>
        <input id="compPrice" type="number" step="0.01" min="0.5" placeholder="Prix €" required>
        <button type="submit" class="goth-btn">Ajouter</button>
      </form>
      <div class="stack-list">
        ${(d.comparables || []).map(c => `<div class="kv"><span>${esc(c.title)}</span><b>${money(c.price)} <button type="button" class="goth-btn danger" data-del-comp="${c.id}">✕</button></b></div>`).join('')}
      </div>
    </section>

    <section class="detail-section">
      <h4>Registre financier réel</h4>
      <div class="kv"><span>Dépenses / Recettes</span><b>${money(f.expenses)} / ${money(f.income)}</b></div>
      <div class="kv"><span>Net réel</span><b class="${f.net >= 0 ? 'pos-val' : 'neg-val'}">${money(f.net)} (ROI ${f.roi}%)</b></div>
      <form id="finForm" class="detail-inline-form">
        <select id="finDir"><option value="expense">Dépense</option><option value="income">Recette</option></select>
        <input id="finLabel" placeholder="Libellé (port, frais…)" required>
        <input id="finAmount" type="number" step="0.01" min="0.01" placeholder="Montant €" required>
        <button type="submit" class="goth-btn">Ajouter</button>
      </form>
      <div class="stack-list">
        ${(d.financialEntries || []).map(en => `<div class="kv"><span>${esc(en.label)} (${esc(en.direction)})</span><b>${money(en.amount)} ${en.source === 'manual' ? `<button type="button" class="goth-btn danger" data-del-fin="${en.id}">✕</button>` : ''}</b></div>`).join('')}
      </div>
    </section>
  `;
}

async function openDetailModal(side, id) {
  const detail = await fetch(`/api/listings/${encodeURIComponent(side)}/${encodeURIComponent(id)}`).then(r => {
    if (!r.ok) throw new Error('Dossier introuvable');
    return r.json();
  });
  renderDetailModal(detail);
  if (!$('#detailModal').classList.contains('open')) openModal($('#detailModal'));
}

async function openSanctuaryModal(profileId = '') {
  const sel = $('#sanctuaryProfileFilter');
  sel.innerHTML = `<option value="">Tous les profils</option>` + state.profiles.map(p => `<option value="${esc(p.id)}" ${p.id === profileId ? 'selected' : ''}>${esc(p.label)}</option>`).join('');
  const url = profileId ? `/api/references/${encodeURIComponent(profileId)}` : '/api/references';
  const refs = await fetch(url).then(r => r.json());
  $('#sanctuaryBody').innerHTML = refs.length
    ? refs.map(r => `<article class="sanctuary-card"><header><strong>${esc(r.label)}</strong><div class="profile-actions"><span class="badge">${esc(r.side)} · ${r.confirmedCount}×</span><button type="button" class="goth-btn danger" data-del-ref="${r.id}">Supprimer</button></div></header><div class="hint">${esc((r.aliases || []).slice(0, 3).join(' · '))}</div></article>`).join('')
    : '<div class="empty">Aucune référence confirmée dans le Sanctuaire.</div>';
  if (!$('#sanctuaryModal').classList.contains('open')) openModal($('#sanctuaryModal'), sel);
}

async function openHealthModal() {
  const rel = await fetch('/api/reliability').then(r => r.json());
  $('#healthBody').innerHTML = `
    <div class="detail-section">
      <h4>Résumé de fiabilité</h4>
      <div class="kv"><span>Statut global</span><b>${esc(rel.status)}</b></div>
      <div class="kv"><span>Taux de succès / Scans</span><b>${rel.successRate}% (${rel.totalScans} scan(s))</b></div>
      <div class="kv"><span>Incidents ouverts</span><b>${rel.openIncidents}</b></div>
      ${(rel.incidents || []).map(i => `<div class="kv"><span class="err-text">${esc(i.code)} (${esc(i.side)})</span><b>${esc(i.message)}</b></div>`).join('')}
    </div>
    <div class="detail-section">
      <h4>Santé par requête</h4>
      ${(rel.queries || []).slice(0, 12).map(q => `<div class="kv"><span>${esc(q.side)} · ${esc(q.query)}</span><b>${q.successfulScans}/${q.totalScans} · ${q.avgDurationMs} ms</b></div>`).join('') || '<div class="hint">Aucun scan enregistré.</div>'}
    </div>
  `;
  if (!$('#healthModal').classList.contains('open')) openModal($('#healthModal'));
}

$('#sanctuaryProfileFilter').addEventListener('change', e => openSanctuaryModal(e.target.value));

document.addEventListener('submit', async e => {
  if (!activeDetailKey) return;
  const [side, id] = activeDetailKey;
  const base = `/api/listings/${encodeURIComponent(side)}/${encodeURIComponent(id)}`;
  try {
    if (e.target.id === 'wfForm') {
      e.preventDefault();
      const d = await api(`${base}/workflow`, {
        method: 'POST',
        body: JSON.stringify({
          status: $('#wfStatus').value,
          purchasePrice: $('#wfPurchase').value ? Number($('#wfPurchase').value) : null,
          salePrice: $('#wfSale').value ? Number($('#wfSale').value) : null,
          notes: $('#wfNotes').value
        })
      });
      renderDetailModal(d);
      toast('Workflow mis à jour.');
      await loadState();
    } else if (e.target.id === 'refConfirmForm') {
      e.preventDefault();
      const res = await api(`${base}/confirm-reference`, {
        method: 'POST',
        body: JSON.stringify({ label: $('#refLabel').value, productCode: $('#refCode').value })
      });
      renderDetailModal(res.detail);
      toast('Référence enregistrée dans le Sanctuaire.');
      await loadState();
    } else if (e.target.id === 'compForm') {
      e.preventDefault();
      const d = await api(`${base}/comparables`, {
        method: 'POST',
        body: JSON.stringify({ title: $('#compTitle').value, price: Number($('#compPrice').value) })
      });
      renderDetailModal(d);
      toast('Comparable ajouté.');
      await loadState();
    } else if (e.target.id === 'finForm') {
      e.preventDefault();
      const d = await api(`${base}/financial`, {
        method: 'POST',
        body: JSON.stringify({ direction: $('#finDir').value, label: $('#finLabel').value, amount: Number($('#finAmount').value) })
      });
      renderDetailModal(d);
      toast('Écriture financière ajoutée.');
      await loadState();
    }
  } catch (err) {
    toast(err.message);
  }
});
