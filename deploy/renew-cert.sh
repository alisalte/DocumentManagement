#!/bin/bash
# Renews the Let's Encrypt cert and reloads nginx in dms-web-1.
set -euo pipefail
cd /home/alisalte/DocumentManagement/deploy
docker run --rm -p 80:80 -v "$PWD/certs:/etc/letsencrypt" certbot/certbot renew --non-interactive
docker run --rm -v "$PWD/certs:/etc/letsencrypt:ro" -v "$PWD/certs-web:/out" alpine sh -c 'cp /etc/letsencrypt/live/62-60-166-71.nip.io/fullchain.pem /out/ && cp /etc/letsencrypt/live/62-60-166-71.nip.io/privkey.pem /out/ && chmod 644 /out/fullchain.pem /out/privkey.pem'
docker exec dms-web-1 nginx -s reload
