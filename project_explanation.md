# ApexTrade | Technical Documentation & Data Architecture

This document provides a comprehensive explanation of the **ApexTrade Real-Time Stock Trading Simulator**. It covers the project's purpose, the data rendered on the user interface, the underlying communication protocols, and how data flows through the multi-tier system.

---

## 1. Project Purpose & Core Functions

ApexTrade is designed to simulate a professional equities and cryptocurrency trading terminal. It solves the cold-start problem of trading simulators by generating realistic market data in real-time, executing trades against an order book, and updating portfolios with sub-second latency.

### Core Functions
1. **Real-Time Price Simulation**:
   - Instead of consuming expensive third-party APIs (which often throttle connection limits), the backend simulates stock price feeds.
   - It utilizes a **Geometric Brownian Motion (GBM)** algorithm. This mathematical model simulates stock prices with a drift parameter (long-term trend direction) and a volatility parameter (degree of random price fluctuation).
   - Prices tick every **1 second**, creating a highly interactive and dynamic trading atmosphere.
2. **Order Matching Engine**:
   - **Market Orders**: When a user buys or sells at "market," the system matches the order immediately at the current simulated price, deducting/adding cash and adjusting holdings in a single atomic database transaction.
   - **Limit Orders**: When a user sets a specific target price, the order is logged as `PENDING`. Every second, as price ticks update, the backend scans these orders and fills them automatically if the market crosses the limit threshold.
3. **Automated Candlestick Aggregation**:
   - Sub-second ticks are aggregated into 1-minute OHLCV (Open, High, Low, Close, Volume) candlestick bars and cached in Redis.
4. **Portfolio & P&L Calculations**:
   - The system tracks total cash, stock holdings, cost bases (average buy price), and current market values, evaluating net worth changes dynamically as prices move.

---

## 2. Data Rendered on the Frontend

The dashboard dashboard displays data panels divided into logical trading sectors:

| UI Panel | Displayed Data Fields | Purpose & Visual Indicators |
| :--- | :--- | :--- |
| **Header Bar** | Net Worth (Cash + Assets), Total Return (Absolute $ & % P&L), Cash Balance, Connection Status, Username | Provides a high-level view of account equity. Ticker totals update in real-time. The connection badge shows if the live socket link is active. |
| **Watchlist** | Stock Symbol, Company Name, Current Price, 24h Change %, Star Icon | Displays user-pinned assets. **Price ticks trigger a CSS class flash** (Green flash for price ticks upwards, Red flash for ticks downwards). Includes an add/search utility. |
| **Interactive Chart** | X-Axis (Time HH:MM), Y-Axis (Price USD), Tooltip (Open, High, Low, Close, Volume details on hover) | Renders historical stock trends. The last data point updates dynamically with each live second-by-second ticker tick. |
| **Order Book** | Bids (Buy Orders) list, Asks (Sell Orders) list, Mid-Market Price, Spread ($ Diff) | Visualizes market depth. Horizontal progress bars behind rows grow relative to volume sizes (depth). |
| **Trading Panel** | Buy/Sell Side, Market/Limit Type, Quantity Input, Limit Price Input, Cash Allocation Toggles (10%, 25%, 50%, MAX) | Enables order submission. Calculates "Estimated Cost/Credit" dynamically based on inputs. |
| **Holdings & Logs** | **Holdings Tab**: Symbol, Shares, Average Cost, Market Value, Return.<br>**Working Orders Tab**: Limit orders pending fill (includes Cancel option).<br>**History Tab**: Finished orders audit. | Monitors open positions, enables manual cancellation of pending orders, and audits history. |

---

## 3. Data Acquisition: How the Frontend Gets Data

ApexTrade uses a **hybrid communication model** combining stateful REST APIs with high-speed WebSockets.

```mermaid
sequenceDiagram
    participant UI as React Frontend
    participant WS as WebSocket Gateway
    participant API as Express REST API
    participant Cache as Redis Cache
    participant DB as PostgreSQL DB

    Note over UI, DB: 1. Initialization Phase
    UI->>API: GET /api/auth/me (Verify token)
    API-->>UI: Return User details & Cash Balance
    UI->>API: GET /api/portfolio (Fetch positions)
    API->>DB: Query holdings
    DB-->>API: Return holdings rows
    API-->>UI: Return holdings with calculated return values
    UI->>API: GET /api/stocks (All available symbols)
    API-->>UI: Return stock config details
    UI->>API: GET /api/stocks/AAPL/candles (Historical data)
    API->>Cache: LRange candles:AAPL 0 -1
    Cache-->>API: Return 100 historical minute bars
    API-->>UI: Send array of candle data (Populates Chart)

    Note over UI, DB: 2. Real-Time Streaming Phase
    WS-->>UI: Emit 'stock_tick' (Every 1s: price, change%)
    Note right of UI: UI flashes green/red, updates chart point
    WS-->>UI: Emit 'order_book' (Every 1s: bids/asks list)
    Note right of UI: Order book depth bars redraw

    Note over UI, DB: 3. Executing a Trade
    UI->>API: POST /api/orders (Place Buy Market Order)
    API->>DB: Start Transaction (Lock cash, insert completed order, insert trade)
    DB-->>API: Commit Transaction
    API->>Cache: Fetch current prices for calculation
    API-->>UI: Respond 200 OK (Order completed)
    API->>WS: Emit 'order_executed' (via socket to user room)
    WS-->>UI: Update holdings & cash balance state instantly
```

### 1. HTTP REST APIs (Axios/Fetch)
Used for **stateful transactions** and **historical data fetches**:
- **Authentication (`/api/auth`)**:
  - `POST /register`: Registers accounts and sets a default virtual balance of `$100,000.00`.
  - `POST /login`: Standard JWT sign-in.
  - `GET /me`: Verifies active sessions.
- **Portfolios (`/api/portfolio`)**:
  - `GET /`: Pulls user cash balances and current holdings, referencing the cache for the latest stock prices to calculate real-time returns.
- **Orders (`/api/orders`)**:
  - `POST /`: Submits Buy/Sell orders. Returns completed records for market orders, or pending records for limit orders.
  - `GET /pending` & `GET /history`: Retrieves active limit orders or audited executions.
  - `POST /:id/cancel`: Cancels an active limit order.
- **Market Data (`/api/stocks`)**:
  - `GET /:symbol/candles`: Fetches 1-minute historical candles from Redis to display line/area charts immediately when a ticker is selected.
- **Watchlists (`/api/watchlist`)**:
  - `GET /`, `POST /`, `DELETE /:symbol`: Manages user-pinned symbols.

### 2. WebSockets (Socket.IO)
Used for **event-driven, high-frequency live streams**:
- **`stock_tick`** (broadcasts every 1 second to all clients):
  - Payload: `{ symbol, price, changePercent, high, low, time }`
  - Handler: Re-evaluates net worth, flashes watchlist cells, and updates the latest dot on the chart.
- **`order_book`** (broadcasts every 1 second to all clients):
  - Payload: `{ symbol, bids: [...], asks: [...] }`
  - Handler: Redraws the bid/ask layout columns and spreads.
- **`candle_close`** (broadcasts whenever a 1-minute candle aggregates):
  - Payload: `{ symbol, candle: { time, open, high, low, close, volume } }`
  - Handler: Appends a new completed candle to the chart history and shifts out the oldest bar.
- **`order_executed`** (emitted to user-specific rooms on limit fills or market placements):
  - Payload: `{ order, cashBalance, holdings: [...] }`
  - Handler: Automatically updates cash and holdings states in the background and triggers a success banner.
- **`order_cancelled`** (emitted to user-specific rooms on limit cancel triggers):
  - Payload: `{ orderId, reason }`
  - Handler: Alerts the user that a pending order could not be executed (e.g., due to insufficient cash when the limit was triggered).

---

## 4. Under the Hood: Backend Services & Database Systems

### Caching Strategy with Redis
Redis acts as an in-memory data cache to keep database requests down. It stores:
1. **Prices Hash (`stock_prices`)**: A hash map of stock symbols to JSON strings of their last state. Used by REST API endpoints to resolve stock values instantly without hitting database tables.
2. **Historical Lists (`candles:SYMBOL`)**: A Redis List containing the last 100-500 aggregated 1-minute candles. The backend runs an `lRange` fetch when charts load, and runs `rPush` and `lPop` to append new candles while keeping the cache footprint small.

### DB Transaction Integrity with PostgreSQL
Trading operations must be atomic. For example, when buying a stock:
1. Lock the user's account row (`SELECT ... FOR UPDATE`) to prevent double-spending.
2. Verify cash balance.
3. Update cash balance (deduct total cost).
4. Update or insert holdings row.
5. Create order and transaction records.

The matching engine handles these steps within database transactions (`BEGIN` ... `COMMIT`/`ROLLBACK`). If any step fails, the entire order aborts, guaranteeing data consistency.

---

## 5. Horizontal Scaling & Load Balancing Architecture

To ensure smooth performance when multiple users send high-frequency requests, the system is designed to scale horizontally across multiple API/WebSocket replica instances under a load balancer.

```mermaid
graph TD
    User([Multiple Users]) -->|HTTP & WebSockets| Nginx[Nginx Load Balancer: Port 5000]
    
    subgraph Replica Pool [API & WebSocket Replica Pool]
        Nginx -->|ip_hash| Replica1[Backend Replica 1]
        Nginx -->|ip_hash| Replica2[Backend Replica 2]
        Nginx -->|ip_hash| Replica3[Backend Replica 3]
    end

    subgraph Price Engine [Dedicated State Manager]
        Simulator[Stock Simulator Engine]
    end

    Replica1 <-->|Socket.IO Redis Adapter| Redis[(Redis)]
    Replica2 <-->|Socket.IO Redis Adapter| Redis
    Replica3 <-->|Socket.IO Redis Adapter| Redis
    Simulator -->|Publish Stock Ticks| Redis

    Redis -->|Pub/Sub Sync| Replica1
    Redis -->|Pub/Sub Sync| Replica2
    Redis -->|Pub/Sub Sync| Replica3

    ReplicaPool -->|Transactions & Queries| Postgres[(PostgreSQL)]
    Simulator -->|Limit Order Checks| Postgres
```

### 1. Nginx Load Balancer & Sticky Sessions
- **Nginx Reverse Proxy:** An Nginx container routes all external API and WebSocket traffic on host port `5000` to the internal backend replica containers.
- **Sticky Sessions (`ip_hash`):** Nginx distributes connections using client IP hashing. This ensures that the HTTP long-polling handshake and subsequent WebSocket connection upgrades requested by Socket.IO land on the exact same replica instance, preventing connection failures (e.g., "Session ID unknown" errors).

### 2. Separation of Simulator (Price Engine) and Replicas
- **Avoiding Split-Brain Prices:** Running price simulations (Geometric Brownian Motion) on all scaled instances would lead to inconsistent stock prices.
- **Single Engine Instance:** A single container instance (`stock-simulator-engine` with `START_SIMULATOR=true`) is dedicated to running the price tick loop, updating Redis caches, and evaluating limit order matches against PostgreSQL.
- **API/WebSocket Replicas:** The load-balanced backend replicas run with the simulator disabled (`START_SIMULATOR=false`). They focus 100% on serving REST endpoints and managing user socket rooms.

### 3. Synchronization & Cross-Node Communication
- **Socket.IO Redis Adapter (`@socket.io/redis-adapter`):** Enables horizontal message routing. Socket.IO events emitted from any replica (or from the simulator engine itself, e.g., `stock_tick` or `order_executed`) are published to Redis Pub/Sub, prompting all other replica instances to broadcast the event to their locally connected clients.
- **In-Memory Cache Syncing:** To keep REST API requests fast, replicas cache stock prices locally in memory. The simulator publishes stock price updates to a Redis Pub/Sub channel (`stock_price_updates`), and the replicas subscribe to it to keep their local state perfectly in sync.

