# Backend (phase 1: accounts only)

Small Python auth API: `server.py` (stdlib + bcrypt, SQLite). It runs on the
server only — never commit the database or the session secret.

## Layout on the server (پل مولب)

- Code: `/opt/eff-api/server.py` (deployed copy of this file)
- Service: `eff-api.service` → `/etc/systemd/system/eff-api.service`
- DB: `/var/lib/eff/eff.db` (systemd `StateDirectory=eff`, owned by www-data)
- Secret: `/etc/eff.env` — `EFF_SESSION_SECRET=<hex>` (root:www-data, 640)
- Listen: `127.0.0.1:8471` only; Caddy reverse-proxies `/api/*` to it.

## Caddy (add inside the `everything4free.dpdns.org` block)

```caddy
handle /api/* {
    reverse_proxy 127.0.0.1:8471
}
handle {
    root * /var/www/everything-for-free
    file_server
}
encode gzip
```

## API (JSON, same-origin only)

- `GET  /api/health` — `{"ok": true}`
- `POST /api/auth/signup` — `{name, handle, password, bio?}` → 201 `{user}` + cookie
- `POST /api/auth/login` — `{handle, password}` → 200 `{user}` + cookie
- `POST /api/auth/logout` — 200, clears cookie + session
- `GET  /api/auth/me` — 200 `{user}` or 401
- `PATCH /api/auth/me` — `{name?, bio?}` → 200 `{user}` (handle cannot change)

Sessions: 30-day `eff_session` cookie (HttpOnly, Secure, SameSite=Lax).
Passwords: SHA-256 pre-hash + bcrypt. Login/signup rate-limited to 5/min/IP.
Handles: `^[A-Za-z0-9_]{3,15}$`, unique case-insensitive, reserved:
`sys, deleted, admin, root, support, everythingforfree, eff, moderator,
mod, system, official`.

## Operate

```sh
sudo systemctl status eff-api
sudo journalctl -u eff-api -n 50 --no-pager
sudo systemctl restart eff-api
curl -s http://127.0.0.1:8471/api/health
```

Back up `/var/lib/eff/eff.db` (SQLite) — it holds all accounts. Never put it
or `/etc/eff.env` in git.
