#!/bin/bash
# One-time server setup for Daff Online Radio FM: updates Ubuntu, opens the firewall, installs AzuraCast (stable).
set -e
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
apt-get update && apt-get -y upgrade && apt-get -y install curl git ufw
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 2022/tcp && ufw allow 8000:8999/tcp
ufw --force enable
mkdir -p /var/azuracast && cd /var/azuracast
curl -fsSL https://raw.githubusercontent.com/AzuraCast/AzuraCast/main/docker.sh > docker.sh
chmod a+x docker.sh
yes 'Y' | ./docker.sh setup-release || true
yes '' | ./docker.sh install || true
echo "Setup finished. Open http://$(curl -fsS4 ifconfig.me 2>/dev/null || hostname -I | cut -d' ' -f1) in your browser."
