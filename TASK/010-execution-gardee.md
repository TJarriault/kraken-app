# TASK/010 — Paper trading et execution gardee

## Objectif

Permettre la simulation explicite des recommandations et encapsuler l'execution Spot reelle derriere des gardes explicites.

## Travaux

- Permettre depuis une recommandation non expiree de simuler achat/vente dans un portefeuille virtuel distinct, sans appels de mutation Kraken.
- Utiliser le montant recommande par defaut, autoriser sa reduction seulement et appliquer les contraintes du solde/positions virtuels.
- Simuler au prix observable Kraken au moment du clic (ask achat, bid vente) et enregistrer prix, source, horodatage et frais estimes.
- Ne pas changer le statut de decision de la recommandation a la suite d'une simulation; garder la simulation disponible independamment de l'activation du mode reel.
- Pour le reel, revalider solde, paire, taille, precision, frais et prix juste avant soumission.
- Utiliser uniquement un ordre limit et la politique de prix approuvee en TASK/001; prix devenu incompatible => annuler le processus et demander une nouvelle validation.
- Reconciler les resultats Kraken, ordres ouverts, refus, remplissages partiels, frais, annulation et erreurs ambiguës sans retry aveugle.
- Garder le mode reel ferme tant que configuration et activation explicites ne sont pas completes.

## Dependances

TASK/001, TASK/003-005 et TASK/009.

## Criteres d'acceptation

- Tests prouvent qu'une simulation depuis une recommandation non expiree ne change pas le compte Kraken, n'appelle jamais AddOrder et garde la recommandation independante de la decision reelle.
- Solde virtuel insuffisant, quantite indisponible, recommandation expiree et montant superieur au montant recommande sont rejetes avec un motif explicite.
- Prix, source, horodatage et frais estimes de chaque transaction simulee sont historises.
- Le mode reel est ferme par defaut.
- Aucun ordre market; aucune soumission d'ordre Kraken sans validation humaine explicite encore valide.
- Reponses ambiguës et ordres partiels restent dans un etat non execute jusqu'a reconciliation.
