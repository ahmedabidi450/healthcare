"""Sonde de santé (HEALTHCHECK Docker) : protocole standard grpc.health.v1."""
import os
import sys

import grpc
from grpc_health.v1 import health_pb2, health_pb2_grpc

try:
    with grpc.insecure_channel(f"127.0.0.1:{os.getenv('GRPC_PORT', '50051')}") as canal:
        r = health_pb2_grpc.HealthStub(canal).Check(health_pb2.HealthCheckRequest(), timeout=2)
        sys.exit(0 if r.status == health_pb2.HealthCheckResponse.SERVING else 1)
except grpc.RpcError:
    sys.exit(1)
