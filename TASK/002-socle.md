# TASK/002 — Socle technique

## Objectif

Creer l'application TypeScript/PostgreSQL locale selon les choix approuves dans TASK/001.

## Travaux

- Initialiser frontend, API et worker uniquement selon les decisions; configurer les scripts de developpement, lint, tests et type-check.
- Ajouter des Dockerfiles multi-stage pour l'interface et l'API, sans secret dans les images et avec execution non-root.
- Installer les dependances npm uniquement dans les etapes de build des images ou dans les conteneurs de developpement/test; aucun `npm install`, `npm ci` ou outil applicatif sur l'hote.
- Fournir un profil de developpement sous `deploy/minikube/dev/` utilisant le cluster Kubernetes local : interface et API avec hot reload des sources, PostgreSQL dans le cluster avec PVC. Les outils et dependances s'executent dans les conteneurs; aucun `node_modules` de l'hote ne doit etre monte.
- Fournir des manifests Kustomize sous `deploy/minikube/` pour l'interface, l'API/worker et PostgreSQL (StatefulSet avec PVC), ainsi que Services internes, sondes, ressources et configuration separee.
- Garder l'acces utilisateur local via port-forward attache a `127.0.0.1`; ne pas exposer l'interface ou l'API publiquement par defaut.
- Fournir des commandes reproductibles pour construire/charger les images dans Minikube, installer/mettre a jour les manifests, appliquer les migrations et lancer PostgreSQL persistant; l'application doit tourner dans le cluster, pas uniquement etre buildée.
- Minikube est l'environnement local de developpement, d'integration et de deploiement; Docker Compose ne constitue pas le parcours de developpement retenu.

## Dependances

TASK/001.

## Criteres d'acceptation

- Installation et lancement local reproductibles selon la documentation.
- Le profil de developpement Minikube fournit le hot reload de l'interface et de l'API, et utilise le PostgreSQL persistant du cluster.
- Interface, API/worker et PostgreSQL sont effectivement deployes et operationnels dans Minikube, avec donnees PostgreSQL conservees par PVC apres redemarrage des pods.
- Aucun Secret contenant une vraie valeur n'est versionne; l'image est construite et executee sans privilèges root.
- L'interface est accessible localement via port-forward; aucun Ingress ou service public n'est active par defaut.
- Build/type-check/tests initiaux passent; aucun secret ou compte externe requis.
- Le parcours de developpement et les validations s'executent dans le cluster ou dans des conteneurs; les sources peuvent etre synchronisees depuis l'hote, mais aucun dossier `node_modules` hote n'est monte ni requis.
- Migrations, readiness/liveness et limites de ressources sont configurees et verifiees.
