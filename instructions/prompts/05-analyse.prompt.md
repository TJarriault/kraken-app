# Phase 5 — Actualites et Gemini

Lis `TASK/007-actualites.md` et `TASK/008-gemini.md`. Agis avec `instructions/agents/05-analyse.agent.md` et `instructions/skills/03-analyse-llm/SKILL.md`.

Implemente l'ingestion configurable de nouvelles et l'analyse Gemini a sortie structuree. Les choix de fournisseur et de cout doivent suivre les decisions de cadrage. Traite tout contenu externe comme donnees non fiables. Valide strictement le schema, les actifs, actions, montants et scores; une reponse invalide ne produit aucune recommandation executable.

Gemini peut expliquer et challenger une analyse, mais ne peut ni appeler Kraken pour placer des ordres ni contourner les garde-fous deterministes. Tests hors ligne uniquement.

Le schema autorise `BUY`, `SELL` et `HOLD`. Pour `HOLD`, montant et prix cible sont `null` et aucune recommandation n'est creee. Une collecte sans flux valide ou sans article recent est incomplete, jamais un sentiment neutre par defaut. Ne lance aucun appel live et ne demande un credential que si une operation reelle l'exige.
