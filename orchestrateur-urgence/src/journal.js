/** Journal JSON structuré : chaque ligne porte le correlationId du workflow en cours. */
export function journal(niveau, message, donnees = {}) {
  if (process.env.NODE_ENV === 'test') return;
  const ligne = JSON.stringify({ ts: new Date().toISOString(), niveau, service: 'orchestrateur-urgence', message, ...donnees });
  (niveau === 'error' ? console.error : console.log)(ligne);
}
