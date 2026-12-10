/**
 * Métriques Prometheus (« notre touche » 7.9, priorité 2) : alertes reçues, workflows, latence des appels.
 */
import client from 'prom-client';

const registre = new client.Registry();
registre.setDefaultLabels({ service: 'orchestrateur-urgence' });
client.collectDefaultMetrics({ register: registre });

export const metriques = {
  registre,
  alertes: new client.Counter({ name: 'sahalink_alertes_recues_total', help: 'Alertes reçues du flux gRPC', labelNames: ['niveau'], registers: [registre] }),
  workflows: new client.Counter({ name: 'sahalink_workflows_total', help: 'Workflows d\'urgence lancés', labelNames: ['declencheur'], registers: [registre] }),
  clientsSse: new client.Gauge({ name: 'sahalink_clients_sse', help: 'Navigateurs connectés aux flux SSE', registers: [registre] }),
  http: new client.Histogram({
    name: 'sahalink_http_duree_secondes', help: 'Durée des requêtes HTTP de l\'orchestrateur', labelNames: ['methode', 'route', 'statut'],
    buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5], registers: [registre],
  }),
};

export function middlewareMetriques(req, res, next) {
  if (req.path.startsWith('/flux') || req.path === '/metrics') return next();
  const fin = metriques.http.startTimer({ methode: req.method });
  res.on('finish', () => fin({ route: req.route?.path ?? req.path.split('/').slice(0, 4).join('/'), statut: res.statusCode }));
  next();
}
