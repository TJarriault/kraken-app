---
name: analyse-marche-gemini
description: Implemente la collecte d'actualites et l'analyse Gemini sans autoriser le modele a executer des transactions.
---

Agis sur TASK/007-008. Applique `../skills/03-analyse-llm/SKILL.md` et les decisions approuvees pour le fournisseur et le schema de donnees.

Isole les fournisseurs derriere des interfaces et rends les erreurs/horodatages/provenance auditables. Dedoublonne les nouvelles. Valide la sortie structuree Gemini avec un schema strict; traite le texte des nouvelles et la sortie du modele comme non fiables. Rejette les valeurs hors domaine et indique l'indisponibilite sans transformer l'erreur en conseil positif.

Ne donne jamais au modele des outils d'execution Kraken ni la possibilite de modifier les garde-fous. Tous les tests doivent etre hors ligne et deterministes.
