# Orchestrateur d'urgence (Node.js). Contexte de build : racine du dépôt.
#   docker build -f orchestrateur-urgence/Dockerfile -t sahalink/orchestrateur-urgence .

# ---------- étape 1 : dépendances de production
FROM node:22-alpine AS deps
WORKDIR /app
# Certificats racine facultatifs (antivirus / proxy HTTPS en développement local, voir .certs/README.md)
COPY .certs/ /tmp/certs/
RUN if ls /tmp/certs/*.crt >/dev/null 2>&1; then cat /tmp/certs/*.crt >> /etc/ssl/certs/ca-certificates.crt; fi
ENV NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt
COPY orchestrateur-urgence/package.json orchestrateur-urgence/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# ---------- étape 2 : exécution
FROM node:22-alpine
ENV NODE_ENV=production PORT=8085 SEED_PATH=/app/seed/donnees-demo.json PROTO_PATH=/app/telemetrie-grpc/proto/telemetrie.proto
WORKDIR /app/orchestrateur-urgence
COPY --from=deps /app/node_modules ./node_modules
COPY seed/donnees-demo.json /app/seed/donnees-demo.json
COPY telemetrie-grpc/proto/telemetrie.proto /app/telemetrie-grpc/proto/telemetrie.proto
COPY orchestrateur-urgence/package.json ./
COPY orchestrateur-urgence/src ./src
USER node
EXPOSE 8085
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=5 CMD wget -qO- http://127.0.0.1:8085/health >/dev/null || exit 1
CMD ["node", "src/server.js"]
