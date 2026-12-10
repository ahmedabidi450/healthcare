/**
 * SahaLink — Service 3 : Tableau de bord médical & consolidation de santé (GraphQL).
 * Apollo Server 5 (HTTP, POST /graphql) + graphql-ws (subscriptions, WebSocket /graphql) + MongoDB.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ApolloServer } from '@apollo/server';
import { ApolloServerPluginDrainHttpServer } from '@apollo/server/plugin/drainHttpServer';
import { ApolloServerPluginLandingPageLocalDefault } from '@apollo/server/plugin/landingPage/default';
import { expressMiddleware } from '@as-integrations/express5';
import { makeExecutableSchema } from '@graphql-tools/schema';
import express from 'express';
import { useServer } from 'graphql-ws/use/ws';
import mongoose from 'mongoose';
import { WebSocketServer } from 'ws';
import { connecter } from './modeles.js';
import { ALERTE_RECUE, creerContexte, pubsub, resolvers } from './resolvers.js';
import { abonnerAlertes } from './telemetrie.js';

const ici = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4000);
const typeDefs = fs.readFileSync(process.env.SCHEMA_PATH || path.resolve(ici, '../schema.graphql'), 'utf8');
const schema = makeExecutableSchema({ typeDefs, resolvers });
const log = (message, d = {}) => console.log(JSON.stringify({ ts: new Date().toISOString(), niveau: 'info', service: 'dashboard-medical-graphql', message, ...d }));

await connecter();
abonnerAlertes((alerte) => pubsub.publier(ALERTE_RECUE, alerte));

const app = express();
app.disable('x-powered-by');
const serveurHttp = http.createServer(app);

// Subscriptions GraphQL sur WebSocket (protocole graphql-transport-ws)
const wss = new WebSocketServer({ server: serveurHttp, path: '/graphql' });
const nettoyageWs = useServer({
  schema,
  context: (c) => creerContexte(c.extra?.request?.headers ?? {}),
}, wss);

const apollo = new ApolloServer({
  schema,
  introspection: true,
  plugins: [
    ApolloServerPluginDrainHttpServer({ httpServer: serveurHttp }),
    { async serverWillStart() { return { async drainServer() { await nettoyageWs.dispose(); } }; } },
    ApolloServerPluginLandingPageLocalDefault({ embed: true, includeCookies: false }),
    {
      // Consolidation tolérante aux pannes : une source indisponible est signalée sans faire échouer la requête
      async requestDidStart() {
        return {
          async willSendResponse({ contextValue, response }) {
            if (contextValue.sourcesIndisponibles?.size && response.body.kind === 'single') {
              response.body.singleResult.extensions = { ...response.body.singleResult.extensions, sourcesIndisponibles: [...contextValue.sourcesIndisponibles] };
            }
          },
        };
      },
    },
  ],
});
await apollo.start();

app.get('/health', (req, res) => {
  const ok = mongoose.connection.readyState === 1;
  res.status(ok ? 200 : 503).json({ service: 'dashboard-medical-graphql', statut: ok ? 'UP' : 'DOWN', protocole: 'GraphQL (Apollo Server)', base: ok ? 'UP' : 'DOWN', abonnesAlertes: pubsub.nombreAbonnes(ALERTE_RECUE), uptimeSecondes: Math.floor(process.uptime()) });
});
app.get('/schema.graphql', (req, res) => res.type('text/plain; charset=utf-8').send(typeDefs));
app.use('/graphql', express.json({ limit: '200kb' }), expressMiddleware(apollo, { context: async ({ req }) => creerContexte(req.headers) }));

serveurHttp.listen(PORT, () => log(`GraphQL à l'écoute sur le port ${PORT} — POST /graphql, subscriptions ws://…/graphql`));

async function arreter() {
  await apollo.stop().catch(() => {});
  await mongoose.disconnect().catch(() => {});
  process.exit(0);
}
process.on('SIGTERM', arreter);
process.on('SIGINT', arreter);
