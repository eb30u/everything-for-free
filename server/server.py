#!/usr/bin/env python3
"""Everything for Free — auth API (phase 1: accounts only).

Small stdlib HTTP server + bcrypt + SQLite. Listens only on 127.0.0.1:8471
behind Caddy, which reverse-proxies /api/* to it.

- DB: /var/lib/eff/eff.db (systemd StateDirectory=eff)
- Session secret: EFF_SESSION_SECRET from /etc/eff.env (root:www-data, 640).
  Sessions are random tokens; only HMAC(secret, token) is stored in the DB.
- Passwords: SHA-256 pre-hash (bcrypt 72-byte limit) + bcrypt, never plaintext.
- No secrets in this file. No CORS: same-origin only (fetch from the site),
  plus an Origin-host check on POST/PATCH.

Endpoints (JSON):
  GET  /api/health        -> {"ok": true}
  POST /api/auth/signup   {name, handle, password, bio?} -> 201 {user} + cookie
  POST /api/auth/login    {handle, password} -> 200 {user} + cookie
  POST /api/auth/logout   -> 200, clears cookie + session
  GET  /api/auth/me       -> 200 {user} or 401
  PATCH /api/auth/me      {name?, bio?} -> 200 {user} (name/bio only; handle is identity)
"""
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import time
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

import bcrypt

HOST = "127.0.0.1"
PORT = int(os.environ.get("EFF_PORT", "8471"))
DB_PATH = os.environ.get("EFF_DB", "/var/lib/eff/eff.db")
SECRET = os.environ.get("EFF_SESSION_SECRET", "")
if not SECRET:
    raise SystemExit("EFF_SESSION_SECRET is not set (see /etc/eff.env)")
SECRET_B = SECRET.encode()
COOKIE_NAME = "eff_session"
SESSION_DAYS = 30
MAX_BODY = 16 * 1024
HANDLE_RE = re.compile(r"^[A-Za-z0-9_]{3,15}$")
RESERVED = {
    "sys", "deleted", "admin", "root", "support", "everythingforfree",
    "eff", "moderator", "mod", "system", "official",
}
SITE_HOST = "everything4free.dpdns.org"

# Rate limit: 5 attempts / 60 s per IP per endpoint (login, signup).
RLIMIT = 5
RWINDOW = 60.0
_rl = {}
_rl_lock = threading.Lock()


def rl_allow(ip, key):
    now = time.monotonic()
    k = (ip, key)
    with _rl_lock:
        ts = [t for t in _rl.get(k, []) if now - t < RWINDOW]
        if len(ts) >= RLIMIT:
            _rl[k] = ts
            return False
        ts.append(now)
        _rl[k] = ts
        return True


_db_lock = threading.Lock()


def _connect():
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


DB = _connect()
with _db_lock:
    DB.execute(
        """CREATE TABLE IF NOT EXISTS users(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            handle TEXT NOT NULL UNIQUE COLLATE NOCASE,
            name TEXT NOT NULL,
            bio TEXT NOT NULL DEFAULT '',
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL)"""
    )
    DB.execute(
        """CREATE TABLE IF NOT EXISTS sessions(
            id TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id),
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            ip TEXT, user_agent TEXT)"""
    )
    DB.execute("CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)")
    DB.commit()


def now_iso():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def pub_user(row):
    return {
        "id": row["id"],
        "handle": row["handle"],
        "name": row["name"],
        "bio": row["bio"],
        "created_at": row["created_at"],
    }


def _pw_hash(password):
    digest = hashlib.sha256(password.encode("utf-8")).digest()
    return bcrypt.hashpw(digest, bcrypt.gensalt()).decode()


def _pw_check(password, stored):
    digest = hashlib.sha256(password.encode("utf-8")).digest()
    try:
        return bcrypt.checkpw(digest, stored.encode())
    except Exception:
        return False


def _sid(token):
    return hmac.new(SECRET_B, token.encode(), hashlib.sha256).hexdigest()


def new_session(user_id, ip, ua):
    token = secrets.token_urlsafe(32)
    exp = datetime.now(timezone.utc) + timedelta(days=SESSION_DAYS)
    with _db_lock:
        DB.execute("DELETE FROM sessions WHERE expires_at < ?", (now_iso(),))
        DB.execute(
            "INSERT INTO sessions(id, user_id, created_at, expires_at, ip, user_agent)"
            " VALUES(?,?,?,?,?,?)",
            (_sid(token), user_id, now_iso(), exp.isoformat(timespec="seconds"), ip, ua),
        )
        DB.commit()
    return token


def user_from_token(token):
    if not token:
        return None
    with _db_lock:
        row = DB.execute(
            "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id"
            " WHERE s.id = ? AND s.expires_at > ?",
            (_sid(token), now_iso()),
        ).fetchone()
    return pub_user(row) if row else None


def delete_session(token):
    if not token:
        return
    with _db_lock:
        DB.execute("DELETE FROM sessions WHERE id = ?", (_sid(token),))
        DB.commit()


def session_cookie(token, max_age=None):
    if max_age is None:
        max_age = SESSION_DAYS * 86400
    return (
        f"{COOKIE_NAME}={token}; Path=/; HttpOnly; Secure; "
        f"SameSite=Lax; Max-Age={max_age}"
    )


def validate_signup(body):
    name = str(body.get("name") or "").strip()
    handle = str(body.get("handle") or "").strip()
    password = body.get("password") or ""
    bio = str(body.get("bio") or "").strip()
    if not name or len(name) > 40:
        return None, ("name", "نام نمایشی باید ۱ تا ۴۰ نویسه باشد.")
    if not HANDLE_RE.match(handle):
        return None, ("handle", "نام کاربری فقط حرف انگلیسی، عدد یا _، بین ۳ تا ۱۵ نویسه.")
    if handle.lower() in RESERVED:
        return None, ("handle", "این نام کاربری رزرو شده است.")
    if not isinstance(password, str) or not (8 <= len(password) <= 128):
        return None, ("password", "گذرواژه باید حداقل ۸ نویسه باشد.")
    if len(bio) > 120:
        return None, ("bio", "درباره حداکثر ۱۲۰ نویسه.")
    return {"name": name, "handle": handle, "password": password, "bio": bio}, None


def validate_profile(body):
    name = str(body.get("name") or "").strip()
    bio = str(body.get("bio") or "").strip()
    if not name or len(name) > 40:
        return None, ("name", "نام نمایشی باید ۱ تا ۴۰ نویسه باشد.")
    if len(bio) > 160:
        return None, ("bio", "درباره حداکثر ۱۶۰ نویسه.")
    return {"name": name, "bio": bio}, None


class Handler(BaseHTTPRequestHandler):
    # HTTP/1.0: no keep-alive. Caddy opens a fresh connection per request, which
    # avoids the BaseHTTPRequestHandler keep-alive races (spurious 400s seen
    # with pooled proxy connections). Auth traffic is low-volume; fine.
    protocol_version = "HTTP/1.0"

    def log_message(self, fmt, *args):
        # One line per request into stderr (journald), standard format.
        print(f"{self.address_string()} {fmt % args}", flush=True)

    def client_ip(self):
        # Behind Caddy (localhost peer) the real client IP is X-Forwarded-For.
        # The backend only listens on 127.0.0.1, so the peer is always Caddy.
        if self.client_address[0] in ("127.0.0.1", "::1"):
            xff = self.headers.get("X-Forwarded-For")
            if xff:
                return xff.split(",")[0].strip()
        return self.client_address[0]

    # ---- helpers ----
    def send_json(self, status, obj, cookies=None):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Length", str(len(body)))
        for c in cookies or []:
            self.send_header("Set-Cookie", c)
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        try:
            ln = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            return None
        if ln <= 0 or ln > MAX_BODY:
            return None
        try:
            data = json.loads(self.rfile.read(ln).decode("utf-8"))
        except Exception:
            return None
        return data if isinstance(data, dict) else None

    def cookie_token(self):
        raw = self.headers.get("Cookie") or ""
        for part in raw.split(";"):
            part = part.strip()
            if part.startswith(COOKIE_NAME + "="):
                return part[len(COOKIE_NAME) + 1:]
        return None

    def origin_ok(self):
        origin = self.headers.get("Origin")
        if not origin:
            return True  # curl / non-browser clients send none
        try:
            return urlparse(origin).hostname == SITE_HOST
        except Exception:
            return False

    # ---- routes ----
    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/health":
            return self.send_json(200, {"ok": True})
        if path == "/api/auth/me":
            user = user_from_token(self.cookie_token())
            if not user:
                return self.send_json(401, {"error": "unauthorized"})
            return self.send_json(200, {"user": user})
        return self.send_json(404, {"error": "not_found"})

    def do_POST(self):
        path = urlparse(self.path).path
        if not self.origin_ok():
            return self.send_json(403, {"error": "forbidden"})
        ip = self.client_ip()
        if path == "/api/auth/signup":
            if not rl_allow(ip, "signup"):
                return self.send_json(429, {"error": "too_many", "message": "تعداد تلاش‌ها زیاد شد؛ یک دقیقه صبر کن."})
            body = self.read_json()
            if body is None:
                return self.send_json(400, {"error": "bad_json"})
            data, err = validate_signup(body)
            if err:
                return self.send_json(400, {"error": "validation", "field": err[0], "message": err[1]})
            with _db_lock:
                try:
                    cur = DB.execute(
                        "INSERT INTO users(handle, name, bio, password_hash, created_at)"
                        " VALUES(?,?,?,?,?)",
                        (data["handle"], data["name"], data["bio"],
                         _pw_hash(data["password"]), now_iso()),
                    )
                    DB.commit()
                except sqlite3.IntegrityError:
                    return self.send_json(409, {"error": "taken", "field": "handle",
                                                "message": "این نام کاربری گرفته شده است."})
                row = DB.execute("SELECT * FROM users WHERE id = ?", (cur.lastrowid,)).fetchone()
            token = new_session(row["id"], ip, self.headers.get("User-Agent") or "")
            return self.send_json(201, {"user": pub_user(row)}, [session_cookie(token)])
        if path == "/api/auth/login":
            if not rl_allow(ip, "login"):
                return self.send_json(429, {"error": "too_many", "message": "تعداد تلاش‌ها زیاد شد؛ یک دقیقه صبر کن."})
            body = self.read_json()
            if body is None:
                return self.send_json(400, {"error": "bad_json"})
            handle = str(body.get("handle") or "").strip()
            password = body.get("password") or ""
            with _db_lock:
                row = DB.execute(
                    "SELECT * FROM users WHERE handle = ? COLLATE NOCASE", (handle,)
                ).fetchone()
            if not row or not _pw_check(password, row["password_hash"]):
                return self.send_json(401, {"error": "invalid",
                                            "message": "نام کاربری یا گذرواژه اشتباه است."})
            token = new_session(row["id"], ip, self.headers.get("User-Agent") or "")
            return self.send_json(200, {"user": pub_user(row)}, [session_cookie(token)])
        if path == "/api/auth/logout":
            delete_session(self.cookie_token())
            return self.send_json(200, {"ok": True}, [session_cookie("", 0)])
        return self.send_json(404, {"error": "not_found"})

    def do_PATCH(self):
        path = urlparse(self.path).path
        if path != "/api/auth/me":
            return self.send_json(404, {"error": "not_found"})
        if not self.origin_ok():
            return self.send_json(403, {"error": "forbidden"})
        user = user_from_token(self.cookie_token())
        if not user:
            return self.send_json(401, {"error": "unauthorized"})
        body = self.read_json()
        if body is None:
            return self.send_json(400, {"error": "bad_json"})
        data, err = validate_profile(body)
        if err:
            return self.send_json(400, {"error": "validation", "field": err[0], "message": err[1]})
        with _db_lock:
            DB.execute("UPDATE users SET name = ?, bio = ? WHERE id = ?",
                       (data["name"], data["bio"], user["id"]))
            DB.commit()
            row = DB.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
        return self.send_json(200, {"user": pub_user(row)})


if __name__ == "__main__":
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    srv.daemon_threads = True
    print(f"eff-api listening on {HOST}:{PORT}, db={DB_PATH}", flush=True)
    srv.serve_forever()
