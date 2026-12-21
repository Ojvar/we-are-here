#!/usr/bin/env bash
set -euo pipefail

# Build production images, prove production mock-adapter refusal, then start the
# same images with a documented non-production runtime so health, Swagger, admin,
# and SIGTERM can be observed without live third-party credentials.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
API_IMAGE="${API_IMAGE:-wearehere-api:rc}"
ADMIN_IMAGE="${ADMIN_IMAGE:-wearehere-admin:rc}"
API_NAME="${API_NAME:-wearehere-api-rc}"
ADMIN_NAME="${ADMIN_NAME:-wearehere-admin-rc}"
PROD_NAME="${PROD_NAME:-wearehere-api-prod-boot}"

: "${DATABASE_URL:?DATABASE_URL is required}"
: "${REDIS_URL:?REDIS_URL is required}"

cd "${ROOT_DIR}"
docker build -f apps/api/Dockerfile -t "${API_IMAGE}" .
docker build -f apps/admin/Dockerfile -t "${ADMIN_IMAGE}" .

docker rm -f "${API_NAME}" "${ADMIN_NAME}" "${PROD_NAME}" >/dev/null 2>&1 || true

echo "=== production boot refusal check ==="
set +e
docker run --name "${PROD_NAME}" --network host \
  -e NODE_ENV=production \
  -e PORT=3011 \
  -e LOG_LEVEL=info \
  -e DATABASE_URL="${DATABASE_URL}" \
  -e REDIS_URL="${REDIS_URL}" \
  -e CORS_ORIGINS=http://localhost:5173 \
  -e SWAGGER_ENABLED=false \
  -e APP_MARKET=BOTH \
  -e JWT_ACCESS_SECRET=prod-boot-jwt-access-secret-32chars \
  -e PAYMENT_PROVIDER=mock \
  -e PAYMENT_MOCK_CALLBACK_SECRET=prod-boot-payment-callback-secret-32 \
  -e MAP_PROVIDER=mock \
  -e RTC_PROVIDER=mock \
  -e STORAGE_PROVIDER=mock \
  -e STORAGE_MOCK_SIGNING_SECRET=prod-boot-storage-mock-signing-secret \
  "${API_IMAGE}" > /tmp/wearehere-prod-boot.log 2>&1
PROD_BOOT_EXIT=$?
set -e
echo "production_boot_exit=${PROD_BOOT_EXIT}"
tail -n 20 /tmp/wearehere-prod-boot.log || true
docker rm -f "${PROD_NAME}" >/dev/null 2>&1 || true
if [[ "${PROD_BOOT_EXIT}" -eq 0 ]]; then
  echo "Production boot unexpectedly succeeded with mock adapters" >&2
  exit 1
fi

echo "=== start production images with non-production runtime ==="
docker run -d --name "${API_NAME}" --network host \
  -e NODE_ENV=development \
  -e PORT=3012 \
  -e LOG_LEVEL=info \
  -e DATABASE_URL="${DATABASE_URL}" \
  -e REDIS_URL="${REDIS_URL}" \
  -e CORS_ORIGINS=http://localhost:8080,http://localhost:5173 \
  -e SWAGGER_ENABLED=true \
  -e APP_MARKET=BOTH \
  -e JWT_ACCESS_SECRET=container-jwt-access-secret-32chars \
  -e PAYMENT_PROVIDER=mock \
  -e PAYMENT_MOCK_CALLBACK_SECRET=container-payment-callback-secret-32 \
  -e MAP_PROVIDER=mock \
  -e RTC_PROVIDER=livekit \
  -e LIVEKIT_URL=wss://livekit.test.local \
  -e LIVEKIT_API_KEY=test-livekit-api-key \
  -e LIVEKIT_API_SECRET=test-livekit-api-secret-value-32 \
  -e STORAGE_PROVIDER=mock \
  -e STORAGE_MOCK_SIGNING_SECRET=container-storage-mock-signing-secret \
  -e VERIFICATION_PROVIDER=mock \
  -e VERIFICATION_MOCK_OUTBOX_ENABLED=false \
  "${API_IMAGE}"

docker run -d --name "${ADMIN_NAME}" -p 8088:8080 "${ADMIN_IMAGE}"

for _ in $(seq 1 40); do
  if curl -fsS http://127.0.0.1:3012/api/v1/health >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

echo "=== live HTTP checks ==="
curl -fsS -D - http://127.0.0.1:3012/api/v1/health -o /tmp/wearehere-health.json
echo
curl -fsS http://127.0.0.1:3012/api/v1/health/ready
echo
curl -fsS -o /tmp/wearehere-docs.html -w "docs_status=%{http_code}\n" http://127.0.0.1:3012/docs
curl -fsS -o /tmp/wearehere-admin.html -w "admin_status=%{http_code}\n" http://127.0.0.1:8088/
head -c 200 /tmp/wearehere-admin.html
echo

echo "=== SIGTERM graceful shutdown ==="
docker stop --timeout 15 "${API_NAME}"
docker inspect -f 'api_exit={{.State.ExitCode}} api_status={{.State.Status}}' "${API_NAME}"
docker logs "${API_NAME}" | tail -n 20
docker stop --timeout 10 "${ADMIN_NAME}"
docker inspect -f 'admin_exit={{.State.ExitCode}} admin_status={{.State.Status}}' "${ADMIN_NAME}"
echo "container_verify=ok"
