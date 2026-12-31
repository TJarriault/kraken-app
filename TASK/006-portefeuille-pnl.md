# TASK/006 — Portefeuille, indicateurs et PnL

## Objectif

Calculer de maniere deterministe valeur, indicateurs et PnL a partir des donnees Kraken.

## Travaux

- Valoriser les soldes fiat/crypto en EUR en distinguant total, disponible et reserve par ordres ouverts.
- Calculer SMA20/50, RSI14, variations 24h/7j/30j selon les resolutions retenues.
- Calculer PRU, PnL latent et realise en euros et pourcentages, brut/net de frais.
- Calculer et exposer separement le PnL du portefeuille virtuel, sans addition ni confusion avec le portefeuille Kraken.
- Respecter la methode et les limites d'historique decidees en TASK/001; qualifier toute estimation et signaler historique incomplet.

## Dependances

TASK/003 et TASK/005.

## Criteres d'acceptation

- Calculs financiers deterministes avec arithmetique decimal et regles d'arrondi documentees.
- Tests couvrant actifs sans paire EUR directe, frais, ventes partielles, ordres ouverts et donnees historiques insuffisantes.
- Aucun PnL ou indicateur n'est fabrique si les donnees necessaires manquent.
- Les vues et agregats de performance identifient explicitement le portefeuille reel ou simule.
