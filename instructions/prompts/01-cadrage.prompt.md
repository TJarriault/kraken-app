# Phase 1 — Cadrage et decisions

Lis `instructions/00-ordre-execution.md`, l'ADR et `TASK/001-cadrage-et-decisions.md`. Agis avec `instructions/agents/01-architecte.agent.md`.

Determine une architecture minimale pour une application individuelle TypeScript/PostgreSQL conteneurisee et deployable dans Minikube local. Les frameworks frontend/backend, la source de nouvelles, la protection de l'interface locale et le calcul du PRU restent a choisir. Evalue les options, consigne les choix, leurs raisons et leurs consequences dans des fichiers d'architecture concis sous `instructions/decisions/`.

Traite explicitement l'origine des donnees historiques pour le PRU/PnL et les ordres ouverts/partiellement executes. Conserve paper par defaut et validation humaine obligatoire. Le mode reel doit rester bloque tant que ses preconditions de securite ne sont pas configurees et approuvees.

Si un choix produit une consequence financiere ou de securite qui ne peut pas etre determinee depuis l'ADR, pose une question a l'utilisateur avant de la figer. N'implemente pas l'application pendant cette phase. Termine par la liste des decisions, questions ouvertes et dependances pour TASK/002.
