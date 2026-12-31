# Phase 9 — Integration et qualite

Lis `TASK/014-integration.md` et `TASK/015-validation-finale.md`. Agis avec `instructions/agents/09-qualite.agent.md`.

Relie l'application de bout en bout avec PostgreSQL de test et services externes simules. Deploie les images et manifests dans Minikube, verifie la persistance PostgreSQL apres redemarrage des pods et teste l'acces UI par port-forward local. Verifie les parcours de portefeuille, analyse, validation, refus, expiration, paper trading, historique et erreurs. Ajoute ou corrige uniquement les tests/documents necessaires a ces parcours.

Confirme par preuve que le mode reel est inactif par defaut, qu'aucun ordre ne part sans validation et que les cles/donnees privees ne figurent pas dans les logs. Ne lance ni ordre reel ni deploiement public. Fournis les commandes exactes, resultats et limites restantes.
