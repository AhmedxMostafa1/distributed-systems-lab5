const healthOutput = document.getElementById("health-output");
const userOutput = document.getElementById("user-output");
const orderOutput = document.getElementById("order-output");
const usersList = document.getElementById("users-list");
const ordersList = document.getElementById("orders-list");
const notificationsList = document.getElementById("notifications-list");

function render(target, data) {
  target.textContent = typeof data === "string" ? data : JSON.stringify(data, null, 2);
}

async function request(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json"
    },
    ...options
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) : {};

  if (!response.ok) {
    throw new Error(JSON.stringify(data, null, 2));
  }

  return data;
}

async function loadHealth() {
  try {
    const data = await request("/health");
    render(healthOutput, data);
  } catch (error) {
    render(healthOutput, error.message);
  }
}

async function loadUsers() {
  try {
    const data = await request("/users");
    render(usersList, data);
  } catch (error) {
    render(usersList, error.message);
  }
}

async function loadOrders() {
  try {
    const data = await request("/orders");
    render(ordersList, data);
  } catch (error) {
    render(ordersList, error.message);
  }
}

async function loadNotifications() {
  try {
    const data = await request("/notifications");
    render(notificationsList, data);
  } catch (error) {
    render(notificationsList, error.message);
  }
}

async function refreshAll() {
  await Promise.all([loadHealth(), loadUsers(), loadOrders(), loadNotifications()]);
}

document.getElementById("health-check").addEventListener("click", loadHealth);
document.getElementById("refresh-all").addEventListener("click", refreshAll);
document.getElementById("load-users").addEventListener("click", loadUsers);
document.getElementById("load-orders").addEventListener("click", loadOrders);
document.getElementById("load-notifications").addEventListener("click", loadNotifications);

document.getElementById("user-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);

  try {
    const data = await request("/users", {
      method: "POST",
      body: JSON.stringify({
        name: form.get("name"),
        email: form.get("email")
      })
    });

    render(userOutput, data);
    event.currentTarget.reset();
    await loadUsers();
  } catch (error) {
    render(userOutput, error.message);
  }
});

document.getElementById("order-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);

  try {
    const data = await request("/orders", {
      method: "POST",
      body: JSON.stringify({
        userId: Number(form.get("userId")),
        product: form.get("product"),
        quantity: Number(form.get("quantity"))
      })
    });

    render(orderOutput, data);
    event.currentTarget.reset();
    await loadOrders();

    // Give the notification service a brief moment to consume the event.
    setTimeout(loadNotifications, 1200);
  } catch (error) {
    render(orderOutput, error.message);
  }
});

refreshAll();

