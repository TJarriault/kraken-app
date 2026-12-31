# TASK/004 — Configuration et secrets

## Objectif

Fournir une configuration locale utilisable sans divulguer les cles Kraken/Gemini.

## Travaux

- Implementer la methode de secret retenue en TASK/001, incluant chiffrement au repos si une cle est stockee dans PostgreSQL.
- Permettre de configurer une cle sans la retourner en lecture; masquer les valeurs dans logs, erreurs et diagnostics.
- Ajouter un exemple de configuration sans valeur sensible et validation explicite des parametres.
- Configurer le mode paper par defaut et faire echouer de maniere sure toute activation reel incomplete.

## Dependances

TASK/001-003.

## Criteres d'acceptation

- Secret absent des reponses, logs, depots et fixtures.
- Secret incorrect/missing produit une erreur explicite sans valeur revelee.
- Mode reel ne peut pas etre actif par une valeur implicite ou un fallback.
