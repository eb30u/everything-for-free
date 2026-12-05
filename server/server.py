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
import socket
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

BIO_MAX = 160          # same limit for signup and profile edit (F-5)
SESSIONS_PER_USER = 10  # oldest active sessions beyond this are dropped (F-9)
SOCKET_TIMEOUT = 10     # seconds; a half-sent body can't hold a thread forever (F-10)
CTRL_RE = re.compile(r"[\x00-\x1f\x7f]")

# Rate limits per IP: 5 / 60 s for login and signup; 60 / 60 s for every API
# request as a gentle global limit (F-8).
RLIMIT = 5
RLIMIT_ALL = 60
RWINDOW = 60.0
_rl = {}
_rl_lock = threading.Lock()
_rl_sweep = [0.0]


def rl_allow(ip, key, limit=RLIMIT):
    now = time.monotonic()
    k = (ip, key)
    with _rl_lock:
        # Drop keys whose window is empty so the dict can't grow forever (F-6).
        if now - _rl_sweep[0] > RWINDOW:
            for kk in [kk for kk, v in _rl.items() if not v or now - v[-1] >= RWINDOW]:
                del _rl[kk]
            _rl_sweep[0] = now
        ts = [t for t in _rl.get(k, []) if now - t < RWINDOW]
        if len(ts) >= limit:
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
    return bcrypt.hashpw(digest, bcrypt.gensalt(rounds=12)).decode()


def _pw_check(password, stored):
    if not isinstance(password, str) or not isinstance(stored, str):
        return False  # e.g. {"password": 123} must be a clean 401, not a crash (F-3)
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
            (_sid(token), user_id, now_iso(), exp.isoformat(timespec="seconds"), ip, ua[:300]),
        )
        DB.execute(
            "DELETE FROM sessions WHERE user_id = ? AND id NOT IN ("
            " SELECT id FROM sessions WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?)",
            (user_id, user_id, SESSIONS_PER_USER),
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


def _text(body, key):
    """Strings only: {"name": 123} is rejected instead of silently becoming "123"."""
    v = body.get(key)
    if v is None:
        return ""
    if not isinstance(v, str):
        return None
    return v.strip()


def validate_signup(body):
    name = _text(body, "name")
    handle = _text(body, "handle")
    password = body.get("password") or ""
    bio = _text(body, "bio")
    if name is None or handle is None or bio is None:
        return None, ("name" if name is None else "handle" if handle is None else "bio", "مقدار نامعتبر است.")
    if CTRL_RE.search(name) or CTRL_RE.search(bio):
        return None, ("name" if CTRL_RE.search(name) else "bio", "نویسهٔ کنترلی (مثل خط جدید) مجاز نیست.")
    if not name or len(name) > 40:
        return None, ("name", "نام نمایشی باید ۱ تا ۴۰ نویسه باشد.")
    if not HANDLE_RE.match(handle):
        return None, ("handle", "نام کاربری فقط حرف انگلیسی، عدد یا _، بین ۳ تا ۱۵ نویسه.")
    if handle.lower() in RESERVED:
        return None, ("handle", "این نام کاربری رزرو شده است.")
    if not isinstance(password, str) or not (8 <= len(password) <= 128):
        return None, ("password", "گذرواژه باید حداقل ۸ نویسه باشد.")
    if len(bio) > BIO_MAX:
        return None, ("bio", "درباره حداکثر ۱۶۰ نویسه.")
    return {"name": name, "handle": handle, "password": password, "bio": bio}, None


def validate_profile(body):
    name = _text(body, "name")
    bio = _text(body, "bio")
    if name is None or bio is None:
        return None, ("name" if name is None else "bio", "مقدار نامعتبر است.")
    if CTRL_RE.search(name) or CTRL_RE.search(bio):
        return None, ("name" if CTRL_RE.search(name) else "bio", "نویسهٔ کنترلی (مثل خط جدید) مجاز نیست.")
    if not name or len(name) > 40:
        return None, ("name", "نام نمایشی باید ۱ تا ۴۰ نویسه باشد.")
    if len(bio) > BIO_MAX:
        return None, ("bio", "درباره حداکثر ۱۶۰ نویسه.")
    return {"name": name, "bio": bio}, None


class Handler(BaseHTTPRequestHandler):
    # HTTP/1.0: no keep-alive. Caddy opens a fresh connection per request, which
    # avoids the BaseHTTPRequestHandler keep-alive races (spurious 400s seen
    # with pooled proxy connections). Auth traffic is low-volume; fine.
    protocol_version = "HTTP/1.0"
    timeout = SOCKET_TIMEOUT          # F-10: StreamRequestHandler sets this on the socket
    def version_string(self):  # F-12: no "BaseHTTP/0.6 Python/3.x" banner
        return "eff-api"

    def log_message(self, fmt, *args):
        # One line per request into stderr (journald), with the real client IP.
        print(f"{self.client_ip()} {fmt % args}", flush=True)

    def client_ip(self):
        # Behind Caddy (localhost peer) the real client IP is X-Forwarded-For.
        # Caddy >= 2.5 ignores a client-sent X-Forwarded-For and sets its own;
        # if it ever appended instead, the LAST value is the one Caddy added,
        # so take that one — never the first, which a client controls (F-2).
        if self.client_address[0] in ("127.0.0.1", "::1"):
            xff = self.headers.get("X-Forwarded-For")
            if xff:
                last = xff.split(",")[-1].strip()
                if last:
                    return last
        return self.client_address[0]

    def handle_one_request(self):
        # Any unexpected error (DB locked, bcrypt, bug) becomes a JSON 500
        # instead of a dropped connection (F-44). Socket timeouts just close.
        try:
            super().handle_one_request()
        except (socket.timeout, TimeoutError, ConnectionError):
            self.close_connection = True
        except Exception as e:  # noqa: BLE001
            print(f"ERROR {type(e).__name__}: {e}", flush=True)
            try:
                self.send_json(500, {"error": "server_error"})
            except Exception:
                pass
            self.close_connection = True

    def too_many(self):
        body = {"error": "too_many", "message": "تعداد تلاش‌ها زیاد شد؛ یک دقیقه صبر کن."}
        return self.send_json(429, body, extra_headers={"Retry-After": str(int(RWINDOW))})  # F-7

    def global_limit_ok(self):
        return rl_allow(self.client_ip(), "*", RLIMIT_ALL)

    # ---- helpers ----
    def send_json(self, status, obj, cookies=None, extra_headers=None):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        for k, v in (extra_headers or {}).items():
            self.send_header(k, v)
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
        if path != "/api/health" and not self.global_limit_ok():
            return self.too_many()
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
        if path not in ("/api/auth/signup", "/api/auth/login", "/api/auth/logout"):
            return self.send_json(404, {"error": "not_found"})  # 404 before the Origin check
        if not self.origin_ok():
            return self.send_json(403, {"error": "forbidden"})
        if not self.global_limit_ok():
            return self.too_many()
        ip = self.client_ip()
        if path == "/api/auth/signup":
            if not rl_allow(ip, "signup"):
                return self.too_many()
            body = self.read_json()
            if body is None:
                return self.send_json(400, {"error": "bad_json"})
            data, err = validate_signup(body)
            if err:
                return self.send_json(400, {"error": "validation", "field": err[0], "message": err[1]})
            pw_hash = _pw_hash(data["password"])  # ~250 ms; outside the DB lock (F-4)
            with _db_lock:
                try:
                    cur = DB.execute(
                        "INSERT INTO users(handle, name, bio, password_hash, created_at)"
                        " VALUES(?,?,?,?,?)",
                        (data["handle"], data["name"], data["bio"],
                         pw_hash, now_iso()),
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
                return self.too_many()
            body = self.read_json()
            if body is None:
                return self.send_json(400, {"error": "bad_json"})
            handle = body.get("handle")
            password = body.get("password")
            if not isinstance(handle, str) or not isinstance(password, str):  # F-3
                return self.send_json(400, {"error": "validation", "field": "password",
                                            "message": "نام کاربری و گذرواژه باید متن باشند."})
            handle = handle.strip()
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
        if not self.global_limit_ok():
            return self.too_many()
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

    # F-11: other methods get JSON, not Python's default HTML 501 page.
    def _method_not_allowed(self):
        path = urlparse(self.path).path
        allow = {"/api/health": "GET", "/api/auth/me": "GET, PATCH",
                 "/api/auth/signup": "POST", "/api/auth/login": "POST", "/api/auth/logout": "POST"}
        if path not in allow:
            return self.send_json(404, {"error": "not_found"})
        return self.send_json(405, {"error": "method_not_allowed"}, extra_headers={"Allow": allow[path]})

    do_PUT = do_DELETE = do_OPTIONS = do_TRACE = do_CONNECT = _method_not_allowed

    def do_HEAD(self):
        # Same status/headers as GET would give for health; no body.
        path = urlparse(self.path).path
        self.send_response(200 if path == "/api/health" else 404)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", "0")
        self.end_headers()


if __name__ == "__main__":
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    srv.daemon_threads = True
    print(f"eff-api listening on {HOST}:{PORT}, db={DB_PATH}", flush=True)
    srv.serve_forever()
