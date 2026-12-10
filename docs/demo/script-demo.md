# Script de démonstration (5 minutes)

**Avant la soutenance** (10 minutes avant) :
- `docker compose up -d` et attendre que `http://localhost:8080/api/gateway/sante` indique `OPERATIONNEL`.
- Ouvrir **deux fenêtres** : à gauche le médecin (`dr.saadaoui`), à droite l'administration (`admin.facturation`).
- Fenêtre médecin sur **Surveillance en direct**, son activé (icône cloche).
- Garder la vidéo de secours à portée de main au cas où Docker poserait problème.

| Temps | Action | Ce qu'on montre / ce qu'on dit |
|---|---|---|
| 0:00 | Page **État de la plateforme** (admin) | 4 protocoles + Keycloak tous « Opérationnel ». « Le navigateur n'a qu'une adresse : la Gateway. » Liens vers WSDL, OpenAPI, SDL et .proto. |
| 0:30 | **Surveillance en direct** (médecin) | 20 capteurs envoient leurs constantes chaque seconde en **gRPC** ; le navigateur les reçoit en **SSE** car il ne parle pas gRPC. |
| 1:00 | Admin → **Scénarios patients** : P-0008, « Détresse respiratoire », Lancer | La consigne part en gRPC (flux bidirectionnel) vers le capteur. |
| 1:15 | Fenêtre médecin | La tuile du patient passe en ambre puis en **rouge**, le **bandeau rouge** s'affiche avec le son : NEWS2, ambulance, arrivée estimée. |
| 1:45 | « Ouvrir l'intervention » | **Rail des protocoles** : gRPC → triage → SOAP → REST → GraphQL → SSE, avec la durée de chaque étape (< 1 s au total). Déplier l'étape SOAP : **vraies enveloppes XML** avec WS-Security. |
| 2:30 | Carte « Triage » | « Score inspiré du NEWS2, simplifié, non validé médicalement. » Risque élevé → ambulance ; moyen → rendez-vous d'urgence. |
| 2:50 | **Valider et clôturer** (médecin) | La feuille de soins est émise en SOAP, certifiée et signée : montant, part CNAM, part patient. |
| 3:15 | Admin → **Pannes et résilience** : activer « Simuler une panne » sur SOAP | — |
| 3:25 | Scénarios : P-0015, « Chute » | Le workflow continue en **mode dégradé** : ambulance envoyée, couverture « à régulariser ». L'urgence passe avant la facturation. |
| 4:00 | Clôturer l'intervention pendant la panne, puis lever la panne | La feuille part en **file de rejeu**, puis est émise automatiquement quand le circuit se referme. |
| 4:30 | Admin → **Assurance CNAM** : vérifier les droits de P-0007 | Faute SOAP nommée **DroitsExpiresFault** (déclarée dans le WSDL). |
| 4:45 | MailHog (http://localhost:8025) | E-mail envoyé au médecin traitant et au proche. Conclusion. |

**Questions probables**
- *Pourquoi Node.js et Python plutôt que Java ?* Langages libres ; les contrats sont la seule dépendance entre services (polyglotte assumé).
- *Comment le navigateur reçoit-il les alertes gRPC ?* L'orchestrateur est client gRPC (flux serveur) et relaie en SSE via la Gateway.
- *Que se passe-t-il si un service tombe ?* Disjoncteur + nouvelles tentatives + mode dégradé + file de rejeu (démontré en direct).
- *Comment suivre une alerte de bout en bout ?* Le `correlationId` est dans chaque appel (en-tête HTTP, métadonnée gRPC, référence SOAP) et chaque ligne de journal.
