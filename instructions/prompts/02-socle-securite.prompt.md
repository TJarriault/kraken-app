# Phase 2 — Socle et secrets

Lis les decisions d'architecture, `TASK/002-socle.md`, `TASK/003-donnees.md` et `TASK/004-secrets.md`. Agis avec `instructions/agents/02-securite.agent.md` et le skill `instructions/skills/01-securite-crypto/SKILL.md`.

Implemente le socle technique, les migrations et la gestion de configuration/secrets selon les decisions, ainsi que les Dockerfiles et manifests Kustomize Minikube de TASK/002. La livraison vise une application executee dans Minikube, pas seulement des images construites. Le mode initial est paper. Dans le cluster, l'API reste accessible par ClusterIP; l'UI est accessible uniquement via port-forward lie a `127.0.0.1`, sans Ingress public. Toute interface de secret doit permettre de le saisir sans le relire; aucun secret en clair dans la base, les images, manifests, frontend, logs, erreurs, fixtures ou depot.

N'installe aucun package ni outil sur l'hote. Toutes les installations npm et validations doivent se faire dans des images ou conteneurs construits; ne monte jamais un `node_modules` de l'hote dans les conteneurs.

Execute les tests et validations locales lies aux trois TASKs. N'ajoute aucune cle reelle et ne connecte pas un compte de production.
