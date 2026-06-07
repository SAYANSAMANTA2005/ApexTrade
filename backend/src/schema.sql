-- Enable UUID extension if available (optional, serial/numeric ids are fine too, let's use SERIAL for simplicity and broad compatibility)
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username VARCHAR(50) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  cash_balance NUMERIC(15, 2) DEFAULT 100000.00,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS holdings (
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  symbol VARCHAR(10) NOT NULL,
  shares NUMERIC(15, 4) NOT NULL DEFAULT 0.0000,
  average_buy_price NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (user_id, symbol)
);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  symbol VARCHAR(10) NOT NULL,
  side VARCHAR(4) CHECK (side IN ('BUY', 'SELL')) NOT NULL,
  type VARCHAR(6) CHECK (type IN ('MARKET', 'LIMIT')) NOT NULL,
  price NUMERIC(15, 2), -- Limit price (null for market orders, though we can store execution price)
  quantity NUMERIC(15, 4) NOT NULL,
  filled_quantity NUMERIC(15, 4) DEFAULT 0.0000,
  status VARCHAR(10) CHECK (status IN ('PENDING', 'COMPLETED', 'CANCELLED')) DEFAULT 'PENDING',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS trades (
  id SERIAL PRIMARY KEY,
  order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  symbol VARCHAR(10) NOT NULL,
  side VARCHAR(4) CHECK (side IN ('BUY', 'SELL')) NOT NULL,
  price NUMERIC(15, 2) NOT NULL,
  quantity NUMERIC(15, 4) NOT NULL,
  executed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS watchlist (
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  symbol VARCHAR(10) NOT NULL,
  PRIMARY KEY (user_id, symbol)
);

-- Indexing for speed
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_trades_user ON trades(user_id);
CREATE INDEX IF NOT EXISTS idx_holdings_user ON holdings(user_id);
CREATE INDEX IF NOT EXISTS idx_watchlist_user ON watchlist(user_id);
