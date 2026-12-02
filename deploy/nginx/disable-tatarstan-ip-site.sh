#!/usr/bin/env bash
set -euo pipefail

if [[ "$EUID" -ne 0 ]]; then
    echo "Run this script with sudo." >&2
    exit 1
fi

site_config=/etc/nginx/sites-available/tatarstan-new-horizons
enabled_config=/etc/nginx/sites-enabled/tatarstan-new-horizons
config_source="$(dirname "$0")/tatarstan-ip-redirect.conf"
backup_dir="/home/codexdiag/tatarstan-new-horizons-backups/$(date -u +%Y%m%d-%H%M%S)-github-pages-only"

if [[ "$(readlink -f "$enabled_config")" != "$site_config" ]]; then
    echo "The enabled Tatarstan vhost does not point to the expected config." >&2
    exit 1
fi

mkdir -p "$backup_dir"
cp -a "$site_config" "$backup_dir/tatarstan-new-horizons.nginx"
install -D -o root -g root -m 0644 "$config_source" "$site_config"

if nginx -t && systemctl reload nginx; then
    echo "Tatarstan server address now redirects to GitHub Pages."
else
    cp -a "$backup_dir/tatarstan-new-horizons.nginx" "$site_config"
    nginx -t
    systemctl reload nginx
    exit 1
fi
