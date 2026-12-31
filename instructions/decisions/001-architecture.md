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
- Deploiement et execution V1 dans le cluster Minikube (pas seulement construction d'images) via manifests Kustomize sous `deploy/minikube/`: Deployments web/API, StatefulSet PostgreSQL et PVC, Services internes, sondes de disponibilite et limites de ressources. L'API ecoute dans le conteneur mais reste accessible par ClusterIP; l'UI est accessible uniquement par `kubectl port-forward` lie a `127.0.0.1`. Aucun Ingress public par defaut.
- PostgreSQL est persistant via PVC; les migrations s'executent avant le demarrage de l'API et sauvegarde/restauration `pg_dump` sont documentees. La perte du PVC reste une perte de donnees, Minikube n'est pas une cible HA.
- Le profil de developpement, d'integration et de deploiement cible est Minikube, avec PostgreSQL persistant dans le cluster. Le hot reload repose sur la synchronisation des sources vers le cluster; aucun `node_modules` de l'hote n'est monte. Docker Compose n'est pas le parcours de developpement retenu.
- Toutes les installations npm (dependances applicatives et outils de build/test) s'executent pendant la construction d'images ou dans des conteneurs Docker. Ne pas installer Node.js, npm, dependances ou outils de projet sur l'hote de developpement.
- Secrets injectes au deploiement via des Kubernetes Secrets crees localement; les valeurs ne sont jamais commitees dans des manifests. La cle de chiffrement applicative ne doit pas etre incluse dans une image.
- Authentification locale a utilisateur unique, sans inscription, avec sessions securisees et protection CSRF/origine; ne pas considerer le bind loopback comme une authentification.
- Cles Kraken/Gemini saisies dans le portail, chiffrees en base avec AES-256-GCM sous une cle maitre fournie par environnement. La cle maitre reste hors base et depot; les secrets ne sont jamais relus via l'API.
- Nouvelles: adaptateur RSS configurable, flux et URLs editables dans le portail, sans fournisseur payant ni flux preconfigure. Seuls des flux HTTPS publics sans identifiants ni parametres de requete sensibles sont acceptes; collecte sans redirection, avec limites de debit, nombre de flux/articles, taille et temps. Les articles recents sont dedoublonnes et stockent seulement l'URL assainie, l'identifiant/hote source et un extrait limite, jamais le texte integral ni l'URL du flux. Absence d'article recent ou collecte partielle = analyse incomplete, pas un sentiment neutre. La collecte reste a declencher par le worker/API.
- Analyse Gemini: modele fourni explicitement, sans modele implicite; cle lue depuis le stockage chiffre, transmise uniquement dans l'en-tete API. `POST /api/gemini/test` verifie l'acces au modele par une requete de metadonnees, sans generation. Le service d'analyse borne le contexte a 50 actifs, 20 articles et 1 000 caracteres d'extrait par article, et la sortie a 2 048 tokens. Le contexte exclut les URLs; titres/extraits restent des donnees non fiables. Sortie JSON stricte, scores 0-100, action `BUY`/`SELL`/`HOLD`, montant et prix positifs limites par les plafonds calcules localement; `HOLD` exige des valeurs monetaires nulles et ne cree aucune recommandation. Le module ne cree ni n'approuve de recommandation: le seuil de confiance par profil et les garde-fous finaux restent deterministes et en aval. Timeout/limite de taille, erreurs expurgees et absence de retry automatique.
- Les tables `market_news_feeds`, `market_news_articles`, `market_analysis_runs` et `analysis_run_articles` conservent la configuration, les extraits/provenances et l'audit Gemini, y compris les erreurs RSS expurgees par source; aucune purge automatique ni duree de retention n'est encore definie. Le test de connexion Gemini est raccorde a l'API; le service d'analyse et le collecteur ne sont pas encore declenches par l'API ou le worker.
- Valorisation: paire EUR Kraken directe requise pour afficher une valeur exploitable et autoriser une decision financiere; si elle manque, signaler valeur indisponible plutot que construire une conversion opaque.

## Calculs portefeuille (TASK/006)

- Les soldes totaux viennent des snapshots de balance. Les ordres de vente ouverts reservent le volume restant dans l'actif de base; un ordre limite d'achat reserve le volume restant multiplie par son prix limite dans la devise de cotation. Les frais d'achat futurs sont inconnus: la disponibilite est alors marquee comme estimee. Un ordre non valorisable ou une paire inconnue rend la disponibilite concernee indisponible, jamais egale par defaut au total. Les reserves sont arrondies vers le haut et la disponibilite vers le bas selon `Assets.amountDecimals`.
- Une ligne crypto est valorisee uniquement avec une paire directe vers EUR et son bid Kraken (valeur de liquidation estimee), avec source et horodatage. Le cash EUR est valorise a parite. Une paire ou un ticker manquant rend la ligne indisponible et le total complet du portefeuille indisponible; la somme connue reste distinctement etiquetee.
- Les SMA20/SMA50 sont calculees sur les clotures de bougies journalieres engagees; le RSI14 utilise le lissage de Wilder sur ces memes clotures. La variation 24h utilise `Ticker.open` et le dernier prix; les variations 7j/30j utilisent les clotures journalieres avec une bougie de reference dans une tolerance de 12 heures. Resolutions ou historiques insuffisants = indicateur indisponible.
- Le PRU utilise le cout moyen pondere des executions confirmees. Le PnL brut exclut les frais; le PnL net inclut les frais d'achat et de vente deja constates. Les pourcentages de PnL realise utilisent le cout des quantites vendues; ceux du PnL latent utilisent le cout de revient restant. Les executions partielles sont comptabilisees par trade, jamais a partir du volume total d'un ordre ouvert. Les ventes doivent se reconcilier avec la quantite et le cout verifies; une difference rend le PnL indisponible.
- Pour les executions dont la devise de cotation n'est pas EUR, une conversion historique exige une paire Kraken directe de cette devise vers EUR et une observation datee a moins de 12 heures de l'execution. Faute de taux, aucun PRU/PnL EUR n'est produit; une conversion de marche est explicitement qualifiee d'estimation. Les positions initiales ne sont acceptees qu'avec une quantite, un cout brut/net et une provenance confirmes par l'utilisateur.
- Le PnL latent net retire un taux de frais de sortie fourni; sans ce taux, le PnL latent net est indisponible. La valeur latente brute reste une estimation au bid courant. Les indicateurs et toutes les sorties identifient la provenance et le portefeuille `kraken` ou `paper`; les calculs ne fusionnent jamais les executions.
- L'arithmetique utilise Decimal a 40 chiffres de precision; aucun arrondi intermediaire. Les montants EUR sont arrondis half-up a 2 decimales et les pourcentages a 4; les quantites gardent leur precision source, les reserves sont arrondies vers le haut et la disponibilite vers le bas selon `Assets.amountDecimals`. Ce module fournit des calculs purs seulement: API, persistance et affichage sont a raccorder dans leurs taches dediees.

## Alternatives ecartees

- Application full-stack monolithique type Next.js: moins de separation entre interface, API et worker; Vite/Fastify convient au portail local et garde l'API independante.
- ORM avec abstraction complete des calculs financiers: risque d'arrondis implicites; Drizzle et types PostgreSQL `NUMERIC` rendent les requetes/migrations explicites.
- Base embarquee: rejetee car PostgreSQL est une exigence deja choisie.
- Docker Compose comme environnement de developpement: rejete, car l'application doit etre developpee et validee dans le cluster Kubernetes local, et pas uniquement dans des conteneurs hors cluster.
- Calculer un PRU a partir d'un historique partiel ou afficher un PnL a zero: rejete car trompeur.
- Flux d'ordres market ou retry automatique d'une soumission ambigue: rejete pour eviter une execution au prix ou en quantite non approuves.

## A arbitrer pendant l'implementation seulement si blocant

- Heure quotidienne initiale du scan et configuration du fuseau horaire.
- URLs RSS initiales, choisies parmi des flux disponibles dont les conditions d'utilisation autorisent l'usage retenu.
- Format et workflow d'import/saisie des positions et PRU initiaux.
- Versions precises des dependances au moment du scaffold; utiliser des versions stables maintenues et verifier leur compatibilite.
- Version des images conteneurs et dimensions CPU/memoire initiales; definir des valeurs locales raisonnables et configurables.

Ces choix n'autorisent ni cle Kraken reelle, ni ordre reel, ni exposition reseau. Les taches suivantes doivent conserver leurs gardes-fous et tests sans identifiants externes.
