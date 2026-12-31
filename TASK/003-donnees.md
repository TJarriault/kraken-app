# TASK/003 — Modele de donnees et migrations

## Objectif

Definir le schema PostgreSQL durable pour le portefeuille, analyses, recommandations, ordres, parametres et audit.

## Travaux

- Ajouter migrations versionnees et contraintes/indices necessaires.
- Modeliser snapshots, donnees de marche necessaires, provenance des analyses, cycle d'etat des recommandations, validations, soumissions et executions Kraken.
- Tracer les ordres ouverts/partiels, frais, couts et source des donnees sans melanger simulation et reel.
- Modeliser un portefeuille virtuel distinct (capital EUR configure, transactions simulees, positions et frais estimes) et lier chaque simulation a sa recommandation, son prix et son horodatage.
- Eviter la conservation de secrets en clair; appliquer la decision de stockage de TASK/001.

## Dependances

TASK/001-002.

## Criteres d'acceptation

- Migrations reproductibles sur base vide et non destructives.
- Les etats critiques et transitions sont representables et testables.
- Aucune donnee d'audit ne contient de cle/API secret.
- Les requetes et calculs peuvent distinguer sans ambiguite portefeuille Kraken reel et portefeuille Paper Trading.
