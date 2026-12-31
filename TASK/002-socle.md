# TASK/002 — Socle technique

## Objectif

Creer l'application TypeScript/PostgreSQL locale selon les choix approuves dans TASK/001.

## Travaux

- Initialiser frontend, API et worker uniquement selon les decisions; configurer les scripts de developpement, lint, tests et type-check.
- Ajouter des Dockerfiles multi-stage pour l'interface et l'API, sans secret dans les images et avec execution non-root.
- Installer les dependances npm uniquement dans les etapes de build des images ou dans les conteneurs de developpement/test; aucun `npm install`, `npm ci` ou outil applicatif sur l'hote.
- Fournir un profil Docker Compose de developpement avec hot reload et PostgreSQL, sans monter `node_modules` depuis l'hote.
- Fournir des manifests Kustomize sous `deploy/minikube/` pour l'interface, l'API/worker et PostgreSQL (StatefulSet avec PVC), ainsi que Services internes, sondes, ressources et configuration separee.
- Garder l'acces utilisateur local via port-forward attache a `127.0.0.1`; ne pas exposer l'interface ou l'API publiquement par defaut.
- Fournir des commandes reproductibles pour construire/charger les images dans Minikube, installer/mettre a jour les manifests, appliquer les migrations et lancer PostgreSQL persistant.
- Docker Compose peut servir au developpement/test rapide, mais ne remplace pas la cible Minikube.

## Dependances

TASK/001.

## Criteres d'acceptation

- Installation et lancement local reproductibles selon la documentation.
- Interface, API/worker et PostgreSQL demarrent dans Minikube avec donnees PostgreSQL conservees par PVC apres redemarrage des pods.
- Aucun Secret contenant une vraie valeur n'est versionne; l'image est construite et executee sans privilèges root.
- L'interface est accessible localement via port-forward; aucun Ingress ou service public n'est active par defaut.
- Build/type-check/tests initiaux passent; aucun secret ou compte externe requis.
- Le parcours de developpement et les validations s'executent dans des conteneurs; aucun dossier `node_modules` hote n'est requis.
- Migrations, readiness/liveness et limites de ressources sont configurees et verifiees.
