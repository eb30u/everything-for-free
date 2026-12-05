#!/usr/bin/env python3
"""ساخت مجدد صفحه فید و لندینگ از داده خام پروژه؛ فقط به Python 3 نیاز دارد."""
from pathlib import Path
import subprocess, sys
root = Path(__file__).resolve().parent
for script in (root / "src" / "build_feed.py", root / "src" / "build_landing.py"):
    subprocess.run([sys.executable, str(script)], cwd=root, check=True)
print("ساخته شد: index.html و everything-for-free.html")
