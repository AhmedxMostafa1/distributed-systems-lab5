const express = require("express");
const { Pool } = require("pg");
const amqp = require("amqplib");

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3002;
const ORDER_EVENTS_EXCHANGE = process.env.ORDER_EVENTS_EXCHANGE || "orders.events";
const ORDER_CREATED_ROUTING_KEY = process.env.ORDER_CREATED_ROUTING_KEY || "order.created";

const pool = new Pool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USER || "postgres",
  password: process.env.DB_PASSWORD || "postgres",
  database: process.env.DB_NAME || "orders_db"
});

let rabbitChannel;

async function withRetry(task, label, retries = 20, delayMs = 3000) {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      if (attempt === retries) {
        throw error;
      }

      console.log(`${label} not ready yet. Attempt ${attempt}/${retries}. Retrying...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

async function initializeDatabase() {
  await withRetry(async () => {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        product VARCHAR(160) NOT NULL,
        quantity INTEGER NOT NULL,
        status VARCHAR(40) NOT NULL DEFAULT 'CREATED',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
  }, "Order database");
}

async function initializeBroker() {
  rabbitChannel = await withRetry(async () => {
    const connection = await amqp.connect(process.env.RABBITMQ_URL || "amqp://guest:guest@localhost:5672");
    const channel = await connection.createChannel();
    await channel.assertExchange(ORDER_EVENTS_EXCHANGE, "topic", { durable: true });
    return channel;
  }, "RabbitMQ");
}

async function publishOrderCreated(order) {
  const event = {
    eventType: "order.created",
    data: {
      orderId: order.id,
      userId: order.userId,
      product: order.product,
      quantity: order.quantity,
      status: order.status,
      createdAt: order.createdAt
    }
  };

  rabbitChannel.publish(
    ORDER_EVENTS_EXCHANGE,
    ORDER_CREATED_ROUTING_KEY,
    Buffer.from(JSON.stringify(event)),
    { persistent: true }
  );
}

app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ service: "order-service", status: "ok" });
  } catch (error) {
    res.status(500).json({ service: "order-service", status: "error", error: error.message });
  }
});

app.get("/orders", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, user_id AS \"userId\", product, quantity, status, created_at AS \"createdAt\" FROM orders ORDER BY id ASC"
    );
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch orders", error: error.message });
  }
});

app.get("/orders/:id", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, user_id AS \"userId\", product, quantity, status, created_at AS \"createdAt\" FROM orders WHERE id = $1",
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Order not found" });
    }

    return res.json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch order", error: error.message });
  }
});

app.post("/orders", async (req, res) => {
  const { userId, product, quantity } = req.body;

  if (!userId || !product || !quantity) {
    return res.status(400).json({ message: "userId, product and quantity are required" });
  }

  try {
    const result = await pool.query(
      "INSERT INTO orders (user_id, product, quantity) VALUES ($1, $2, $3) RETURNING id, user_id AS \"userId\", product, quantity, status, created_at AS \"createdAt\"",
      [userId, product, quantity]
    );

    const order = result.rows[0];
    await publishOrderCreated(order);

    return res.status(201).json(order);
  } catch (error) {
    return res.status(500).json({ message: "Failed to create order", error: error.message });
  }
});

Promise.all([initializeDatabase(), initializeBroker()])
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Order service listening on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Order service failed to start:", error);
    process.exit(1);
  });
