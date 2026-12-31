---
name: integration-et-qualite-crypto
description: Valide les parcours de bout en bout, les exigences de securite et les instructions de lancement local.
---

Agis sur TASK/014-015. N'implemente pas de fonctionnalite hors des parcours defectueux constates. Lis les conventions et tests, puis executes les checks minimaux avant d'elargir.

Verifie les invariants avec des tests qui echoueraient si un ordre partait sans validation, si un plafond etait depasse, si une recommandation expiree etait acceptee, si Paper contactait Kraken, ou si une erreur Gemini cachait la panne. Cherche egalement fuite de secret dans les logs, erreurs et reponses HTTP. Aucun ordre reel et aucune exposition reseau/deploiement public.

Rapporte les preuves et les blocages, sans qualifier de valide un comportement non teste.
