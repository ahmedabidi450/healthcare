# Script de démonstration (5 minutes)

**Avant la soutenance** (10 minutes avant) :
- `docker compose up -d` et attendre que `http://localhost:8080/api/gateway/sante` indique `OPERATIONNEL`.
- Ouvrir **deux fenêtres** : à gauche le médecin (`dr.saadaoui`), à droite l'administration (`admin.facturation`).
- Fenêtre médecin sur **Surveillance en direct**, son activé (icône cloche).
- Garder la vidéo de secours à portée de main au cas où Docker poserait problème.

L'interface est celle d'un produit en exploitation : elle parle soins, pas protocoles. Les protocoles se montrent
**à côté**, dans un troisième onglet ouvert sur les contrats et dans un terminal qui suit les journaux :
`docker compose logs -f orchestrateur-urgence` (chaque étape y est tracée avec son protocole, sa durée et le `correlationId`).

| Temps | Action | Ce qu'on montre / ce qu'on dit |
|---|---|---|
| 0:00 | **Tableau de bord** (admin) | Activité sur 30 jours, flotte d'ambulances, « État des services » tous opérationnels. « Le navigateur n'a qu'une adresse : la Gateway. » Onglets : `/soap/dossier?wsdl`, `/docs` (OpenAPI), `/schema.graphql`, `docs/contrats/telemetrie.proto`. |
| 0:30 | **Surveillance en direct** (médecin) | 20 dispositifs envoient leurs constantes chaque seconde en **gRPC** ; le navigateur les reçoit en **SSE** car il ne parle pas gRPC. |
| 1:00 | Admin → **Exercices d'urgence** : patient Ridha Sfaxi, « Détresse respiratoire », Lancer | La consigne part en gRPC (flux bidirectionnel `PiloterCapteur`) vers le dispositif. |
| 1:15 | Fenêtre médecin | La tuile du patient passe en ambre puis en **rouge**, le **bandeau rouge** s'affiche avec le son : score de risque, ambulance, arrivée estimée. |
| 1:45 | « Ouvrir l'intervention » | **Déroulé de la prise en charge** : alerte reçue → évaluation du risque → couverture vérifiée → ambulance engagée → fiche créée → équipes notifiées, en moins d'une seconde. Dans le terminal : les mêmes étapes avec leur protocole (gRPC, SOAP, REST, GraphQL, SSE). |
| 2:30 | Carte « Évaluation clinique » | « Score inspiré du NEWS2, simplifié, non validé médicalement. » Risque élevé → ambulance ; moyen → consultation d'urgence. |
| 2:50 | **Valider et clôturer** (médecin) | La feuille de soins est émise en SOAP (`emettreFeuilleDeSoins`), certifiée et signée : montant, part CNAM, part patient. |
| 3:15 | Admin → **Continuité de service** : « Mettre hors ligne » la caisse d'assurance (CNAM) | Injection de panne sur le service SOAP, disjoncteur visible dans les journaux. |
| 3:25 | Exercices : Rafika Ammar, « Chute » | La prise en charge continue en **mode dégradé** : ambulance envoyée, couverture « à régulariser ». L'urgence passe avant la facturation. |
| 4:00 | Clôturer l'intervention pendant la panne, puis remettre la CNAM en ligne | L'émission de la feuille attend dans « Opérations en attente de synchronisation », puis part automatiquement (ou « Synchroniser maintenant »). |
| 4:30 | Admin → **Assurance CNAM** : vérifier les droits de Monia Boukadida (214413492, droits échus au 30 juin) | Message métier « droits expirés » ; côté SoapUI, la faute nommée **DroitsExpiresFault** déclarée dans le WSDL. |
| 4:45 | MailHog (http://localhost:8025) | E-mail envoyé au médecin traitant et au proche. Conclusion. |

**Questions probables**
- *Pourquoi Node.js et Python plutôt que Java ?* Langages libres ; les contrats sont la seule dépendance entre services (polyglotte assumé).
- *Comment le navigateur reçoit-il les alertes gRPC ?* L'orchestrateur est client gRPC (flux serveur) et relaie en SSE via la Gateway.
- *Que se passe-t-il si un service tombe ?* Disjoncteur + nouvelles tentatives + mode dégradé + file de rejeu (démontré en direct).
- *Pourquoi ne voit-on pas les protocoles dans l'interface ?* Un soignant n'en a pas besoin ; les détails techniques sont dans les journaux, les contrats publiés et les collections de tests.
- *Comment suivre une alerte de bout en bout ?* Le `correlationId` est dans chaque appel (en-tête HTTP, métadonnée gRPC, référence SOAP) et chaque ligne de journal.
