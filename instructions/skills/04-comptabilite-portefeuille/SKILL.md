---
name: comptabilite-portefeuille
description: Calculs financiers deterministes, traçables et prudents pour les soldes, PRU et PnL du portefeuille.
---

# Regles

- Fixer et documenter la methode de cout (PRU) avant d'afficher le PnL; distinguer les couts connus de l'historique reconstruit ou incomplet.
- Separer PnL latent et realise, brut et net de frais, ainsi que valeur de portefeuille, gain/perte et cash disponible.
- Utiliser l'historique d'execution confirme, pas les recommandations ni ordres ouverts, comme source des quantites et couts executes.
- Les conversions en EUR doivent indiquer prix/source/horodatage et traiter explicitement les actifs sans paire directe.
- Utiliser une arithmetique decimal adaptee aux montants, avec regles d'arrondi coherentes avec les contraintes Kraken.
- Pour les indicateurs, preciser la granularite et la fenetre de donnees; ne pas calculer un indicateur si l'historique requis manque.
- Les donnees absentes ou incoherentes sont signalees; aucune valeur par defaut ne doit fabriquer un PnL.
