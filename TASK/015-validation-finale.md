# TASK/015 — Validation, documentation et criteres de sortie

## Objectif

Verifier les exigences, documenter l'usage local et consigner les limites restantes.

## Travaux

- Executer tests cibles puis build, type-check, lint et tests requis par le projet.
- Ajouter documentation d'installation, configuration, migrations, lancement et mise a jour dans Minikube, sauvegarde/restauration PostgreSQL, depannage et securite locale.
- Rechercher secrets dans depot/logs/fixtures et verifier absence de permission Kraken de retrait/marge.
- Rejouer les tests de zero ordre non valide, plafond, solde, expiration, Paper et panne Gemini.
- Lister les exigences non couvertes, decisions non tranchees et procedure necessaire avant activation reelle.

## Dependances

TASK/014.

## Criteres d'acceptation

- Les commandes et resultats de validation sont consignes sans credentials.
- L'application demarre localement selon la documentation; aucune exposition publique ni ordre reel.
- Un parcours documente permet de construire les images, deployer/mettre a jour Minikube et sauvegarder/restaurer la base sans commiter de secret.
- Les instructions ne demandent aucune installation npm ou d'outil applicatif directement sur l'hote.
- Les KPIs de securite pertinents sont verifies par tests; l'activation reelle reste explicitement bloquee tant que les preconditions ne sont pas satisfaites.
