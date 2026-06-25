const state = {
  shop: null,
  products: [],
  adminPin: localStorage.getItem("shop-admin-pin") || "",
};

const app = document.querySelector("#app");
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

window.addEventListener("hashchange", render);
document.addEventListener("DOMContentLoaded", init);

async function init() {
  await loadBaseData();
  render();
}

async function loadBaseData() {
  const [shop, products] = await Promise.all([api("/api/shop"), api("/api/products")]);
  state.shop = shop;
  state.products = products;
  document.querySelector("#shopName").textContent = shop.shop_name;
  document.querySelector("#logoMark").textContent = shop.logo_text;
}

function render() {
  const route = location.hash || "#/";
  if (route.startsWith("#/admin")) renderAdmin();
  else if (route.startsWith("#/orders")) renderOrders();
  else if (route.startsWith("#/employees")) renderEmployees();
  else renderStorefront();
}

function renderStorefront() {
  app.innerHTML = `
    <section class="hero">
      <div class="hero-copy">
        <p class="eyebrow">Wholesale clothing ecommerce</p>
        <h1>${escapeHtml(state.shop.shop_name)}</h1>
        <p>${escapeHtml(state.shop.tagline)}. Customer ko products, stock aur wholesale rate clear dikhte hain. Owner ko admin dashboard se entry, exit, accounts aur employee details manage karne ko milta hai.</p>
        <div class="hero-actions">
          <a class="primary-link" href="#products">View products</a>
          <a class="primary-link secondary" href="#/admin">Open admin</a>
        </div>
      </div>
      <div class="hero-visual" aria-hidden="true">
        <div class="visual-tile"><img src="/static/assets/shop.svg" alt="" /></div>
        <div class="visual-tile"><img src="/static/assets/shirt.svg" alt="" /></div>
        <div class="visual-tile"><img src="/static/assets/fabric.svg" alt="" /></div>
      </div>
    </section>

    <section id="products">
      <div class="section-head">
        <div>
          <p class="eyebrow">Product market</p>
          <h2>Clothing products</h2>
          <p>Shirts, kapde, fabrics aur wholesale stock.</p>
        </div>
      </div>
      <div class="filters">
        <input id="searchInput" placeholder="Search product, fabric, color" />
        <select id="categoryFilter">
          <option value="">All categories</option>
          ${[...new Set(state.products.map((p) => p.category))].map((c) => `<option>${escapeHtml(c)}</option>`).join("")}
        </select>
        <select id="stockFilter">
          <option value="">All stock</option>
          <option value="available">Available</option>
          <option value="low">Low stock</option>
        </select>
      </div>
      <div id="productGrid" class="product-grid"></div>
    </section>
  `;

  document.querySelector("#searchInput").addEventListener("input", drawProducts);
  document.querySelector("#categoryFilter").addEventListener("change", drawProducts);
  document.querySelector("#stockFilter").addEventListener("change", drawProducts);
  drawProducts();
}

function drawProducts() {
  const search = document.querySelector("#searchInput")?.value.toLowerCase() || "";
  const category = document.querySelector("#categoryFilter")?.value || "";
  const stockFilter = document.querySelector("#stockFilter")?.value || "";
  const grid = document.querySelector("#productGrid");
  const filtered = state.products.filter((product) => {
    if (product.status !== "active") return false;
    const haystack = `${product.name} ${product.category} ${product.fabric} ${product.color}`.toLowerCase();
    if (search && !haystack.includes(search)) return false;
    if (category && product.category !== category) return false;
    if (stockFilter === "available" && product.stock <= 0) return false;
    if (stockFilter === "low" && product.stock >= 20) return false;
    return true;
  });

  grid.innerHTML = "";
  if (filtered.length === 0) {
    grid.innerHTML = `<div class="notice">Product nahi mila. Admin panel se new product add karein.</div>`;
    return;
  }

  for (const product of filtered) {
    const template = document.querySelector("#productCardTemplate").content.cloneNode(true);
    template.querySelector(".product-image").src = product.image_url;
    template.querySelector(".product-image").alt = product.name;
    template.querySelector(".category").textContent = product.category;
    template.querySelector(".stock").textContent = `${product.stock} pcs`;
    template.querySelector("h3").textContent = product.name;
    template.querySelector("p").textContent = product.description;
    template.querySelector(".size").textContent = product.size;
    template.querySelector(".fabric").textContent = product.fabric;
    template.querySelector(".color").textContent = product.color;
    template.querySelector(".price").textContent = `${currency.format(product.wholesale_price)} wholesale`;
    template.querySelector(".order-button").addEventListener("click", () => showOrderModal(product));
    grid.appendChild(template);
  }
}

async function renderAdmin() {
  if (!(await requireAdmin())) return;
  const dashboard = await api("/api/dashboard");
  app.innerHTML = `
    <div class="section-head">
      <div>
        <p class="eyebrow">Owner dashboard</p>
        <h2>Shop management</h2>
        <p>Product entry/exit, stock, account aur shop details.</p>
      </div>
      <button id="logoutBtn" class="secondary" type="button">Logout</button>
    </div>
    <section class="dashboard">
      ${stat("Products", dashboard.total_products)}
      ${stat("Stock pcs", dashboard.total_stock)}
      ${stat("Orders", dashboard.total_orders)}
      ${stat("Sales", currency.format(dashboard.sales_amount))}
      ${stat("Expenses", currency.format(dashboard.expenses))}
      ${stat("Profit estimate", currency.format(dashboard.profit_estimate))}
      ${stat("Employees", dashboard.active_employees)}
      ${stat("Low stock", dashboard.low_stock.length)}
    </section>

    <section class="admin-layout">
      <div class="panel">
        <h2>Add product</h2>
        ${productForm()}
      </div>
      <div>
        <div class="panel">
          <h2>Shop details</h2>
          ${shopForm()}
        </div>
        <div class="section-head">
          <div>
            <h2>Inventory</h2>
            <p>Entry means stock in, exit means stock out.</p>
          </div>
        </div>
        <div class="table-card">${productTable()}</div>
      </div>
    </section>
  `;

  document.querySelector("#logoutBtn").addEventListener("click", () => {
    localStorage.removeItem("shop-admin-pin");
    state.adminPin = "";
    render();
  });
  document.querySelector("#productForm").addEventListener("submit", saveProduct);
  document.querySelector("#shopForm").addEventListener("submit", saveShop);
  document.querySelectorAll("[data-stock]").forEach((button) => button.addEventListener("click", updateStock));
  document.querySelectorAll("[data-remove-product]").forEach((button) => button.addEventListener("click", removeProduct));
}

function productForm() {
  return `
    <form id="productForm" class="form-grid">
      <label>Product image <input name="image" type="file" accept="image/*" /></label>
      <label>Product name <input name="name" required placeholder="Cotton formal shirt" /></label>
      <div class="two-col">
        <label>Category <input name="category" required placeholder="Shirts" /></label>
        <label>Stock <input name="stock" type="number" min="0" value="10" /></label>
      </div>
      <div class="two-col">
        <label>Size <input name="size" placeholder="M, L, XL" /></label>
        <label>Fabric <input name="fabric" placeholder="Cotton" /></label>
      </div>
      <div class="two-col">
        <label>Color <input name="color" placeholder="White" /></label>
        <label>Buy price <input name="buy_price" type="number" min="0" value="0" /></label>
      </div>
      <div class="two-col">
        <label>Sell price <input name="sell_price" type="number" min="0" required /></label>
        <label>Wholesale price <input name="wholesale_price" type="number" min="0" required /></label>
      </div>
      <label>Description <textarea name="description" rows="3"></textarea></label>
      <button type="submit">Save product</button>
    </form>
  `;
}

function shopForm() {
  return `
    <form id="shopForm" class="form-grid">
      <div class="two-col">
        <label>Shop name <input name="shop_name" value="${escapeAttr(state.shop.shop_name)}" required /></label>
        <label>Logo text <input name="logo_text" value="${escapeAttr(state.shop.logo_text)}" maxlength="4" required /></label>
      </div>
      <label>Tagline <input name="tagline" value="${escapeAttr(state.shop.tagline)}" /></label>
      <div class="two-col">
        <label>Owner <input name="owner_name" value="${escapeAttr(state.shop.owner_name)}" /></label>
        <label>Phone <input name="phone" value="${escapeAttr(state.shop.phone)}" /></label>
      </div>
      <label>Email <input name="email" value="${escapeAttr(state.shop.email)}" /></label>
      <label>Address <textarea name="address" rows="2">${escapeHtml(state.shop.address)}</textarea></label>
      <button type="submit">Update shop</button>
    </form>
  `;
}

function productTable() {
  return `
    <table>
      <thead><tr><th>Product</th><th>Stock</th><th>Prices</th><th>Entry/Exit</th><th></th></tr></thead>
      <tbody>
        ${state.products
          .map(
            (p) => `
          <tr>
            <td><strong>${escapeHtml(p.name)}</strong><br>${escapeHtml(p.category)} / ${escapeHtml(p.fabric)}</td>
            <td>${p.stock} pcs<br><small>${escapeHtml(p.status)}</small></td>
            <td>Sell ${currency.format(p.sell_price)}<br>Wholesale ${currency.format(p.wholesale_price)}</td>
            <td>
              <div class="button-row">
                <input data-qty="${p.id}" type="number" min="1" value="1" />
                <button data-stock="entry" data-id="${p.id}" type="button">Entry</button>
                <button data-stock="exit" data-id="${p.id}" class="secondary" type="button">Exit</button>
              </div>
            </td>
            <td><button data-remove-product="${p.id}" class="danger" type="button">Inactive</button></td>
          </tr>
        `,
          )
          .join("")}
      </tbody>
    </table>
  `;
}

async function renderOrders() {
  if (!(await requireAdmin())) return;
  const orders = await api("/api/orders");
  app.innerHTML = `
    <div class="section-head">
      <div>
        <p class="eyebrow">Sales</p>
        <h2>Orders</h2>
        <p>Customer wholesale order aur status management.</p>
      </div>
    </div>
    <div class="table-card">
      <table>
        <thead><tr><th>Customer</th><th>Product</th><th>Qty</th><th>Total</th><th>Status</th></tr></thead>
        <tbody>
          ${orders
            .map(
              (o) => `
              <tr>
                <td>${escapeHtml(o.customer_name)}<br>${escapeHtml(o.customer_phone)}</td>
                <td>${escapeHtml(o.product_name || "Deleted product")}</td>
                <td>${o.quantity}</td>
                <td>${currency.format(o.total_amount)}</td>
                <td>
                  <select data-order-status="${o.id}">
                    ${["new", "confirmed", "packed", "delivered", "cancelled"].map((s) => `<option ${o.status === s ? "selected" : ""}>${s}</option>`).join("")}
                  </select>
                </td>
              </tr>
            `,
            )
            .join("")}
        </tbody>
      </table>
    </div>
  `;
  document.querySelectorAll("[data-order-status]").forEach((select) => select.addEventListener("change", saveOrderStatus));
}

async function renderEmployees() {
  if (!(await requireAdmin())) return;
  const [employees, expenses] = await Promise.all([api("/api/employees"), api("/api/expenses")]);
  app.innerHTML = `
    <div class="section-head">
      <div>
        <p class="eyebrow">Account and staff</p>
        <h2>Employees and expenses</h2>
        <p>Shop mein kaun kaam karta hai aur account kharcha record.</p>
      </div>
    </div>
    <section class="admin-layout">
      <div class="panel">
        <h2>Add employee</h2>
        <form id="employeeForm" class="form-grid">
          <label>Name <input name="name" required /></label>
          <label>Role <input name="role" placeholder="Sales / Inventory" /></label>
          <label>Phone <input name="phone" /></label>
          <label>Salary <input name="salary" type="number" min="0" /></label>
          <button type="submit">Save employee</button>
        </form>
        <hr />
        <h2>Add expense</h2>
        <form id="expenseForm" class="form-grid">
          <label>Title <input name="title" required placeholder="Rent, transport, salary" /></label>
          <label>Amount <input name="amount" type="number" min="0" required /></label>
          <label>Date <input name="expense_date" type="date" /></label>
          <label>Note <textarea name="note" rows="2"></textarea></label>
          <button type="submit">Save expense</button>
        </form>
      </div>
      <div class="table-card">
        <table>
          <thead><tr><th>Name</th><th>Role</th><th>Phone</th><th>Salary</th><th>Status</th></tr></thead>
          <tbody>${employees.map((e) => `<tr><td>${escapeHtml(e.name)}</td><td>${escapeHtml(e.role)}</td><td>${escapeHtml(e.phone)}</td><td>${currency.format(e.salary)}</td><td>${escapeHtml(e.status)}</td></tr>`).join("")}</tbody>
        </table>
      </div>
      <div></div>
      <div class="table-card">
        <table>
          <thead><tr><th>Expense</th><th>Amount</th><th>Date</th><th>Note</th></tr></thead>
          <tbody>${expenses.map((e) => `<tr><td>${escapeHtml(e.title)}</td><td>${currency.format(e.amount)}</td><td>${escapeHtml(e.expense_date)}</td><td>${escapeHtml(e.note)}</td></tr>`).join("")}</tbody>
        </table>
      </div>
    </section>
  `;
  document.querySelector("#employeeForm").addEventListener("submit", saveEmployee);
  document.querySelector("#expenseForm").addEventListener("submit", saveExpense);
}

async function requireAdmin() {
  if (state.adminPin) return true;
  app.innerHTML = `
    <section class="panel" style="max-width: 440px; margin: 80px auto;">
      <p class="eyebrow">Admin login</p>
      <h1>Owner PIN</h1>
      <p class="notice">Default PIN <strong>1234</strong> hai. Deploy karte time SHOP_ADMIN_PIN environment variable set karein.</p>
      <form id="loginForm" class="form-grid">
        <label>PIN <input name="pin" type="password" required autofocus /></label>
        <button type="submit">Open dashboard</button>
      </form>
    </section>
  `;
  document.querySelector("#loginForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const pin = new FormData(event.currentTarget).get("pin");
    const result = await api("/api/login", { method: "POST", body: { pin } });
    if (result.ok) {
      state.adminPin = pin;
      localStorage.setItem("shop-admin-pin", pin);
      render();
    } else {
      alert("Wrong PIN");
    }
  });
  return false;
}

async function saveProduct(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  const file = form.image.files[0];
  if (file) {
    const uploaded = await uploadImage(file);
    data.image_url = uploaded.image_url;
  }
  await api("/api/products", { method: "POST", body: data, admin: true });
  await loadBaseData();
  renderAdmin();
}

async function saveShop(event) {
  event.preventDefault();
  await api("/api/shop", { method: "PUT", body: Object.fromEntries(new FormData(event.currentTarget)), admin: true });
  await loadBaseData();
  renderAdmin();
}

async function updateStock(event) {
  const button = event.currentTarget;
  const productId = button.dataset.id;
  const quantity = document.querySelector(`[data-qty="${productId}"]`).value;
  await api("/api/stock", {
    method: "POST",
    admin: true,
    body: { product_id: productId, quantity, movement_type: button.dataset.stock, note: "Admin dashboard" },
  });
  await loadBaseData();
  renderAdmin();
}

async function removeProduct(event) {
  await api(`/api/products/${event.currentTarget.dataset.removeProduct}`, { method: "DELETE", admin: true });
  await loadBaseData();
  renderAdmin();
}

async function saveOrderStatus(event) {
  await api(`/api/orders/${event.currentTarget.dataset.orderStatus}`, {
    method: "PUT",
    admin: true,
    body: { status: event.currentTarget.value },
  });
}

async function saveEmployee(event) {
  event.preventDefault();
  await api("/api/employees", { method: "POST", admin: true, body: Object.fromEntries(new FormData(event.currentTarget)) });
  renderEmployees();
}

async function saveExpense(event) {
  event.preventDefault();
  await api("/api/expenses", { method: "POST", admin: true, body: Object.fromEntries(new FormData(event.currentTarget)) });
  renderEmployees();
}

function showOrderModal(product) {
  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  modal.innerHTML = `
    <div class="modal">
      <h2>Wholesale order</h2>
      <p>${escapeHtml(product.name)} - ${currency.format(product.wholesale_price)} per piece</p>
      <form id="orderForm" class="form-grid">
        <label>Name <input name="customer_name" required /></label>
        <label>Phone <input name="customer_phone" required /></label>
        <label>Quantity <input name="quantity" type="number" min="1" max="${product.stock}" value="1" required /></label>
        <div class="button-row">
          <button type="submit">Place order</button>
          <button class="secondary" type="button" data-close>Cancel</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(modal);
  modal.querySelector("[data-close]").addEventListener("click", () => modal.remove());
  modal.querySelector("#orderForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    data.product_id = product.id;
    const result = await api("/api/orders", { method: "POST", body: data });
    modal.remove();
    alert(`Order saved. Total ${currency.format(result.total_amount)}`);
    await loadBaseData();
    drawProducts();
  });
}

async function uploadImage(file) {
  const extension = `.${file.name.split(".").pop() || "jpg"}`;
  const response = await fetch("/api/upload", {
    method: "POST",
    headers: {
      "Content-Type": file.type || "application/octet-stream",
      "X-File-Extension": extension,
      "X-Admin-Pin": state.adminPin,
    },
    body: file,
  });
  return response.json();
}

async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json" };
  if (options.admin) headers["X-Admin-Pin"] = state.adminPin;
  const response = await fetch(path, {
    method: options.method || "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (!response.ok) throw new Error(`API error ${response.status}`);
  return response.json();
}

function stat(label, value) {
  return `<article class="stat"><span>${label}</span><strong>${value}</strong></article>`;
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
}

function escapeAttr(value = "") {
  return escapeHtml(value).replace(/"/g, "&quot;");
}
