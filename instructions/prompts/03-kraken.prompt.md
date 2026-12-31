# Phase 3 — Connecteur Kraken

Lis `TASK/005-connecteur-kraken.md` et les decisions d'architecture. Agis avec `instructions/agents/03-kraken.agent.md` et `instructions/skills/02-kraken-spot/SKILL.md`.

Implemente le client Kraken requis pour la lecture des soldes, ticker, OHLC, paires et ordres historiques/ouvertes selon l'ADR. Encapsule les appels externes, valide les reponses et gere explicitement erreurs, limites de debit et indisponibilite. Les tests utilisent des reponses fictives; ne soumets jamais d'ordre.

Respecte le moindre privilege. Aucun endpoint ou permission de retrait, marge, futures ou trading automatise ne doit etre ajoute.
