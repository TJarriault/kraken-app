# Kraken App

Assistant de trading crypto semi-automatise. La V1 est locale, mono-utilisateur et en mode Paper par defaut. Voir [l'ADR](crypto-need-ADR-001.md) et le [guide d'execution](instructions/00-ordre-execution.md).

## Prerequis hote

- Docker avec Docker Compose.
- Minikube et `kubectl` pour le deploiement cible.

Node.js, npm, dependances et outils de developpement ne sont pas installes sur l'hote. Les commandes npm sont executees uniquement dans les conteneurs construits par les Dockerfiles.

## Developpement local par conteneurs

1. Copier `.env.example` vers `.env`.
2. Generer trois valeurs aleatoires sans installer d'outil sur l'hote:

   ```sh
   docker run --rm node:24-alpine node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
   docker run --rm node:24-alpine node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   docker run --rm node:24-alpine node -e "console.log(require('node:crypto').randomBytes(24).toString('base64url'))"
   ```

   Utiliser ces valeurs pour `APP_ENCRYPTION_KEY`, `APP_SESSION_KEY` et `DB_PASSWORD`.
3. Construire l'image de developpement de l'API, puis generer le hash du mot de passe local (le mot de passe est saisi sans echo):

   ```sh
   docker build --target development -f apps/api/Dockerfile -t kraken-app-api-dev .
   docker run --rm -it --entrypoint npm kraken-app-api-dev run password:hash
   ```

   Copier la ligne `APP_PASSWORD_HASH=...` obtenue dans `.env`. Ne jamais utiliser la valeur d'exemple.
4. Demarrer l'application et PostgreSQL:

   ```sh
   docker compose up --build
   ```

5. Ouvrir `http://127.0.0.1:5173`. Pour arreter, utiliser `Ctrl+C`, puis `docker compose down`. Le volume `postgres_data` est conserve; `docker compose down -v` le supprimerait.

Les dependances sont installees par `npm ci` dans les etapes Docker. Pour refléter un changement de dependances, reconstruire les images; ne pas executer `npm install` ou `npm ci` sur l'hote.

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
