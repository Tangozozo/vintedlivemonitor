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

let active = localStorage.getItem('nightshade-side') || 'gunpla';
let detail = null;
let loading = false;
let pendingRender = false;
let lastModalTrigger = null;

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[ch]));
const money = value => Number.isFinite(Number(value))
  ? Number(value).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
  : '—';
const fmtDate = value => value
  ? new Date(value).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
  : '—';
const pctClass = (value, min = 0) => {
  const n = Math.max(min, Math.min(100, Math.round((Number(value) || 0) / 5) * 5));
  return `pct-${n}`;
};

const statusLabels = {
  new: 'Nouveau', review: 'À vérifier', favorite: 'Favori', ignored: 'Ignoré',
  purchased: 'Acheté', listed: 'Mis en vente', sold: 'Vendu'
};
const transitions = {
  new: ['review', 'favorite', 'purchased', 'ignored'],
  review: ['new', 'favorite', 'ignored', 'purchased'],
  favorite: ['new', 'review', 'ignored', 'purchased'],
  ignored: ['new', 'review'],
  purchased: ['favorite', 'listed'],
  listed: ['purchased', 'sold'],
  sold: ['listed']
};

function currentProfile() {
  return state.profiles.find(p => p.id === active) || state.profiles[0];
}

function profileItems(profile) {
  if (!profile) return [];
  return state.items.filter(it => it.profileId === profile.id);
}

function isUserBusy() {
  if ($('.modal.open')) return true;
  const el = document.activeElement;
  return Boolean(el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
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

function closeModal(modalEl) {
  if (!modalEl) return;
  modalEl.classList.remove('open');
  if (modalEl === $('#detailModal')) detail = null;
  if (lastModalTrigger && document.contains(lastModalTrigger)) {
    lastModalTrigger.focus();
  } else {
    $('.side-tab.active')?.focus();
  }
  lastModalTrigger = null;
  if (pendingRender) {
    pendingRender = false;
    render();
  }
}

function closeAllModals() {
  $$('.modal').forEach(m => m.classList.remove('open'));
  detail = null;
  if (lastModalTrigger && document.contains(lastModalTrigger)) {
    lastModalTrigger.focus();
  } else {
    $('.side-tab.active')?.focus();
  }
  lastModalTrigger = null;
  if (pendingRender) {
    pendingRender = false;
    render();
  }
}

function countdown(timestamp) {
  if (!timestamp) return '—';
  const remaining = Math.max(0, Math.ceil((Number(timestamp) - Date.now()) / 1000));
  const h = Math.floor(remaining / 3600);
  const m = Math.floor((remaining % 3600) / 60);
  const s = remaining % 60;
  return h
    ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function toast(message) {
  const node = $('#toast');
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove('show'), 3200);
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': state.csrfToken,
      ...options.headers
    }
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}

function setTheme(profile) {
  document.documentElement.setAttribute('data-theme', state.theme || 'nightshade-y2k');
  document.body.dataset.themeSide = profile?.type || profile?.id || 'gunpla';
}

function filteredItems(profile) {
  const global = ($('#globalSearch')?.value || '').toLowerCase().trim();
  const tag = ($('#tagFilter')?.value || '').toLowerCase().trim();
  const status = $('#statusFilter')?.value || 'all';
  const minScore = Number($('#scoreSelect')?.value || 0);
  const sort = $('#sortSelect')?.value || 'new';

  const items = profileItems(profile).filter(item => {
    const wf = item.workflowStatus || 'new';
    const haystack = `${item.title} ${(item.tags || []).join(' ')} ${item.recognition?.label || ''} ${JSON.stringify(item.attributes || {})}`.toLowerCase();
    return (!global || haystack.includes(global)) &&
      (!tag || haystack.includes(tag)) &&
      (status === 'all' || wf === status) &&
      Number(item.score) >= minScore;
  });

  return [...items].sort((left, right) => {
    if (sort === 'score') return right.score - left.score;
    if (sort === 'priceAsc') return left.price - right.price;
    if (sort === 'priceDesc') return right.price - left.price;
    return right.detectedAt - left.detectedAt;
  });
}

function statusMarkup(profile) {
  const avg = profile.stats?.avgScore ? Math.round(profile.stats.avgScore) : 0;
  const st = profile.state || {};
  const labelState = st.status === 'running' ? 'ACTIF' : st.status === 'paused' ? 'EN PAUSE' : st.status === 'suspended' ? 'SUSPENDU' : 'EN VEILLE';
  const rows = [
    ['✥', 'Profil actif', profile.label],
    ['♱', 'État du radar', labelState],
    ['✦', 'Cycles accomplis', st.cycle || 0],
    ['◈', 'Score moyen', `${avg}%`]
  ];
  return rows.map(([icon, label, value], index) =>
    `<div class="status-row"><i>${icon}</i><span>${esc(label)}${index === 3
      ? `<div class="meter"><span class="${pctClass(avg)}"></span></div>`
      : ''}</span><b>${esc(value)}</b></div>`
  ).join('');
}

function featureCard(item) {
  const recognition = item.recognition || {};
  const wf = item.workflowStatus || 'new';
  const media = item.photo
    ? `<img class="coffin-img" src="${esc(item.photo)}" alt="" loading="lazy" decoding="async">`
    : `<div class="coffin-img">${esc(item.profileLabel || 'Nightshade')}</div>`;
  return `<article class="hunt-card ${Number(item.score) >= 80 ? 'ritual-card' : ''}" data-testid="featured-card">
    ${media}
    <span class="score-seal">${Math.round(item.score)}</span>
    <span class="recognition-ribbon">${esc(recognition.label || 'À identifier')} · ${Math.round(recognition.confidence || 0)}%</span>
    <h4>${esc(item.title)}</h4>
    <div class="price">${money(item.price)}</div>
    <div class="tags">${(item.tags || []).slice(0, 3).map(t => `<span class="tag">${esc(t)}</span>`).join('')}<span class="status-chip ${esc(wf)}">${esc(statusLabels[wf] || wf)}</span></div>
    <div class="actionbar">
      <button type="button" class="goth-btn" data-detail="${esc(item.id)}" data-prof="${esc(item.profileId)}" data-testid="inspect-listing">Inspecter</button>
      <a class="icon-btn" target="_blank" rel="noopener noreferrer" href="${esc(item.url)}">Vinted</a>
    </div>
  </article>`;
}

function resultCard(item) {
  const recognition = item.recognition || {};
  const wf = item.workflowStatus || 'new';
  const fav = state.favorites.includes(`${item.profileId}:${item.id}`) || wf === 'favorite';
  const media = item.photo
    ? `<img src="${esc(item.photo)}" alt="" loading="lazy" decoding="async">`
    : `<div class="result-thumb">${esc(item.profileLabel || 'Nightshade')}</div>`;
  return `<article class="result-card">
    ${media}
    <div class="result-body">
      <h4>${esc(item.title)}</h4>
      <div class="result-meta"><span>${money(item.price)}</span><span>${Math.round(item.score)}/100</span></div>
      <div class="result-actions">
        <button type="button" class="icon-btn" data-detail="${esc(item.id)}" data-prof="${esc(item.profileId)}">Dossier</button>
        <button type="button" class="icon-btn ${fav ? 'saved' : ''}" data-favorite="${esc(item.id)}" data-prof="${esc(item.profileId)}">${fav ? '♥ Favori' : '♡ Favori'}</button>
        <button type="button" class="icon-btn ${item.feedback?.verdict === 'relevant' ? 'saved' : ''}" data-good="${esc(item.id)}" data-prof="${esc(item.profileId)}" title="Pertinent">👍</button>
        <button type="button" class="icon-btn" data-bad="${esc(item.id)}" data-prof="${esc(item.profileId)}" title="Non pertinent">⚑</button>
        <span class="status-chip ${esc(recognition.status || 'unknown')}">${esc(recognition.label || 'Inconnu')}</span>
      </div>
    </div>
  </article>`;
}

function renderWorkflow(profile) {
  const workflow = profile.stats?.workflow || {};
  const current = $('#statusFilter')?.value || 'all';
  const order = ['new', 'review', 'favorite', 'purchased', 'listed', 'sold', 'ignored'];
  $('#workflowGrid').innerHTML = order.map(status =>
    `<button type="button" class="workflow-stat ${current === status ? 'active' : ''}" data-status-filter="${status}"><b>${workflow[status] || 0}</b><small>${esc(statusLabels[status])}</small></button>`
  ).join('');
}

function renderFeed(items) {
  $('#feedList').innerHTML = items.slice(0, 5).map((item, index) => {
    const ago = Math.max(1, Math.floor((Date.now() - item.detectedAt) / 60000));
    const wf = item.workflowStatus || 'new';
    return `<div class="feed-event" data-detail="${esc(item.id)}" data-prof="${esc(item.profileId)}"><div class="feed-icon">${index % 2 ? '♱' : '✦'}</div><div><b>${esc(item.title)}</b><small>${money(item.price)} · ${ago} min · ${esc(statusLabels[wf] || wf)}</small></div></div>`;
  }).join('') || '<div class="empty">La crypte est silencieuse.</div>';
}

function renderAnalytics(profile) {
  const stats = profile.stats || {};
  const items = profileItems(profile);
  const references = Number(stats.references || 0);
  const recognized = items.filter(it => it.recognition?.status === 'probable').length;
  const ratio = items.length ? Math.round(recognized / items.length * 100) : 0;

  const orb = $('#libraryOrb');
  orb.textContent = references;
  orb.className = `library-orb ${pctClass(ratio)}`;
  $('#libraryTitle').textContent = references
    ? `${references} référence${references > 1 ? 's' : ''} confirmée${references > 1 ? 's' : ''}`
    : 'Bibliothèque vierge';
  $('#libraryText').textContent = references
    ? `${ratio}% des trouvailles sont reconnues avec forte confiance.`
    : 'Confirme des objets dans leur dossier pour créer ta base locale.';

  const finance = stats.financial || {};
  $('#expenseMetric').textContent = money(finance.expenses || 0);
  $('#incomeMetric').textContent = money(finance.income || 0);
  $('#netMetric').textContent = money(finance.net || 0);
  $('#netMetric').className = Number(finance.net || 0) >= 0 ? 'profit-positive' : 'profit-negative';
  $('#financeText').textContent = finance.entryCount
    ? `${finance.entryCount} écriture${finance.entryCount > 1 ? 's' : ''} réelle${finance.entryCount > 1 ? 's' : ''} sur ${finance.trackedObjects || 0} objet${finance.trackedObjects > 1 ? 's' : ''}.`
    : 'Les écritures réelles apparaissent avec tes achats et tes ventes.';

  const health = stats.reliability || {};
  const healthLabels = {
    idle: ['Radar en attente', 'Aucun cycle observé pour le moment.'],
    healthy: ['Radar stable', 'Les recherches répondent normalement.'],
    degraded: ['Signaux dégradés', 'Une recherche demande ton attention.'],
    critical: ['Radar en danger', 'Vinted bloque ou limite plusieurs signaux.']
  };
  const copy = healthLabels[health.status] || healthLabels.idle;
  $('#healthBeacon').className = `health-beacon ${health.status || 'idle'}`;
  const scoreEl = $('#healthScore');
  const rate = health.status === 'idle' ? 0 : (health.successRate || 0);
  scoreEl.className = `health-score ${pctClass(rate)}`;
  scoreEl.textContent = health.status === 'idle' ? '—' : `${rate}%`;
  $('#healthTitle').textContent = copy[0];
  $('#healthText').textContent = health.openIncidents
    ? `${health.openIncidents} incident${health.openIncidents > 1 ? 's' : ''} ouvert${health.openIncidents > 1 ? 's' : ''}.`
    : copy[1];
}

function renderSystemVoice(profile) {
  const workflow = profile.stats?.workflow || {};
  const health = profile.stats?.reliability || {};
  const items = profileItems(profile);
  const decisions = Number(workflow.review || 0) + Number(workflow.favorite || 0);
  const rare = items.filter(it => Number(it.score) >= 80).length;
  const parts = [
    decisions
      ? `${decisions} proie${decisions > 1 ? 's exigent' : ' exige'} ton jugement`
      : 'Aucune décision urgente ne trouble la crypte'
  ];
  if (rare) parts.push(`${rare} signal${rare > 1 ? 'aux rares éveillés' : ' rare éveillé'}`);
  const vintedSrc = (state.sources || []).find(s => s.id === 'vinted-catalog');
  if (vintedSrc?.suspended) parts.push(`source Vinted suspendue (${vintedSrc.reason || 'limite'})`);
  else if (health.status === 'critical') parts.push('le radar réclame une intervention');
  else if (health.status === 'degraded') parts.push('la fiabilité vacille légèrement');
  else if (health.status === 'healthy') parts.push('le radar est stable');
  else parts.push('le radar attend son premier rituel');
  $('#systemVoice').textContent = `${parts.join(' · ')}.`;
}

function renderTicker(profile) {
  const items = profileItems(profile);
  const msgs = items.slice(0, 8).map(it => {
    const wf = it.workflowStatus || 'new';
    return `✦ ${it.title} — ${money(it.price)} — ${statusLabels[wf] || wf}`;
  });
  if (!msgs.length) msgs.push(`✦ ${profile.label} attend son prochain signal`, '✦ Active le profil ou passe en Simulateur local');
  $('#tickerTrack').innerHTML = [...msgs, ...msgs].map(m => `<span>${esc(m)}</span>`).join('');
}

function updateTopCounters() {
  const profile = currentProfile();
  if (!profile) return;
  const activeCount = state.profiles.filter(p => p.state?.status === 'running').length;
  $('#liveGem').classList.toggle('on', activeCount > 0 || profile.state?.status === 'running');
  $('#topFinds').textContent = profile.stats?.total || profileItems(profile).length;
  $('#topRefs').textContent = profile.stats?.references || 0;
  $('#topNet').textContent = money(profile.stats?.financial?.net || 0);
  $('#topHealth').textContent = profile.stats?.reliability?.status === 'idle'
    ? '—'
    : `${profile.stats?.reliability?.successRate || 0}%`;
}

function render() {
  if (!state.profiles.length) return;
  const profile = currentProfile();
  if (!profile) return;
  active = profile.id;
  setTheme(profile);
  $('#themeSelect').value = state.theme || 'nightshade-y2k';
  $('#sourceModeSelect').value = state.sourceMode || 'vinted';

  updateTopCounters();

  const icons = { gunpla: '🤖', 'monster-high': '🦇', lots: '📦', limited: '💎', custom: '✦' };
  $('#sideNav').innerHTML = state.profiles.map(p => {
    const icon = icons[p.type] || '✦';
    const running = p.state?.status === 'running';
    return `<button type="button" class="side-tab ${p.id === profile.id ? 'active' : ''}" data-side="${esc(p.id)}" data-testid="side-${esc(p.id)}">${icon} ${esc(p.label)} ${running ? '• ACTIVE' : ''}</button>`;
  }).join('');

  const st = profile.state || {};
  $('#statusRows').innerHTML = statusMarkup(profile);
  $('#startBtn').textContent = st.status === 'running' ? 'Arrêter' : 'Activer';
  $('#pauseBtn').disabled = st.status !== 'running';
  $('#countdown').textContent = st.status === 'running' ? countdown(st.nextScanAt) : '—';

  const items = profileItems(profile);
  const featured = [...items].sort((a, b) => b.score - a.score).slice(0, 6);
  $('#featureStrip').innerHTML = featured.length
    ? featured.map(featureCard).join('')
    : '<div class="empty panel">Aucune proie n’a encore traversé le radar.<br>Active la side ou passe en Simulateur local.</div>';

  $('#activityText').textContent = st.lastError
    ? st.lastError
    : `${st.received || 0} signaux reçus · ${st.accepted || 0} retenus au dernier passage`;

  renderWorkflow(profile);
  renderFeed(items);
  renderAnalytics(profile);
  renderSystemVoice(profile);

  const list = filteredItems(profile);
  $('#resultsGrid').innerHTML = list.length
    ? list.map(resultCard).join('')
    : '<div class="empty panel">Aucun résultat ne correspond aux sceaux appliqués.</div>';

  renderTicker(profile);
}

function priceChart(prices) {
  if (!prices?.length) return '<div class="empty">Pas encore d’historique.</div>';
  const values = prices.map(pt => Number(pt.price));
  const min = Math.min(...values);
  const max = Math.max(...values);
  return `<div class="price-chart">${prices.map(pt => {
    const h = max === min ? 65 : 20 + (Number(pt.price) - min) / (max - min) * 70;
    return `<span class="price-bar ${pctClass(h, 20)}" data-label="${esc(`${money(pt.price)} · ${fmtDate(pt.observedAt)}`)}"></span>`;
  }).join('')}</div>`;
}

function valuationMarkup(valuation) {
  if (!valuation || valuation.verdict === 'insufficient') {
    return `<div class="valuation-verdict"><div><b>Preuve insuffisante</b><br><small>Ajoute au moins 3 comparables pertinents.</small></div><span class="status-chip unknown">${valuation?.sampleCount || 0} COMP.</span></div>
      <ul class="signal-list">${(valuation?.reasons || []).map(r => `<li>${esc(r)}</li>`).join('')}</ul>`;
  }
  const label = { strong: 'Bénédiction financière', review: 'Présage incertain', weak: 'Malédiction financière' }[valuation.verdict];
  const scenarios = [['Bas', valuation.low], ['Médian', valuation.median], ['Haut', valuation.high]];
  return `<div class="valuation-verdict"><div><b>${esc(label)}</b><br><small>Confiance financière ${valuation.confidence}%</small></div><span class="status-chip ${esc(valuation.verdict)}">${valuation.sampleCount} COMP.</span></div>
    <div class="range-grid">${scenarios.map(([name, val]) =>
      `<div class="range-card"><small>${name} · revente ${money(val.resalePrice)}</small><strong class="${val.netProfit >= 0 ? 'profit-positive' : 'profit-negative'}">${money(val.netProfit)} net</strong><b>ROI ${val.roi}%</b></div>`
    ).join('')}</div>
    <ul class="signal-list">${valuation.reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>`;
}

function comparablesMarkup(comparables) {
  return comparables.length
    ? comparables.map(c => `<div class="comparable"><div><b>${esc(c.title)}</b><br><small>${esc(c.condition || c.source)} · simil. ${Math.round(c.similarity * 100)}%</small></div><strong>${money(c.price)}</strong><button type="button" class="tiny-btn" data-delete-comparable="${c.id}" title="Supprimer">×</button></div>`).join('')
    : '<div class="empty">Aucun comparable.</div>';
}

function timelineMarkup(events) {
  const labels = {
    detected: 'Annonce détectée', price_changed: 'Prix modifié',
    workflow_changed: 'Statut modifié', comparable_added: 'Comparable ajouté',
    reference_confirmed: 'Identification confirmée', recognition_updated: 'Reconnaissance recalculée',
    financial_entry_added: 'Écriture financière ajoutée', financial_entry_deleted: 'Écriture financière retirée'
  };
  return events.length
    ? events.map(en => `<div class="timeline-event"><i></i><span>${esc(labels[en.type] || en.type)}</span><time>${fmtDate(en.createdAt)}</time></div>`).join('')
    : '<small>Aucun événement.</small>';
}

function financialMarkup(entries = [], summary = {}) {
  const summaryClass = Number(summary.net) >= 0 ? 'positive' : 'negative';
  return `<div class="metric-grid">
      <div class="metric"><b>${money(summary.expenses || 0)}</b><small>Dépenses réelles</small></div>
      <div class="metric"><b>${money(summary.income || 0)}</b><small>Recettes réelles</small></div>
      <div class="metric"><b class="real-net ${summaryClass}">${money(summary.net || 0)}</b><small>Net · ROI ${summary.roi || 0}%</small></div>
    </div>
    <div class="ledger-list">${entries.length
      ? entries.map(en => `<div class="ledger-entry ${esc(en.direction)}">
          <span class="direction">${en.direction === 'income' ? '↑' : '↓'}</span>
          <div><strong>${esc(en.label)}</strong><br><small>${esc(en.category)} · ${fmtDate(en.occurredAt)}${en.note ? ` · ${esc(en.note)}` : ''}</small></div>
          <b>${en.direction === 'income' ? '+' : '−'}${money(en.amount)}</b>
          ${en.source === 'manual' ? `<button type="button" class="tiny-btn" data-delete-financial="${en.id}" title="Supprimer">×</button>` : '<span title="Liée au workflow">⛓</span>'}
        </div>`).join('')
      : '<div class="empty">Aucune écriture réelle pour cet objet.</div>'}
    </div>`;
}

async function openSanctuary() {
  try {
    const references = await api(`/api/references/${encodeURIComponent(active)}`);
    $('#sanctuaryContent').innerHTML = references.length
      ? references.map(ref => {
        const photo = ref.photos?.[0]?.url || ref.photoUrl;
        const range = ref.targetLow || ref.targetHigh
          ? `${money(ref.targetLow)} — ${money(ref.targetHigh)}`
          : 'Cible non définie';
        const metadata = [ref.edition, ref.generation, ref.rarity, ref.productCode, ref.releaseYear].filter(Boolean);
        return `<article class="reference-card">
          ${photo ? `<img src="${esc(photo)}" alt="">` : '<div class="result-thumb">Sanctuaire</div>'}
          <div class="reference-body">
            <h4>${esc(ref.label)}</h4>
            <div class="reference-meta">${metadata.map(v => `<span class="tag">${esc(v)}</span>`).join('')}</div>
            <div class="reference-price">${esc(range)}</div>
            <small>${ref.photos?.length || 0} vue(s) · confirmée ${ref.confirmedCount || 1} fois</small>
            ${ref.expectedAccessories?.length ? `<p class="panel-note">Accessoires : ${esc(ref.expectedAccessories.join(', '))}</p>` : ''}
            <button type="button" class="goth-btn danger" data-del-ref="${ref.id}">Supprimer</button>
          </div>
        </article>`;
      }).join('')
      : '<div class="empty panel">Le sanctuaire est encore vierge. Confirme une identification depuis un dossier pour créer la première référence.</div>';
    openModal($('#sanctuaryModal'));
  } catch (err) {
    toast(err.message);
  }
}

function openHealth() {
  const profile = currentProfile();
  const health = profile?.stats?.reliability || {};
  const queries = health.queries || [];
  const incidents = health.incidents || [];
  const scans = health.recentScans || [];
  const m = state.metrics || {};
  const audit = state.lastAudit;

  $('#healthContent').innerHTML = `
    <div class="metric-grid">
      <div class="metric"><b>${health.totalScans || 0}</b><small>Scans observés</small></div>
      <div class="metric"><b>${health.status === 'idle' ? '—' : `${health.successRate || 0}%`}</b><small>Taux de réussite</small></div>
      <div class="metric"><b>${health.openIncidents || 0}</b><small>Incidents ouverts</small></div>
    </div>
    <div class="health-layout spaced-top">
      <section><h3>Recherches surveillées</h3>${queries.length ? queries.map(q =>
        `<div class="query-health"><strong>${esc(q.query)}</strong><b>${q.totalScans ? Math.round(q.successfulScans / q.totalScans * 100) : 0}%</b>
          <small>${q.lastReceived || 0} reçus · ${q.lastAccepted || 0} retenus · ${q.avgDurationMs || 0} ms</small>
          <small>${q.consecutiveFailures ? `${q.consecutiveFailures} échec(s)` : q.consecutiveEmpty ? `${q.consecutiveEmpty} scan(s) vide(s)` : 'stable'}</small></div>`
      ).join('') : '<div class="empty">Aucune recherche diagnostiquée.</div>'}</section>
      <section><h3>Incidents &amp; Auto-Audit</h3>
        ${incidents.length ? incidents.map(inc =>
          `<div class="incident"><strong>${esc(inc.code)} · ${esc(inc.query)}</strong><br><span>${esc(inc.message)}</span><br><small>${inc.occurrences} occurrence(s) · ${fmtDate(inc.lastSeenAt)}</small></div>`
        ).join('') : '<div class="evidence">Aucun incident radar ouvert.</div>'}
        <div class="evidence spaced-top">
          <b>Perf &amp; Auto-Audit :</b> p95 global ${m.latencyP95Ms || 0} ms · RSS ${m.memoryRssMb || 0} Mo · Livraison ${m.deliveryRatePct ?? 100}%
          ${audit ? `<br>Dernier audit (${fmtDate(audit.ts)}) : ${audit.regressions?.length ? esc(audit.regressions.join(' ; ')) : 'aucune régression'}` : ''}
        </div>
      </section>
      <section class="span2"><h3>Sources &amp; Dernières impulsions</h3>
        ${(state.sources || []).map(s => `<div class="kv-row"><span>${esc(s.label)}${typeof s.cookiesLoaded === 'number' ? ` (${s.cookiesLoaded} cookies)` : ''}</span><b>${s.suspended ? `Suspendue (${esc(s.reason || 'limite')})` : esc(s.status || 'ok')}</b></div>`).join('')}
        ${scans.slice(0, 10).map(sc =>
          `<div class="scan-log"><span>${sc.success ? '✦' : '⚠'}</span><div><strong>${esc(sc.query)}</strong><br><small>${sc.received} reçus · ${sc.accepted} retenus${sc.errorMessage ? ` · ${esc(sc.errorMessage)}` : ''}</small></div><small>${fmtDate(sc.startedAt)}</small></div>`
        ).join('')}
      </section>
    </div>`;
  openModal($('#healthModal'));
}

function openRejectedModal() {
  const list = (state.rejectedItems || []).slice(0, 20);
  $('#rejectedBody').innerHTML = list.length
    ? list.map(r => `<div class="rej-row"><div><b>${esc(r.title)}</b> (${money(r.price)})<br><small>${esc(r.profileLabel)} · ${esc(r.rejectedReason)}</small></div><button type="button" class="goth-btn" data-rescue-id="${esc(r.id)}" data-prof="${esc(r.profileId)}">Repêcher</button></div>`).join('')
    : '<div class="empty">Aucun rejet récent en quarantaine.</div>';
  openModal($('#rejectedModal'));
}

function openNotifModal() {
  const n = state.notifications || {};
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

function renderDetail() {
  if (!detail) return;
  const recognition = detail.recognition || { label: 'Modèle non identifié', confidence: 0, status: 'unknown', signals: [] };
  const allowed = [detail.status, ...(transitions[detail.status] || [])];
  $('#detailTitle').textContent = detail.title;
  $('#detailStatus').textContent = statusLabels[detail.status] || detail.status;
  $('#detailStatus').className = `status-chip ${detail.status}`;
  $('#detailContent').innerHTML = `
    <div class="detail-column">
      <section class="panel">
        ${detail.photo ? `<img class="detail-photo" src="${esc(detail.photo)}" alt="">` : '<div class="detail-photo">Aperçu indisponible</div>'}
        <div class="detail-price">${money(detail.price)}</div>
        <a class="goth-btn detail-link" href="${esc(detail.url)}" target="_blank" rel="noopener noreferrer">Ouvrir sur Vinted ↗</a>
      </section>
      <section class="panel"><h3>Historique du prix</h3>${priceChart(detail.prices)}</section>
      <section class="panel"><h3>Chronique</h3><div class="timeline">${timelineMarkup(detail.events || [])}</div></section>
    </div>
    <div class="detail-column">
      <section class="panel">
        <h3>Identification locale</h3>
        <div class="confidence"><div class="confidence-orb ${pctClass(recognition.confidence)}"><span>${Math.round(recognition.confidence || 0)}%</span></div><div><strong>${esc(recognition.label)}</strong><br><span class="status-chip ${esc(recognition.status)}">${esc(recognition.status === 'probable' ? 'PROBABLE' : recognition.status === 'review' ? 'À VÉRIFIER' : 'INCONNU')}</span><br><small>${esc(recognition.method || 'règles locales')}</small></div></div>
        <ul class="signal-list">${(recognition.signals || []).map(s => `<li>${esc(s)}</li>`).join('')}</ul>
        <div class="evidence">Le moteur s’abstient sous le seuil. Une confirmation enrichit seulement la bibliothèque du profil actif.</div>
        <div class="form-grid spaced-top">
          <div class="field span2"><label for="referenceLabel">Nom exact confirmé</label><input id="referenceLabel" value="${recognition.status === 'unknown' ? '' : esc(recognition.label)}" placeholder="Ex. Draculaura Basic G1"></div>
          <div class="field span2"><label for="referenceAliases">Alias (virgules)</label><input id="referenceAliases" placeholder="Nom français, code modèle…"></div>
          <div class="field"><label for="referenceEdition">Édition / série</label><input id="referenceEdition" placeholder="Basic, Limited, Ver.Ka…"></div>
          <div class="field"><label for="referenceGeneration">Génération / gamme</label><input id="referenceGeneration" placeholder="G1, G3, Master Grade…"></div>
          <div class="field"><label for="referenceCondition">État</label><input id="referenceCondition" placeholder="Complet, scellé, loose…"></div>
          <div class="field"><label for="referenceRarity">Rareté</label><input id="referenceRarity" placeholder="Commune, rare, exclusive…"></div>
          <div class="field"><label for="referenceCode">Code produit</label><input id="referenceCode" placeholder="SKU, réf. fabricant…"></div>
          <div class="field"><label for="referenceYear">Année</label><input id="referenceYear" type="number" min="1950" max="2100"></div>
          <div class="field"><label for="referenceTargetLow">Cible bas (€)</label><input id="referenceTargetLow" type="number" min="0" step=".01"></div>
          <div class="field"><label for="referenceTargetHigh">Cible haut (€)</label><input id="referenceTargetHigh" type="number" min="0" step=".01"></div>
          <div class="field span2"><label for="referenceAccessories">Accessoires (virgules)</label><input id="referenceAccessories" placeholder="Socle, journal, mains alternatives…"></div>
          <div class="field span2"><label for="referenceNotes">Notes de référence</label><textarea id="referenceNotes" placeholder="Signes distinctifs, variantes…"></textarea></div>
        </div>
        <div class="modal-actions"><button type="button" class="goth-btn" data-action="confirmReference">Confirmer et apprendre localement</button></div>
      </section>
      <section class="panel"><h3>Workflow de revente</h3>
        <div class="form-grid">
          <div class="field span2"><label for="workflowStatus">Statut</label><select id="workflowStatus">${allowed.map(s => `<option value="${s}" ${detail.status === s ? 'selected' : ''}>${esc(statusLabels[s] || s)}</option>`).join('')}</select></div>
          <div class="field"><label for="purchasePrice">Prix d’achat réel (€)</label><input id="purchasePrice" type="number" step=".01" value="${detail.purchasePrice ?? ''}"></div>
          <div class="field"><label for="salePrice">Prix de vente réel (€)</label><input id="salePrice" type="number" step=".01" value="${detail.salePrice ?? ''}"></div>
          <div class="field span2"><label for="workflowNotes">Notes privées</label><textarea id="workflowNotes" placeholder="État, défauts, accessoires…">${esc(detail.notes || '')}</textarea></div>
        </div>
        <div class="modal-actions"><button type="button" class="goth-btn" data-action="saveWorkflow">Enregistrer l’étape</button></div>
      </section>
    </div>
    <div class="detail-column">
      <section class="panel"><h3>Profit net &amp; marché</h3>${valuationMarkup(detail.valuation)}</section>
      <section class="panel"><h3>Registre financier réel</h3>
        ${financialMarkup(detail.financialEntries, detail.financialSummary)}
        <div class="form-grid spaced-top">
          <div class="field"><label for="financialDirection">Nature</label><select id="financialDirection"><option value="expense">Dépense</option><option value="income">Recette</option></select></div>
          <div class="field"><label for="financialCategory">Catégorie</label><select id="financialCategory"><option value="shipping">Livraison</option><option value="platform_fee">Frais plateforme</option><option value="restoration">Restauration</option><option value="accessory">Accessoire</option><option value="sale">Vente annexe</option><option value="other">Autre</option></select></div>
          <div class="field"><label for="financialLabel">Libellé</label><input id="financialLabel" placeholder="Ex. Mondial Relay"></div>
          <div class="field"><label for="financialAmount">Montant (€)</label><input id="financialAmount" type="number" min=".01" step=".01"></div>
          <div class="field span2"><label for="financialNote">Note</label><input id="financialNote" placeholder="Facultatif"></div>
        </div>
        <div class="modal-actions"><button type="button" class="goth-btn" data-action="addFinancial">Ajouter l’écriture</button></div>
      </section>
      <section class="panel"><h3>Comparables vérifiables</h3>
        <div id="comparablesList" class="comparables">${comparablesMarkup(detail.comparables || [])}</div>
        <div class="form-grid spaced-top">
          <div class="field span2"><label for="comparableTitle">Titre du comparable</label><input id="comparableTitle" placeholder="Même édition, état comparable…"></div>
          <div class="field"><label for="comparablePrice">Prix (€)</label><input id="comparablePrice" type="number" min=".01" step=".01"></div>
          <div class="field"><label for="comparableSimilarity">Similarité (0–100)</label><input id="comparableSimilarity" type="number" min="0" max="100" value="90"></div>
          <div class="field"><label for="comparableCondition">État</label><input id="comparableCondition" placeholder="Complet, scellé…"></div>
          <div class="field"><label for="comparableUrl">Preuve URL</label><input id="comparableUrl" type="url" placeholder="https://…"></div>
        </div>
        <div class="modal-actions"><button type="button" class="goth-btn" data-action="addComparable">Ajouter au calcul</button></div>
      </section>
    </div>`;
}

async function openDetail(side, id) {
  try {
    detail = await api(`/api/listings/${encodeURIComponent(side)}/${encodeURIComponent(id)}`);
    renderDetail();
    openModal($('#detailModal'));
  } catch (err) {
    toast(err.message);
  }
}

function openSettings(profile = currentProfile(), isNew = false) {
  $('#pfId').value = isNew ? '' : (profile?.id || '');
  $('#pfLabel').value = isNew ? '' : (profile?.label || '');
  $('#pfType').value = isNew ? 'custom' : (profile?.type || 'custom');
  $('#pfType').disabled = Boolean(!isNew && profile?.builtin);
  $('#maxPrice').value = isNew ? 200 : (profile?.maxPrice ?? 200);
  $('#minScore').value = isNew ? 45 : (profile?.minScore ?? 45);
  $('#minDelay').value = Math.round((isNew ? 90000 : (profile?.minDelayMs || 90000)) / 1000);
  $('#maxDelay').value = Math.round((isNew ? 180000 : (profile?.maxDelayMs || 180000)) / 1000);
  $('#pfBrands').value = isNew ? '' : (profile?.brands || []).join(', ');
  $('#pfCountries').value = isNew ? '' : (profile?.countries || []).join(', ');
  $('#searches').value = isNew ? '' : (profile?.searches || []).join('\n');
  $('#pfKeywords').value = isNew ? '' : (profile?.keywords || []).join(', ');
  $('#pfExclude').value = isNew ? '' : (profile?.excludeKeywords || []).join(', ');
  $('#pfBlockedSellers').value = isNew ? '' : (profile?.blockedSellers || []).join(', ');
  $('#pfIncludeBuyerFee').checked = Boolean(!isNew && profile?.maxPriceIncludesBuyerFee);
  $('#pfDeleteBtn').classList.toggle('is-hidden', Boolean(isNew || profile?.builtin));

  const presets = (profile?.type === 'gunpla') ? {
    'Gunpla / Gundam': ['gunpla bandai', 'gundam maquette', 'master grade gundam'],
    'Lots & caves': ['lot gunpla', 'collection gundam', 'lot bandai gunpla', 'débarras gunpla'],
    'P-Bandai & raretés': ['p-bandai gunpla', 'premium bandai gundam', 'gundam base', 'mgex gunpla']
  } : {
    'Monster High': ['monster high poupée', 'monster high g1', 'draculaura monster high'],
    'Collections rares': ['monster high skullector', 'monster high haunt couture', 'monster high collector']
  };
  const select = $('#presetSelect');
  select.replaceChildren(new Option('Choisir un préréglage', ''));
  Object.keys(presets).forEach(label => select.add(new Option(label, label)));
  select.onchange = () => {
    if (presets[select.value]) $('#searches').value = presets[select.value].join('\n');
  };

  $('#settingsTitle').textContent = isNew ? 'Nouveau profil personnalisé' : `Réglages — ${profile.label}`;
  openModal($('#settingsModal'), $('#pfLabel'));
}

async function updateDetail(url, body) {
  detail = await api(url, { method: 'POST', body: JSON.stringify(body) });
  renderDetail();
  await loadState();
}

async function perform(action) {
  const profile = currentProfile();
  if (!profile && !['newProfile', 'closeSettings', 'closeNotif', 'closePreview', 'closeRejected', 'closeDetail', 'closeSanctuary', 'closeHealth', 'openNotifModal'].includes(action)) return;
  try {
    if (action === 'settings') return openSettings(profile, false);
    if (action === 'newProfile') return openSettings(null, true);
    if (action === 'sanctuary') return openSanctuary();
    if (action === 'health') return openHealth();
    if (action === 'rejected') return openRejectedModal();
    if (action === 'openNotifModal') return openNotifModal();
    if (action === 'closeSettings') return closeModal($('#settingsModal'));
    if (action === 'closeNotif') return closeModal($('#notifModal'));
    if (action === 'closePreview') return closeModal($('#previewModal'));
    if (action === 'closeRejected') return closeModal($('#rejectedModal'));
    if (action === 'closeSanctuary') return closeModal($('#sanctuaryModal'));
    if (action === 'closeHealth') return closeModal($('#healthModal'));
    if (action === 'closeDetail') return closeModal($('#detailModal'));
    if (action === 'export') return window.location.assign('/api/export.csv');
    if (action === 'exportProfiles') return window.location.assign('/api/profiles/export');
    if (action === 'backup') {
      const res = await api('/api/backup', { method: 'POST', body: '{}' });
      return toast(`Sauvegarde SQLite créée : ${res.file}`);
    }
    if (action === 'reloadCookies') {
      const res = await api('/api/sources/reload-cookies', { method: 'POST', body: '{}' });
      toast(res.loaded ? `Session rechargée (${res.loaded} cookies).` : 'Aucun cookies.json détecté.');
      return loadState();
    }
    if (action === 'runAudit') {
      await api('/api/audit/run', { method: 'POST', body: '{}' });
      toast('Auto-audit exécuté.');
      return loadState();
    }
    if (action === 'testNotif') {
      await api('/api/notifications/test', { method: 'POST', body: '{}' });
      return toast('Notification de test envoyée.');
    }
    if (action === 'flushDigest') {
      const res = await api('/api/notifications/flush-digest', { method: 'POST', body: '{}' });
      toast(res.flushed ? `Digest envoyé (${res.flushed} annonces).` : 'Aucune notification en attente.');
      return loadState();
    }
    if (action === 'preview') {
      const pv = await api(`/api/profiles/${encodeURIComponent(profile.id)}/preview`, { method: 'POST', body: '{}' });
      $('#previewTitle').textContent = `Aperçu — ${pv.profileLabel}`;
      $('#previewBody').innerHTML = `
        <div class="kv-row"><span>Échantillon testé</span><b>${pv.total} annonce(s)</b></div>
        <div class="kv-row"><span>Correspondances sûres</span><b>${pv.matches}</b></div>
        <div class="kv-row"><span>Incertains</span><b>${pv.uncertain}</b></div>
        <div class="kv-row"><span>Rejetés</span><b>${pv.rejected}</b></div>
        ${pv.samples.map(s => `<div class="kv-row"><span>${esc(s.title)} (${money(s.price)})</span><b>${esc(s.status)} ${s.rejectedReason ? `— ${esc(s.rejectedReason)}` : `(${s.score}/100)`}</b></div>`).join('')}
      `;
      return openModal($('#previewModal'));
    }
    if (action === 'clear') {
      await api(`/api/profiles/${encodeURIComponent(profile.id)}/clear`, { method: 'POST', body: '{}' });
      toast(`Profil ${profile.label} purgé.`);
      return loadState();
    }
    if (action === 'toggle') {
      const endpoint = profile.state?.status === 'running' ? 'stop' : 'start';
      await api(`/api/profiles/${encodeURIComponent(profile.id)}/${endpoint}`, { method: 'POST', body: '{}' });
      toast(endpoint === 'start' ? `${profile.label} prend le contrôle du radar.` : 'Le radar entre en veille.');
      return loadState();
    }
    if (action === 'pause') {
      await api(`/api/profiles/${encodeURIComponent(profile.id)}/pause`, { method: 'POST', body: '{}' });
      toast('Profil mis en pause.');
      return loadState();
    }
    if (action === 'scan') {
      await api(`/api/profiles/${encodeURIComponent(profile.id)}/scan`, { method: 'POST', body: '{}' });
      toast('Scan immédiat terminé.');
      return loadState();
    }
    if (action === 'saveWorkflow' && detail) {
      await updateDetail(`/api/listings/${encodeURIComponent(detail.side)}/${encodeURIComponent(detail.id)}/workflow`, {
        status: $('#workflowStatus').value,
        purchasePrice: $('#purchasePrice').value || null,
        salePrice: $('#salePrice').value || null,
        notes: $('#workflowNotes').value
      });
      return toast('Étape enregistrée dans la chronique.');
    }
    if (action === 'addComparable' && detail) {
      await updateDetail(`/api/listings/${encodeURIComponent(detail.side)}/${encodeURIComponent(detail.id)}/comparables`, {
        title: $('#comparableTitle').value,
        price: Number($('#comparablePrice').value),
        similarity: Number($('#comparableSimilarity').value) / 100,
        condition: $('#comparableCondition').value,
        url: $('#comparableUrl').value
      });
      return toast('Comparable intégré au calcul.');
    }
    if (action === 'addFinancial' && detail) {
      await updateDetail(`/api/listings/${encodeURIComponent(detail.side)}/${encodeURIComponent(detail.id)}/financial`, {
        direction: $('#financialDirection').value,
        category: $('#financialCategory').value,
        label: $('#financialLabel').value,
        amount: Number($('#financialAmount').value),
        note: $('#financialNote').value
      });
      return toast('Écriture ajoutée au registre réel.');
    }
    if (action === 'confirmReference' && detail) {
      const res = await api(`/api/listings/${encodeURIComponent(detail.side)}/${encodeURIComponent(detail.id)}/confirm-reference`, {
        method: 'POST',
        body: JSON.stringify({
          label: $('#referenceLabel').value,
          aliases: $('#referenceAliases').value.split(',').map(v => v.trim()).filter(Boolean),
          edition: $('#referenceEdition').value,
          generation: $('#referenceGeneration').value,
          condition: $('#referenceCondition').value,
          rarity: $('#referenceRarity').value,
          productCode: $('#referenceCode').value,
          releaseYear: $('#referenceYear').value || null,
          targetLow: $('#referenceTargetLow').value || null,
          targetHigh: $('#referenceTargetHigh').value || null,
          expectedAccessories: $('#referenceAccessories').value.split(',').map(v => v.trim()).filter(Boolean),
          notes: $('#referenceNotes').value
        })
      });
      detail = res.detail;
      renderDetail();
      await loadState();
      return toast('Référence confirmée dans le Sanctuaire.');
    }
  } catch (err) {
    toast(err.message);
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
  if (e.target.classList?.contains('modal')) {
    closeAllModals();
    return;
  }
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action) {
    e.preventDefault();
    await perform(action);
    return;
  }
  const sideBtn = e.target.closest('.side-tab[data-side]');
  if (sideBtn) {
    active = sideBtn.dataset.side;
    localStorage.setItem('nightshade-side', active);
    render();
    return;
  }
  const detailBtn = e.target.closest('[data-detail]');
  if (detailBtn) {
    return openDetail(detailBtn.dataset.prof || active, detailBtn.dataset.detail);
  }
  const favBtn = e.target.closest('[data-favorite]');
  if (favBtn) {
    try {
      await api(`/api/items/${encodeURIComponent(favBtn.dataset.favorite)}/favorite`, {
        method: 'POST',
        body: JSON.stringify({ profileId: favBtn.dataset.prof || active })
      });
      await loadState();
    } catch (err) { toast(err.message); }
    return;
  }
  const goodBtn = e.target.closest('[data-good]');
  if (goodBtn) {
    try {
      await api(`/api/items/${encodeURIComponent(goodBtn.dataset.good)}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ profileId: goodBtn.dataset.prof || active, verdict: 'relevant' })
      });
      toast('Retour positif enregistré.');
      await loadState();
    } catch (err) { toast(err.message); }
    return;
  }
  const badBtn = e.target.closest('[data-bad]');
  if (badBtn) {
    try {
      await api(`/api/items/${encodeURIComponent(badBtn.dataset.bad)}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ profileId: badBtn.dataset.prof || active, verdict: 'misclassified' })
      });
      toast('Signalé pour le prochain auto-audit.');
      await loadState();
    } catch (err) { toast(err.message); }
    return;
  }
  const rescueBtn = e.target.closest('[data-rescue-id]');
  if (rescueBtn) {
    try {
      await api(`/api/rejected/${encodeURIComponent(rescueBtn.dataset.rescueId)}/rescue`, {
        method: 'POST',
        body: JSON.stringify({ profileId: rescueBtn.dataset.prof })
      });
      toast('Annonce repêchée.');
      await loadState();
      openRejectedModal();
    } catch (err) { toast(err.message); }
    return;
  }
  const delRefBtn = e.target.closest('[data-del-ref]');
  if (delRefBtn) {
    try {
      await api(`/api/references/${encodeURIComponent(delRefBtn.dataset.delRef)}`, { method: 'DELETE' });
      toast('Référence supprimée du Sanctuaire.');
      await openSanctuary();
      await loadState();
    } catch (err) { toast(err.message); }
    return;
  }
  const delComp = e.target.closest('[data-delete-comparable]');
  if (delComp && detail) {
    try {
      await updateDetail(`/api/listings/${encodeURIComponent(detail.side)}/${encodeURIComponent(detail.id)}/comparables/${delComp.dataset.deleteComparable}/delete`, {});
      toast('Comparable retiré.');
    } catch (err) { toast(err.message); }
    return;
  }
  const delFin = e.target.closest('[data-delete-financial]');
  if (delFin && detail) {
    try {
      await updateDetail(`/api/listings/${encodeURIComponent(detail.side)}/${encodeURIComponent(detail.id)}/financial/${delFin.dataset.deleteFinancial}/delete`, {});
      toast('Écriture retirée.');
    } catch (err) { toast(err.message); }
    return;
  }
  const statusBtn = e.target.closest('[data-status-filter]');
  if (statusBtn) {
    $('#statusFilter').value = statusBtn.dataset.statusFilter;
    render();
    document.getElementById('findings').scrollIntoView({ behavior: 'smooth' });
    return;
  }
  const scrollBtn = e.target.closest('[data-scroll]');
  if (scrollBtn) {
    document.getElementById(scrollBtn.dataset.scroll)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $$('.rail-btn').forEach(node => node.classList.toggle('active', node === scrollBtn));
  }
});

$('#settingsForm').addEventListener('submit', async e => {
  e.preventDefault();
  const id = $('#pfId').value;
  const payload = {
    label: $('#pfLabel').value,
    type: $('#pfType').value,
    maxPrice: Number($('#maxPrice').value),
    minScore: Number($('#minScore').value),
    minDelayMs: Number($('#minDelay').value) * 1000,
    maxDelayMs: Number($('#maxDelay').value) * 1000,
    brands: $('#pfBrands').value,
    countries: $('#pfCountries').value,
    blockedSellers: $('#pfBlockedSellers').value,
    maxPriceIncludesBuyerFee: $('#pfIncludeBuyerFee').checked,
    searches: $('#searches').value.split('\n'),
    keywords: $('#pfKeywords').value,
    excludeKeywords: $('#pfExclude').value
  };
  try {
    if (id) await api(`/api/profiles/${encodeURIComponent(id)}/config`, { method: 'POST', body: JSON.stringify(payload) });
    else await api('/api/profiles', { method: 'POST', body: JSON.stringify(payload) });
    closeModal($('#settingsModal'));
    toast('Réglages scellés.');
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
    closeModal($('#settingsModal'));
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
    closeModal($('#notifModal'));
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

['globalSearch', 'tagFilter'].forEach(id => $(`#${id}`).addEventListener('input', render));
['sortSelect', 'scoreSelect', 'statusFilter'].forEach(id => $(`#${id}`).addEventListener('change', render));

$('#importProfilesBtn').addEventListener('click', () => $('#importProfilesInput').click());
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

document.addEventListener('error', e => {
  const img = e.target;
  if (img && img.tagName === 'IMG' && (img.classList.contains('coffin-img') || img.classList.contains('detail-photo') || img.closest('.result-card'))) {
    const placeholder = document.createElement('div');
    placeholder.className = img.classList.contains('coffin-img') ? 'coffin-img' : img.classList.contains('detail-photo') ? 'detail-photo' : 'result-thumb';
    placeholder.textContent = 'Aperçu indisponible';
    img.replaceWith(placeholder);
  }
}, true);

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeAllModals();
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
  const p = currentProfile();
  if (p?.state?.status === 'running') {
    $('#countdown').textContent = countdown(p.state.nextScanAt);
  }
}, 1000);
