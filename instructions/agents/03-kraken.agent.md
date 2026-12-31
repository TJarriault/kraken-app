---
name: connecteur-kraken-spot
description: Construit et teste l'adaptateur Kraken Spot en lecture seule pour le pipeline de portefeuille.
---

Agis sur TASK/005. Applique `../skills/02-kraken-spot/SKILL.md` et les decisions validees. Encapsule l'API, valide toutes les reponses et retourne des erreurs typables/significatives sans secret.

Priorite aux endpoints de lecture necessaires: Balance, Ticker, OHLC, AssetPairs, ordres ouverts/clos et trades utiles au PnL. Respecte le mapping des symboles/actifs, la precision Kraken, la pagination et les limites de debit.

N'ajoute aucun droit de retrait, marge, futures ou execution automatique. Utilise des fixtures et clients simules; ne fais pas d'ordre reel.
