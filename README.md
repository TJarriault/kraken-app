# Kraken App

Assistant de trading crypto semi-automatise. La V1 est locale, mono-utilisateur et en mode Paper par defaut. Voir [l'ADR](crypto-need-ADR-001.md) et le [guide d'execution](instructions/00-ordre-execution.md).

## Prerequis hote

- Docker, Minikube et `kubectl`.

Node.js, npm, dependances et outils de developpement ne sont pas installes sur l'hote. Les commandes npm sont executees uniquement dans les conteneurs construits par les Dockerfiles. Le developpement et l'integration ciblent Minikube; Docker Compose n'est pas le parcours retenu.

## Developpement Minikube

Le profil de developpement Minikube doit fournir le hot reload de l'interface et de l'API, avec PostgreSQL persistant dans le cluster. Les sources peuvent etre synchronisees depuis l'hote, mais les outils, dependances et `node_modules` restent dans les conteneurs. Voir les criteres d'acceptation de [TASK/002](TASK/002-socle.md).

## Architecture

Le schema ci-dessous presente l'architecture cible V1. Les liens en pointilles correspondent aux integrations qui ne sont pas encore raccordees au parcours applicatif.

```mermaid
flowchart LR
    Browser["Navigateur local"]
    PortForward["kubectl port-forward<br/>127.0.0.1:8080"]
    WebService["Service web<br/>ClusterIP :8080"]
    Nginx["Nginx"]
    ApiService["Service API<br/>ClusterIP :3000"]
    Api["Fastify API"]
    DatabaseService["Service PostgreSQL<br/>ClusterIP :5432"]
    Postgres["PostgreSQL StatefulSet"]
    PVC[("PVC PostgreSQL")]
    Kraken["Kraken Spot REST<br/>lectures uniquement"]
    RssFeeds["Flux RSS configurables"]
    Gemini["Gemini API"]

    Browser --> PortForward --> WebService --> Nginx
    Nginx -->|"/api/* HTTP"| ApiService --> Api
    Api -->|TCP 5432| DatabaseService --> Postgres --> PVC
    Api -.->|"HTTPS 443; client implemente, non raccorde"| Kraken
    Api -.->|"HTTPS 443; collecte non declenchee par API/worker"| RssFeeds
    Api -->|"HTTPS 443; sonde de modele protegee"| Gemini
```

Le client Kraken est limite aux lectures Spot et couvre balances, metadonnees d'actifs/paires, ticker, OHLC et historique d'ordres/trades. Le module de calcul portefeuille fournit des fonctions pures pour reserves d'ordres, valorisation EUR, indicateurs et PnL; ces calculs ne sont pas encore raccordes au parcours API. Le portail permet de configurer jusqu'a 10 flux RSS, sans source predefinie, et de saisir explicitement le modele pour tester `POST /api/gemini/test`. Le collecteur RSS, l'analyseur structure Gemini et le service d'audit sont implementes, mais le cycle d'analyse n'est pas encore declenche par l'API ou le worker; l'analyse complete n'est donc pas utilisable depuis le portail. Aucun modele n'est selectionne par defaut. L'analyse valide le domaine des scores et les plafonds transmis, mais ne cree ni n'approuve de recommandation; le seuil de confiance par profil et les derniers garde-fous restent a brancher dans la phase correspondante. Aucun endpoint d'ordre n'est expose et Gemini ne recoit aucun outil d'execution. Le profil Minikube de developpement avec hot reload reste a realiser selon TASK/002.

## Securite et matrice des flux

| Source | Destination | Protocole / port | Donnees echangees | Controles et exposition | Statut |
| --- | --- | --- | --- | --- | --- |
| Navigateur | Interface web | HTTP / `127.0.0.1:8080` via port-forward | Ressources UI, cookie de session, identifiants et URLs de flux RSS | Ecoute locale; aucun Ingress public. Cookie `HttpOnly`, `SameSite=Strict`; `Secure` depend du TLS configure. | Configure dans le deploiement local |
| Nginx web | API Fastify | HTTP / Service `ClusterIP:3000` | Requetes API, cookie de session et configuration RSS | Flux interne au cluster; session authentifiee, controles d'origine sur mutations, Helmet et limitation de debit cote API. | Configure |
| API Fastify | PostgreSQL | PostgreSQL / Service `ClusterIP:5432` | Donnees applicatives, configuration des flux RSS, extraits/provenances, echecs d'analyse et secrets Kraken/Gemini chiffres | Identifiants injectes par Secret Kubernetes; secrets applicatifs chiffres AES-256-GCM en base. Les flux sont valides avant stockage. Pas de TLS inter-pods configure. | Schema et repositories implementes; pipeline non raccorde |
| API / connecteur | Kraken Spot REST | HTTPS / `api.kraken.com:443` | Metadonnees publiques d'actifs/paires, ticker et OHLC; soldes, ordres et trades prives en lecture | API key dans l'en-tete; secret utilise pour la signature HMAC, jamais envoye. Aucun endpoint d'ordre dans le connecteur. Egress Kubernetes non restreint actuellement. | Client implemente, pas encore raccorde |
| API / collecteur RSS | Flux HTTPS configures par l'utilisateur | HTTPS / `:443` | Flux publics; metadonnees, URL d'article assainie et extrait limite | HTTPS obligatoire, redirections refusees, 8 s de timeout, intervalle minimal de 1 s, 10 flux, 50 articles/flux, 100 articles au total, 1 Mo par reponse, extrait de 1 000 caracteres, 24 h d'anciennete maximale. Hote IP/local, identifiants et parametres de requete sensibles refuses. | Collecteur callable par le service; pas encore declenche par API/worker |
| API / test de connexion | Google Gemini | HTTPS / `generativelanguage.googleapis.com:443` | Identifiant du modele dans la requete; cle API dans l'en-tete; metadonnees du modele en reponse. Aucun prompt, portefeuille ou actualite transmis. | Route authentifiee, origine verifiee et limitee a 5 appels/minute; cle lue depuis le depot chiffre; timeout et erreurs expurgees. Requete GET de metadonnees, sans generation. | Test de connexion raccorde; analyse non raccordee |
| Poste local | API Kubernetes Minikube | HTTPS / `:6443` | Commandes d'administration et manifests | Acces dependant des identifiants/configuration locale de `kubectl`. | Utilise pour le deploiement |
| Poste local | Sources des pods de developpement | Synchronisation Minikube | Code source, jamais `node_modules` ni secrets | Le profil et le mecanisme de synchronisation restent a implementer; exclure `.env`, secrets et artefacts. | A realiser (TASK/002) |

### Challenge securite

- Les requetes privees Kraken sont signees, les redirections HTTP sont refusees et les erreurs du connecteur ne contiennent ni cle ni corps de reponse. Le client distingue authentification, indisponibilite, limitation, donnees absentes et reponse invalide; il applique un espacement minimal, respecte `Retry-After`, et n'effectue pas de retry automatique. Les tests utilisent des fixtures; aucune cle reelle ou mutation n'est utilisee.
- Les calculs financiers utilisent Decimal; la valorisation crypto au bid et les conversions historiques sont marquees comme estimees. Les paires EUR manquantes, historiques incomplets, ordres non valorisables et taux de frais de sortie inconnus ne sont pas remplaces par des zeros.
- Les reserves d'achats ouverts utilisent le prix limite restant mais ne connaissent pas les frais futurs: la disponibilite correspondante est estimee; sans prix utilisable, elle est indisponible. Les reserves sont arrondies vers le haut et les quantites disponibles vers le bas selon la precision d'actif Kraken. L'endpoint `Balance` seul ne prouve jamais le montant disponible pour un nouvel ordre.
- Le PRU/PnL compare les executions confirmees au solde courant et n'utilise pas les ordres ouverts comme executions. Le PnL Paper est identifie separement; les donnees Paper/API ne sont pas encore raccordees ni persistees.
- Les flux RSS sont des entrees non fiables. Le portail et l'API refusent HTTP, IP litterales/noms locaux, identifiants dans l'URL et noms de parametres de requete sensibles; le collecteur refuse les redirections et borne le debit, le temps, la taille et le nombre d'articles. Les URLs d'article sont assainies; titres/extraits restent des donnees non fiables et ne sont jamais traites comme des instructions. Les URLs de flux sont stockees en base sans chiffrement et doivent etre publiques, sans secret dans leur chemin. La resolution DNS n'est pas epinglee et l'egress Kubernetes reste ouvert: un hote public mal configure ou une resolution DNS hostile demeure un risque a traiter par une politique egress avant un deploiement partage.
- `POST /api/gemini/test` exige une session et la meme origine, est limite a 5 appels/minute et ne renvoie que l'etat et le nom du modele. Le portail n'envoie que l'identifiant du modele; l'API lit la cle dechiffree et la transmet uniquement dans l'en-tete HTTPS. Aucun prompt, portefeuille ou texte d'actualite n'est transmis, et le test ne lance pas `generateContent`. L'analyse complete conserve ses controles stricts, mais n'est pas encore accessible par l'API. Les tests utilisent des mocks; aucun appel live ni credential n'a ete utilise.
- Pour l'analyse complete, le service Gemini borne le contexte a 50 actifs, 20 articles recents et 1 000 caracteres d'extrait par article, et limite la sortie a 2 048 tokens; les URLs d'article ne lui sont pas envoyees. Le JSON et les bornes sont valides localement; les sorties invalides, les erreurs et quotas ne creent pas de recommandation de repli. `HOLD` exige montants/prix a `null`; une collecte sans article recent ou partielle est incomplete, jamais neutre. Les raisons d'echec par source sont auditees sans URL ni corps fournisseur.
- Les tables d'analyse ne stockent ni texte integral, ni cle API, ni contexte complet du portefeuille. Aucune purge/duree de retention n'est encore configuree; les donnees d'analyse et leurs articles restent donc presentes jusqu'a definition d'une politique dans TASK/003.
- Les permissions Kraken doivent rester limitees aux lectures requises pour cette phase; ne pas activer retrait, marge, futures, transfert ou creation d'ordre.
- Les Kubernetes Secrets et le PVC Minikube conviennent au developpement local, pas a une protection contre un administrateur du cluster. Leur chiffrement au repos et les sauvegardes doivent etre traites avant toute cible partagee ou distante.
- Les flux entre pods et l'egress ne sont pas limites par NetworkPolicy dans la configuration actuelle; les appels externes ne sont pas isoles au niveau du cluster.
- L'interface locale utilise HTTP; ne pas exposer le port-forward au reseau. `APP_COOKIE_SECURE=false` n'est acceptable que pour cet acces HTTP local.

## Tests et construction

Les commandes suivantes installent et executent les outils dans des images Docker:

```sh
docker build --target test -f apps/api/Dockerfile -t kraken-app-api-test .
docker build --target test -f apps/web/Dockerfile -t kraken-app-web-test .
docker build -f apps/api/Dockerfile -t kraken-app-api .
docker build -f apps/web/Dockerfile -t kraken-app-web .
```

## Deploiement Minikube

Le cluster Minikube doit etre demarre par l'utilisateur. Les secrets de deploiement sont crees localement et ne sont pas dans Git.

```sh
minikube start
minikube image build -t kraken-api:dev -f apps/api/Dockerfile .
minikube image build -t kraken-web:dev -f apps/web/Dockerfile .
cp deploy/minikube/secrets.env.example deploy/minikube/secrets.env
```

Remplacer les valeurs fictives dans `deploy/minikube/secrets.env` par `DB_USER`, `DB_PASSWORD`, `APP_ENCRYPTION_KEY`, `APP_SESSION_KEY` et le hash `APP_PASSWORD_HASH` genere precedemment. Puis creer le Secret Kubernetes et deployer:

```sh
kubectl apply -f deploy/minikube/namespace.yaml
kubectl create secret generic kraken-app-secrets \
  --from-env-file=deploy/minikube/secrets.env \
  --namespace=kraken-app \
  --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -k deploy/minikube
kubectl rollout status statefulset/postgres -n kraken-app
kubectl rollout status deployment/api -n kraken-app
kubectl rollout status deployment/web -n kraken-app
kubectl port-forward --address 127.0.0.1 -n kraken-app svc/web 8080:8080
```

Ouvrir ensuite `http://localhost:8080`. PostgreSQL utilise un PVC. Le stockage des Secrets Kubernetes et du PVC dans Minikube convient au developpement local, pas a une protection ou disponibilite de niveau production. Les procedures de sauvegarde et de restauration seront completees dans la phase de validation finale.
