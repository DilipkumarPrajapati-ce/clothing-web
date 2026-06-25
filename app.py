from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse
import json
import mimetypes
import os
import shutil
import sqlite3
import uuid


BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
DATA_DIR = BASE_DIR / "data"
UPLOAD_DIR = STATIC_DIR / "uploads"
DB_PATH = DATA_DIR / "shop.db"
ADMIN_PIN = os.environ.get("SHOP_ADMIN_PIN", "1234")


def connect_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    DATA_DIR.mkdir(exist_ok=True)
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

    with connect_db() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS shop_profile (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                shop_name TEXT NOT NULL,
                tagline TEXT NOT NULL,
                owner_name TEXT NOT NULL,
                phone TEXT NOT NULL,
                email TEXT NOT NULL,
                address TEXT NOT NULL,
                logo_text TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS products (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                category TEXT NOT NULL,
                size TEXT NOT NULL,
                fabric TEXT NOT NULL,
                color TEXT NOT NULL,
                buy_price REAL NOT NULL DEFAULT 0,
                sell_price REAL NOT NULL,
                wholesale_price REAL NOT NULL,
                stock INTEGER NOT NULL DEFAULT 0,
                image_url TEXT NOT NULL,
                description TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'active',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS stock_movements (
                id TEXT PRIMARY KEY,
                product_id TEXT NOT NULL,
                movement_type TEXT NOT NULL,
                quantity INTEGER NOT NULL,
                note TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (product_id) REFERENCES products(id)
            );

            CREATE TABLE IF NOT EXISTS orders (
                id TEXT PRIMARY KEY,
                customer_name TEXT NOT NULL,
                customer_phone TEXT NOT NULL,
                product_id TEXT NOT NULL,
                quantity INTEGER NOT NULL,
                total_amount REAL NOT NULL,
                status TEXT NOT NULL DEFAULT 'new',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (product_id) REFERENCES products(id)
            );

            CREATE TABLE IF NOT EXISTS employees (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                role TEXT NOT NULL,
                phone TEXT NOT NULL,
                salary REAL NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'active',
                joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS expenses (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                amount REAL NOT NULL,
                expense_date TEXT NOT NULL DEFAULT CURRENT_DATE,
                note TEXT NOT NULL
            );
            """
        )
        conn.execute(
            """
            INSERT OR IGNORE INTO shop_profile
            (id, shop_name, tagline, owner_name, phone, email, address, logo_text)
            VALUES
            (1, 'Clothing Wholesale', 'Shirts, pants aur kapde wholesale rate par',
             'ADMIN', '+91 9328845225', 'shop@example.com',
             'Clothe Market,Ahmedabade,gujarat', 'DC')
            """
        )
        if conn.execute("SELECT COUNT(*) FROM products").fetchone()[0] == 0:
            seed_products(conn)
        if conn.execute("SELECT COUNT(*) FROM employees").fetchone()[0] == 0:
            seed_employees(conn)


def seed_products(conn):
    samples = [
        (
            "Oxford Cotton Shirt",
            "Shirts",
            "S,M, L, XL,XXL",
            "Cotton",
            "Sky Blue",
            420,
            799,
            620,
            120,
            "/static/assets/shirt.svg",
            "Daily wear aur office ke liye clean cotton shirt.",
        ),
        (
            "Premium Kurta Fabric",
            "Fabric",
            "20 meter roll",
            "Rayon",
            "Maroon",
            1400,
            2200,
            1850,
            42,
            "/static/assets/fabric.svg",
            "Boutique aur tailor shops ke liye soft kurta fabric roll.",
        ),
        (
            "Denim Casual Shirt",
            "Shirts",
            "L, XL, XXL",
            "Denim",
            "Indigo",
            510,
            999,
            760,
            75,
            "/static/assets/denim.svg",
            "Retail aur wholesale dono ke liye fast moving denim shirt.",
        ),
    ]
    for item in samples:
        conn.execute(
            """
            INSERT INTO products
            (id, name, category, size, fabric, color, buy_price, sell_price,
             wholesale_price, stock, image_url, description)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (str(uuid.uuid4()), *item),
        )


def seed_employees(conn):
    for name, role, phone, salary in [
        ("Ravi Kumar", "Sales", "+91 91111 11111", 16000),
        ("Pooja Sharma", "Inventory", "+91 92222 22222", 18000),
    ]:
        conn.execute(
            """
            INSERT INTO employees (id, name, role, phone, salary)
            VALUES (?, ?, ?, ?, ?)
            """,
            (str(uuid.uuid4()), name, role, phone, salary),
        )


class ShopHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path.startswith("/api/"):
            self.handle_api_get(path)
            return

        if path.startswith("/static/"):
            self.serve_static(path.removeprefix("/static/"))
            return

        self.serve_static("index.html")

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self.handle_api_post(parsed.path)
            return
        self.send_error(HTTPStatus.NOT_FOUND)

    def do_PUT(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self.handle_api_put(parsed.path)
            return
        self.send_error(HTTPStatus.NOT_FOUND)

    def do_DELETE(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self.handle_api_delete(parsed.path)
            return
        self.send_error(HTTPStatus.NOT_FOUND)

    def handle_api_get(self, path):
        with connect_db() as conn:
            if path == "/api/shop":
                self.json_response(dict(conn.execute("SELECT * FROM shop_profile WHERE id = 1").fetchone()))
            elif path == "/api/products":
                rows = conn.execute("SELECT * FROM products ORDER BY created_at DESC").fetchall()
                self.json_response([dict(row) for row in rows])
            elif path == "/api/dashboard":
                self.json_response(get_dashboard(conn))
            elif path == "/api/employees":
                rows = conn.execute("SELECT * FROM employees ORDER BY joined_at DESC").fetchall()
                self.json_response([dict(row) for row in rows])
            elif path == "/api/orders":
                rows = conn.execute(
                    """
                    SELECT orders.*, products.name AS product_name
                    FROM orders
                    LEFT JOIN products ON products.id = orders.product_id
                    ORDER BY orders.created_at DESC
                    """
                ).fetchall()
                self.json_response([dict(row) for row in rows])
            elif path == "/api/expenses":
                rows = conn.execute("SELECT * FROM expenses ORDER BY expense_date DESC").fetchall()
                self.json_response([dict(row) for row in rows])
            else:
                self.send_error(HTTPStatus.NOT_FOUND)

    def handle_api_post(self, path):
        if path == "/api/login":
            body = self.read_json()
            self.json_response({"ok": body.get("pin") == ADMIN_PIN})
            return

        if path == "/api/orders":
            with connect_db() as conn:
                self.create_order(conn)
            return

        if not self.is_admin():
            self.json_response({"error": "Admin PIN required"}, HTTPStatus.UNAUTHORIZED)
            return

        with connect_db() as conn:
            if path == "/api/products":
                body = self.read_json()
                product_id = str(uuid.uuid4())
                conn.execute(
                    """
                    INSERT INTO products
                    (id, name, category, size, fabric, color, buy_price, sell_price,
                     wholesale_price, stock, image_url, description, status)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        product_id,
                        body["name"],
                        body["category"],
                        body.get("size", ""),
                        body.get("fabric", ""),
                        body.get("color", ""),
                        float(body.get("buy_price") or 0),
                        float(body["sell_price"]),
                        float(body.get("wholesale_price") or body["sell_price"]),
                        int(body.get("stock") or 0),
                        body.get("image_url") or "/static/assets/shirt.svg",
                        body.get("description", ""),
                        body.get("status", "active"),
                    ),
                )
                self.json_response({"id": product_id}, HTTPStatus.CREATED)
            elif path == "/api/upload":
                self.handle_upload()
            elif path == "/api/stock":
                self.create_stock_movement(conn)
            elif path == "/api/employees":
                body = self.read_json()
                employee_id = str(uuid.uuid4())
                conn.execute(
                    """
                    INSERT INTO employees (id, name, role, phone, salary, status)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        employee_id,
                        body["name"],
                        body.get("role", ""),
                        body.get("phone", ""),
                        float(body.get("salary") or 0),
                        body.get("status", "active"),
                    ),
                )
                self.json_response({"id": employee_id}, HTTPStatus.CREATED)
            elif path == "/api/expenses":
                body = self.read_json()
                expense_id = str(uuid.uuid4())
                conn.execute(
                    """
                    INSERT INTO expenses (id, title, amount, expense_date, note)
                    VALUES (?, ?, ?, COALESCE(NULLIF(?, ''), CURRENT_DATE), ?)
                    """,
                    (
                        expense_id,
                        body["title"],
                        float(body["amount"]),
                        body.get("expense_date", ""),
                        body.get("note", ""),
                    ),
                )
                self.json_response({"id": expense_id}, HTTPStatus.CREATED)
            else:
                self.send_error(HTTPStatus.NOT_FOUND)

    def handle_api_put(self, path):
        if not self.is_admin():
            self.json_response({"error": "Admin PIN required"}, HTTPStatus.UNAUTHORIZED)
            return

        with connect_db() as conn:
            if path == "/api/shop":
                body = self.read_json()
                conn.execute(
                    """
                    UPDATE shop_profile
                    SET shop_name = ?, tagline = ?, owner_name = ?, phone = ?,
                        email = ?, address = ?, logo_text = ?
                    WHERE id = 1
                    """,
                    (
                        body["shop_name"],
                        body.get("tagline", ""),
                        body.get("owner_name", ""),
                        body.get("phone", ""),
                        body.get("email", ""),
                        body.get("address", ""),
                        body.get("logo_text", "CS")[:4],
                    ),
                )
                self.json_response({"ok": True})
            elif path.startswith("/api/orders/"):
                order_id = path.rsplit("/", 1)[-1]
                body = self.read_json()
                conn.execute("UPDATE orders SET status = ? WHERE id = ?", (body["status"], order_id))
                self.json_response({"ok": True})
            else:
                self.send_error(HTTPStatus.NOT_FOUND)

    def handle_api_delete(self, path):
        if not self.is_admin():
            self.json_response({"error": "Admin PIN required"}, HTTPStatus.UNAUTHORIZED)
            return

        product_prefix = "/api/products/"
        employee_prefix = "/api/employees/"
        with connect_db() as conn:
            if path.startswith(product_prefix):
                conn.execute("UPDATE products SET status = 'inactive' WHERE id = ?", (path.removeprefix(product_prefix),))
                self.json_response({"ok": True})
            elif path.startswith(employee_prefix):
                conn.execute("UPDATE employees SET status = 'inactive' WHERE id = ?", (path.removeprefix(employee_prefix),))
                self.json_response({"ok": True})
            else:
                self.send_error(HTTPStatus.NOT_FOUND)

    def create_stock_movement(self, conn):
        body = self.read_json()
        product_id = body["product_id"]
        quantity = int(body["quantity"])
        movement_type = body["movement_type"]
        if movement_type == "exit":
            quantity = -abs(quantity)
        else:
            quantity = abs(quantity)

        movement_id = str(uuid.uuid4())
        conn.execute(
            """
            INSERT INTO stock_movements (id, product_id, movement_type, quantity, note)
            VALUES (?, ?, ?, ?, ?)
            """,
            (movement_id, product_id, movement_type, quantity, body.get("note", "")),
        )
        conn.execute("UPDATE products SET stock = stock + ? WHERE id = ?", (quantity, product_id))
        self.json_response({"id": movement_id}, HTTPStatus.CREATED)

    def create_order(self, conn):
        body = self.read_json()
        product = conn.execute("SELECT * FROM products WHERE id = ?", (body["product_id"],)).fetchone()
        if not product:
            self.json_response({"error": "Product not found"}, HTTPStatus.NOT_FOUND)
            return

        quantity = int(body["quantity"])
        total = quantity * float(product["wholesale_price"])
        order_id = str(uuid.uuid4())
        conn.execute(
            """
            INSERT INTO orders (id, customer_name, customer_phone, product_id, quantity, total_amount)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (order_id, body["customer_name"], body.get("customer_phone", ""), product["id"], quantity, total),
        )
        conn.execute("UPDATE products SET stock = stock - ? WHERE id = ?", (quantity, product["id"]))
        self.json_response({"id": order_id, "total_amount": total}, HTTPStatus.CREATED)

    def handle_upload(self):
        content_length = int(self.headers.get("Content-Length", "0"))
        content_type = self.headers.get("Content-Type", "")
        if content_length > 4 * 1024 * 1024:
            self.json_response({"error": "Image max size is 4 MB"}, HTTPStatus.BAD_REQUEST)
            return
        if "application/octet-stream" not in content_type and not content_type.startswith("image/"):
            self.json_response({"error": "Upload image binary only"}, HTTPStatus.BAD_REQUEST)
            return

        extension = self.headers.get("X-File-Extension", ".jpg").lower()
        if extension not in [".jpg", ".jpeg", ".png", ".webp", ".gif", ".svg"]:
            extension = ".jpg"
        filename = f"{uuid.uuid4()}{extension}"
        target = UPLOAD_DIR / filename
        with target.open("wb") as file:
            file.write(self.rfile.read(content_length))
        self.json_response({"image_url": f"/static/uploads/{filename}"}, HTTPStatus.CREATED)

    def read_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length == 0:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def is_admin(self):
        return self.headers.get("X-Admin-Pin") == ADMIN_PIN

    def serve_static(self, relative_path):
        target = (STATIC_DIR / relative_path).resolve()
        if not str(target).startswith(str(STATIC_DIR.resolve())) or not target.exists():
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        content_type = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.end_headers()
        with target.open("rb") as file:
            shutil.copyfileobj(file, self.wfile)

    def json_response(self, data, status=HTTPStatus.OK):
        payload = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


def get_dashboard(conn):
    products = conn.execute("SELECT COUNT(*), COALESCE(SUM(stock), 0) FROM products WHERE status = 'active'").fetchone()
    orders = conn.execute("SELECT COUNT(*), COALESCE(SUM(total_amount), 0) FROM orders").fetchone()
    expenses = conn.execute("SELECT COALESCE(SUM(amount), 0) FROM expenses").fetchone()[0]
    employees = conn.execute("SELECT COUNT(*) FROM employees WHERE status = 'active'").fetchone()[0]
    low_stock = conn.execute("SELECT * FROM products WHERE stock < 20 AND status = 'active' ORDER BY stock ASC").fetchall()
    return {
        "total_products": products[0],
        "total_stock": products[1],
        "total_orders": orders[0],
        "sales_amount": orders[1],
        "expenses": expenses,
        "profit_estimate": orders[1] - expenses,
        "active_employees": employees,
        "low_stock": [dict(row) for row in low_stock],
    }


def run():
    init_db()
    port = int(os.environ.get("PORT", "8000"))
    host = os.environ.get("HOST", "127.0.0.1")
    server = ThreadingHTTPServer((host, port), ShopHandler)
    print(f"Clothing shop website running at http://{host}:{port}")
    print(f"Admin PIN: {ADMIN_PIN}")
    server.serve_forever()


if __name__ == "__main__":
    run()
