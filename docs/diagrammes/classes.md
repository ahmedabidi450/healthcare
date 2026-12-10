# Diagramme de classes (modèle du domaine)

Chaque entité a un seul service propriétaire (indiqué entre crochets).

```mermaid
classDiagram
  direction LR

  class Patient {
    +String id  «172386110»
    +String nom
    +Date dateNaissance
    +String sexe
    +String groupeSanguin
    +String adresse
    +Contact contactUrgence
  }
  class Assure {
    «SOAP»
    +String identifiantUnique
    +String codeVignette
    +Filiere filiere
    +Boolean ald
    +Date dateFinValidite
    +Decimal plafondAnnuel
  }
  class Medecin {
    «REST»
    +String id «M-01»
    +String matricule
    +String specialite
  }
  class ServiceHospitalier {
    «GraphQL»
    +String code
    +String nom
    +int lits
  }
  class Creneau {
    «REST»
    +DateTime debut
    +DateTime fin
    +TypeCreneau type
  }
  class RendezVous {
    «REST»
    +String id «RDV-0001»
    +String motif
    +StatutRdv statut
    +Boolean urgence
  }
  class Ordonnance {
    «REST»
    +String medicament
    +String dosage
    +String posologie
  }
  class Ambulance {
    «REST»
    +String indicatif
    +StatutAmbulance statut
  }
  class MissionAmbulance {
    «REST»
    +String id «MIS-0001»
    +Priorite priorite
    +StatutMission statut
    +int etaMinutes
  }
  class FeuilleDeSoins {
    «SOAP»
    +String numero «FS-2026-000900»
    +Decimal montantTotal
    +Decimal partCNAM
    +Decimal partPatient
    +String signature
  }
  class ActeMedical {
    «SOAP»
    +LettreCle lettreCle
    +Decimal coefficient
    +Decimal montant
  }
  class Mesure {
    «gRPC»
    +int frequenceCardiaque
    +int spo2
    +int frequenceRespiratoire
    +int tensionSystolique
    +float temperature
    +Boolean chute
    +int scoreNews2
  }
  class Alerte {
    «gRPC»
    +NiveauAlerte niveau
    +String type
    +String valeur
  }
  class FicheIntervention {
    «GraphQL»
    +String id «FI-0001»
    +String correlationId
    +Decision decision
    +StatutFiche statut
    +Couverture couverture
  }
  class Soin {
    «GraphQL»
    +Date date
    +TypeSoin type
    +String libelle
  }
  class Workflow {
    «Orchestrateur»
    +String correlationId
    +StatutWorkflow statut
    +Etape[] etapes
  }

  Patient "1" -- "1" Assure : même identifiant
  Patient "*" --> "1" Medecin : médecin traitant
  Patient "*" --> "1" ServiceHospitalier
  Medecin "1" -- "*" Creneau
  Creneau "1" -- "0..1" RendezVous : réservé par
  Patient "1" -- "*" RendezVous
  Patient "1" -- "*" Ordonnance
  Patient "1" -- "*" MissionAmbulance
  Ambulance "1" -- "*" MissionAmbulance
  Assure "1" -- "*" FeuilleDeSoins
  FeuilleDeSoins "1" *-- "1..20" ActeMedical
  Patient "1" -- "*" Mesure
  Mesure "1" -- "0..1" Alerte : déclenche
  Alerte "1" -- "0..1" Workflow : déclenche
  Workflow "1" -- "1" FicheIntervention
  Workflow "1" -- "0..1" MissionAmbulance
  Workflow "1" -- "0..1" RendezVous
  Workflow "1" -- "0..1" FeuilleDeSoins
  Patient "1" -- "*" Soin
```
