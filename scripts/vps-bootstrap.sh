#!/usr/bin/env bash
# Przygotowanie świeżego VPS (Ubuntu 24.04 LTS) pod Iskrę.
# Uruchom jako root:  bash vps-bootstrap.sh NAZWA_UZYTKOWNIKA
#
# Co robi:
#  - aktualizuje system i włącza automatyczne poprawki bezpieczeństwa
#  - ustawia strefę czasową Europe/Warsaw i (przy małej ilości RAM) swap
#  - tworzy użytkownika z sudo i kopiuje mu klucze SSH roota
#  - instaluje Docker Engine + Compose z oficjalnego repozytorium Dockera
#  - konfiguruje firewall (22, 80, 443, 4443) i fail2ban
#  - wyłącza logowanie roota i hasłem przez SSH, ale TYLKO gdy nowy użytkownik ma klucz SSH
set -euo pipefail

USERNAME="${1:-}"
[ "$(id -u)" -eq 0 ] || { echo "Uruchom jako root (sudo bash $0 $USERNAME)"; exit 1; }
[ -n "$USERNAME" ] || { echo "Użycie: bash $0 NAZWA_UZYTKOWNIKA"; exit 1; }
. /etc/os-release
[ "$ID" = "ubuntu" ] || echo "Uwaga: skrypt testowany na Ubuntu, wykryto $ID $VERSION_ID"

step() { echo; echo "==> $*"; }
export DEBIAN_FRONTEND=noninteractive

step "Aktualizacja systemu"
apt-get update -q
apt-get -y -q upgrade
apt-get -y -q install ca-certificates curl git ufw fail2ban unattended-upgrades htop
dpkg-reconfigure -f noninteractive unattended-upgrades

step "Strefa czasowa"
timedatectl set-timezone Europe/Warsaw || true

step "Swap (gdy RAM < 4 GB i brak swapu)"
MEM_MB=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
if [ "$MEM_MB" -lt 4000 ] && ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo "Dodano 2 GB swapu"
else
  echo "Pominięto (RAM: ${MEM_MB} MB)"
fi

step "Użytkownik $USERNAME"
if ! id "$USERNAME" >/dev/null 2>&1; then
  adduser --disabled-password --gecos "" "$USERNAME"
  echo "Ustaw hasło dla $USERNAME (będzie potrzebne do sudo):"
  passwd "$USERNAME"
fi
usermod -aG sudo "$USERNAME"
HOME_DIR=$(getent passwd "$USERNAME" | cut -d: -f6)
if [ -s /root/.ssh/authorized_keys ] && [ ! -s "$HOME_DIR/.ssh/authorized_keys" ]; then
  install -d -m 700 -o "$USERNAME" -g "$USERNAME" "$HOME_DIR/.ssh"
  install -m 600 -o "$USERNAME" -g "$USERNAME" /root/.ssh/authorized_keys "$HOME_DIR/.ssh/authorized_keys"
  echo "Skopiowano klucze SSH roota do $USERNAME"
fi

step "Docker Engine + Compose"
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  cat > /etc/apt/sources.list.d/docker.sources <<SRC
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: ${UBUNTU_CODENAME:-$VERSION_CODENAME}
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
SRC
  apt-get update -q
  apt-get -y -q install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
usermod -aG docker "$USERNAME"
# Rotacja logów kontenerów, żeby nie zapchały dysku
if [ ! -f /etc/docker/daemon.json ]; then
  echo '{ "log-driver": "json-file", "log-opts": { "max-size": "20m", "max-file": "3" } }' > /etc/docker/daemon.json
  systemctl restart docker
fi
docker --version && docker compose version

step "Firewall (ufw)"
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp comment 'HTTP (certyfikat)'
ufw allow 443/tcp comment 'HTTPS aplikacja'
ufw allow 4443/tcp comment 'Tesla Fleet Telemetry'
ufw --force enable
ufw status verbose

step "fail2ban (ochrona SSH przed zgadywaniem haseł)"
cat > /etc/fail2ban/jail.d/sshd.local <<'F2B'
[sshd]
enabled = true
maxretry = 5
bantime = 1h
F2B
systemctl enable --now fail2ban
systemctl restart fail2ban

step "Utwardzenie SSH"
if [ -s "$HOME_DIR/.ssh/authorized_keys" ]; then
  # 01-: sshd bierze pierwszą napotkaną wartość, a obrazy chmurowe mają 50-cloud-init.conf z włączonym hasłem
  rm -f /etc/ssh/sshd_config.d/99-iskra.conf
  cat > /etc/ssh/sshd_config.d/01-iskra.conf <<'SSHD'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
SSHD
  sshd -t
  systemctl restart ssh
  echo "Logowanie roota i hasłem wyłączone. Loguj się: ssh $USERNAME@$(hostname -I | awk '{print $1}')"
else
  echo "UWAGA: $USERNAME nie ma klucza SSH – NIE wyłączam logowania hasłem."
  echo "Dodaj klucz (ssh-copy-id $USERNAME@IP z Twojego komputera) i uruchom skrypt ponownie."
fi

echo
echo "Gotowe. NIE zamykaj tej sesji, dopóki w drugim oknie nie zalogujesz się jako $USERNAME."
