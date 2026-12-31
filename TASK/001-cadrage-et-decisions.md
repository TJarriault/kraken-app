# TASK/001 — Cadrage et decisions

## Objectif

Fixer les choix manquants avant toute implementation a partir de l'ADR et des reponses utilisateur.

## Decisions a produire

- Frameworks et structure TypeScript (API, frontend, worker), conventions de validation et tests.
- Conteneurisation des services et strategie de deploiement/maintenance dans le cluster Minikube local, incluant la persistance PostgreSQL et l'acces reseau local.
- Source configurable de nouvelles et choix du fournisseur initial, limites de cout/debit, provenance et licence.
- Protection de l'interface locale et des secrets, demarrage/arrete, sauvegarde et restauration de la base.
- Source de l'historique Kraken disponible pour reconstruire le PRU; methode de cout et politique pour donnees manquantes.
- Gestion des paires et conversion EUR pour actifs sans paire directe.
- Politique des ordres limite: prix approuve, precision, frais, delai de validite, ordres partiels/ouverts et revalidation.
- Activation du reel: conditions, confirmation, permissions, configuration et procédure d'arret. Paper demeure le defaut.
- Valeurs/configurations non definies dans l'ADR (heure du scan, devises, limites dynamiques par profil) sans introduire de choix non approuve.
- Parametrage initial du solde virtuel EUR Paper Trading et mode de presentation des performances simulees.

## Dependances

Aucune. Entree: `crypto-need-ADR-001.md` et choix utilisateur captures dans `instructions/00-ordre-execution.md`.

## Criteres d'acceptation

- Decisions concises, motives et versionnees sous `instructions/decisions/`.
- Chaque valeur non fixee par l'ADR est soit approuvee, soit explicitement configurable avec defaut prudent, soit bloquante.
- Le portefeuille virtuel est separe du compte Kraken et son capital initial est choisi par l'utilisateur; aucun capital par defaut ne doit etre invente.
- Les questions financieres/de securite non resolues sont posees a l'utilisateur; aucune decision n'est inventee.
- Le plan technologique permet un lancement local et des tests sans compte Kraken/Gemini reel.
