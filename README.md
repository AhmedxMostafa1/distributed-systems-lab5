# Lab 5 Task

This project implements an `API Gateway + event-driven microservices` architecture with:

- `api-gateway`
- `user-service`
- `order-service`
- `notification-service`
- one independent database per microservice
- RabbitMQ for asynchronous service-to-service messaging
- Dockerfiles for every runtime component
- a single `docker-compose.yml` to run the full system

## Architecture

### Synchronous flow

Clients call the `api-gateway`, and the gateway forwards requests to the proper microservice:

- `/users` -> `user-service`
- `/orders` -> `order-service`
- `/notifications` -> `notification-service`

### Asynchronous flow

When a new order is created:

1. `order-service` saves the order in its own database.
2. `order-service` publishes an `order.created` event to RabbitMQ.
3. `notification-service` consumes the event.
4. `notification-service` stores a notification record in its own database.

## Services And Databases

- `user-service` -> `user-db` (PostgreSQL)
- `order-service` -> `order-db` (PostgreSQL)
- `notification-service` -> `notification-db` (MongoDB)

Each database is isolated and used by only one microservice.

## Run

```bash
docker compose up --build
```

## Endpoints

Gateway base URL:

```text
http://localhost:8080
```

Browser test UI:

```text
http://localhost:8080
```

Available endpoints:

- `GET /health`
- `GET /users`
- `POST /users`
- `GET /users/:id`
- `GET /orders`
- `POST /orders`
- `GET /orders/:id`
- `GET /notifications`

## Example Requests

Create a user:

```bash
curl -X POST http://localhost:8080/users ^
  -H "Content-Type: application/json" ^
  -d "{\"name\":\"Alice\",\"email\":\"alice@example.com\"}"
```

Create an order:

```bash
curl -X POST http://localhost:8080/orders ^
  -H "Content-Type: application/json" ^
  -d "{\"userId\":1,\"product\":\"Laptop\",\"quantity\":2}"
```

Get notifications:

```bash
curl http://localhost:8080/notifications
```

## Frontend Test Page

Open `http://localhost:8080` in your browser.

From the page you can:

- create users
- create orders
- refresh users, orders, and notifications
- verify that creating an order leads to an event-driven notification

## Event Contract

Exchange: `orders.events`

Routing key: `order.created`

Published message shape:

```json
{
  "eventType": "order.created",
  "data": {
    "orderId": 1,
    "userId": 1,
    "product": "Laptop",
    "quantity": 2,
    "status": "CREATED",
    "createdAt": "2026-04-06T00:00:00.000Z"
  }
}
```
