# TASK/008 — Analyse Gemini structuree

## Objectif

Obtenir des analyses pedagogiques avec format strict, sans donner a Gemini de pouvoir d'execution.

## Travaux

- Construire le contexte minimum (profil, portefeuille utile, indicateurs, nouvelles) et le prompt versionne.
- Imposer et valider le schema JSON defini dans l'ADR, enums, score 0-100, montants et coherence actif/action.
- Accepter `HOLD` avec montant et prix cible a `null`; ne jamais creer de recommandation dans ce cas.
- Enregistrer analyse, provenance, horodatage, version et erreur expurgee.
- Lire la cle depuis le stockage chiffre, la transmettre dans l'en-tete HTTP et ne pas l'inclure dans le prompt, les journaux ou les erreurs.
- Fournir un test de connexion API authentifie et limite en debit, sans generation de texte ni transmission de contexte portefeuille.
- Depuis le portail, demander explicitement le modele (sans valeur par defaut), activer le test uniquement si la cle Gemini est stockee et ne jamais transmettre la cle par le navigateur.
- Gerer quota/indisponibilite sans bloquer valorisation ni creer de proposition de substitution.
- Borner le contexte et la sortie pour plafonner les couts et conserver les limites de taille/temps.

## Dependances

TASK/003-007.

## Criteres d'acceptation

- Tests offline reponse valide, JSON invalide, champs hors limites, actif inconnu, injection via nouvelle et erreur/quota.
- Tester la sonde de connexion sans credential reel: cle absente, erreur d'authentification, modele inconnu/incompatible, timeout et reponse invalide; verifier qu'aucun prompt n'est emis.
- Verifier la protection de `POST /api/gemini/test`: session, origine, validation du modele, limitation de debit et reponses sans details fournisseur.
- Verifier que le portail affiche les erreurs de connexion sans exposer de details fournisseur et confirme explicitement qu'aucun contenu n'a ete genere.
- Aucune cle envoyee dans le contenu de prompt; aucune fonction d'ordre accessible au modele.
- La sortie Gemini est bornee a 2 048 tokens et les sorties/contexte restent dans les limites definies localement.
- Erreur Gemini clairement signalee et auditee sans bloquer les autres traitements.
