# TASK/008 — Analyse Gemini structuree

## Objectif

Obtenir des analyses pedagogiques avec format strict, sans donner a Gemini de pouvoir d'execution.

## Travaux

- Construire le contexte minimum (profil, portefeuille utile, indicateurs, nouvelles) et le prompt versionne.
- Imposer et valider le schema JSON defini dans l'ADR, enums, score 0-100, montants et coherence actif/action.
- Enregistrer analyse, provenance, horodatage, version et erreur expurgee.
- Gerer quota/indisponibilite sans bloquer valorisation ni creer de proposition de substitution.

## Dependances

TASK/003-007.

## Criteres d'acceptation

- Tests offline reponse valide, JSON invalide, champs hors limites, actif inconnu, injection via nouvelle et erreur/quota.
- Aucune cle envoyee dans le contenu de prompt; aucune fonction d'ordre accessible au modele.
- Erreur Gemini clairement signalee et auditee sans bloquer les autres traitements.
