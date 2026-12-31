---
name: architecture-readme-maintenance
description: Keeps README.md synchronized with implemented behavior, Mermaid architecture diagrams, security posture, and the system flow matrix. Must be loaded for every repository update.
---

# Documentation d'architecture et securite

## Declenchement obligatoire

Charger et appliquer ce skill avant chaque mise a jour du depot, qu'elle porte sur le code, les tests, la configuration, l'infrastructure ou la documentation. Le chargement est impose par `.github/copilot-instructions.md`.

## Procedure a chaque execution

1. Lire `README.md`, l'ADR, les decisions d'architecture et les fichiers TASK concernes.
2. Inspecter les composants et manifests effectivement modifies pour distinguer ce qui est implemente, en cours, planifie ou absent. Ne jamais presenter une cible comme deja operationnelle.
3. Challenger la securite des changements et des flux, meme si la demande n'est pas une demande de securite. Verifier au minimum:
   - identite, authentification, autorisation, session et CSRF;
   - secrets, donnees personnelles/financieres, chiffrement, logs et erreurs;
   - exposition reseau, flux inter-services, acces sortants, TLS et controle d'acces;
   - validation des entrees, appels externes, limites de debit, timeouts et disponibilite;
   - permissions Kraken, absence d'ordres non autorises, isolation Paper/reel;
   - conteneurs, identites non-root, volumes, Kubernetes Secrets et persistance;
   - dependances, images et chaine de build.
4. Mettre a jour `README.md` lorsque le comportement, l'architecture, les flux, la securite, les prerequis, la configuration ou les commandes changent. Sinon, confirmer explicitement dans le compte-rendu pourquoi le README reste exact.
5. Le README doit conserver:
   - une description et un statut honnetes des composants;
   - au moins un diagramme Mermaid d'architecture/deploiement;
   - une matrice des flux avec source, destination, protocole/port, donnees, securite/exposition et statut;
   - les controles de securite, limites connues et risques ouverts utiles a l'utilisateur;
   - les instructions de build, test et execution conformes aux contraintes du depot.
6. Ne jamais y recopier de secret, valeur d'exemple utilisable, donnees privees, URL contenant un credential ou identifiant sensible. Les exemples doivent etre factices et sans valeur executable.
7. Verifier que chaque fleche/ligne de flux correspond au code ou a un element explicitement marque comme cible; confronter les diagrammes aux manifests Kubernetes et a la configuration.
8. Verifier le diff avec `git diff --check`. Ne pas ajouter d'outil ou de dependance uniquement pour controler Mermaid; signaler toute validation automatique indisponible.

## Format du challenge securite

Dans le compte-rendu de chaque mise a jour, indiquer brievement:

- les frontieres de confiance et flux touches;
- les risques verifies, controles presents et limites restantes;
- si aucun changement de posture n'est constate, le dire explicitement sans transformer l'absence de constat en garantie de securite.

Bloquer et signaler tout flux, permission ou documentation qui laisserait croire a une protection, une execution ou une validation qui n'existe pas.
