# TASK/005 — Connecteur Kraken Spot

## Objectif

Fournir un adaptateur testable pour les donnees Kraken necessaires au portefeuille et au pipeline.

## Travaux

- Lire balance, ticker, OHLC, Assets/AssetPairs, ordres ouverts/clos et trades necessaires au PnL.
- Normaliser codes d'actifs/paires et reponses en types internes; supporter pagination, limites de debit et erreurs.
- Conserver provenance/horodatages et distinguer erreur de service, auth, donnees absentes et reponse invalide.
- Ajouter un client simule et fixtures representant formats/precisions/ordres partielles.

## Dependances

TASK/001-004.

## Criteres d'acceptation

- Tests hors ligne couvrent mapping de paires, erreurs, precision et pagination.
- Pas de droit retrait/marge, futures ou transfert; aucune soumission d'ordre dans ce TASK.
- Aucune cle ni reponse privee sensible n'apparait dans les logs.
