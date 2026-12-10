/**
 * Résilience (« notre touche » 7.4) : disjoncteur (circuit breaker) + nouvelles tentatives avec attente
 * exponentielle + injection de pannes depuis l'interface (démonstration du mode dégradé).
 *
 * FERME --(seuil d'échecs consécutifs)--> OUVERT --(délai)--> DEMI_OUVERT --(succès)--> FERME
 *                                                                     \--(échec)--> OUVERT
 */
export class CircuitOuvertErreur extends Error {
  constructor(service) {
    super(`Circuit ${service} ouvert : appel non tenté`);
    this.circuitOuvert = true;
  }
}

/** Erreur métier (ex. faute SOAP DroitsExpires, 4xx REST) : ni retentée ni comptée comme une panne. */
export class ErreurMetier extends Error {
  constructor(message, details = {}) {
    super(message);
    this.metier = true;
    Object.assign(this, details);
  }
}

export class Disjoncteur {
  constructor(service, { seuil = 3, delaiMs = 15000, tentatives = 2, attenteInitialeMs = 200, horloge = Date.now, surFermeture } = {}) {
    Object.assign(this, { service, seuil, delaiMs, tentatives, attenteInitialeMs, horloge, surFermeture });
    this.etat = 'FERME';
    this.echecsConsecutifs = 0;
    this.ouvertLe = null;
    this.panneSimulee = false;
    this.stats = { appels: 0, succes: 0, echecs: 0, rejets: 0, nouvellesTentatives: 0 };
    this.derniereErreur = null;
  }

  async executer(fn) {
    if (this.etat === 'OUVERT') {
      if (this.horloge() - this.ouvertLe < this.delaiMs) {
        this.stats.rejets++;
        throw new CircuitOuvertErreur(this.service);
      }
      this.etat = 'DEMI_OUVERT';
    }
    // En demi-ouvert : un seul essai, sans nouvelle tentative
    const essais = this.etat === 'DEMI_OUVERT' ? 1 : 1 + this.tentatives;
    let derniere;
    for (let i = 0; i < essais; i++) {
      if (i > 0) {
        this.stats.nouvellesTentatives++;
        await new Promise((r) => setTimeout(r, this.attenteInitialeMs * 2 ** (i - 1)));
      }
      this.stats.appels++;
      try {
        if (this.panneSimulee) throw new Error(`${this.service} injoignable (panne simulée)`);
        const r = await fn();
        this.#succes();
        return r;
      } catch (e) {
        if (e.metier) { this.#succes(); throw e; } // le service a répondu : il fonctionne
        derniere = e;
      }
    }
    this.#echec(derniere);
    throw derniere;
  }

  #succes() {
    this.stats.succes++;
    this.echecsConsecutifs = 0;
    if (this.etat !== 'FERME') {
      this.etat = 'FERME';
      this.ouvertLe = null;
      this.surFermeture?.(this.service);
    }
  }

  #echec(e) {
    this.stats.echecs++;
    this.echecsConsecutifs++;
    this.derniereErreur = { message: e?.message, le: new Date(this.horloge()).toISOString() };
    if (this.etat === 'DEMI_OUVERT' || this.echecsConsecutifs >= this.seuil) {
      this.etat = 'OUVERT';
      this.ouvertLe = this.horloge();
    }
  }

  etatPublic() {
    return {
      service: this.service,
      etat: this.etat,
      panneSimulee: this.panneSimulee,
      seuil: this.seuil,
      delaiMs: this.delaiMs,
      tentatives: this.tentatives,
      echecsConsecutifs: this.echecsConsecutifs,
      reessaiDansMs: this.etat === 'OUVERT' ? Math.max(0, this.delaiMs - (this.horloge() - this.ouvertLe)) : 0,
      stats: { ...this.stats },
      derniereErreur: this.derniereErreur,
    };
  }
}
