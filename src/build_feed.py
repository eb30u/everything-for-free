import re, json, html, collections
from urllib.parse import urlparse

ROOT = __import__("pathlib").Path(__file__).resolve().parent.parent
SRC = str(ROOT / "data" / "free-providers-raw.md")
lines = open(SRC, encoding="utf-8").read().split("\n")

cats, items, note = [], [], ""
cur = None
for i, l in enumerate(lines, 1):
    if l.startswith("گردآوری"):
        note = l.strip()
    m = re.match(r"^## (.+?) \((\d+)\)$", l)
    if m:
        cats.append((m.group(1), int(m.group(2)))); cur = len(cats) - 1; continue
    if not l.startswith("- **"):
        continue
    m = re.match(r"^- \*\*(.+?)\*\* — (.*)$", l)
    name, rest = m.group(1), m.group(2)
    m2 = re.search(r" — منبع: (\S+) — تایید: (\d{4}-\d{2}-\d{2})$", rest)
    src, date = m2.group(1), m2.group(2)
    rest = rest[: m2.start()]
    m5 = re.match(r"^(\S+)(?: — (.*))?$", rest, re.S)
    url, body = m5.group(1), (m5.group(2) or "")
    warn = ""
    k = body.find("⚠️")
    if k >= 0:
        desc = body[:k].rstrip(" —").strip()
        warn = re.sub(r"^[—؛\s]+", "", body[k + 2:].strip())
    else:
        desc = body.strip()
    url, src = html.unescape(url), html.unescape(src)   # &amp; در فایل خام همان & است
    assert re.match(r"^https?://", url) and re.match(r"^https?://", src)
    items.append(dict(name=name, url=url, desc=desc, warn=warn, src=src, date=date, cat=cur))

# تعداد هر دسته از سربرگ «## نام (n)» خوانده می‌شود؛ عدد ثابتی در کد نیست.
assert len(items) == sum(c[1] for c in cats), f"تعداد ردیف‌ها ({len(items)}) با جمع سربرگ دسته‌ها ({sum(c[1] for c in cats)}) نمی‌خواند"
for ci, (cname, cn) in enumerate(cats):
    got = sum(1 for it in items if it["cat"] == ci)
    assert got == cn, f"دستهٔ «{cname}»: سربرگ {cn} می‌گوید ولی {got} ردیف دارد"
m_total = re.search(r"تعداد: \*\*(\d+) مورد\*\*", "\n".join(lines))
if m_total:
    assert int(m_total.group(1)) == len(items), f"سربرگ فایل {m_total.group(1)} مورد می‌گوید ولی {len(items)} ردیف هست"
CAT = [c[0] for c in cats]
EXPIRED = CAT.index("منقضی‌شده")
SELF_CATS = {CAT.index("کانال‌های تلگرام"), CAT.index("اکانت‌های شکارچی"), CAT.index("ردیاب‌ها")}

# ---------- وضعیت تایید (فقط از روی متن خود فایل) ----------
REJ = ["نرو سراغش", "در فهرست مرده‌ها"]
UNS = ["تایید نشد", "تاییدنشده", "تایید نشده", "تایید نازک", "مشکوک", "نامشخص", "تناقض", "ناپایدار",
       "پیدا نشد", "اعتماد نکن", "احتمالاً تمام", "ممکن است تمام", "زود تمام شده",
       # متن‌هایی که می‌گویند خود سرویس رایگان نیست (Fly.io، GenixNode و…)
       "Free دائمی ندارد", "روی سفارش پولی", "پولی به‌ازای توکن"]
NOT_FREE_WARN = re.compile(r"^(سرور )?رایگان نیست")  # هشداری که با «رایگان نیست» شروع می‌شود
def clause(text, kw):
    for part in re.split(r"[؛]", text):
        if kw in part:
            return part.strip()
    return kw
for it in items:
    t = it["desc"] + "؛ " + it["warn"]
    hit = next((k for k in REJ if k in t), None)
    if it["cat"] == EXPIRED:
        it["st"], it["why"] = 2, "در بایگانی جزو منقضی‌شده‌هاست"
    elif hit:
        it["st"], it["why"] = 2, clause(t, hit)
    else:
        hit = next((k for k in UNS if k in t), None)
        if hit: it["st"], it["why"] = 1, clause(t, hit)
        elif NOT_FREE_WARN.match(it["warn"]): it["st"], it["why"] = 1, clause(it["warn"], "رایگان نیست")
        elif it["desc"].startswith("ادعای"): it["st"], it["why"] = 1, "فقط ادعای خود سرویس است"
        else: it["st"], it["why"] = 0, ""

# ---------- لینک‌های غیرفعال ----------
# ردیف‌های ردشده با «نرو سراغش» (کانال‌های اکانت کرک‌شده/دزدی) فقط به‌عنوان هشدار
# می‌مانند؛ دکمهٔ «رفتن به سایت» و لینک قابل‌کلیک برایشان ساخته نمی‌شود (قوانین سایت).
for it in items:
    it["blk"] = 1 if (it["st"] == 2 and it["cat"] != EXPIRED and "نرو سراغش" in it["desc"] + "؛ " + it["warn"]) else 0

# ---------- پروفایل‌های منبع ----------
def ident(u):
    p = urlparse(u); h = (p.hostname or u).replace("www.", "")
    parts = [x for x in p.path.split("/") if x]
    if h in ("x.com", "twitter.com") and parts: return ("x", parts[0])
    if h == "t.me" and parts: return ("telegram", parts[1] if parts[0] == "s" and len(parts) > 1 else parts[0])
    return ("site", h)
def key(u):
    k, v = ident(u); return k + ":" + v.lower()

# منبع‌هایی که حداقل ۴ مورد آورده‌اند. پلتفرم‌های عمومی (گیت‌هاب، یوتیوب، اینستاگرام،
# Hugging Face، Threads، فیسبوک و…) و سایت رسمی خود سرویس‌ها (مثل azure.microsoft.com)
# حساب نمی‌شوند، چون «منبع» نیستند و پروفایل‌شان معنایی ندارد. فهرست دستی است.
PROFILES = [
    ("site:axtrivc.com", "axtrivc"), ("x:bodhieco", "bodhieco"), ("telegram:aiclub_id", "aiclub_id"),
    ("telegram:lowendtalk_new", "lowendtalk_new"), ("site:bansos.dev", "bansos"), ("site:linux.do", "linuxdo"),
    ("site:freellmapi.link", "freellmapi"), ("site:taofai.com", "taofai"), ("site:aifree.dev", "aifree"),
    ("site:perq.sh", "perq"), ("telegram:alstack", "alstack"), ("telegram:schpd", "schpd"),
    ("telegram:go4sharing", "go4sharing"), ("x:silasthorne25", "silasthorne25"), ("site:aipromonow.com", "aipromonow"),
    ("site:tokenmost.com", "tokenmost"),
]
profs = []
for pk, handle in PROFILES:
    kind, val = pk.split(":", 1)
    srcs = collections.Counter(it["src"] for it in items if key(it["src"]) == pk)
    self_it = next((it for it in items if key(it["url"]) == pk and it["cat"] in SELF_CATS), None)
    link = self_it["url"] if self_it else srcs.most_common(1)[0][0]
    real = ident(link)[1] if kind != "site" else val
    if kind != "site":
        real = next(ident(it["src"])[1] for it in items if key(it["src"]) == pk)
    name = ("@" + real) if kind != "site" else val
    profs.append(dict(key=pk, handle=handle, kind=kind, user=real if kind != "site" else "", host=val if kind == "site" else ("x.com" if kind == "x" else "t.me"),
                      name=name, link=link, bio=self_it["desc"] if self_it else ""))
pidx = {p["key"]: i for i, p in enumerate(profs)}
for it in items:
    k = key(it["src"])
    is_self = key(it["url"]) == k and it["cat"] in SELF_CATS
    it["by"] = pidx[k] if (k in pidx and not is_self) else -1
cnt = collections.Counter(it["by"] for it in items)
for i, p in enumerate(profs): p["n"] = cnt[i]

rows = [[it["name"], it["url"], it["desc"], it["warn"], 0 if it["src"] == it["url"] else it["src"], it["date"], it["cat"], it["st"], it["why"], it["by"], it["blk"]] for it in items]
prow = [[p["handle"], p["kind"], p["name"], p["user"], p["host"], p["link"], p["bio"]] for p in profs]

def js(o): return json.dumps(o, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
mark = open(str(ROOT / "logo" / "eff-logo.svg"), encoding="utf-8").read()
tpl = open(str(ROOT / "src" / "feed-template.html"), encoding="utf-8").read()
app = open(str(ROOT / "src" / "feed-app.js"), encoding="utf-8").read()
assert "</script" not in app
out = tpl.replace("/*__APP__*/", app)
out = (out.replace("/*__CATS__*/[]", js(CAT)).replace("/*__DATA__*/[]", js(rows))
          .replace("/*__PROFILES__*/[]", js(prow)).replace('/*__NOTE__*/""', js(note)))
assert "/*__" not in out
open(str(ROOT / "everything-for-free.html"), "w", encoding="utf-8").write(out)
json.dump(rows, open(str(ROOT / "src" / "rows.json"), "w", encoding="utf-8"), ensure_ascii=False)
def indirect(u):
    p = urlparse(u); h = (p.hostname or "").replace("www.", "")
    if h == "github.com" and p.path.startswith("/search"): return "github-search"
    if h in ("x.com", "twitter.com") and "/status/" in p.path: return "x-post"
    if h == "linux.do" and p.path in ("", "/"): return "linuxdo-home"
    return None
ind = collections.Counter(filter(None, (indirect(it["url"]) for it in items)))
print("indirect main links (need manual direct URL):", dict(ind), "blocked links:", sum(it["blk"] for it in items))
print("items", len(rows), "status", collections.Counter(r[7] for r in rows), "profiles", [(p["handle"], p["n"]) for p in profs], "archive", cnt[-1], "bytes", len(out.encode()))
