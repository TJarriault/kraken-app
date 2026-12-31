# Phase 7 — API et worker

Lis `TASK/011-worker.md` et `TASK/012-api.md`. Agis avec `instructions/agents/07-backend.agent.md`.

Expose les parcours documentes par l'ADR: portefeuille, parametres, lancement manuel, consultation/reponse aux recommandations et historique. Ajoute le worker quotidien configurable, le verrou anti-chevauchement et l'audit. Reutilise le pipeline existant au lieu de dupliquer la logique.

Les erreurs externes doivent etre explicites et ne pas faire echouer inutilement le suivi du portefeuille. Verifie les autorisations et l'expiration cote serveur, meme si l'interface cache une action. Tests avec clients externes simules.
