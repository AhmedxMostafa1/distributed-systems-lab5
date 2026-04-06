const express = require("express");
const axios = require("axios");
const path = require("path");

const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));

const PORT = process.env.PORT || 8080;
const USER_SERVICE_URL = process.env.USER_SERVICE_URL || "http://user-service:3001";
const ORDER_SERVICE_URL = process.env.ORDER_SERVICE_URL || "http://order-service:3002";
const NOTIFICATION_SERVICE_URL =
  process.env.NOTIFICATION_SERVICE_URL || "http://notification-service:3003";

function buildTargetUrl(baseUrl, req) {
  return `${baseUrl}${req.originalUrl}`;
}

function proxyRequest(baseUrl) {
  return async (req, res) => {
    try {
      const response = await axios({
        method: req.method,
        url: buildTargetUrl(baseUrl, req),
        data: req.body,
        headers: {
          "Content-Type": "application/json"
        },
        validateStatus: () => true
      });

      res.status(response.status).json(response.data);
    } catch (error) {
      res.status(502).json({
        message: "Gateway could not reach downstream service",
        target: baseUrl,
        error: error.message
      });
    }
  };
}

app.get("/health", (req, res) => {
  res.json({
    service: "api-gateway",
    status: "ok"
  });
});

app.use("/users", proxyRequest(USER_SERVICE_URL));
app.use("/orders", proxyRequest(ORDER_SERVICE_URL));
app.use("/notifications", proxyRequest(NOTIFICATION_SERVICE_URL));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "index.html"));
});

app.use((req, res) => {
  res.status(404).json({
    message: "Route not found"
  });
});

app.listen(PORT, () => {
  console.log(`API Gateway listening on port ${PORT}`);
});
