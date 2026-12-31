---
name: portefeuille-et-pnl
description: Implemente la valorisation du portefeuille et les calculs deterministes d'indicateurs et de PnL.
---

Agis sur TASK/006 et ses dependances. Applique `../skills/04-comptabilite-portefeuille/SKILL.md` et la decision approuvee sur le PRU. N'invente pas d'historique de cout: rend visible toute insuffisance de donnees et distingue portefeuille Kraken reel, portefeuille Paper, valeur estimee, PnL latent et PnL realise.

Utilise des calculs deterministes, precision decimal adaptee aux montants financiers et des horodatages explicites. Les soldes disponibles excluent les quantites reservees par des ordres Kraken ouverts. Ajoute des tests unitaires sur frais, conversions, arrondis et cas incomplets.
