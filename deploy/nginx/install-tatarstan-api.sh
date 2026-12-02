#!/usr/bin/env bash
set -euo pipefail

site_config=/etc/nginx/sites-available/ervietpasta.top
snippet_source="$(dirname "$0")/tatarstan-api-location.conf"
snippet_target=/etc/nginx/snippets/tatarstan-new-horizons-api.conf
include_line="include ${snippet_target};"
backup_dir="/home/codexdiag/tatarstan-new-horizons-backups/$(date -u +%Y%m%d-%H%M%S)-https-api"

mkdir -p "$backup_dir"
cp -a "$site_config" "$backup_dir/ervietpasta.top.nginx"
install -D -o root -g root -m 0644 "$snippet_source" "$snippet_target"

python3 - "$site_config" "$include_line" <<'PY'
from pathlib import Path
import sys

config = Path(sys.argv[1])
include_line = sys.argv[2]
source = config.read_text(encoding="utf-8")
if include_line not in source:
    marker = "    location /api/ {"
    if source.count(marker) != 1:
        raise SystemExit("Expected one HTTPS vhost API location")
    source = source.replace(marker, f"    {include_line}\n\n{marker}", 1)
    config.write_text(source, encoding="utf-8")
PY

if nginx -t; then
    systemctl reload nginx
else
    cp -a "$backup_dir/ervietpasta.top.nginx" "$site_config"
    rm -f "$snippet_target"
    exit 1
fi
