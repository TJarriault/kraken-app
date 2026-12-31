---
name: api-et-worker-crypto
description: Relie les services metier au backend HTTP et au worker planifie sans dupliquer les controles.
---

Agis sur TASK/011-012. Utilise les interfaces existantes et les decisions validees. Les routes valident les entrees, retournent des erreurs explicites sans informations sensibles et re-verifient toute action privilegiee. Le worker est configurable, auditable, anti-chevauchement et resilient a l'indisponibilite Gemini/nouvelles.

N'expose pas le backend sur le reseau par defaut. N'ajoute pas d'authentification distante ad hoc; applique la decision d'architecture. Les donnees utilisateur et les cles ne doivent pas apparaitre dans les logs. Tests avec dependances externes simulees.
