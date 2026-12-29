# Contribuer à Vinted Monitor

Merci pour votre intérêt ! Ce projet suit quelques règles strictes :

1. **Zéro dépendance npm externe** : utilisez uniquement les modules natifs de Node.js `>= 22.5` (dont `node:sqlite`).
2. **Lecture seule vis-à-vis de Vinted** : aucune pull request ajoutant de l'achat automatique, de la messagerie automatique ou du contournement CAPTCHA/anti-bot ne sera acceptée.
3. **Zéro secret** : ne commitez jamais de `config.json`, `cookies.json`, webhook Discord ou token Telegram.
4. **Tests obligatoires** : toute modification doit passer `node --test` (100 % vert) et `node scripts/diagnostic.js`.
