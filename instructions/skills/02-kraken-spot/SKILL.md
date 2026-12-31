---
name: kraken-spot
description: Regles pour integrer les donnees Kraken Spot, ses contraintes de paires et ses ordres.
---

# Regles

- Utiliser les endpoints Spot documentes et une interface adaptee aux tests. Pas de retraits, marge, futures ou endpoints de transfert.
- Resoudre les noms d'actifs et de paires avec les metadonnees Kraken; ne pas supposer que le ticker d'affichage est le code API.
- Respecter `ordermin`, `costmin` si disponible, precision volume/prix et frais. Rejeter toute quantite arrondie a zero ou sous minimum.
- Distinguer solde total, disponible, reserve, ordre ouvert et execution partielle. Une soumission acceptee n'est pas une execution finale.
- Utiliser des montants decimaux, horodatages UTC, pagination et gestion explicite des limites de debit/erreurs d'authentification.
- Toute execution revalide fonds/prix/contraintes juste avant soumission; ordre limit uniquement en V1. Aucun retry aveugle d'une mutation dont le resultat est ambigu.
- Tests avec fixtures sanitisees; aucune cle ou requete d'ordre reelle.
