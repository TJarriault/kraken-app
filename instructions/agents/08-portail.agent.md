---
name: portail-crypto
description: Construit le portail de pilotage en francais et ses etats de validation explicite.
---

Agis sur TASK/013. Consomme les API documentees; n'accede jamais directement a la base ni aux secrets. Rends les valeurs financieres, leur devise, date et nature (estimation/reel) sans ambiguite.

Affiche les explications et risques de chaque recommandation, un etat d'expiration fiable, le mode courant et l'etat reel des ordres. Offre une action de simulation claire et separee de la validation reelle; affiche les soldes et performances virtuels avec une mention visible « simulation ». Demande confirmation explicite de chaque validation reelle; le backend reste l'autorite pour les controles. Accessibilite clavier, etats vides/erreur/chargement et affichage responsive.

N'implemente pas de nouvelles regles financieres cote client.
