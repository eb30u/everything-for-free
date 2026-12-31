# Everything for Free

فهرست فارسی سرویس‌های رایگان که کاربران تجربهٔ استفاده از آن‌ها را به اشتراک می‌گذارند. پیش از ثبت‌نام، تاریخ آخرین بررسی، محدودیت‌های پلن و گزارش‌های کاربران را بخوانید.

**[مشاهدهٔ فهرست](https://everything4free.dpdns.org/everything-for-free.html)** · [معرفی سایت](https://everything4free.dpdns.org/) · [راهنمای فارسی](README.fa.md) · [مشارکت](CONTRIBUTING.fa.md)

<img src="docs/images/landing.png" width="100%" alt="صفحهٔ معرفی سایت و نمونهٔ کارت سرویس با وضعیت بررسی و محدودیت‌ها">

## یک سرویس معرفی کنید

۱. نام سرویس را جست‌وجو کنید. اگر از قبل ثبت شده، تجربهٔ خودتان را به همان بحث اضافه کنید.

۲. برای معرفی تازه، [پست جدید](https://everything4free.dpdns.org/everything-for-free.html#/compose) را باز کنید. لینک رسمی، امکانات رایگان و شرایط استفاده را بنویسید.

۳. قبل از انتشار، [قوانین و حریم خصوصی](rules.html) را مرور کنید.

## Build and check

The Persian RTL site builds with Python 3. Run the checks from the repository root.

```bash
python3 build.py
python3 tests/check.py   # rebuilds first, then runs all checks
```

Pushing to `main` deploys to the live site within about 5 minutes.

## Where to edit

- `index.html` — landing page (built from `src/landing-template.html`)
- `everything-for-free.html` — the feed app (built from `src/feed-template.html`,
  `src/feed-app.js` and `data/free-providers-raw.md`)
- `rules.html` — posting rules and privacy (static)
- `server/` — small auth API (accounts only); see `server/README.md`
