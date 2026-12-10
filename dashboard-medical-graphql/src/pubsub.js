/**
 * Publication/abonnement en mémoire pour les subscriptions GraphQL (graphql-ws).
 * Chaque abonné reçoit un itérateur asynchrone filtré.
 */
export class PubSub {
  #abonnes = new Map(); // sujet -> Set(fonction)

  publier(sujet, donnee) {
    for (const f of this.#abonnes.get(sujet) ?? []) f(donnee);
  }

  iterateur(sujet, filtre = () => true) {
    const file = [];
    let attente = null;
    let actif = true;
    const pousser = (v) => {
      if (!actif || !filtre(v)) return;
      if (attente) { attente({ value: v, done: false }); attente = null; } else file.push(v);
    };
    if (!this.#abonnes.has(sujet)) this.#abonnes.set(sujet, new Set());
    this.#abonnes.get(sujet).add(pousser);
    const fin = () => {
      actif = false;
      this.#abonnes.get(sujet)?.delete(pousser);
      if (attente) { attente({ value: undefined, done: true }); attente = null; }
      return Promise.resolve({ value: undefined, done: true });
    };
    return {
      next: () => (file.length ? Promise.resolve({ value: file.shift(), done: false })
        : actif ? new Promise((r) => { attente = r; }) : Promise.resolve({ value: undefined, done: true })),
      return: fin,
      throw: (e) => { fin(); return Promise.reject(e); },
      [Symbol.asyncIterator]() { return this; },
    };
  }

  nombreAbonnes(sujet) {
    return this.#abonnes.get(sujet)?.size ?? 0;
  }
}
