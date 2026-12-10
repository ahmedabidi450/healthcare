# Client web React (Vite) servi par nginx. Contexte de build : racine du dépôt.
#   docker build -f client-web/Dockerfile --build-arg VITE_API_URL=http://localhost:8080 -t sahalink/client-web .

# ---------- étape 1 : build de production
FROM node:22-alpine AS build
WORKDIR /app
# Certificats racine facultatifs (antivirus / proxy HTTPS en développement local, voir .certs/README.md)
COPY .certs/ /tmp/certs/
RUN if ls /tmp/certs/*.crt >/dev/null 2>&1; then cat /tmp/certs/*.crt >> /etc/ssl/certs/ca-certificates.crt; fi
ENV NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt
COPY client-web/package.json client-web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY client-web/ ./
# L'adresse de la Gateway est intégrée au build : le navigateur n'appelle qu'elle
ARG VITE_API_URL=http://localhost:8080
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

# ---------- étape 2 : nginx
FROM nginx:1.29-alpine
COPY client-web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s --retries=5 CMD wget -qO- http://127.0.0.1/sante >/dev/null || exit 1
