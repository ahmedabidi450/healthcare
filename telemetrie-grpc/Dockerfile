# Service gRPC — Télémétrie & alertes (Python). Contexte de build : racine du dépôt.
#   docker build -f telemetrie-grpc/Dockerfile -t sahalink/telemetrie-grpc .

# ---------- étape 1 : dépendances + génération du code depuis le contrat .proto
FROM python:3.12-slim AS build
WORKDIR /build
# Certificats racine facultatifs (antivirus / proxy HTTPS en développement local, voir .certs/README.md)
COPY .certs/ /tmp/certs/
RUN if ls /tmp/certs/*.crt >/dev/null 2>&1; then cat /tmp/certs/*.crt >> /etc/ssl/certs/ca-certificates.crt; fi
ENV PIP_CERT=/etc/ssl/certs/ca-certificates.crt PIP_DISABLE_PIP_VERSION_CHECK=1 PIP_NO_CACHE_DIR=1
COPY telemetrie-grpc/requirements.txt .
RUN pip install --prefix=/install -r requirements.txt \
 && pip install grpcio-tools==1.76.0
COPY telemetrie-grpc/proto/telemetrie.proto proto/
RUN mkdir gen && python -m grpc_tools.protoc -Iproto --python_out=gen --grpc_python_out=gen proto/telemetrie.proto

# ---------- étape 2 : image d'exécution légère
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 SEED_PATH=/app/seed/donnees-demo.json GRPC_PORT=50051
WORKDIR /app/telemetrie-grpc
COPY --from=build /install /usr/local
COPY seed/donnees-demo.json /app/seed/donnees-demo.json
COPY --from=build /build/gen/ ./
COPY telemetrie-grpc/server.py telemetrie-grpc/regles.py telemetrie-grpc/anomalie.py telemetrie-grpc/capteur_simule.py telemetrie-grpc/sante.py ./
RUN useradd --system --uid 10001 sahalink
USER sahalink
EXPOSE 50051
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=5 CMD ["python", "sante.py"]
CMD ["python", "server.py"]
