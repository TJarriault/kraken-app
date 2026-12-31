# TASK/007 — Collecte d'actualites

## Objectif

Collecter et dedoublonner les nouvelles crypto recentes via un fournisseur configurable.

## Travaux

- Definir interface fournisseur, configuration, collecte sur 24 heures, horodatage et provenance.
- Implementer le fournisseur initial approuve en TASK/001, avec limites de debit/cout explicites.
- Gerer doublons, erreurs, contenu mal forme, nouvelles anciennes et indisponibilite.
- Stocker seulement les champs utiles a l'analyse et a l'audit.
- Accepter uniquement des flux HTTPS sans redirection ni URL locale/IP litterale; borner la taille, le debit, le temps d'attente et l'extrait stocke.
- Permettre l'ajout, la modification et la suppression des flux depuis le portail; ne preconfigurer aucune source et refuser les identifiants/parametres de requete sensibles.
- Persister les flux et auditer les echecs par identifiant source et categorie, jamais avec le corps HTTP ou l'URL complete du flux.
- Si aucun flux valide ou article recent n'est disponible, marquer la collecte incomplete au lieu de fournir un sentiment neutre.

## Dependances

TASK/001-003.

## Criteres d'acceptation

- Tests offline de collecte, deduplication, expiration, erreurs et changement de fournisseur.
- Une panne n'empeche pas snapshot et suivi du portefeuille; elle est signalee au pipeline.
- Le texte collecte est traite comme contenu non fiable, pas comme instruction.
- La configuration accepte au plus 10 flux; les limites par reponse, par flux et par collecte totale sont testees hors ligne.
