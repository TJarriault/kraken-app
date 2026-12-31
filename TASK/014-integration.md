# TASK/014 — Integration de bout en bout

## Objectif

Valider l'enchainement complet en local avec des dependances simulees et une base de test.

## Travaux

- Relier migrations, connecteurs, worker, API et interface.
- Construire les images puis deployer et executer effectivement l'application complete (web, API/worker et PostgreSQL) dans Minikube via Kustomize.
- Executer les builds, tests et validations applicatives dans des conteneurs, pas via des installations sur l'hote.
- Tester decouverte -> snapshot -> analyse -> recommandation -> simulation Paper -> validation/refus/expiration -> historique, en distinguant toujours les portefeuilles virtuel et Kraken.
- Tester indisponibilite Gemini/news/Kraken, solde modifie, prix invalide, double validation, execution partielle et restart.
- Corriger uniquement les defauts observes dans ces parcours.

## Dependances

TASK/002-013.

## Criteres d'acceptation

- Parcours de bout en bout repetables sans identifiants externes et sans ordre reel.
- Tous les pods/services Kubernetes sont sains, interface accessible par port-forward local, et donnees de test persistantes apres redemarrage des pods.
- Donnees simulation/reel distinctes; audit et historique coherents apres redemarrage.
- Les transactions simulees ne changent ni le compte Kraken ni la decision humaine sur la recommandation.
- Echecs externes visibles et sans reponse de succes trompeuse.
