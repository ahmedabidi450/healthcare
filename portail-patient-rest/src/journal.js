/**
 * Journal structuré (une ligne JSON par événement) avec le correlationId de la requête en cours.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

export const contexte = new AsyncLocalStorage();
const SERVICE = 'portail-patient-rest';

function ecrire(niveau, message, donnees = {}) {
  if (process.env.NODE_ENV === 'test') return;
  const ligne = { ts: new Date().toISOString(), niveau, service: SERVICE, correlationId: contexte.getStore()?.correlationId, message, ...donnees };
  (niveau === 'error' ? console.error : console.log)(JSON.stringify(ligne));
}

export const journal = {
  info: (m, d) => ecrire('info', m, d),
  warn: (m, d) => ecrire('warn', m, d),
  error: (m, d) => ecrire('error', m, d),
};
