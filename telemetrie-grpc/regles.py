"""
Règles cliniques de la centrale de télémétrie.

- Score NEWS2 SIMPLIFIÉ (inspiré du National Early Warning Score 2, Royal College of Physicians, 2017).
- Seuils d'alerte INFO / ALERTE / CRITIQUE.

!!! Valeurs de DÉMONSTRATION : ce n'est PAS un outil médical validé. !!!
"""
from dataclasses import dataclass, field

INFO, ALERTE, CRITIQUE = 1, 2, 3
NOMS_NIVEAUX = {0: "NORMAL", INFO: "INFO", ALERTE: "ALERTE", CRITIQUE: "CRITIQUE"}


@dataclass
class Constantes:
    fc: int            # fréquence cardiaque (bpm)
    spo2: int          # %
    fr: int            # fréquence respiratoire (/min)
    sys: int           # tension systolique (mmHg)
    dia: int = 80      # tension diastolique (mmHg)
    temp: float = 37.0 # °C
    conscience: str = "A"  # ACVPU
    chute: bool = False


@dataclass
class Anomalie:
    niveau: int
    type: str
    valeur: str
    message: str


@dataclass
class Evaluation:
    score_news2: int
    detail: dict
    niveau: int                      # 0 = normal
    anomalies: list = field(default_factory=list)

    @property
    def principale(self):
        """Anomalie la plus grave (la première trouvée à ce niveau)."""
        return max(self.anomalies, key=lambda a: a.niveau) if self.anomalies else None


def _points_spo2(spo2: int, echelle2: bool) -> int:
    # Échelle 2 : patients hypercapniques (BPCO) dont la cible est 88–92 %
    if echelle2:
        return 3 if spo2 <= 83 else 2 if spo2 <= 85 else 1 if spo2 <= 87 else 0
    return 3 if spo2 <= 91 else 2 if spo2 <= 93 else 1 if spo2 <= 95 else 0


def news2(c: Constantes, echelle2: bool = False) -> tuple[int, dict]:
    """Retourne (score, détail par paramètre)."""
    d = {
        "fr": 3 if c.fr <= 8 else 1 if c.fr <= 11 else 0 if c.fr <= 20 else 2 if c.fr <= 24 else 3,
        "spo2": _points_spo2(c.spo2, echelle2),
        "sys": 3 if c.sys <= 90 else 2 if c.sys <= 100 else 1 if c.sys <= 110 else 0 if c.sys <= 219 else 3,
        "fc": 3 if c.fc <= 40 else 1 if c.fc <= 50 else 0 if c.fc <= 90 else 1 if c.fc <= 110 else 2 if c.fc <= 130 else 3,
        "conscience": 0 if c.conscience in ("", "A") else 3,
        "temp": 3 if c.temp <= 35.0 else 1 if c.temp <= 36.0 else 0 if c.temp <= 38.0 else 1 if c.temp <= 39.0 else 2,
    }
    return sum(d.values()), d


def evaluer(c: Constantes, echelle2: bool = False) -> Evaluation:
    """Calcule le NEWS2 et le niveau d'alerte d'une mesure."""
    score, detail = news2(c, echelle2)
    a: list[Anomalie] = []

    # ---------------- CRITIQUE (seuils du cahier des charges : FC > 130 ou < 40, SpO2 < 90 %, chute)
    if c.fc == 0:
        a.append(Anomalie(CRITIQUE, "ARRET_CARDIAQUE", "FC 0 bpm", "Aucune activité cardiaque détectée"))
    elif c.fc > 130:
        a.append(Anomalie(CRITIQUE, "TACHYCARDIE", f"FC {c.fc} bpm", "Tachycardie sévère"))
    elif c.fc < 40:
        a.append(Anomalie(CRITIQUE, "BRADYCARDIE", f"FC {c.fc} bpm", "Bradycardie sévère"))
    seuil_spo2 = 85 if echelle2 else 90
    if c.spo2 < seuil_spo2:
        a.append(Anomalie(CRITIQUE, "DESATURATION", f"SpO2 {c.spo2} %", "Désaturation en oxygène"))
    if c.fr >= 30 or (0 < c.fr <= 8):
        a.append(Anomalie(CRITIQUE, "DETRESSE_RESPIRATOIRE", f"FR {c.fr}/min", "Fréquence respiratoire critique"))
    if c.chute:
        a.append(Anomalie(CRITIQUE, "CHUTE", "Accéléromètre", "Chute détectée"))
    if 0 < c.sys < 90:
        a.append(Anomalie(CRITIQUE, "HYPOTENSION", f"TA {c.sys}/{c.dia}", "Hypotension, risque de choc"))
    if c.conscience not in ("", "A", "C"):
        a.append(Anomalie(CRITIQUE, "TROUBLE_CONSCIENCE", f"ACVPU {c.conscience}", "Altération de la conscience"))

    # ---------------- ALERTE
    if 110 < c.fc <= 130:
        a.append(Anomalie(ALERTE, "TACHYCARDIE", f"FC {c.fc} bpm", "Fréquence cardiaque élevée"))
    elif 40 <= c.fc < 50:
        a.append(Anomalie(ALERTE, "BRADYCARDIE", f"FC {c.fc} bpm", "Fréquence cardiaque basse"))
    if seuil_spo2 <= c.spo2 < seuil_spo2 + 3:
        a.append(Anomalie(ALERTE, "DESATURATION", f"SpO2 {c.spo2} %", "Saturation basse"))
    if 25 <= c.fr < 30:
        a.append(Anomalie(ALERTE, "TACHYPNEE", f"FR {c.fr}/min", "Respiration rapide"))
    if c.sys >= 180:
        a.append(Anomalie(ALERTE, "HYPERTENSION_SEVERE", f"TA {c.sys}/{c.dia}", "Poussée hypertensive"))
    if c.temp >= 39.0:
        a.append(Anomalie(ALERTE, "HYPERTHERMIE", f"{c.temp:.1f} °C", "Fièvre élevée"))
    elif c.temp <= 35.0:
        a.append(Anomalie(ALERTE, "HYPOTHERMIE", f"{c.temp:.1f} °C", "Température basse"))
    if c.conscience == "C":
        a.append(Anomalie(ALERTE, "CONFUSION", "ACVPU C", "Confusion d'apparition récente"))
    if score >= 5 and not any(x.niveau >= ALERTE for x in a):
        a.append(Anomalie(ALERTE, "DETERIORATION_NEWS2", f"NEWS2 {score}", "Score NEWS2 élevé"))

    # ---------------- INFO
    if 3 <= score < 5 and not a:
        a.append(Anomalie(INFO, "SURVEILLANCE_NEWS2", f"NEWS2 {score}", "Constantes à surveiller"))

    niveau = max((x.niveau for x in a), default=0)
    return Evaluation(score, detail, niveau, a)


class Deduplicateur:
    """
    Évite de noyer l'orchestrateur sous les alertes : une alerte est émise quand le niveau d'un patient
    monte, ou en rappel toutes les `rappel_s` secondes tant qu'il reste élevé. Le niveau redescend
    après `retour_s` secondes de constantes plus calmes.
    """

    def __init__(self, rappel_s: float = 60.0, retour_s: float = 20.0):
        self.rappel_s = rappel_s
        self.retour_s = retour_s
        self._etat: dict[str, tuple[int, float]] = {}   # patient -> (niveau émis, instant)
        self._calme: dict[str, float] = {}               # patient -> début de l'accalmie

    def doit_emettre(self, patient_id: str, niveau: int, maintenant: float) -> bool:
        if niveau == 0:
            debut = self._calme.setdefault(patient_id, maintenant)
            if maintenant - debut >= self.retour_s:
                self._etat.pop(patient_id, None)
            return False
        precedent, t = self._etat.get(patient_id, (0, 0.0))
        if niveau < precedent:
            debut = self._calme.setdefault(patient_id, maintenant)
            if maintenant - debut >= self.retour_s:
                self._etat[patient_id] = (niveau, maintenant)
            return False
        self._calme.pop(patient_id, None)
        if niveau > precedent or (niveau >= ALERTE and maintenant - t >= self.rappel_s):
            self._etat[patient_id] = (niveau, maintenant)
            return True
        return False
