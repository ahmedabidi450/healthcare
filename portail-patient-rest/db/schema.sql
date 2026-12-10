-- SahaLink — base du service REST (portail patient). Une base par service : seul ce service y accède.

CREATE TABLE IF NOT EXISTS medecin (
  id          TEXT PRIMARY KEY,
  matricule   TEXT NOT NULL UNIQUE,
  nom         TEXT NOT NULL,
  specialite  TEXT NOT NULL,
  service     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS patient (
  id                  TEXT PRIMARY KEY CHECK (id ~ '^[0-9]{9}$'),
  nom                 TEXT NOT NULL,
  date_naissance      DATE NOT NULL,
  sexe                CHAR(1) NOT NULL CHECK (sexe IN ('F', 'M')),
  service             TEXT NOT NULL,
  medecin_traitant_id TEXT REFERENCES medecin(id),
  telephone           TEXT NOT NULL,
  email               TEXT NOT NULL,
  adresse             TEXT NOT NULL,
  lat                 DOUBLE PRECISION NOT NULL,
  lng                 DOUBLE PRECISION NOT NULL,
  contact_nom         TEXT NOT NULL,
  contact_telephone   TEXT NOT NULL,
  compte              TEXT UNIQUE,            -- identifiant de connexion du patient (espace patient), s'il en a un
  cree_le             TIMESTAMPTZ NOT NULL DEFAULT now(),
  mis_a_jour_le       TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE patient ADD COLUMN IF NOT EXISTS compte TEXT UNIQUE;
ALTER TABLE patient ADD COLUMN IF NOT EXISTS cree_le TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS patient_email ON patient (lower(email));

CREATE TABLE IF NOT EXISTS ordonnance (
  id            TEXT PRIMARY KEY,
  patient_id    TEXT NOT NULL REFERENCES patient(id),
  date          DATE NOT NULL,
  prescripteur  TEXT NOT NULL,
  medicament    TEXT NOT NULL,
  dosage        TEXT NOT NULL,
  posologie     TEXT NOT NULL,
  renouvelable  BOOLEAN NOT NULL DEFAULT FALSE,
  statut        TEXT NOT NULL CHECK (statut IN ('ACTIVE', 'TERMINEE'))
);
CREATE INDEX IF NOT EXISTS ordonnance_patient ON ordonnance(patient_id, date DESC);

-- Plages de consultation (générées sur 2 semaines glissantes ; URGENCE = ouverte par l'orchestrateur)
CREATE TABLE IF NOT EXISTS creneau (
  medecin_id  TEXT NOT NULL REFERENCES medecin(id),
  debut       TIMESTAMPTZ NOT NULL,
  fin         TIMESTAMPTZ NOT NULL,
  type        TEXT NOT NULL DEFAULT 'STANDARD' CHECK (type IN ('STANDARD', 'URGENCE')),
  PRIMARY KEY (medecin_id, debut)
);

CREATE SEQUENCE IF NOT EXISTS rdv_seq;
CREATE TABLE IF NOT EXISTS rendez_vous (
  id              TEXT PRIMARY KEY DEFAULT 'RDV-' || lpad(nextval('rdv_seq')::text, 4, '0'),
  patient_id      TEXT NOT NULL REFERENCES patient(id),
  medecin_id      TEXT NOT NULL REFERENCES medecin(id),
  debut           TIMESTAMPTZ NOT NULL,
  fin             TIMESTAMPTZ NOT NULL,
  motif           TEXT NOT NULL DEFAULT 'Consultation de suivi',
  statut          TEXT NOT NULL DEFAULT 'CONFIRME' CHECK (statut IN ('CONFIRME', 'HONORE', 'ANNULE')),
  urgence         BOOLEAN NOT NULL DEFAULT FALSE,
  correlation_id  TEXT,
  cree_le         TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (medecin_id, debut) REFERENCES creneau(medecin_id, debut)
);
-- Un créneau ne peut être réservé qu'une fois (hors annulations) : garantie en base, même en cas d'accès concurrents.
CREATE UNIQUE INDEX IF NOT EXISTS rdv_creneau_unique ON rendez_vous(medecin_id, debut) WHERE statut <> 'ANNULE';
CREATE INDEX IF NOT EXISTS rdv_patient ON rendez_vous(patient_id, debut);

CREATE TABLE IF NOT EXISTS ambulance (
  id         TEXT PRIMARY KEY,
  indicatif  TEXT NOT NULL,
  type       TEXT NOT NULL,
  equipage   TEXT NOT NULL,
  base       TEXT NOT NULL,
  statut     TEXT NOT NULL DEFAULT 'DISPONIBLE' CHECK (statut IN ('DISPONIBLE', 'EN_MISSION')),
  lat        DOUBLE PRECISION NOT NULL,
  lng        DOUBLE PRECISION NOT NULL
);

CREATE SEQUENCE IF NOT EXISTS mission_seq;
CREATE TABLE IF NOT EXISTS mission (
  id              TEXT PRIMARY KEY DEFAULT 'MIS-' || lpad(nextval('mission_seq')::text, 4, '0'),
  patient_id      TEXT NOT NULL REFERENCES patient(id),
  adresse         TEXT NOT NULL,
  dest_lat        DOUBLE PRECISION NOT NULL,
  dest_lng        DOUBLE PRECISION NOT NULL,
  motif           TEXT NOT NULL,
  priorite        TEXT NOT NULL CHECK (priorite IN ('P1', 'P2')),
  ambulance_id    TEXT NOT NULL REFERENCES ambulance(id),
  distance_km     NUMERIC(6, 2) NOT NULL,
  eta_minutes     INTEGER NOT NULL,
  statut          TEXT NOT NULL DEFAULT 'ENGAGEE'
                  CHECK (statut IN ('ENGAGEE', 'SUR_PLACE', 'TRANSPORT', 'ARRIVEE_HOPITAL', 'CLOTUREE')),
  correlation_id  TEXT,
  cree_le         TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Une seule mission active par patient
CREATE UNIQUE INDEX IF NOT EXISTS mission_active_patient ON mission(patient_id) WHERE statut <> 'CLOTUREE';

CREATE TABLE IF NOT EXISTS mission_journal (
  id           SERIAL PRIMARY KEY,
  mission_id   TEXT NOT NULL REFERENCES mission(id),
  statut       TEXT NOT NULL,
  le           TIMESTAMPTZ NOT NULL DEFAULT now(),
  commentaire  TEXT
);
