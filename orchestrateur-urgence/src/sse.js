/**
 * Flux Server-Sent Events vers le navigateur (via la Gateway).
 * Le navigateur ne parle pas gRPC : l'orchestrateur est client des flux gRPC et les relaie ici.
 *   /flux/alertes                     : alertes, workflows, bandeau d'urgence, état de la résilience
 *   /flux/constantes?patientId=172386110 : constantes vitales en direct (tous les patients si absent)
 */
export class FluxSSE {
  #clients = new Set();

  constructor({ battementMs = 15000 } = {}) {
    this.minuterie = setInterval(() => {
      for (const c of this.#clients) c.res.write(': battement\n\n');
    }, battementMs);
    this.minuterie.unref();
  }

  ouvrir(req, res, canal, filtre = () => true) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 3000\n\n');
    const client = { res, canal, filtre };
    this.#clients.add(client);
    req.on('close', () => this.#clients.delete(client));
    return client;
  }

  envoyer(client, evenement, donnees) {
    client.res.write(`event: ${evenement}\ndata: ${JSON.stringify(donnees)}\n\n`);
  }

  diffuser(canal, evenement, donnees) {
    for (const c of this.#clients) {
      if (c.canal === canal && c.filtre(donnees)) this.envoyer(c, evenement, donnees);
    }
  }

  nombre(canal) {
    return [...this.#clients].filter((c) => !canal || c.canal === canal).length;
  }
}
