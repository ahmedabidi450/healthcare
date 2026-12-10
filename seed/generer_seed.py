"""
Génère seed/donnees-demo.json : la source UNIQUE des données de démonstration.
Chaque microservice lit ce fichier au premier démarrage pour remplir SA propre base
(aucun service ne lit la base d'un autre). Toutes les données sont FICTIVES.

Usage : python seed/generer_seed.py
"""
import json
import random
import uuid
from datetime import date, timedelta
from pathlib import Path

random.seed(2026)  # sortie déterministe

HOPITAL = {
    "nom": "Hôpital Universitaire Nour",
    "code": "HUN-TUN",
    "ville": "Tunis",
    "adresse": "Boulevard du 9 Avril 1938, Tunis",
    "gps": {"lat": 36.8065, "lng": 10.1815},
}

SERVICES = [
    {"code": "CARDIOLOGIE", "nom": "Cardiologie", "etage": "Bâtiment A, 2e étage", "lits": 24, "telephone": "+216 71 100 201"},
    {"code": "PNEUMOLOGIE", "nom": "Pneumologie", "etage": "Bâtiment B, 1er étage", "lits": 18, "telephone": "+216 71 100 202"},
    {"code": "GERIATRIE", "nom": "Gériatrie", "etage": "Bâtiment C, rez-de-chaussée", "lits": 30, "telephone": "+216 71 100 203"},
]

MEDECINS = [
    {"id": "M-01", "matricule": "MED-20431", "nom": "Dr. Ines Chaabane", "specialite": "Cardiologie", "service": "CARDIOLOGIE"},
    {"id": "M-02", "matricule": "MED-20577", "nom": "Dr. Walid Ferchichi", "specialite": "Cardiologie", "service": "CARDIOLOGIE"},
    {"id": "M-03", "matricule": "MED-31108", "nom": "Dr. Rym Saadaoui", "specialite": "Pneumologie", "service": "PNEUMOLOGIE"},
    {"id": "M-04", "matricule": "MED-31264", "nom": "Dr. Bilel Mejri", "specialite": "Pneumologie", "service": "PNEUMOLOGIE"},
    {"id": "M-05", "matricule": "MED-40912", "nom": "Dr. Asma Dridi", "specialite": "Gériatrie", "service": "GERIATRIE"},
]

AMBULANCES = [
    {"id": "AMB-01", "indicatif": "NOUR 1", "type": "Unité mobile de réanimation", "equipage": "Dr. Karim Haddad, Inf. Salma Rezgui", "base": "Tunis Centre", "position": {"lat": 36.8008, "lng": 10.1800}},
    {"id": "AMB-02", "indicatif": "NOUR 2", "type": "Unité mobile de réanimation", "equipage": "Dr. Nour Elhouda Gabsi, Amb. Seif Ayari", "base": "El Menzah", "position": {"lat": 36.8410, "lng": 10.1680}},
    {"id": "AMB-03", "indicatif": "NOUR 3", "type": "Ambulance de secours", "equipage": "Inf. Mehdi Kooli, Amb. Hana Sassi", "base": "Le Bardo", "position": {"lat": 36.8092, "lng": 10.1340}},
    {"id": "AMB-04", "indicatif": "NOUR 4", "type": "Ambulance de secours", "equipage": "Inf. Yasmine Toumi, Amb. Aymen Jaziri", "base": "La Goulette", "position": {"lat": 36.8183, "lng": 10.3050}},
]

# Profils cliniques par service : (pathologies, codes CIM-10, traitements, antécédents, constantes de base, type de capteur)
PROFILS = {
    "CARDIOLOGIE": [
        (["Insuffisance cardiaque chronique"], ["I50.9"], [("Bisoprolol", "2,5 mg", "1 cp le matin"), ("Furosémide", "40 mg", "1 cp le matin")], "Infarctus du myocarde (2022)", {"bpm": 78, "spo2": 96, "fr": 16, "sys": 126, "dia": 80, "temp": 36.8}, "PATCH-ECG"),
        (["Hypertension artérielle", "Fibrillation atriale"], ["I10", "I48.9"], [("Amlodipine", "5 mg", "1 cp le soir"), ("Apixaban", "5 mg", "1 cp matin et soir")], "AVC transitoire (2020)", {"bpm": 82, "spo2": 97, "fr": 15, "sys": 142, "dia": 88, "temp": 36.7}, "PATCH-ECG"),
        (["Angor stable"], ["I20.8"], [("Trinitrine", "0,4 mg", "si douleur thoracique"), ("Atorvastatine", "40 mg", "1 cp le soir")], "Tabagisme sevré (2019)", {"bpm": 72, "spo2": 97, "fr": 15, "sys": 128, "dia": 79, "temp": 36.8}, "PATCH-ECG"),
    ],
    "PNEUMOLOGIE": [
        (["BPCO stade II"], ["J44.9"], [("Tiotropium", "18 µg", "1 inhalation le matin"), ("Salbutamol", "100 µg", "2 bouffées si gêne")], "Tabagisme ancien, 30 paquets-années", {"bpm": 86, "spo2": 93, "fr": 19, "sys": 130, "dia": 82, "temp": 36.9}, "OXYMETRE"),
        (["Asthme persistant sévère"], ["J45.5"], [("Budésonide/Formotérol", "200/6 µg", "1 inhalation matin et soir")], "Allergie à la pénicilline", {"bpm": 80, "spo2": 96, "fr": 17, "sys": 120, "dia": 76, "temp": 36.8}, "OXYMETRE"),
        (["Syndrome d'apnées du sommeil"], ["G47.3"], [("Pression positive continue", "—", "chaque nuit")], "Obésité (IMC 34)", {"bpm": 76, "spo2": 95, "fr": 16, "sys": 134, "dia": 84, "temp": 36.7}, "OXYMETRE"),
    ],
    "GERIATRIE": [
        (["Troubles neurocognitifs modérés", "Risque de chute"], ["F03", "R29.6"], [("Donépézil", "10 mg", "au coucher")], "Fracture du poignet (2024)", {"bpm": 72, "spo2": 96, "fr": 16, "sys": 136, "dia": 78, "temp": 36.5}, "MONTRE-CHUTE"),
        (["Maladie de Parkinson"], ["G20"], [("Lévodopa/Bensérazide", "100/25 mg", "3 fois par jour")], "Chutes répétées", {"bpm": 70, "spo2": 96, "fr": 15, "sys": 124, "dia": 74, "temp": 36.6}, "MONTRE-CHUTE"),
        (["Diabète de type 2", "Insuffisance rénale chronique stade 3"], ["E11.9", "N18.3"], [("Metformine", "500 mg", "matin et soir"), ("Ramipril", "5 mg", "1 cp le matin")], "Hypertension ancienne", {"bpm": 76, "spo2": 97, "fr": 16, "sys": 140, "dia": 82, "temp": 36.7}, "MONTRE-CHUTE"),
    ],
}

PRENOMS_H = ["Slim", "Hatem", "Nabil", "Ridha", "Fethi", "Lotfi", "Sami", "Moncef", "Taoufik", "Kamel"]
PRENOMS_F = ["Najet", "Saloua", "Hayet", "Monia", "Samia", "Dalila", "Faouzia", "Rafika", "Latifa", "Zohra"]
NOMS = ["Belkhiria", "Ouertani", "Mabrouk", "Zitouni", "Guesmi", "Hamdi", "Boukadida", "Sfaxi", "Chebbi", "Labidi",
        "Marzouki", "Kchouk", "Nasri", "Ghodbane", "Ammar", "Dhaouadi", "Kefi", "Rouissi", "Jebali", "Tlili"]
QUARTIERS = [
    ("Rue de Marseille, Tunis", 36.7990, 10.1820), ("Avenue de Carthage, Tunis", 36.7960, 10.1790),
    ("Cité El Khadra, Tunis", 36.8300, 10.1890), ("Rue Ibn Khaldoun, El Menzah 6", 36.8475, 10.1760),
    ("Avenue Habib Bourguiba, Le Bardo", 36.8090, 10.1400), ("Cité Ettadhamen, Ariana", 36.8380, 10.1050),
    ("Rue du Lac Biwa, Les Berges du Lac", 36.8330, 10.2330), ("Avenue Farhat Hached, La Goulette", 36.8180, 10.3050),
    ("Rue de Rome, Mégrine", 36.7700, 10.2350), ("Cité Ennasr 1, Ariana", 36.8600, 10.1660),
]
def lien(contact_feminin, sexe_patient):
    """Lien de parenté cohérent : le conjoint est de sexe opposé au patient."""
    if contact_feminin:
        return random.choice(["fille", "sœur"] + (["épouse"] if sexe_patient == "M" else []))
    return random.choice(["fils", "frère"] + (["époux"] if sexe_patient == "F" else []))
GROUPES = ["O+", "A+", "B+", "AB+", "O-", "A-"]

# Filières CNAM (simulées) : publique et privée -> 80 %, système de remboursement -> 50 % ; ALD -> 100 %
FILIERES = ["PUBLIQUE", "PRIVEE", "REMBOURSEMENT"]


def ipp(num):
    """Identifiant permanent du patient (IPP) : année d'ouverture du dossier + numéro d'ordre, 9 chiffres."""
    return f"{12 + (num * 5) % 13:02d}{(num * 337897 + 1048213) % 9000000 + 1000000:07d}"


def identifiant_connexion(prenom, nom):
    import unicodedata
    brut = unicodedata.normalize("NFKD", f"{prenom}.{nom}").encode("ascii", "ignore").decode()
    return brut.lower().replace(" ", "").replace("'", "")


def telephone():
    return f"+216 {random.choice([20, 22, 24, 50, 52, 55, 98, 97])} {random.randint(100, 999)} {random.randint(100, 999)}"


def main():
    patients = []
    services_cycle = ["CARDIOLOGIE"] * 7 + ["PNEUMOLOGIE"] * 7 + ["GERIATRIE"] * 6
    medecins_par_service = {s["code"]: [m for m in MEDECINS if m["service"] == s["code"]] for s in SERVICES}
    for i in range(20):
        num = i + 1
        pid = ipp(num)
        service = services_cycle[i]
        profil = PROFILS[service][i % 3]
        sexe = "F" if i % 2 == 0 else "M"
        prenom = (PRENOMS_F if sexe == "F" else PRENOMS_H)[i // 2]
        nom = NOMS[i]
        age = random.randint(62, 88) if service == "GERIATRIE" else random.randint(34, 78)
        naissance = date(2026 - age, random.randint(1, 12), random.randint(1, 28))
        adresse, lat, lng = QUARTIERS[i % len(QUARTIERS)]
        medecin = medecins_par_service[service][i % len(medecins_par_service[service])]
        filiere = FILIERES[i % 3]
        ald = i % 3 == 0  # environ un tiers en ALD (100 %), les autres à 80 % ou 50 %
        contact_f = random.random() < 0.5
        # Deux patients ont des droits expirés : utile pour démontrer DroitsExpiresFault et « couverture à régulariser »
        fin_validite = date(2026, 6, 30) if num in (7, 16) else date(2027, 6, 30)
        base = dict(profil[4])
        base["bpm"] += random.randint(-4, 4)
        base["sys"] += random.randint(-6, 6)
        patients.append({
            "id": pid,
            "nom": f"{prenom} {nom}",
            "prenom": prenom,
            "nomFamille": nom,
            "dateNaissance": naissance.isoformat(),
            "sexe": sexe,
            "groupeSanguin": GROUPES[i % len(GROUPES)],
            "service": service,
            "pathologies": profil[0],
            "codesCIM10": profil[1],
            "antecedents": profil[3],
            "medecinTraitantId": medecin["id"],
            "adresse": adresse,
            "gps": {"lat": round(lat + random.uniform(-0.004, 0.004), 5), "lng": round(lng + random.uniform(-0.004, 0.004), 5)},
            "telephone": telephone(),
            "email": f"{prenom.lower()}.{nom.lower()}@exemple.tn",
            "contactUrgence": {"nom": f"{random.choice(PRENOMS_F if contact_f else PRENOMS_H)} {nom} ({lien(contact_f, sexe)})", "telephone": telephone()},
            "cnam": {
                "identifiantUnique": f"{naissance.strftime('%y%m%d')}{num:05d}",
                "codeVignette": f"CNAM-26-{num:04d}-{random.randint(1000, 9999)}",
                "filiere": filiere,
                "ald": ald,
                "codeALD": f"APCI-{random.randint(1, 24):02d}" if ald else None,
                "dateFinValidite": fin_validite.isoformat(),
                "plafondAnnuel": 1500 if ald else 650,
            },
            "traitements": [
                {"medicament": t[0], "dosage": t[1], "frequence": t[2], "debut": (date(2026, 1, 5) + timedelta(days=30 * k + i)).isoformat()}
                for k, t in enumerate(profil[2])
            ],
            "capteur": f"{profil[5]}-{1000 + num}",
            "constantesBase": base,
        })

    # Historique de soins certifié (SOAP) et soins (GraphQL) : 2 à 4 actes passés par patient
    lettres = [("C", 1, "Consultation de médecine générale"), ("CS", 1, "Consultation de spécialiste"),
               ("B", 120, "Bilan biologique"), ("Z", 15, "Radiographie thoracique"),
               ("K", 20, "Électrocardiogramme"), ("AMI", 4, "Soins infirmiers à domicile")]
    actes = []
    seq = 100
    for p in patients:
        for _ in range(random.randint(2, 4)):
            seq += 1
            lc, coef, libelle = random.choice(lettres)
            jour = date(2026, 11, 30) - timedelta(days=random.randint(10, 320))
            med = next(m for m in MEDECINS if m["id"] == p["medecinTraitantId"])
            actes.append({"numeroFeuille": f"FS-2026-{seq:06d}", "patientId": p["id"], "date": jour.isoformat(),
                          "lettreCle": lc, "coefficient": coef, "libelle": libelle, "matriculeMedecin": med["matricule"],
                          "diagnostic": p["pathologies"][0]})
    actes.sort(key=lambda a: a["date"], reverse=True)

    sejours = [
        {"patientId": ipp(1), "service": "CARDIOLOGIE", "entree": "2026-03-02", "sortie": "2026-03-09", "motif": "Décompensation cardiaque"},
        {"patientId": ipp(8), "service": "PNEUMOLOGIE", "entree": "2026-01-14", "sortie": "2026-01-20", "motif": "Exacerbation de BPCO"},
        {"patientId": ipp(15), "service": "GERIATRIE", "entree": "2026-07-21", "sortie": "2026-07-30", "motif": "Chute avec traumatisme"},
    ]

    # Comptes d'accès (créés dans Keycloak ; mot de passe commun dans .env)
    comptes = [
        {"identifiant": "dr.chaabane", "role": "MEDECIN", "nom": "Dr. Ines Chaabane", "fonction": "Cardiologue", "medecinId": "M-01"},
        {"identifiant": "dr.saadaoui", "role": "MEDECIN", "nom": "Dr. Rym Saadaoui", "fonction": "Pneumologue", "medecinId": "M-03"},
        {"identifiant": "admin.facturation", "role": "ADMIN", "nom": "Sonia Belaid", "fonction": "Responsable administrative et facturation"},
        {"identifiant": "ambulancier.nour1", "role": "AMBULANCIER", "nom": "Dr. Karim Haddad", "fonction": "Chef d'équipage — NOUR 1", "ambulanceId": "AMB-01"},
    ] + [{"identifiant": identifiant_connexion(p["prenom"], p["nomFamille"]), "role": "PATIENT", "nom": p["nom"], "fonction": "Patient", "patientId": p["id"]} for p in patients[:5]]

    # ------------------------------------------------------------------ historique d'activité (dates relatives)
    # Les dates sont des décalages (« il y a N jours à HH:MM ») : chaque service les convertit au moment du peuplement,
    # l'historique reste donc récent quel que soit le jour de création des bases.
    medecins_par_service = {s_["code"]: [m for m in MEDECINS if m["service"] == s_["code"]] for s_ in SERVICES}
    motifs_suivi = {
        "CARDIOLOGIE": ["Contrôle tensionnel", "Échographie cardiaque", "Renouvellement du traitement", "Bilan après hospitalisation", "Holter ECG — résultats"],
        "PNEUMOLOGIE": ["Exploration fonctionnelle respiratoire", "Contrôle de l'oxygénothérapie", "Renouvellement du traitement inhalé", "Bilan annuel BPCO", "Suivi après exacerbation"],
        "GERIATRIE": ["Évaluation gériatrique standardisée", "Bilan de chute", "Adaptation du traitement", "Consultation mémoire", "Suivi nutritionnel"],
    }
    heures = ["08:30", "09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "14:00", "14:30", "15:00", "15:30"]
    rendez_vous = []
    for p in patients:
        traitant = p["medecinTraitantId"]
        autres = [m["id"] for m in medecins_par_service[p["service"]]]
        for k in range(random.randint(2, 4)):          # passés, honorés ou annulés
            rendez_vous.append({"patientId": p["id"], "medecinId": traitant if k % 2 == 0 else random.choice(autres),
                                "decalageJours": -random.randint(6, 150), "heure": random.choice(heures),
                                "statut": "ANNULE" if random.random() < 0.18 else "HONORE",
                                "motif": random.choice(motifs_suivi[p["service"]])})
        for k in range(random.randint(0, 2)):          # à venir (sur les créneaux libres)
            rendez_vous.append({"patientId": p["id"], "medecinId": traitant, "decalageJours": random.randint(1, 12),
                                "heure": None, "statut": "CONFIRME", "motif": random.choice(motifs_suivi[p["service"]])})

    anciens_traitements = {
        "CARDIOLOGIE": [("Amoxicilline", "1 g", "3 fois par jour pendant 7 jours"), ("Pantoprazole", "40 mg", "1 cp le matin pendant 1 mois")],
        "PNEUMOLOGIE": [("Prednisolone", "40 mg", "1 fois par jour pendant 5 jours"), ("Amoxicilline/Acide clavulanique", "1 g", "matin et soir pendant 7 jours")],
        "GERIATRIE": [("Paracétamol", "1 g", "jusqu'à 3 fois par jour pendant 5 jours"), ("Vitamine D3", "100 000 UI", "1 ampoule unique")],
    }
    ordonnances_historique = []
    for p in patients:
        for (med, dose, poso) in random.sample(anciens_traitements[p["service"]], k=random.randint(1, 2)):
            ordonnances_historique.append({"patientId": p["id"], "decalageJours": -random.randint(40, 260),
                                           "medicament": med, "dosage": dose, "posologie": poso})

    # Interventions d'urgence passées : cohérentes entre les services (fiche, mission ou rendez-vous, feuille de soins)
    profils_alerte = [
        ("DESATURATION", "CRITIQUE", "SpO2 86 %", 8, "AMBULANCE", ["Oxygénothérapie, objectif SpO2 adapté au terrain"]),
        ("DETRESSE_RESPIRATOIRE", "CRITIQUE", "FR 32/min", 9, "AMBULANCE", ["Position demi-assise, oxygénothérapie, aérosols si bronchospasme"]),
        ("TACHYCARDIE", "CRITIQUE", "FC 142 bpm", 6, "RDV_URGENCE", ["ECG 12 dérivations, scope continu"]),
        ("CHUTE", "CRITIQUE", "Accéléromètre", 2, "AMBULANCE", ["Immobilisation, recherche de traumatisme crânien et de fracture"]),
        ("TACHYCARDIE", "CRITIQUE", "FC 136 bpm", 5, "RDV_URGENCE", ["ECG 12 dérivations, scope continu"]),
        ("HYPOTENSION", "CRITIQUE", "TA 84/52", 7, "AMBULANCE", ["Deux voies veineuses, remplissage prudent"]),
    ]
    commentaires = [
        "Patient stabilisé à domicile, surveillance renforcée pendant 48 h.",
        "Hospitalisation de courte durée pour surveillance.",
        "Adaptation du traitement, consultation de contrôle programmée.",
        "Bilan rassurant, retour à domicile.",
        "Transfert en service pour exploration complémentaire.",
    ]
    taux = lambda p: 1.0 if p["cnam"]["ald"] else 0.5 if p["cnam"]["filiere"] == "REMBOURSEMENT" else 0.8
    interventions = []
    candidats = [p for p in patients if p["service"] in ("PNEUMOLOGIE", "CARDIOLOGIE", "GERIATRIE")]
    for i in range(18):
        p = candidats[(i * 7) % len(candidats)]
        type_, niveau, valeur, score, decision, conduite = profils_alerte[i % len(profils_alerte)]
        if p["service"] == "GERIATRIE" and i % 3 == 0:
            type_, niveau, valeur, score, decision, conduite = profils_alerte[3]
        amb = AMBULANCES[i % len(AMBULANCES)]
        distance = round(random.uniform(0.8, 7.5), 2)
        couverture_ok = p["cnam"]["dateFinValidite"] > "2026-12-31"
        med = next(m for m in MEDECINS if m["id"] == p["medecinTraitantId"])
        interventions.append({
            "reference": f"INT-{i + 1:04d}",
            "correlationId": str(uuid.UUID(int=random.getrandbits(128))),
            "patientId": p["id"],
            "decalageJours": -(29 - (i * 29) // 18),
            "heure": f"{random.randint(6, 22):02d}:{random.choice(['05', '12', '24', '37', '48', '53'])}",
            "typeAlerte": type_, "niveauAlerte": niveau, "valeur": valeur, "scoreNews2": score, "decision": decision,
            "priorite": "P1" if score >= 7 else "P2",
            "conduiteATenir": conduite,
            "ambulanceId": amb["id"] if decision == "AMBULANCE" else None,
            "ambulance": amb["indicatif"] if decision == "AMBULANCE" else None,
            "distanceKm": distance, "etaMinutes": max(3, round(2 + distance / 45 * 60)),
            "couverture": {"statut": "OUVERTE", "tauxRemboursement": taux(p), "filiere": p["cnam"]["filiere"]} if couverture_ok
                          else {"statut": "A_REGULARISER", "motif": "Droits CNAM expirés"},
            "numeroFeuille": f"FS-2026-{500 + i:06d}" if couverture_ok else None,
            "actes": [{"lettreCle": "FU", "coefficient": 1}, {"lettreCle": "K", "coefficient": 20}] if decision == "AMBULANCE" else [{"lettreCle": "CS", "coefficient": 1}],
            "medecinId": med["id"], "valideePar": med["nom"], "matriculeMedecin": med["matricule"],
            "commentaire": random.choice(commentaires),
            "dureeClotureMinutes": random.randint(35, 160),
        })

    donnees = {
        "_avertissement": "Données entièrement fictives, générées par seed/generer_seed.py. Aucune donnée de santé réelle.",
        "hopital": HOPITAL, "services": SERVICES, "medecins": MEDECINS, "ambulances": AMBULANCES,
        "patients": patients, "actesCertifies": actes, "sejours": sejours, "comptes": comptes,
        "rendezVous": rendez_vous, "ordonnancesHistorique": ordonnances_historique, "interventions": interventions,
        "creneaux": {"jours": 14, "heures": ["08:30", "09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "14:00", "14:30", "15:00", "15:30"], "dureeMinutes": 30},
    }
    sortie = Path(__file__).with_name("donnees-demo.json")
    sortie.write_text(json.dumps(donnees, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"{sortie} : {len(patients)} patients, {len(MEDECINS)} médecins, {len(SERVICES)} services, {len(actes)} actes, "
          f"{len(rendez_vous)} rendez-vous, {len(interventions)} interventions")


if __name__ == "__main__":
    main()
