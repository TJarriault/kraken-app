---
name: securite-crypto-locale
description: Regles transverses de securite pour le portail de trading crypto local et la gestion des secrets.
---

# Regles

- Le mode Paper est le defaut et n'envoie aucune requete de creation/modification d'ordre.
- Une simulation de recommandation utilise un portefeuille virtuel isole; elle ne change ni soldes Kraken ni statut de validation/rejet de la recommandation.
- Le mode Reel requiert activation explicite; chaque ordre requiert toujours une validation humaine distincte. Aucune option de validation globale ou execution autonome en V1.
- Permission Kraken minimale: consultation des fonds/ordres et creation/modification d'ordres uniquement. Jamais retrait, marge, futures ou transfert.
- Ne pas commiter de secret, le journaliser, le retourner par API ou le rendre lisible apres saisie. Ne pas placer de secret dans l'URL ou le stockage frontend.
- En lancement direct, le backend ecoute sur loopback. Dans Minikube, l'API est joignable uniquement par ClusterIP et le port-forward UI est lie a loopback. Ne pas revendiquer une protection contre les acces locaux compromis.
- Toute mutation verifie identite/session selon la decision d'architecture, autorisation, statut et expiration cote serveur. Protege contre CSRF si authentification par cookie.
- Appliquer limites de debit, validation d'entrees, erreurs redactees, audit sans secret et dependances maintenues.
- Bloquer en cas d'incertitude; ne pas substituer des valeurs par defaut qui peuvent autoriser un ordre.

# Preuve attendue

Tests confirmant mode paper, refus d'une action expiree, secret absent des sorties et absence d'appel de creation d'ordre dans les parcours paper.
