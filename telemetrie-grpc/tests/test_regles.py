"""Tests unitaires des règles cliniques (NEWS2 simplifié, seuils, déduplication)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from regles import ALERTE, CRITIQUE, INFO, Constantes, Deduplicateur, evaluer, news2  # noqa: E402

NORMAL = Constantes(fc=75, spo2=98, fr=16, sys=120, dia=80, temp=37.0)


def test_news2_patient_normal_vaut_zero():
    score, detail = news2(NORMAL)
    assert score == 0
    assert set(detail) == {"fr", "spo2", "sys", "fc", "conscience", "temp"}


def test_news2_patient_grave():
    c = Constantes(fc=150, spo2=85, fr=28, sys=85, temp=39.5, conscience="V")
    score, _ = news2(c)
    assert score == 3 + 3 + 3 + 3 + 3 + 2


def test_echelle_spo2_numero_2_pour_bpco():
    c = Constantes(fc=80, spo2=89, fr=18, sys=125)
    assert news2(c, echelle2=False)[1]["spo2"] == 3
    assert news2(c, echelle2=True)[1]["spo2"] == 0


def test_mesure_normale_sans_alerte():
    ev = evaluer(NORMAL)
    assert ev.niveau == 0 and ev.anomalies == []


def test_seuils_critiques_du_cahier():
    assert evaluer(Constantes(fc=131, spo2=97, fr=16, sys=120)).principale.type == "TACHYCARDIE"
    assert evaluer(Constantes(fc=39, spo2=97, fr=16, sys=120)).niveau == CRITIQUE
    assert evaluer(Constantes(fc=80, spo2=89, fr=16, sys=120)).principale.type == "DESATURATION"
    chute = evaluer(Constantes(fc=80, spo2=97, fr=16, sys=120, chute=True))
    assert chute.niveau == CRITIQUE and chute.principale.type == "CHUTE"


def test_arret_cardiaque():
    ev = evaluer(Constantes(fc=0, spo2=70, fr=4, sys=55, conscience="U"))
    assert ev.niveau == CRITIQUE
    assert "ARRET_CARDIAQUE" in [a.type for a in ev.anomalies]


def test_detresse_respiratoire():
    ev = evaluer(Constantes(fc=120, spo2=84, fr=33, sys=125, temp=37.9))
    types = {a.type for a in ev.anomalies}
    assert ev.niveau == CRITIQUE
    assert {"DESATURATION", "DETRESSE_RESPIRATOIRE"} <= types
    assert ev.score_news2 >= 7


def test_niveau_alerte_intermediaire():
    ev = evaluer(Constantes(fc=118, spo2=96, fr=18, sys=125))
    assert ev.niveau == ALERTE and ev.principale.type == "TACHYCARDIE"


def test_niveau_info_pour_news2_modere():
    ev = evaluer(Constantes(fc=105, spo2=95, fr=21, sys=125))  # 1 + 1 + 2 = 4
    assert ev.score_news2 == 4
    assert ev.niveau == INFO


def test_bpco_seuil_de_desaturation_adapte():
    c = Constantes(fc=86, spo2=86, fr=19, sys=130)  # 88–92 % est la cible BPCO : 86 % reste une alerte
    assert evaluer(c, echelle2=False).niveau == CRITIQUE
    assert evaluer(c, echelle2=True).niveau == ALERTE


def test_deduplication_monte_puis_rappel():
    d = Deduplicateur(rappel_s=60, retour_s=20)
    assert d.doit_emettre("172386110", ALERTE, 0) is True       # première alerte
    assert d.doit_emettre("172386110", ALERTE, 10) is False     # même niveau, trop tôt
    assert d.doit_emettre("172386110", CRITIQUE, 12) is True    # aggravation : immédiat
    assert d.doit_emettre("172386110", CRITIQUE, 50) is False
    assert d.doit_emettre("172386110", CRITIQUE, 80) is True    # rappel après 60 s


def test_deduplication_retour_au_calme():
    d = Deduplicateur(rappel_s=60, retour_s=20)
    assert d.doit_emettre("222724007", CRITIQUE, 0)
    assert not d.doit_emettre("222724007", 0, 5)
    assert not d.doit_emettre("222724007", 0, 30)               # 25 s de calme : réinitialisé
    assert d.doit_emettre("222724007", CRITIQUE, 31)            # nouvel épisode : nouvelle alerte
