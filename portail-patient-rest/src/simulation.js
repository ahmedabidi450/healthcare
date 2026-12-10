/**
 * Simulation accélérée des missions (démonstration) : sans action de l'équipage, une mission avance seule
 * ENGAGEE -> SUR_PLACE -> TRANSPORT -> ARRIVEE_HOPITAL -> CLOTUREE, puis l'ambulance redevient disponible.
 * L'équipage peut toujours faire avancer sa mission plus vite depuis son écran.
 * Activée par SIMULATION_MISSIONS=true ; ACCELERATION=10 signifie qu'une minute réelle de trajet dure 6 secondes.
 */
import { transaction } from './db.js';
import { STATUTS_MISSION } from './domaine.js';
import { journal } from './journal.js';
import { changerStatutMission } from './routes/ambulances.js';

const ACCELERATION = Number(process.env.SIMULATION_ACCELERATION || 10);

/** Durée réelle (s) avant de passer au statut suivant. */
export function delaiEtape(statut, etaMinutes) {
  const minutes = { ENGAGEE: etaMinutes, SUR_PLACE: 10, TRANSPORT: etaMinutes + 4, ARRIVEE_HOPITAL: 5 }[statut];
  return minutes === undefined ? Infinity : Math.max(8, (minutes * 60) / ACCELERATION);
}

export function demarrerSimulation() {
  const minuterie = setInterval(async () => {
    try {
      await transaction(async (c) => {
        const { rows } = await c.query(
          `SELECT m.*, (SELECT max(le) FROM mission_journal j WHERE j.mission_id = m.id) AS depuis
             FROM mission m WHERE m.statut <> 'CLOTUREE' FOR UPDATE OF m SKIP LOCKED`,
        );
        for (const m of rows) {
          if ((Date.now() - new Date(m.depuis).getTime()) / 1000 < delaiEtape(m.statut, m.eta_minutes)) continue;
          const suivant = STATUTS_MISSION[STATUTS_MISSION.indexOf(m.statut) + 1];
          await changerStatutMission(c, m, suivant, 'Progression simulée');
          journal.info('mission : progression simulée', { id: m.id, statut: suivant, correlationId: m.correlation_id });
        }
      });
    } catch (e) {
      journal.error('simulation des missions', { erreur: e.message });
    }
  }, 3000);
  minuterie.unref();
  journal.info(`simulation des missions active (x${ACCELERATION})`);
}
