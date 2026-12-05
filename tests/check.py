"""بررسی بعد از ساخت. فقط Python 3.

اول خودش build.py را اجرا می‌کند تا روی خروجی کهنه سبز نشود، بعد این‌ها را چک می‌کند:
لندینگ به دادهٔ فید وابسته نباشد، فید صفحه‌بندی داشته باشد، تگ‌های OG/Twitter/فاوآیکون،
لینک قوانین، ناوبری پایین موبایل، sitemap/robots، نبودن مسیر داخلی سرور در صفحه‌های عمومی
و قواعد داده (بدون لینک افیلیت، لینک غیرفعال برای کانال‌های کرک‌شده).
"""
import re
import shutil
import struct
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
if "--no-build" not in sys.argv:
    subprocess.run([sys.executable, str(root / "build.py")], cwd=root, check=True, stdout=subprocess.DEVNULL)

landing = (root / "index.html").read_text(encoding="utf-8")
feed = (root / "everything-for-free.html").read_text(encoding="utf-8")
rules = (root / "rules.html").read_text(encoding="utf-8")
app = (root / "src" / "feed-app.js").read_text(encoding="utf-8")
feed_tpl = (root / "src" / "feed-template.html").read_text(encoding="utf-8")
landing_tpl = (root / "src" / "landing-template.html").read_text(encoding="utf-8")
src = (root / "src" / "build_landing.py").read_text(encoding="utf-8")
raw = (root / "data" / "free-providers-raw.md").read_text(encoding="utf-8")
SITE = "https://everything4free.dpdns.org"

# ---- لندینگ مستقل از داده ----
assert "rows.json" not in src and "free-providers-raw" not in src, "build_landing نباید داده فید را بخواند"
assert not re.search(r"#/post/|#/c/\d|favicons", landing), "لندینگ نباید به پست یا لوگوی سرویس خاصی لینک بدهد"
body = re.sub(r"<style.*?</style>|<script.*?</script>|<svg.*?</svg>", "", landing, flags=re.S)
assert not re.search(r"[۰-۹]{2,}|\d{3,}", re.sub(r"<[^>]+>", "", body)), "عدد ثابت از آرشیو در متن لندینگ"

# ---- فید: صفحه‌بندی و کار علی روی اکانت (دست نخورد) ----
assert "const PAGE = 20" in feed and "function pagerHTML" in feed
assert 'data-act="new-acc"' not in feed, "دکمهٔ حساب تازه نباید در دیالوگ حساب باشد"
assert "function syncLocalAccount" in feed and "x.srv === u.id" in feed, "هویت محلی باید با id کاربر سرور کلید بخورد"
assert "case 'logout':" in feed and "keepalive:true" in feed, "خروج باید بدون انتظار برای شبکه UI را عوض کند"
for page in (landing, feed):
    assert "{{" not in page and "/*__" not in page

# ---- آیتم ۵: OG / Twitter / فاوآیکون / canonical ----
def head(html):
    return html[: html.index("</head>")]
for name, page, url in (("landing", landing, SITE + "/"), ("feed", feed, SITE + "/everything-for-free.html"),
                        ("rules", rules, SITE + "/rules.html")):
    h = head(page)
    assert f'<meta property="og:url" content="{url}">' in h, f"{name}: og:url باید {url} باشد"
    assert f'<link rel="canonical" href="{url}">' in h, f"{name}: canonical"
    assert f'<meta property="og:image" content="{SITE}/logo/eff-og.png">' in h, f"{name}: og:image"
    assert 'name="twitter:card" content="summary_large_image"' in h, f"{name}: twitter:card"
    assert h.count('rel="icon"') == 1 and 'href="/logo/eff-logo.svg"' in h, f"{name}: دقیقاً یک فاوآیکون فایلی"
    assert "data:image/svg+xml" not in h, f"{name}: فاوآیکون inline قدیمی نباید بماند"
    for tag in re.findall(r'<meta (?:property|name)="((?:og|twitter):[a-z:_]+)"', h):
        assert h.count(f'"{tag}"') == 1, f"{name}: تگ تکراری {tag}"
for name, page in (("landing", landing), ("feed", feed)):
    h = head(page)
    for tag in ("og:image:width", "og:image:height", "twitter:title", "twitter:description", "twitter:image"):
        assert f'"{tag}"' in h, f"{name}: {tag} نیست"
og = (root / "logo" / "eff-og.png").read_bytes()
assert og[:8] == b"\x89PNG\r\n\x1a\n" and struct.unpack(">II", og[16:24]) == (1200, 630), "eff-og.png باید PNG ۱۲۰۰×۶۳۰ باشد"
for f in ("logo/eff-logo.svg", "logo/eff-logo.png"):
    assert (root / f).is_file(), f

# ---- robots / sitemap ----
robots = (root / "robots.txt").read_text(encoding="utf-8")
sitemap = (root / "sitemap.xml").read_text(encoding="utf-8")
assert f"Sitemap: {SITE}/sitemap.xml" in robots
for u in ("/", "/everything-for-free.html", "/rules.html"):
    assert f"<loc>{SITE}{u}</loc>" in sitemap, f"sitemap: {u}"
import xml.dom.minidom
xml.dom.minidom.parseString(sitemap.encode("utf-8"))

# ---- آیتم ۷: لینک قوانین از لندینگ و فید ----
assert 'href="/rules.html"' in landing, "لینک قوانین در فوتر لندینگ"
assert feed.count('href="/rules.html"') >= 3, "لینک قوانین در سایدبار، دیالوگ پست و فوتر/موبایل فید"
assert not re.search(r'<script[^>]+src="https?://|<link[^>]+rel="(?:stylesheet|preconnect|preload|dns-prefetch)"[^>]*href="https?://|<img[^>]+src="https?://|url\(\s*["\']?https?://', rules), \
    "rules.html نباید وابستگی بیرونی داشته باشد"

# ---- آیتم ۱۰: ناوبری پایین موبایل + دسترسی موبایل به مسیرهای سایدبار ----
nav = re.search(r'<nav class="bottom-nav".*?</nav>', feed_tpl, re.S).group(0)
navs = re.findall(r'data-nav="([a-z]+)"', nav)
assert navs == ["feed", "topics", "saved", "me"], navs
assert 'data-act="compose"' in nav
route_navs = set(re.findall(r"setNav\('([a-z]+)'\)", app)) | set(re.findall(r"nav:'([a-z]+)'", app)) | {"feed", "following"}
for n in navs:
    assert n in route_navs, f"data-nav={n} هیچ‌وقت فعال نمی‌شود"
for ic in re.findall(r'data-ic="([a-z]+)"', nav):
    assert re.search(r"^\s+%s:'" % ic, app, re.M), f"آیکون {ic} در IC نیست"
assert "--accent-bg:" in feed_tpl.split('[data-theme="dark"]')[0] and "--accent-bg:" in feed_tpl.split('[data-theme="dark"]')[1]
assert 'class="m-links"' in app and all(h in app for h in ('href="#/following"', 'href="#/top"', 'href="#/sources"')), \
    "در موبایل باید راهی به دنبال‌شده‌ها/برترین‌ها/منبع‌ها باشد"
for ic in re.findall(r"icon\('([a-z]+)'\)", app):
    assert re.search(r"^\s+%s:'" % ic, app, re.M), f"آیکون {ic} در IC نیست"

# ---- نشت اطلاعات داخلی در صفحه‌های عمومی ----
for name, page in (("landing", landing), ("feed", feed), ("rules", rules)):
    for bad in ("/var/lib/", "/etc/eff.env", "eff.db", "18.189.144.65", "/home/ubuntu", "EFF_SESSION_SECRET"):
        assert bad not in page, f"{name}: مسیر/اطلاعات داخلی سرور «{bad}» در صفحهٔ عمومی"

# ---- داده ----
assert not re.search(r"https?://\S*(?:/affiliates?/|[?&]ref=|/referral/)", raw), "لینک افیلیت/رفرال پنهان در داده"
assert "⚠️ —" not in raw, "هشدار خالی «⚠️ —» در داده"
rows = __import__("json").loads((root / "src" / "rows.json").read_text(encoding="utf-8"))
blocked = [r for r in rows if r[10] == 1]
assert blocked and all(r[7] == 2 for r in blocked), "فقط ردیف‌های ردشده می‌توانند لینک غیرفعال داشته باشند"
assert "function visitHTML" in app and "p.blocked" in app
fly = next(r for r in rows if r[0] == "Fly.io")
assert fly[7] != 0, "Fly.io نباید «تایید» بگیرد؛ توضیحش می‌گوید Free دائمی ندارد"
assert "toast('منتشر شد')" not in app, "پیام انتشار نباید اثر عمومی را تلقین کند"

# ---- نحو جاوااسکریپت (اگر node نصب باشد) ----
node = shutil.which("node")
if node:
    js = re.search(r"<script>\s*'use strict';.*?</script>", feed, re.S)
    if js:
        tmp = root / "src" / ".check-app.js"
        tmp.write_text(js.group(0)[len("<script>"):-len("</script>")], encoding="utf-8")
        try:
            subprocess.run([node, "--check", str(tmp)], check=True)
        finally:
            tmp.unlink()

print("OK: build fresh; landing data-independent; feed paginated (20/page); OG/Twitter/favicon, rules links, "
      "mobile nav, sitemap, no internal paths, data rules checked.")
