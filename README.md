# Clothing Shop Website

Full-stack clothing shop and wholesale management website built with Python, SQLite, HTML, CSS, and JavaScript.

## Features

- Customer storefront with product search, category filter, stock status, and wholesale order form
- Admin dashboard with product entry, stock entry/exit, inactive product action, and shop profile edit
- Employee management and expense/account tracking
- Orders list with status updates
- SQLite database stored in `data/shop.db`
- Uploaded product photos stored in `static/uploads`
- Single Python backend with API routing

## Run On Windows

```powershell
cd D:\ClothingShopWebsite
python app.py
```

Or double-click:

```text
run_windows.bat
```

Open:

```text
http://127.0.0.1:8000
```

Default admin PIN:

```text
1234
```

For a safer PIN:

```powershell
$env:SHOP_ADMIN_PIN="change-this-pin"
python app.py
```

## Database

The database is created automatically on first run:

```text
data/shop.db
```

Do not delete `data/shop.db` if you want to keep your products, orders, employees, and account data.

## Deployment

This project uses only Python standard library, so it can run on a VPS or Windows server directly.

For production:

- Set `SHOP_ADMIN_PIN`
- Keep regular backup of `data/shop.db`
- Put the app behind a reverse proxy such as Nginx or IIS ARR
- Use HTTPS on your domain

## Important

This is a local business management starter app. For real payment gateway, OTP login, GST invoices, and multi-user security, add proper authentication and payment provider integration before public launch.
