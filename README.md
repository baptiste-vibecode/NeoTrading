# NeoTrading

Simulateur de trading en temps réel : **argent fictif, marchés réels**.
Crypto, actions (US et Euronext), ETF, indices, forex et matières premières.

## Fonctionnalités

- **Graphiques** façon TradingView (Lightweight Charts) : bougies, Heikin Ashi, barres, ligne, aire ;
  unités 1m → 1S ; MM 20/50, MME 20/200, Bollinger, volume ; RSI et MACD en panneau inférieur ;
  historique crypto chargé à l'infini en remontant le temps ; capture PNG.
- **Temps réel** : crypto via le WebSocket public de Binance (tick à la seconde, bougies live),
  actions / ETF / indices / forex via Yahoo Finance (rafraîchi toutes les 3 s pour l'actif affiché).
- **Ordres** : marché, limite, stop ; stop loss / take profit attachés (OCO) ; frais simulés réglables.
- **Portefeuille** : solde illimité (ajout / retrait / réinitialisation), courbe de valeur, répartition,
  P&L latent et réalisé, statistiques de trades, conversion automatique des devises (EUR, GBP…).
- **Liste de suivi**, **alertes de prix**, **recherche** universelle (⌘K ou /), bandeau des marchés.
- **Comptes** Supabase (e-mail + mot de passe) synchronisés ; mode invité stocké dans le navigateur.

## Structure

```
public/            site statique (HTML, CSS, modules JS sans build)
  js/market.js     flux de données (Binance WS + proxy Yahoo)
  js/chart.js      graphique + indicateurs
  js/trading.js    moteur d'exécution des ordres
  js/store.js      état du compte (localStorage / Supabase)
  js/views/        pages Trader, Marchés, Portefeuille, recherche
worker/index.js    Cloudflare Worker : /api/chart, /api/quotes, /api/search + fichiers statiques
supabase/schema.sql
wrangler.jsonc
```

## Déploiement (Cloudflare Workers)

```bash
npx wrangler deploy
```

Ou connecte ce dépôt dans Cloudflare → Workers & Pages → Create → Import a repository :
chaque push sur `main` redéploie le site.

## Données

Les cours proviennent de sources publiques gratuites (Binance, Yahoo Finance). Les actions peuvent
avoir quelques minutes de décalage selon la place de cotation. Simulation uniquement : aucun argent réel.
