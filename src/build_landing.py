"""ساخت لندینگ. عمداً هیچ داده‌ای از فید نمی‌خواند: نه تعداد، نه نام سرویس، نه نمونه.
محتوای لندینگ درباره خود سایت است، پس با اضافه یا حذف شدن پست‌ها لازم نیست عوض شود."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP = "everything-for-free.html"

P = {
 'arrow':'<path d="M19 12H5M11 6l-6 6 6 6"/>',
 'plus':'<path d="M12 5v14M5 12h14"/>',
 'ext':'<path d="M14 4h6v6M20 4l-8.5 8.5M18 14v6H4V6h6"/>',
 'check':'<path d="m5 12.5 4.2 4L19 7"/>',
 'question':'<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5v.5M12 16.8v.1"/>',
 'x':'<path d="M6 6l12 12M18 6 6 18"/>',
 'flag':'<path d="M5.5 21V4M5.5 4.5h11l-2.2 4 2.2 4h-11"/>',
 'comment':'<path d="M4 5.5h16v10.5H9.5L4.5 20z"/>',
 'heart':'<path d="M12 20s-7.2-4.5-9-9.4C1.8 7.4 3.9 4.5 7.1 4.5c2 0 3.4 1.1 4.9 3 1.5-1.9 2.9-3 4.9-3 3.2 0 5.3 2.9 4.1 6.1C19.2 15.5 12 20 12 20z"/>',
 'bookmark':'<path d="M6.5 3.5h11v17l-5.5-4.2-5.5 4.2z"/>',
 'alert':'<path d="M12 3.5 2.8 19.5h18.4z"/><path d="M12 10v4.2M12 17v.1"/>',
 'link':'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
 'eye':'<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
 'refresh':'<path d="M20 11a8 8 0 0 0-14.3-4.6L4 8.5M4 4v4.5h4.5M4 13a8 8 0 0 0 14.3 4.6l1.7-2.1M20 20v-4.5h-4.5"/>',
 'shield':'<path d="M12 3.2 19.5 6v5.6c0 4.4-3.1 8-7.5 9.2-4.4-1.2-7.5-4.8-7.5-9.2V6z"/><path d="M9.5 12h5"/>',
 'key':'<circle cx="8" cy="15" r="4"/><path d="m11 12 8.5-8.5M16 7l2.5 2.5M14 9l2 2"/>',
 'device':'<rect x="3.5" y="4.5" width="17" height="11.5" rx="2"/><path d="M8.5 20h7M12 16v4"/>',
 'moon':'<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
 'sun':'<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
}
def ic(name, cls="i"): return f'<svg class="{cls}" viewBox="0 0 24 24" aria-hidden="true">{P[name]}</svg>'
MARK = ('<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="2" y="2" width="44" height="44" rx="13" style="fill:var(--accent)"/>'
        '<path d="M17.2 15.2h-5.45v17.6h5.45M11.75 24h4.4M27.7 15.2h-5.45v17.6M22.25 24h4.4M38.2 15.2h-5.45v17.6M32.75 24h4.4" '
        'style="fill:none;stroke:var(--on-accent);stroke-width:3.5"/></svg>')

tpl = (ROOT / "src" / "landing-template.html").read_text(encoding="utf-8")
out = tpl.replace("{{MARK}}", MARK).replace("{{APP}}", APP)
for name in P:
    out = out.replace("{{I_%s}}" % name.upper(), ic(name)).replace("{{P_%s}}" % name.upper(), P[name])
assert "{{" not in out, out[out.index("{{"):out.index("{{") + 40]
(ROOT / "index.html").write_text(out, encoding="utf-8")
print("landing ok", len(out.encode()), "bytes")
