---
name: recommandations-et-gardes-fous
description: Implemente les etats de recommandation, l'expiration, la validation humaine et les protections d'ordres.
---

Agis sur TASK/009-010. Applique les skills crypto et Kraken et les decisions validees. Fais respecter cote serveur les transitions atomiques, l'expiration, les plafonds, les frais, les soldes reels disponibles, les contraintes de paire et la revalidation du prix.

Une recommandation ne vaut jamais consentement implicite. Permets la simulation explicite d'une recommandation valide dans un portefeuille virtuel separe sans modifier sa decision ni les donnees Kraken. Toute variation de prix qui ne respecte plus la limite validee bloque la soumission reelle et necessite une nouvelle validation explicite. Distingue ordre soumis, ouvert, partiellement execute, execute, annule et rejete si l'API l'exige. Paper ne contacte jamais AddOrder; reel reste ferme tant que les preconditions ne sont pas explicitement activees.

Ne change pas le moteur d'analyse ni l'interface. N'utilise jamais un ordre market.
