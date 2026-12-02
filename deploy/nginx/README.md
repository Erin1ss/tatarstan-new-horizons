# HTTPS route API

The production Node process listens only on `127.0.0.1:4387` and serves only
`/api/status` and `/api/route`; all site files live on GitHub Pages. The planner
uses `https://ervietpasta.top/tatarstan-new-horizons-api/`, which is proxied by
the existing HTTPS virtual host to that local process. Include
`tatarstan-api-location.conf` inside that virtual host's `server {}` block.
`install-tatarstan-api.sh` installs the location, backs up the virtual host,
validates Nginx, and reloads it with rollback on a configuration error.

The legacy HTTP vhost for `194.226.121.243` now redirects to GitHub Pages.
`disable-tatarstan-ip-site.sh` installs `tatarstan-ip-redirect.conf`, backs up
the existing vhost, checks Nginx configuration, and rolls back if validation
or reload fails. The `ervietpasta.top` virtual host is not changed by this step.

The application returns CORS headers only for `https://erin1ss.github.io` and
continues to enforce its request limits. Keep `GROQ_API_KEY` in the server's
untracked `.env`; never add it to GitHub Actions, HTML, or browser code.
