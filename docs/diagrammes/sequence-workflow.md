# Séquence — Prise en charge automatisée d'une alerte à domicile (Partie A)

```mermaid
sequenceDiagram
  autonumber
  participant C as Capteur IoT (Python)
  participant T as Télémétrie (gRPC)
  participant O as Orchestrateur
  participant S as Dossier & CNAM (SOAP)
  participant R as Portail (REST)
  participant G as Tableau de bord (GraphQL)
  participant W as Client web (via Gateway)
  actor M as Médecin

  C->>T: PiloterCapteur (flux bidirectionnel) : 1 mesure / s
  T->>T: NEWS2 + seuils → niveau CRITIQUE
  T-->>O: SAbonnerAlertes (flux serveur) : Alerte CRITIQUE
  T-->>G: SAbonnerAlertes → subscription alerteRecue
  Note over O: correlationId attribué, propagé à chaque appel
  O->>T: DernieresMesures (unaire)
  O->>O: Triage : pire NEWS2 récent → RDV d'urgence (5–6) ou ambulance (≥ 7, chute, arrêt…)

  O->>S: consulterDossier, consulterHistorique (WS-Security)
  O->>S: verifierDroitsCNAM(identifiantPatient, codeVignetteCNAM, codeActe)
  alt droits ouverts
    S-->>O: droitsOuverts, taux 100 % / 80 % / 50 %
  else droits expirés ou SOAP en panne
    S-->>O: DroitsExpiresFault / indisponible
    Note over O: l'urgence continue : « couverture à régulariser »
  end

  alt risque élevé
    O->>R: POST /api/ambulances/missions → ambulance la plus proche
  else risque moyen
    O->>R: POST /api/rendez-vous/urgence → premier créneau sous 48 h
  end
  R-->>O: 201 Created (mission ou rendez-vous)

  O->>G: mutation creerFicheIntervention(input)
  G-->>O: FicheIntervention (OUVERTE)
  O-->>W: SSE « urgence » : bandeau rouge + son
  O-)O: e-mail simulé (MailHog) au médecin traitant et au proche

  M->>W: « Valider et clôturer »
  W->>O: POST /api/orchestration/workflows/{id}/cloture
  O->>S: emettreFeuilleDeSoins (actes en lettres-clés, matricule du médecin)
  S-->>O: feuille CERTIFIEE, signée HMAC-SHA256
  O->>G: mutation mettreAJourStatutFiche(CLOTUREE, étapes de la timeline)
  O-->>W: SSE « workflow » : intervention clôturée
```

Durée mesurée en local, de la réception de l'alerte à la notification : **0,3 à 1,2 s** (exigence : < 2 s).

## Mode dégradé et rejeu

```mermaid
stateDiagram-v2
  [*] --> FERME
  FERME --> OUVERT : 3 échecs consécutifs (après nouvelles tentatives)
  OUVERT --> DEMI_OUVERT : délai de 15 s écoulé
  DEMI_OUVERT --> FERME : appel d'essai réussi → rejeu de la file
  DEMI_OUVERT --> OUVERT : appel d'essai en échec
```

Les opérations impossibles pendant une panne (fiche GraphQL, feuille de soins SOAP, clôture) entrent dans une **file de rejeu**,
rejouée à la fermeture du circuit, toutes les 20 s, ou à la demande depuis la page « Pannes et résilience ».
