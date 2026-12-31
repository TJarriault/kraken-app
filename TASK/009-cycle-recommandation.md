# TASK/009 — Cycle de vie et garde-fous

## Objectif

Creer et gerer les recommandations avec controles deterministes obligatoires.

## Travaux

- Implementer statuts attente, refusee, expiree et progression d'execution necessaire.
- Appliquer profil, confiance minimale, plafond, solde EUR, frais, minimum/precision Kraken et interdiction de vente au-dela du disponible.
- Calculer expiration `now + N`; la validation tardive est rejetee cote serveur avec audit.
- Permettre une simulation explicite d'une recommandation non expiree dans le portefeuille virtuel; cette action ne valide/refuse pas la recommandation et ne change pas son etat de decision.
- Rendre les transitions concurrentes atomiques/idempotentes et enregistrer toutes les decisions.

## Dependances

TASK/003-006 et TASK/008.

## Criteres d'acceptation

- Tests limites montant, frais, profil, confiance, vente, pair minimum, expiration et validations concurrentes.
- Chaque analyse/recommandation (validee, refusee, expiree) est historisee.
- Une simulation utilise au plus le montant recommande, respecte le solde/quantite virtuelle disponible et ne modifie jamais le portefeuille Kraken.
- Aucun montant depassant fonds/plafond, aucune execution par le modele ou par timeout.
