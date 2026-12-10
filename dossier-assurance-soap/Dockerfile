# Service SOAP — Dossier patient & facturation CNAM (Node.js). Contexte de build : racine du dépôt.
#   docker build -f dossier-assurance-soap/Dockerfile -t sahalink/dossier-assurance-soap .

# ---------- étape 1 : dépendances de production
FROM node:22-alpine AS deps
WORKDIR /app
# Certificats racine facultatifs (antivirus / proxy HTTPS en développement local, voir .certs/README.md)
COPY .certs/ /tmp/certs/
RUN if ls /tmp/certs/*.crt >/dev/null 2>&1; then cat /tmp/certs/*.crt >> /etc/ssl/certs/ca-certificates.crt; fi
ENV NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt
COPY dossier-assurance-soap/package.json dossier-assurance-soap/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# ---------- étape 2 : exécution
FROM node:22-alpine
ENV NODE_ENV=production PORT=8081 SEED_PATH=/app/seed/donnees-demo.json
WORKDIR /app/dossier-assurance-soap
COPY --from=deps /app/node_modules ./node_modules
COPY seed/donnees-demo.json /app/seed/donnees-demo.json
COPY dossier-assurance-soap/package.json ./
COPY dossier-assurance-soap/contrat ./contrat
COPY dossier-assurance-soap/db ./db
COPY dossier-assurance-soap/src ./src
USER node
EXPOSE 8081
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 CMD wget -qO- http://127.0.0.1:8081/health >/dev/null || exit 1
CMD ["node", "src/server.js"]
