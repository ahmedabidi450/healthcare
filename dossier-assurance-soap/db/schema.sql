-- SahaLink — base du service SOAP (dossier patient certifié & facturation CNAM). Accès réservé à ce service.

CREATE TABLE IF NOT EXISTS nomenclature (
  lettre_cle  TEXT PRIMARY KEY,
  libelle     TEXT NOT NULL,
  valeur      NUMERIC(8, 3) NOT NULL       -- valeur unitaire de la lettre-clé en dinars (FICTIVE)
);

CREATE TABLE IF NOT EXISTS assure (
  patient_id          TEXT PRIMARY KEY CHECK (patient_id ~ '^P-[0-9]{4}$'),
  nom                 TEXT NOT NULL,
  date_naissance      DATE NOT NULL,
  sexe                CHAR(1) NOT NULL,
  groupe_sanguin      TEXT NOT NULL,
  identifiant_unique  TEXT NOT NULL UNIQUE,
  code_vignette       TEXT NOT NULL UNIQUE,
  filiere             TEXT NOT NULL CHECK (filiere IN ('PUBLIQUE', 'PRIVEE', 'REMBOURSEMENT')),
  ald                 BOOLEAN NOT NULL,
  code_ald            TEXT,
  date_fin_validite   DATE NOT NULL,
  plafond_annuel      NUMERIC(10, 3) NOT NULL,
  plafond_consomme    NUMERIC(10, 3) NOT NULL DEFAULT 0,
  antecedents         TEXT NOT NULL
);

CREATE SEQUENCE IF NOT EXISTS feuille_seq START 900;
CREATE TABLE IF NOT EXISTS feuille_soins (
  numero             TEXT PRIMARY KEY,
  patient_id         TEXT NOT NULL REFERENCES assure(patient_id),
  matricule_medecin  TEXT NOT NULL,
  date_soins         DATE NOT NULL,
  diagnostic         TEXT NOT NULL,
  montant_total      NUMERIC(10, 3) NOT NULL,
  taux               NUMERIC(4, 2) NOT NULL,
  part_cnam          NUMERIC(10, 3) NOT NULL,
  part_patient       NUMERIC(10, 3) NOT NULL,
  statut             TEXT NOT NULL CHECK (statut IN ('CERTIFIEE', 'A_REGULARISER')),
  date_emission      TIMESTAMPTZ NOT NULL DEFAULT now(),
  signature          TEXT NOT NULL,
  reference_externe  TEXT
);
CREATE INDEX IF NOT EXISTS feuille_patient ON feuille_soins(patient_id, date_soins DESC);

CREATE TABLE IF NOT EXISTS ligne_feuille (
  id           SERIAL PRIMARY KEY,
  numero       TEXT NOT NULL REFERENCES feuille_soins(numero),
  lettre_cle   TEXT NOT NULL REFERENCES nomenclature(lettre_cle),
  coefficient  NUMERIC(8, 2) NOT NULL,
  libelle      TEXT NOT NULL,
  montant      NUMERIC(10, 3) NOT NULL
);

CREATE TABLE IF NOT EXISTS sejour (
  id           SERIAL PRIMARY KEY,
  patient_id   TEXT NOT NULL REFERENCES assure(patient_id),
  service      TEXT NOT NULL,
  date_entree  DATE NOT NULL,
  date_sortie  DATE NOT NULL,
  motif        TEXT NOT NULL
);
