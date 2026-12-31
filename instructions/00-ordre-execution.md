# Guide d'execution Copilot

## Contexte fixe

- Source fonctionnelle : [`../crypto-need-ADR-001.md`](../crypto-need-ADR-001.md).
- V1 : application locale, usage individuel, TypeScript et PostgreSQL.
- Cible de deploiement : interface, API/worker et PostgreSQL conteneurises dans Minikube, manifests versionnes et stockage PostgreSQL persistant; acces local uniquement par defaut.
- Pre-requis d'installation : toutes les dependances/outils sont installes dans des conteneurs construits; ne pas lancer d'installation npm sur l'hote de developpement.
- Paper Trading est le mode initial. Le mode reel est optionnel et ne supprime jamais la validation humaine de chaque recommandation.
- Decisions confirmees : PRU moyen pondere; PnL indisponible si le cout d'ouverture ne peut pas etre etabli; recommandations valides 30 minutes par defaut; ordres limites reels expires apres 5 minutes par defaut, prix cible comme borne.
- Architecture et choix techniques de reference : [`decisions/001-architecture.md`](decisions/001-architecture.md).
- Les choix non fixes (frameworks, source d'actualites, calcul du PRU, details de securisation locale) doivent etre arbitres dans `TASK/001-cadrage-et-decisions.md` et consignes dans une decision d'architecture. Ne pas les supposer dans le code.
- Les agents et skills ci-dessous sont des fichiers de reference dans ce depot. Pour les rendre decouvrables automatiquement par Copilot, les recopier dans les emplacements Copilot standards (`.github/agents`, `.github/skills` et `.github/prompts`).

## Ordre d'execution

Executer un prompt a la fois, dans l'ordre, depuis la racine du depot. Chaque phase doit satisfaire ses criteres avant la suivante.

| Ordre | Prompt | Agent principal | Taches |
| --- | --- | --- | --- |
| 1 | [`prompts/01-cadrage.prompt.md`](prompts/01-cadrage.prompt.md) | [`agents/01-architecte.agent.md`](agents/01-architecte.agent.md) | TASK/001 |
| 2 | [`prompts/02-socle-securite.prompt.md`](prompts/02-socle-securite.prompt.md) | [`agents/02-securite.agent.md`](agents/02-securite.agent.md) | TASK/002-004 |
| 3 | [`prompts/03-kraken.prompt.md`](prompts/03-kraken.prompt.md) | [`agents/03-kraken.agent.md`](agents/03-kraken.agent.md) | TASK/005 |
| 4 | [`prompts/04-portefeuille.prompt.md`](prompts/04-portefeuille.prompt.md) | [`agents/04-portefeuille.agent.md`](agents/04-portefeuille.agent.md) | TASK/006 |
| 5 | [`prompts/05-analyse.prompt.md`](prompts/05-analyse.prompt.md) | [`agents/05-analyse.agent.md`](agents/05-analyse.agent.md) | TASK/007-008 |
| 6 | [`prompts/06-recommandations.prompt.md`](prompts/06-recommandations.prompt.md) | [`agents/06-workflow.agent.md`](agents/06-workflow.agent.md) | TASK/009-010 |
| 7 | [`prompts/07-backend-worker.prompt.md`](prompts/07-backend-worker.prompt.md) | [`agents/07-backend.agent.md`](agents/07-backend.agent.md) | TASK/011-012 |
| 8 | [`prompts/08-portail.prompt.md`](prompts/08-portail.prompt.md) | [`agents/08-portail.agent.md`](agents/08-portail.agent.md) | TASK/013 |
| 9 | [`prompts/09-integration-qualite.prompt.md`](prompts/09-integration-qualite.prompt.md) | [`agents/09-qualite.agent.md`](agents/09-qualite.agent.md) | TASK/014-015 |

Les skills dans `skills/` apportent des regles de domaine aux agents correspondants; ils ne sont pas des phases autonomes. Ne pas activer le mode reel, soumettre un ordre reel, ni deployer une application accessible depuis Internet au cours de ces taches.

## Regles communes

- Avant chaque mise a jour du depot, charger le skill [`architecture-readme-maintenance`](../.github/skills/architecture-readme-maintenance/SKILL.md), puis appliquer son protocole complet [`05-documentation-architecture`](skills/05-documentation-architecture/SKILL.md), y compris pour les modifications de code/tests/configuration. Il impose une revue de securite a chaque execution et le maintien du README, des schemas Mermaid et de la matrice de flux.
- Lire l'ADR et le fichier TASK concerne avant de modifier le code. Respecter les decisions deja validees.
- Travailler dans le depot present, reutiliser ses conventions et limiter chaque phase a son perimetre.
- Ne jamais exposer ni journaliser de secret. Ne jamais creer de droit Kraken de retrait ou de marge.
- Toute recommandation doit etre explicitement validee par l'utilisateur et recontrolee cote serveur; le LLM n'a aucun acces d'execution aux ordres.
- Bloquer et expliquer toute operation lorsque les donnees, les fonds, la precision, le prix ou le statut d'ordre ne peuvent pas etre verifies.
- Executer les tests pertinents de la phase; fournir les commandes et resultats. Ne pas declarer une phase terminee si les criteres du TASK ne sont pas satisfaits.
- A la fin de chaque phase, lister les fichiers modifies, les decisions prises, les tests et les blocages.
