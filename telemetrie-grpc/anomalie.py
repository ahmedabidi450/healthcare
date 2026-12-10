"""
Détection d'anomalies par IA (priorité 2 du cahier des charges, § 7.8).

Pour chaque patient, un petit modèle Isolation Forest (scikit-learn) apprend son profil
« habituel » sur ses premières mesures normales, puis note chaque nouvelle mesure.
Une dérive persistante (plusieurs mesures anormales d'affilée) déclenche une alerte INFO
AVANT qu'un seuil critique ne soit franchi. Complète les seuils, ne les remplace pas.

Si scikit-learn n'est pas installé (ou ANOMALIE_IA=off), le détecteur est inactif.
"""
import logging
import os

log = logging.getLogger("telemetrie.ia")

try:
    import numpy as np
    from sklearn.ensemble import IsolationForest
    DISPONIBLE = os.getenv("ANOMALIE_IA", "on").lower() != "off"
except ImportError:  # pragma: no cover - dépend de l'environnement
    DISPONIBLE = False

TAILLE_APPRENTISSAGE = 60     # mesures normales nécessaires pour entraîner le modèle d'un patient
SEUIL_SCORE = 0.62            # au-delà : mesure jugée anormale
MESURES_CONSECUTIVES = 4      # nombre de mesures anormales d'affilée pour signaler une dérive


class DetecteurAnomalies:
    def __init__(self):
        self.actif = DISPONIBLE
        self._donnees: dict[str, list] = {}
        self._modeles: dict = {}
        self._serie: dict[str, int] = {}
        if not self.actif:
            log.info("Détection d'anomalies IA désactivée")

    @staticmethod
    def _vecteur(c):
        return [c.fc, c.spo2, c.fr, c.sys, c.temp]

    def score(self, patient_id: str, c, apprendre: bool = True) -> float:
        """Score d'anomalie entre 0 (habituel) et 1 (très inhabituel) ; 0 tant que le modèle n'est pas prêt.
        `apprendre` : la mesure peut servir à l'apprentissage (seules les mesures normales sont retenues)."""
        if not self.actif:
            return 0.0
        x = self._vecteur(c)
        modele = self._modeles.get(patient_id)
        if modele is None:
            donnees = self._donnees.setdefault(patient_id, [])
            if apprendre:
                donnees.append(x)
            if len(donnees) >= TAILLE_APPRENTISSAGE:
                modele = IsolationForest(n_estimators=60, random_state=42).fit(np.array(donnees))
                self._modeles[patient_id] = modele
                del self._donnees[patient_id]
                log.info("Modèle d'anomalie entraîné pour %s", patient_id)
            return 0.0
        # decision_function : > 0 normal, < 0 anormal. On ramène à [0, 1].
        s = float(min(1.0, max(0.0, 0.5 - modele.decision_function(np.array([x]))[0])))
        self._serie[patient_id] = self._serie.get(patient_id, 0) + 1 if s >= SEUIL_SCORE else 0
        return round(s, 3)

    def est_anomalie(self, patient_id: str) -> bool:
        return self._serie.get(patient_id, 0) >= MESURES_CONSECUTIVES
