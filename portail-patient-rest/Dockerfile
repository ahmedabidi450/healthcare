# Service REST — Portail patient & rendez-vous (Node.js). Contexte de build : racine du dépôt.
#   docker build -f portail-patient-rest/Dockerfile -t sahalink/portail-patient-rest .

# ---------- étape 1 : dépendances de production
FROM node:22-alpine AS deps
WORKDIR /app
# Certificats racine facultatifs (antivirus / proxy HTTPS en développement local, voir .certs/README.md)
COPY .certs/ /tmp/certs/
RUN if ls /tmp/certs/*.crt >/dev/null 2>&1; then cat /tmp/certs/*.crt >> /etc/ssl/certs/ca-certificates.crt; fi
ENV NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt
COPY portail-patient-rest/package.json portail-patient-rest/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# ---------- étape 2 : exécution
FROM node:22-alpine
ENV NODE_ENV=production PORT=8082 SEED_PATH=/app/seed/donnees-demo.json
WORKDIR /app/portail-patient-rest
COPY --from=deps /app/node_modules ./node_modules
COPY seed/donnees-demo.json /app/seed/donnees-demo.json
COPY portail-patient-rest/package.json portail-patient-rest/openapi.yaml ./
COPY portail-patient-rest/db ./db
COPY portail-patient-rest/src ./src
USER node
EXPOSE 8082
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 CMD wget -qO- http://127.0.0.1:8082/health >/dev/null || exit 1
CMD ["node", "src/server.js"]
