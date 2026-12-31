# TASK/013 — Portail Web

## Objectif

Construire le portail francais de pilotage, validation, parametrage et suivi.

## Travaux

- Dashboard des actifs, soldes EUR disponibles, valeur, PRU et PnL latent/realise.
- Fiche recommandation avec action, actif, montant/frais, tendance, justification, risques, score et expiration.
- Ecrans de parametres (profil, plafond, expiration des recommandations N, delai d'expiration des ordres limites, Gemini, fournisseur nouvelles, capital virtuel et Paper/Reel selon droits de securite).
- Action **Simuler** sur une recommandation valide, configuration du capital virtuel initial, affichage des soldes/positions/PnL Paper separes du portefeuille Kraken.
- Graphiques/periodes et historique separes des analyses, recommandations, ordres reels et transactions simulees.
- Etats chargement/vide/erreur/expire/ordre ouvert et confirmation explicite avant validation.

## Dependances

TASK/001-012.

## Criteres d'acceptation

- Les exigences FR-01 a FR-09 exposees par l'interface sont satisfaites ou limitees clairement par les donnees disponibles.
- Le client n'effectue pas de calcul/controle financier faisant autorite et n'expose aucun secret.
- Les donnees Paper sont identifiees comme simulees; la simulation ne donne pas l'impression qu'un ordre reel a ete soumis ou execute.
- Tests des vues principales, expiration, erreur et confirmation; navigation clavier de base.
