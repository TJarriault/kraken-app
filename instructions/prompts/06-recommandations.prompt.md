# Phase 6 — Recommandations et execution gardee

Lis `TASK/009-cycle-recommandation.md` et `TASK/010-execution-gardee.md`. Agis avec `instructions/agents/06-workflow.agent.md` et les skills securite et Kraken.

Implemente le cycle atomique des recommandations (attente, execution, refus, expiration, etats d'ordre necessaires), l'expiration serveur et la revalidation des fonds et du prix au moment de la decision. Les ordres ouverts et partiellement remplis doivent etre suivis sans etre declares executes trop tot.

Permets aussi a l'utilisateur de simuler une recommandation non expiree dans un portefeuille virtuel distinct, avec le montant recommande par defaut et un prix observe au moment de l'action. Cette simulation ne modifie pas l'etat de decision de la recommandation ni les donnees du compte Kraken.

Le mode Paper est le seul actif par defaut. Le mode reel est ferme par defaut; aucun test ne doit appeler Kraken `AddOrder`. Un prix devenu incompatible avec la recommandation invalide la validation reelle en cours et exige une nouvelle recommandation/validation explicite. Ne jamais substituer un ordre au marche.
