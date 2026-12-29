'use strict';

// Exemple de connecteur local (Node.js >= 20, zéro dépendance)
// Pousse des annonces issues d'une source ou alerte autorisée vers POST /api/ingest.
// Usage : node scripts/ingest-example.js

const BASE_URL = process.env.MONITOR_URL || 'http://127.0.0.1:3002';

async function pushAuthorizedAlerts(items, profileId = null) {
  const stateRes = await fetch(`${BASE_URL}/api/state`);
  if (!stateRes.ok) throw new Error(`Serveur inaccessible (${stateRes.status})`);
  const { csrfToken } = await stateRes.json();

  const res = await fetch(`${BASE_URL}/api/ingest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrfToken
    },
    body: JSON.stringify({ profileId, items })
  });

  if (!res.ok) throw new Error(`Échec ingestion (${res.status})`);
  return res.json();
}

if (require.main === module) {
  const sampleAlerts = [
    {
      id: `ext-${Date.now()}`,
      title: 'MH Dracu G1 complète avec sa tenue',
      price: { amount: '52.00', currency_code: 'EUR' },
      country_title: 'France'
    }
  ];
  pushAuthorizedAlerts(sampleAlerts, 'monster-high')
    .then(result => console.log('Ingestion réussie :', result))
    .catch(err => { console.error(err.message); process.exitCode = 1; });
}

module.exports = { pushAuthorizedAlerts };
