# Everything for Free

<div dir="rtl">

فهرست فارسی سرویس‌ها و ابزارهای رایگان. در فهرست جست‌وجو کنید، بر اساس دسته‌بندی جلو بروید و وضعیت گزارش‌شدهٔ هر مورد را پیش از مراجعه به سایت آن ببینید.

**[مشاهدهٔ فهرست](https://everything4free.dpdns.org/everything-for-free.html)** · [راهنمای سایت](https://everything4free.dpdns.org) · [راهنمای مشارکت](CONTRIBUTING.fa.md)

</div>

## Run locally

Open `index.html` for the introduction or `everything-for-free.html` to browse the directory. The feed is static. Sign-in and registration use the separate [account service](server/README.md).

## Update the directory

Edit the [provider list](data/free-providers-raw.md) to change entries. The [source templates](src/) control how the landing page and feed look. From the project root, build and check the generated pages with Python 3:

```bash
python3 build.py
python3 tests/check.py
```

The check rebuilds the pages before testing them. Pushing to `main` deploys the site. See the [Persian project guide](README.fa.md) for the file layout and deployment details.
