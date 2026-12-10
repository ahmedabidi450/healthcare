# Service GraphQL — Tableau de bord médical (Apollo Server + MongoDB). Contexte de build : racine du dépôt.
#   docker build -f dashboard-medical-graphql/Dockerfile -t sahalink/dashboard-medical-graphql .

# ---------- étape 1 : dépendances de production
FROM node:22-alpine AS deps
WORKDIR /app
# Certificats racine facultatifs (antivirus / proxy HTTPS en développement local, voir .certs/README.md)
COPY .certs/ /tmp/certs/
RUN if ls /tmp/certs/*.crt >/dev/null 2>&1; then cat /tmp/certs/*.crt >> /etc/ssl/certs/ca-certificates.crt; fi
ENV NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt
COPY dashboard-medical-graphql/package.json dashboard-medical-graphql/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# ---------- étape 2 : exécution
FROM node:22-alpine
ENV NODE_ENV=production PORT=4000 SEED_PATH=/app/seed/donnees-demo.json PROTO_PATH=/app/telemetrie-grpc/proto/telemetrie.proto
WORKDIR /app/dashboard-medical-graphql
COPY --from=deps /app/node_modules ./node_modules
COPY seed/donnees-demo.json /app/seed/donnees-demo.json
COPY telemetrie-grpc/proto/telemetrie.proto /app/telemetrie-grpc/proto/telemetrie.proto
COPY dashboard-medical-graphql/package.json dashboard-medical-graphql/schema.graphql ./
COPY dashboard-medical-graphql/src ./src
USER node
EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 CMD wget -qO- http://127.0.0.1:4000/health >/dev/null || exit 1
CMD ["node", "src/index.js"]
