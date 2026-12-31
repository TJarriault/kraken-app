# Decision 001 — Architecture et regles de cadrage

**Statut :** retenu pour la V1 locale  
**Base :** `crypto-need-ADR-001.md` v1.4 et reponses utilisateur du 30/12/2026

## Decisions produit confirmees

- TypeScript, PostgreSQL, usage individuel et execution locale dans Minikube.
- Paper Trading actif par defaut. Le compte virtuel est distinct de Kraken; le capital initial est saisi par l'utilisateur, sans valeur arbitraire. Depuis toute recommandation non expiree, l'utilisateur peut la simuler sans valider/refuser la recommandation ni appeler un endpoint d'ordre Kraken.
- Pour une simulation, montant recommande par defaut, reduction autorisee mais pas d'augmentation; prix au moment de l'action base sur ask (achat) ou bid (vente), frais estimes, horodatage et source historises.
- Calcul du PRU par cout moyen pondere a partir des executions confirmees. Pour les positions initiales, utiliser l'historique Kraken lorsqu'il est disponible; si incomplet, demander la quantite et le PRU d'ouverture a l'utilisateur. Tant que le cout n'est pas verifiable, montrer le PnL comme indisponible, jamais comme zero. Ce suivi n'est pas un calcul fiscal.
- Les recommandations expirent apres 30 minutes par defaut (`N` reste configurable).
- En mode reel, `target_price_eur` de la recommandation fixe la limite: prix maximum pour un achat, prix minimum pour une vente. Si le marche ne respecte plus cette limite, bloquer et demander une nouvelle recommandation/validation.
- Duree de vie d'un ordre reel limite: 5 minutes par defaut, configurable. A l'echeance, annuler le reliquat; conserver et reconciler toute execution partielle. Paper demeure actif et le mode reel exige activation explicite et validation humaine de chaque recommandation.

## Architecture technique retenue

- Monorepo TypeScript avec npm workspaces: `apps/web`, `apps/api`, `packages/shared`; les images web et API sont construites avec des Dockerfiles multi-stage, execution non-root et sans secrets integres.
- Interface: React + Vite. API: Node.js + Fastify. Contrats de requetes/reponses valides par schema partage et documentes.
- PostgreSQL, migrations versionnees via Drizzle; montants financiers stockes en `NUMERIC` et calculs TypeScript en decimal exact, jamais en `number` flottant pour l'argent.
- Worker quotidien et declenchement manuel dans le service API local; verrou de cycle PostgreSQL pour eviter les chevauchements. Le scan planifie ne tourne que lorsque l'application est lancee; aucun rattrapage automatique de scan manque, mais les recommandations expirees sont marquees au redemarrage.
- Deploiement V1 dans Minikube via manifests Kustomize sous `deploy/minikube/`: Deployments web/API, StatefulSet PostgreSQL et PVC, Services internes, sondes de disponibilite et limites de ressources. L'API ecoute dans le conteneur mais reste accessible par ClusterIP; l'UI est accessible uniquement par `kubectl port-forward` lie a `127.0.0.1`. Aucun Ingress public par defaut.
- PostgreSQL est persistant via PVC; les migrations s'executent avant le demarrage de l'API et sauvegarde/restauration `pg_dump` sont documentees. La perte du PVC reste une perte de donnees, Minikube n'est pas une cible HA.
- Docker Compose peut rester disponible pour le developpement/test rapide, mais le parcours de deploiement cible et valide est Minikube avec PostgreSQL dans le cluster.
- Toutes les installations npm (dependances applicatives et outils de build/test) s'executent pendant la construction d'images ou dans des conteneurs Docker. Ne pas installer Node.js, npm, dependances ou outils de projet sur l'hote de developpement.
- Secrets injectes au deploiement via des Kubernetes Secrets crees localement; les valeurs ne sont jamais commitees dans des manifests. La cle de chiffrement applicative ne doit pas etre incluse dans une image.
- Authentification locale a utilisateur unique, sans inscription, avec sessions securisees et protection CSRF/origine; ne pas considerer le bind loopback comme une authentification.
- Cles Kraken/Gemini saisies dans le portail, chiffrees en base avec AES-256-GCM sous une cle maitre fournie par environnement. La cle maitre reste hors base et depot; les secrets ne sont jamais relus via l'API.
- Nouvelles: adaptateur RSS configurable, flux et URLs editables, sans fournisseur payant impose. Stocker les metadonnees utiles et un extrait limite avec attribution, pas le texte integral. Absence de flux valide = etat d'analyse incomplet, pas un sentiment neutre.
- Valorisation: paire EUR Kraken directe requise pour afficher une valeur exploitable et autoriser une decision financiere; si elle manque, signaler valeur indisponible plutot que construire une conversion opaque.

## Alternatives ecartees

- Application full-stack monolithique type Next.js: moins de separation entre interface, API et worker; Vite/Fastify convient au portail local et garde l'API independante.
- ORM avec abstraction complete des calculs financiers: risque d'arrondis implicites; Drizzle et types PostgreSQL `NUMERIC` rendent les requetes/migrations explicites.
- Base embarquee: rejetee car PostgreSQL est une exigence deja choisie.
- Docker Compose comme seule cible: insuffisant car l'application et PostgreSQL doivent etre deployables et maintenables dans Minikube.
- Calculer un PRU a partir d'un historique partiel ou afficher un PnL a zero: rejete car trompeur.
- Flux d'ordres market ou retry automatique d'une soumission ambigue: rejete pour eviter une execution au prix ou en quantite non approuves.

## A arbitrer pendant l'implementation seulement si blocant

- Heure quotidienne initiale du scan et configuration du fuseau horaire.
- URLs RSS initiales, choisies parmi des flux disponibles dont les conditions d'utilisation autorisent l'usage retenu.
- Format et workflow d'import/saisie des positions et PRU initiaux.
- Versions precises des dependances au moment du scaffold; utiliser des versions stables maintenues et verifier leur compatibilite.
- Version des images conteneurs et dimensions CPU/memoire initiales; definir des valeurs locales raisonnables et configurables.

Ces choix n'autorisent ni cle Kraken reelle, ni ordre reel, ni exposition reseau. Les taches suivantes doivent conserver leurs gardes-fous et tests sans identifiants externes.
