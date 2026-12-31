# TASK/007 — Collecte d'actualites

## Objectif

Collecter et dedoublonner les nouvelles crypto recentes via un fournisseur configurable.

## Travaux

- Definir interface fournisseur, configuration, collecte sur 24 heures, horodatage et provenance.
- Implementer le fournisseur initial approuve en TASK/001, avec limites de debit/cout explicites.
- Gerer doublons, erreurs, contenu mal forme, nouvelles anciennes et indisponibilite.
- Stocker seulement les champs utiles a l'analyse et a l'audit.

## Dependances

TASK/001-003.

## Criteres d'acceptation

- Tests offline de collecte, deduplication, expiration, erreurs et changement de fournisseur.
- Une panne n'empeche pas snapshot et suivi du portefeuille; elle est signalee au pipeline.
- Le texte collecte est traite comme contenu non fiable, pas comme instruction.
