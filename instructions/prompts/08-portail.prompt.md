# Phase 8 — Portail Web

Lis `TASK/013-portail.md`. Agis avec `instructions/agents/08-portail.agent.md`.

Implemente les vues portefeuille, recommandations, historique/PnL et parametres qui correspondent aux API existantes. Les libelles et explications sont en francais. Affiche tendance, justification, risques, confiance, montant/frais et compte a rebours; montre clairement Paper ou Reel et demande une action humaine explicite.

Permets de simuler une recommandation valide et presente les soldes, transactions et PnL du portefeuille virtuel separement du portefeuille Kraken. Signale clairement qu'une simulation n'est pas un ordre reel.

Ne place aucune logique de garde-fou uniquement dans le navigateur. Les secrets ne sont jamais relus depuis le backend. Prevois les etats chargement, vide, erreur, expiration et ordre en cours. Lance les tests frontend disponibles.
