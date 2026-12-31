# Document Central d'Exigences & PRD — Assistant de Trading Crypto Semi-Automatisé (Kraken + Gemini)

**Version :** 1.5

**Statut :** Cadrage validé (prêt pour décomposition technique / Backlog)  
**Mode d'exécution :** *Human-in-the-Loop* (validation humaine obligatoire avant tout ordre)  
**Plateforme cible :** Kraken (Spot uniquement, sans effet de levier)  
**Déploiement V1 :** application et base de données conteneurisées dans un cluster Minikube local  
**IA intégrée :** API Google Gemini (clé fournie par l'utilisateur)

---

## 1. Contexte & Expression de Besoin

L'utilisateur souhaite développer une application permettant de gérer en autonomie l'achat et la revente des cryptomonnaies présentes sur son compte **Kraken**, sans avoir d'expertise préalable en trading.

### Principes fondateurs
* **Validation humaine systématique :** Dans un premier temps, aucune opération n'est exécutée automatiquement. L'application propose des achats/reventes de parts de monnaie virtuelle et attend une validation explicite.
* **Respect strict du portefeuille :** Les opérations ne peuvent être réalisées que sur le montant réellement disponible dans le portefeuille Kraken (aucun effet de levier, aucune marge).
* **Découverte automatique :** L'application découvre dynamiquement le contenu du portefeuille Kraken afin de tout piloter depuis un portail unique.
* **Intelligence augmentée par Gemini :** Un processus régulier scanne le marché et l'actualité crypto, s'appuie sur le LLM Gemini pour identifier des opportunités, challenger l'analyse technique et fournir des recommandations pédagogiques.
* **Traçabilité & suivi de performance :** Le portail affiche l'évolution de chaque ligne du portefeuille en termes de gain/perte et conserve un historique complet.

---

## 2. Objectifs Produit & Périmètre

### Objectifs clés (KPIs V1)
* **Sécurité financière :** 0 ordre exécuté sans validation explicite et 0 ordre dépassant le solde disponible ou le plafond configuré.
* **Explicabilité :** 100 % des recommandations affichent la tendance du marché, une justification claire en français, un challenge des risques et un niveau de confiance.
* **Traçabilité :** 100 % des analyses, recommandations (validées, refusées, expirées) et ordres exécutés sont historisés.

### Périmètre (Scope V1 vs V2)

| Inclus en V1 (MVP) | Reporté en V2 (Évolutions) |
| :--- | :--- |
| Découverte automatique des actifs détenus sur Kraken (Spot) | Mode exécution 100 % autonome (optionnel par actif) |
| Processus régulier (quotidien + manuel) de veille marché & actualités | Analyse temps réel (WebSocket / intra-day) |
| Profil de risque paramétrable (Prudent / Équilibré / Dynamique) | Stratégies personnalisées avancées & backtesting complet |
| Analyse d'opportunités & challenge par Gemini (token API configurable) | Intégration d'autres exchanges au-delà de Kraken |
| Portail Web (pilotage, validation, historique, graphiques PnL) | Bot conversationnel WhatsApp (API Business / Twilio) |
| Expiration automatique des recommandations après `N` minutes | Exports fiscaux pré-remplis |
| Mode *Paper Trading* : simulation d'une recommandation dans un portefeuille virtuel isolé | |

### Mode Paper Trading

Le Paper Trading permet à l'utilisateur de simuler une recommandation d'achat ou de vente afin d'en observer le résultat sans passer d'ordre réel. Depuis une recommandation encore valide, l'utilisateur peut choisir **Simuler** indépendamment de **Valider** ou **Refuser**.

- La simulation utilise par défaut le montant suggéré par la recommandation; l'utilisateur peut le réduire, mais pas le dépasser.
- Elle utilise un solde virtuel en EUR, initialisé par un montant choisi par l'utilisateur. Les achats simulés ne peuvent pas dépasser ce solde virtuel et les ventes ne peuvent pas dépasser les quantités virtuelles détenues.
- Le prix simulé est établi à partir du ticker Kraken disponible au moment de l'action (ask pour un achat, bid pour une vente), avec les frais estimés. Le prix, la source et l'heure sont conservés pour rendre le résultat vérifiable.
- Les transactions, soldes, positions et PnL simulés sont stockés et affichés séparément du portefeuille réel Kraken. Ils ne modifient ni les soldes réels, ni l'état de validation de la recommandation.
- La simulation n'appelle jamais `AddOrder` et ne nécessite aucune permission Kraken de création d'ordre. Elle demeure disponible en Paper Trading même lorsque l'exécution réelle est désactivée.
- Les résultats simulent une exécution et ne garantissent ni l'exécution réelle au même prix, ni des performances futures.

---

## 3. Logique Métier & Gestion du Risque

Pour permettre à un novice de piloter la stratégie sans maîtriser les indicateurs complexes, les règles de décision sont traduites en **3 profils de risque** sélectionnables depuis le portail (avec possibilité d'ajuster le plafond par opération, fixé à **10 % par défaut**).

| Paramètre | 🟢 Prudent | 🟡 Équilibré *(défaut)* | 🔴 Dynamique |
| :--- | :--- | :--- | :--- |
| **Plafond par opération** *(modifiable)* | 5 % | **10 %** | 15–20 % |
| **Seuil d'achat (RSI 14)** | < 25 (forte baisse) | < 30 | < 35–40 |
| **Seuil de prise de profit (Gain latent)** | +15 % | +10 % | +6 % |
| **Score de confiance minimal (Gemini)** | ≥ 80 / 100 | ≥ 65 / 100 | ≥ 50 / 100 |
| **Impact des actualités négatives** | Bloque l'achat | Avertissement fort | Pondération modérée |

### Contraintes invariantes du portefeuille
* **Achat :** `Montant_ordre (frais inclus) <= Solde_EUR_disponible` ET `<= Plafond_% * Solde_EUR_total`.
* **Vente :** `Quantité_ordre <= Quantité_actif_disponible` (hors ordres déjà ouverts).
* **Tailles minimales Kraken :** Respect strict du paramètre `ordermin` et des décimales de chaque paire (`AssetPairs`).
* **PRU / PnL :** Calculer le coût moyen pondéré à partir des exécutions confirmées. Pour les positions déjà détenues, utiliser l'historique Kraken disponible ou demander à l'utilisateur la quantité et le PRU d'ouverture manquants. Si le coût n'est pas vérifiable, afficher le PnL comme indisponible, jamais comme nul. Ce suivi n'est pas un calcul fiscal.
* **Paire de valorisation :** Si aucune paire EUR exploitable n'est disponible pour un actif, afficher sa valeur comme indisponible et ne pas baser une décision financière sur une conversion non vérifiable.

---

## 4. Processus Autonome de Veille & Analyse (Pipeline en 5 étapes)

Un worker / job planifié tourne à intervalle régulier (rythme quotidien configurable, ou déclenchement manuel) :

1. **Snapshot Portefeuille & Marché (Kraken API)**
   * Endpoint privé `Balance` (découverte automatique des soldes).
   * Endpoints publics `Ticker` (prix, bid/ask, volumes), `OHLC` (bougies historiques) et `AssetPairs` (contraintes d'ordre).
2. **Calcul des indicateurs techniques (déterministe, local)**
   * Moyennes mobiles (`SMA 20` / `SMA 50`), momentum (`RSI 14`), variations 24h / 7j / 30j, et PnL latent (%) par rapport au prix de revient moyen (PRU).
3. **Scan des actualités & Sentiment du marché**
   * Collecte et déduplication des flux d'actualités crypto récents (flux RSS type CoinDesk / Cointelegraph ou API agrégateur) sur les dernières 24h.
4. **Analyse & Challenge par Gemini (Structured Outputs)**
   * Appel à l'API Gemini avec le contexte complet (profil de risque, soldes, indicateurs techniques, news).
   * Retour attendu en JSON strict :
```json
{
  "asset": "BTC",
  "action": "HOLD",
  "market_trend": "BULLISH",
  "confidence_score": 62,
  "suggested_eur_amount": null,
  "target_price_eur": null,
  "rationale": "Les signaux ne confirment pas une opportunité.",
  "challenge_and_risks": "Les donnees disponibles peuvent etre incompletes.",
  "news_sentiment": "NEUTRAL"
}
```
   * `action` vaut `BUY`, `SELL` ou `HOLD`. Pour `HOLD`, les montants et le prix cible sont obligatoirement `null` et aucune recommandation n'est creee. Pour `BUY` ou `SELL`, ils sont positifs et controles par les garde-fous deterministes. Une collecte de nouvelles indisponible ou sans article recent rend l'analyse incomplete; elle ne doit pas etre transformee en sentiment neutre.
5. **Garde-fous déterministes & Création de recommandation**
   * Le LLM ne passe jamais d'ordre directement. Le backend valide les contraintes de solde, de plafond et de confiance avant de créer la fiche `EN_ATTENTE` avec `expire_at = now + N minutes`.

---

## 5. Exigences Fonctionnelles (FR)

* **FR-01 — Découverte du portefeuille :** Interroger Kraken (`Balance` + `Ticker`) pour lister automatiquement toutes les devises fiat et cryptos détenues avec leur valorisation en EUR.
* **FR-02 — Paramétrage depuis le portail :** Modifier à chaud le plafond par opération (`10 %` défaut), le profil de risque, le délai d'expiration `N` (30 minutes par défaut), la durée de validité des ordres limites réels (5 minutes par défaut), la clé API Gemini, le mode d'exécution (`Simulation / Paper` vs `Réel`) et le capital initial virtuel en EUR.
* **FR-03 — Planification du scan :** Exécuter le pipeline de veille de manière régulière (rythme quotidien) et permettre un lancement manuel depuis le portail.
* **FR-04 — Rôle de Gemini :** Analyser les opportunités, challenger les signaux techniques avec les actualités, attribuer un niveau de confiance (0–100) et expliquer sa recommandation en langage clair.
* **FR-05 — Fiche de recommandation :** Afficher obligatoirement l'action (`ACHAT` / `VENTE`), l'actif, le montant estimé (frais inclus), la **tendance du marché**, la **raison de la recommandation**, le **challenge/risques**, le **niveau de confiance** et le **compte à rebours d'expiration**.
* **FR-06 — Obsolescence automatique :** Passer automatiquement au statut `EXPIRÉE` toute recommandation dépassant `N` minutes sans réponse. Bloquer côté serveur toute tentative de validation tardive.
* **FR-07 — Exécution sécurisée :** En mode réel et sur validation explicite, re-vérifier le solde et le prix en temps réel avant `AddOrder` (Spot uniquement, ordre `limit`). Le prix cible approuvé est une limite maximale à l'achat et minimale à la vente. Annuler le reliquat non exécuté après 5 minutes par défaut (configurable); conserver et réconcilier toute exécution partielle.
* **FR-08 — Suivi Gain/Perte & Historique :** Afficher séparément pour les portefeuilles réel et virtuel le PRU, la valeur actuelle en EUR, le gain/perte (latent et réalisé, en € et %, net de frais), ainsi que l'historique complet des propositions, ordres réels et transactions simulées.
* **FR-09 — Simulation d'une recommandation :** Depuis une recommandation non expirée, permettre à l'utilisateur de simuler l'achat ou la vente proposée, sans exécution Kraken. Utiliser le montant recommandé par défaut (réductible par l'utilisateur), un solde virtuel EUR configurable et un prix observable au moment de la simulation; historiser l'opération et son PnL dans un portefeuille virtuel distinct.

---

## 6. Exigences Non-Fonctionnelles (NFR) & Sécurité

* **NFR-01 — Moindre privilège Kraken :** Clé API restreinte à *Query Funds*, *Query Open/Closed Orders* et *Create & Modify Orders*. **Aucun droit de retrait (`Withdraw`) ni de marge.**
* **NFR-02 — Protection des secrets :** Clés API Kraken et Gemini stockées chiffrées au repos (ou via variables d'environnement / coffre), jamais exposées au frontend ni inscrites dans les logs.
* **NFR-03 — Résilience IA :** En cas d'indisponibilité de Gemini ou de quota dépassé, le worker termine la collecte Kraken et journalise l'erreur sans bloquer le suivi du portefeuille.
* **NFR-04 — Canaux de validation :** Portail Web en V1 ; architecture découpée (`NotificationAdapter`) pour permettre l'ajout futur d'un bot WhatsApp (ou Telegram) sans refonte du moteur.
* **NFR-05 — Auditabilité :** Chaque exécution du worker et chaque décision utilisateur sont journalisées en base de données.
* **NFR-06 — Isolation du Paper Trading :** Les soldes, ordres et résultats simulés sont toujours identifiés comme simulés et isolés des données Kraken réelles. Une simulation ne peut appeler aucun endpoint de création d'ordre ni modifier une recommandation comme si elle avait été validée réellement.
* **NFR-07 — Déploiement local conteneurisé :** L'interface, l'API/worker et PostgreSQL doivent être conteneurisés, déployés et exécutés dans le cluster Minikube local (pas uniquement construits comme images). La base utilise un volume persistant; les secrets ne sont pas versionnés dans les manifests. Le service n'est pas exposé publiquement par défaut et les procédures de déploiement, mise à jour, sauvegarde et restauration sont documentées.
* **NFR-08 — Installations isolées dans des conteneurs :** Les dépendances et outils nécessaires au développement, aux tests et à la construction sont installés dans des images/conteneurs dédiés. Aucun `npm install`, `npm ci` ou installation d'outil ne doit être exécuté directement sur l'environnement hôte de développement.

---

## 7. Catalogue des Use Cases

### UC-01 : Initialisation & Découverte du portefeuille
* **Acteur :** Utilisateur
* **Scénario nominal :** Le portail appelle le backend qui interroge `Balance` et `Ticker` sur Kraken, enregistre un snapshot de valorisation et affiche chaque ligne du portefeuille avec le solde EUR disponible.
* **Exception :** Clé API invalide → message d'erreur explicite sans exposer le secret.

### UC-02 : Exécution du cycle régulier de veille & analyse (Worker)
* **Acteur :** Planificateur (quotidien) ou Utilisateur (manuel)
* **Scénario nominal :** Verrouillage anti-chevauchement → collecte Kraken (`Balance`, `Ticker`, `OHLC`) → collecte actualités → calcul des indicateurs techniques → appel Gemini (JSON structuré) → vérification des garde-fous → création des fiches `EN_ATTENTE` (`expire_at = now + N`) et notification.
* **Alternatif :** Aucune opportunité détectée → journalisation d'un rapport *« Conserver les positions »*.

### UC-03 : Validation, Refus ou Expiration d'une recommandation
* **Acteur :** Utilisateur / Système
* **Scénario nominal (Validation réelle) :** Lorsque le mode réel est activé, l'utilisateur consulte la fiche → clique sur **Valider** → le backend vérifie `now <= expire_at` et le solde réel Kraken → appelle `AddOrder` (Spot, `limit`) → suit l'état réel de l'ordre et met à jour l'historique.
* **Alternatifs :**
  * **Simulation Paper Trading :** L'utilisateur clique sur **Simuler** → le backend vérifie que la recommandation n'est pas expirée, applique le montant à un portefeuille virtuel et enregistre une transaction simulée au prix courant observé. Cette action ne valide ni ne refuse la recommandation et ne modifie pas le portefeuille Kraken.
  * **Expiration (`now > expire_at`) :** blocage serveur, statut `EXPIRÉE`.
  * **Refus :** statut `REFUSÉE`, archivage dans l'historique.
  * **Solde insuffisant / dérapage de prix :** blocage avec motif explicite.

### UC-04 : Consultation de l'évolution Gain / Perte et Historique
* **Acteur :** Utilisateur
* **Scénario nominal :** Sélection du portefeuille réel ou virtuel → affichage séparé de l'évolution de sa valeur et de son PnL (latent + réalisé) sur la période choisie → accès à l'historique chronologique des ordres réels, transactions simulées et recommandations passées.

---

## 8. Pistes pour la Décomposition Technique (Backlog Epics)

1. **Epic 1 — Socle & Sécurité :** Base de données, gestion chiffrée des clés API (Kraken / Gemini), configuration du mode *Paper Trading* et de son solde virtuel isolé, conteneurisation et déploiement local Minikube.
2. **Epic 2 — Connecteur Kraken :** Découverte du portefeuille (`Balance`), données de marché (`Ticker`, `OHLC`, `AssetPairs`) et exécuteur d'ordres Spot (`AddOrder`).
3. **Epic 3 — Moteur d'Analyse & Worker :** Planificateur quotidien, calcul des indicateurs techniques, agrégateur d'actualités et intégration Gemini (Structured Outputs + fallback).
4. **Epic 4 — Workflow de Validation & Garde-fous :** Gestion du cycle de vie des recommandations (`EN_ATTENTE`, `EXÉCUTÉE`, `REFUSÉE`, `EXPIRÉE`), simulations indépendantes et contrôles de solde/plafond.
5. **Epic 5 — Portail Web & Suivi PnL :** Dashboard des portefeuilles réel et virtuel, fiches de recommandations, écran de paramétrage et graphiques d'historique Gain/Perte.
