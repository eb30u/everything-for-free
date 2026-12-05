"""بررسی ساده بعد از ساخت: لندینگ به داده فید وابسته نباشد و فید صفحه‌بندی داشته باشد. فقط Python 3."""
import re
from pathlib import Path
root = Path(__file__).resolve().parents[1]
landing = (root / "index.html").read_text(encoding="utf-8")
feed = (root / "everything-for-free.html").read_text(encoding="utf-8")
src = (root / "src" / "build_landing.py").read_text(encoding="utf-8")
assert "rows.json" not in src and "free-providers-raw" not in src, "build_landing نباید داده فید را بخواند"
assert not re.search(r"#/post/|#/c/\d|favicons", landing), "لندینگ نباید به پست یا لوگوی سرویس خاصی لینک بدهد"
body = re.sub(r"<style.*?</style>|<script.*?</script>|<svg.*?</svg>", "", landing, flags=re.S)
assert not re.search(r"[۰-۹]{2,}|\d{3,}", re.sub(r"<[^>]+>", "", body)), "عدد ثابت از آرشیو در متن لندینگ"
assert "const PAGE = 20" in feed and "function pagerHTML" in feed and "function more(" not in feed
assert 'data-act="new-acc"' not in feed, "دکمهٔ حساب تازه نباید در دیالوگ حساب باشد"
assert "function syncLocalAccount" in feed and "x.srv === u.id" in feed, "هویت محلی باید با id کاربر سرور کلید بخورد"
assert "case 'logout':" in feed and "keepalive:true" in feed, "خروج باید بدون انتظار برای شبکه UI را عوض کند"
for page in (landing, feed):
    assert "{{" not in page and "/*__" not in page
print("OK: landing is data-independent; feed is paginated (20 per page).")
