# TASK/011 — Worker planifie

## Objectif

Orchestrer le pipeline de veille et son lancement manuel avec audit et resistance au chevauchement.

## Travaux

- Orchestrer snapshot, indicateurs, nouvelles, analyse Gemini, garde-fous et creation des recommandations.
- Ajouter execution quotidienne configurable selon timezone/heure choisies en TASK/001 et declenchement manuel.
- Ajouter verrou anti-chevauchement, audit d'execution, resultats partiels et resume "Conserver les positions" en absence d'opportunite.
- Continuer les travaux non IA quand Gemini ou nouvelles sont indisponibles, avec statut explicite.

## Dependances

TASK/005-009. Le declenchement HTTP depend de TASK/012, mais le service de worker reste independant de l'API.

## Criteres d'acceptation

- Tests de schedule, lancement manuel, verrou, panne de sous-etape et audit.
- Pas de doublon de cycle ni de recommandation causé par un retry.
- Aucun ordre passe automatiquement par le worker.
