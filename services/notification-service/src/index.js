const express = require("express");
const mongoose = require("mongoose");
const amqp = require("amqplib");

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3003;
const ORDER_EVENTS_EXCHANGE = process.env.ORDER_EVENTS_EXCHANGE || "orders.events";
const ORDER_CREATED_ROUTING_KEY = process.env.ORDER_CREATED_ROUTING_KEY || "order.created";
const NOTIFICATION_QUEUE = process.env.NOTIFICATION_QUEUE || "notification.order.created";

const notificationSchema = new mongoose.Schema(
  {
    eventType: { type: String, required: true },
    orderId: { type: Number, required: true },
    userId: { type: Number, required: true },
    product: { type: String, required: true },
    quantity: { type: Number, required: true },
    status: { type: String, required: true },
    message: { type: String, required: true }
  },
  {
    timestamps: true
  }
);

const Notification = mongoose.model("Notification", notificationSchema);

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
    await mongoose.connect(process.env.MONGODB_URI || "mongodb://localhost:27017/notifications_db");
  }, "Notification database");
}

async function initializeBrokerConsumer() {
  await withRetry(async () => {
    const connection = await amqp.connect(process.env.RABBITMQ_URL || "amqp://guest:guest@localhost:5672");
    const channel = await connection.createChannel();

    await channel.assertExchange(ORDER_EVENTS_EXCHANGE, "topic", { durable: true });
    await channel.assertQueue(NOTIFICATION_QUEUE, { durable: true });
    await channel.bindQueue(NOTIFICATION_QUEUE, ORDER_EVENTS_EXCHANGE, ORDER_CREATED_ROUTING_KEY);

    channel.consume(NOTIFICATION_QUEUE, async (message) => {
      if (!message) {
        return;
      }

      try {
        const payload = JSON.parse(message.content.toString());
        const order = payload.data;

        await Notification.create({
          eventType: payload.eventType,
          orderId: order.orderId,
          userId: order.userId,
          product: order.product,
          quantity: order.quantity,
          status: order.status,
          message: `Order ${order.orderId} for ${order.product} was created for user ${order.userId}`
        });

        channel.ack(message);
      } catch (error) {
        console.error("Failed to process event:", error.message);
        channel.nack(message, false, false);
      }
    });
  }, "RabbitMQ");
}

app.get("/health", async (req, res) => {
  try {
    const state = mongoose.connection.readyState;
    const healthy = state === 1;
    res.status(healthy ? 200 : 500).json({
      service: "notification-service",
      status: healthy ? "ok" : "error"
    });
  } catch (error) {
    res.status(500).json({ service: "notification-service", status: "error", error: error.message });
  }
});

app.get("/notifications", async (req, res) => {
  try {
    const notifications = await Notification.find().sort({ createdAt: -1 }).lean();
    res.json(notifications);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch notifications", error: error.message });
  }
});

Promise.all([initializeDatabase(), initializeBrokerConsumer()])
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Notification service listening on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Notification service failed to start:", error);
    process.exit(1);
  });
