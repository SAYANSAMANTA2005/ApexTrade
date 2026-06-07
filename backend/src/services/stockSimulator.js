const redisClient = require('../config/redis');
const socketService = require('./socketService');
const orderMatchingService = require('./orderMatchingService');
const { createClient } = require('redis');

const STOCKS_CONFIG = [
  { symbol: 'AAPL', name: 'Apple Inc.', basePrice: 180.50, volatility: 0.0010, drift: 0.00005 },
  { symbol: 'MSFT', name: 'Microsoft Corp.', basePrice: 420.20, volatility: 0.0008, drift: 0.00004 },
  { symbol: 'GOOGL', name: 'Alphabet Inc.', basePrice: 172.80, volatility: 0.0012, drift: 0.00006 },
  { symbol: 'AMZN', name: 'Amazon.com Inc.', basePrice: 185.10, volatility: 0.0011, drift: 0.00005 },
  { symbol: 'TSLA', name: 'Tesla Inc.', basePrice: 177.40, volatility: 0.0022, drift: 0.0001 },
  { symbol: 'NVDA', name: 'NVIDIA Corp.', basePrice: 895.00, volatility: 0.0028, drift: 0.00015 },
  { symbol: 'BTC', name: 'Bitcoin (Proxy)', basePrice: 65200.00, volatility: 0.0035, drift: 0.0002 }
];

let activeStocks = {};
let currentCandles = {}; // { SYMBOL: { time, open, high, low, close, volume } }
let tickInterval = null;

// Dedicated subscriber client for Pub/Sub (separate from the main Redis client)
let subscriberClient = null;

// Box-Muller transform for normal distribution
function randomNormal() {
  let u = 0, v = 0;
  while(u === 0) u = Math.random();
  while(v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

// Generate an order book depth simulation around current price
function generateOrderBook(currentPrice, volatility) {
  const bids = [];
  const asks = [];
  
  // Set appropriate spread based on price
  const spreadPercent = Math.max(0.0005, volatility * 0.15);
  const spread = Math.max(0.01, parseFloat((currentPrice * spreadPercent).toFixed(2)));
  const tickPercent = Math.max(0.0002, volatility * 0.08);
  const tickSize = Math.max(0.01, parseFloat((currentPrice * tickPercent).toFixed(2)));

  for (let i = 1; i <= 8; i++) {
    const bidPrice = parseFloat((currentPrice - (spread / 2) - (tickSize * (i - 1))).toFixed(2));
    const askPrice = parseFloat((currentPrice + (spread / 2) + (tickSize * (i - 1))).toFixed(2));
    
    // Higher volume near the spread, random variations
    const bidVolume = Math.floor((Math.random() * 300 + 40) * (8 / i) * (currentPrice < 1000 ? 1 : 0.01 || 1));
    const askVolume = Math.floor((Math.random() * 300 + 40) * (8 / i) * (currentPrice < 1000 ? 1 : 0.01 || 1));
    
    bids.push({ price: bidPrice, quantity: bidVolume > 0 ? bidVolume : 1 });
    asks.push({ price: askPrice, quantity: askVolume > 0 ? askVolume : 1 });
  }

  return {
    bids: bids.sort((a, b) => b.price - a.price),
    asks: asks.sort((a, b) => a.price - b.price)
  };
}

// Pre-seed 100 1-minute historical candles to display immediately on connect
async function seedHistoricalData() {
  console.log('Seeding historical stock candles...');
  const now = Date.now();
  
  for (const stock of STOCKS_CONFIG) {
    activeStocks[stock.symbol] = {
      symbol: stock.symbol,
      name: stock.name,
      currentPrice: stock.basePrice,
      prevClosePrice: stock.basePrice * (1 + (Math.random() * 0.03 - 0.015)),
      high: stock.basePrice,
      low: stock.basePrice,
      changePercent: 0,
      volatility: stock.volatility,
      drift: stock.drift
    };

    let tempPrice = activeStocks[stock.symbol].currentPrice;
    const candles = [];
    
    // Generate 100 minutes of historical data
    for (let i = 100; i >= 1; i--) {
      const candleTime = now - i * 60 * 1000;
      const open = tempPrice;
      let high = tempPrice;
      let low = tempPrice;
      let volume = 0;

      // Simulate 60 sub-ticks inside the minute to establish a path
      for (let t = 0; t < 60; t++) {
        const change = tempPrice * (stock.drift * 0.01 + (stock.volatility * 0.1) * randomNormal());
        tempPrice = parseFloat((tempPrice + change).toFixed(2));
        if (tempPrice > high) high = tempPrice;
        if (tempPrice < low) low = tempPrice;
        volume += Math.floor(Math.random() * 150 + 10);
      }
      const close = tempPrice;
      
      candles.push({
        time: Math.floor(candleTime / 1000), // Epoch seconds
        open,
        high,
        low,
        close,
        volume
      });
    }

    activeStocks[stock.symbol].currentPrice = tempPrice;
    activeStocks[stock.symbol].high = Math.max(...candles.map(c => c.high));
    activeStocks[stock.symbol].low = Math.min(...candles.map(c => c.low));
    const prevClose = activeStocks[stock.symbol].prevClosePrice;
    activeStocks[stock.symbol].changePercent = parseFloat((((tempPrice - prevClose) / prevClose) * 100).toFixed(2));

    // Save history array in Redis
    const redisKey = `candles:${stock.symbol}`;
    await redisClient.del(redisKey);
    for (const candle of candles) {
      await redisClient.rPush(redisKey, JSON.stringify(candle));
    }
    
    // Set initial active 1-minute candle
    const roundedTime = Math.floor(now / 60000) * 60;
    currentCandles[stock.symbol] = {
      time: roundedTime,
      open: tempPrice,
      high: tempPrice,
      low: tempPrice,
      close: tempPrice,
      volume: 0
    };

    // Cache current price
    await redisClient.hSet('stock_prices', stock.symbol, JSON.stringify(activeStocks[stock.symbol]));
  }
  console.log('Stock historical seeding finished.');
}

// Start simulation tick interval (runs every 1 second)
// Only called on the designated simulator instance (START_SIMULATOR=true)
function startSimulation() {
  if (tickInterval) clearInterval(tickInterval);
  
  tickInterval = setInterval(async () => {
    const now = Date.now();
    const currentSecondUnix = Math.floor(now / 1000);
    const currentMinuteUnix = Math.floor(now / 60000) * 60;

    for (const symbol of Object.keys(activeStocks)) {
      const stock = activeStocks[symbol];
      const change = stock.currentPrice * (stock.drift + stock.volatility * randomNormal());
      const newPrice = parseFloat((stock.currentPrice + change).toFixed(2));
      
      stock.currentPrice = newPrice;
      if (newPrice > stock.high) stock.high = newPrice;
      if (newPrice < stock.low) stock.low = newPrice;
      
      stock.changePercent = parseFloat((((newPrice - stock.prevClosePrice) / stock.prevClosePrice) * 100).toFixed(2));
      
      // Update running minute candle
      const candle = currentCandles[symbol];
      if (currentMinuteUnix > candle.time) {
        // Minutes rolled over! Save old candle to Redis
        const completedCandle = { ...candle, close: stock.currentPrice };
        const redisKey = `candles:${symbol}`;
        await redisClient.rPush(redisKey, JSON.stringify(completedCandle));
        // Keep candle list capped at 500 items to avoid infinite growth
        const len = await redisClient.lLen(redisKey);
        if (len > 500) {
          await redisClient.lPop(redisKey);
        }
        
        // Broadcast completed candle update (via Redis Adapter, all nodes receive this)
        socketService.emitToAll('candle_close', { symbol, candle: completedCandle });

        // Start new candle
        currentCandles[symbol] = {
          time: currentMinuteUnix,
          open: stock.currentPrice,
          high: stock.currentPrice,
          low: stock.currentPrice,
          close: stock.currentPrice,
          volume: Math.floor(Math.random() * 50 + 1)
        };
      } else {
        // Update current candle
        candle.high = Math.max(candle.high, stock.currentPrice);
        candle.low = Math.min(candle.low, stock.currentPrice);
        candle.close = stock.currentPrice;
        candle.volume += Math.floor(Math.random() * 10 + 1);
      }

      // Cache updated stock status in Redis
      await redisClient.hSet('stock_prices', symbol, JSON.stringify(stock));

      // --- Publish price update to Pub/Sub so all replica nodes sync in-memory state ---
      await redisClient.publish('stock_price_updates', JSON.stringify({ symbol, stock }));
      
      // Broadcast live stock tick (via Redis Adapter, all nodes receive this)
      socketService.emitToAll('stock_tick', {
        symbol,
        price: stock.currentPrice,
        changePercent: stock.changePercent,
        high: stock.high,
        low: stock.low,
        time: currentSecondUnix
      });

      // Generate and broadcast simulated order book (via Redis Adapter, all nodes receive this)
      const orderBook = generateOrderBook(stock.currentPrice, stock.volatility);
      socketService.emitToAll('order_book', {
        symbol,
        bids: orderBook.bids,
        asks: orderBook.asks
      });

      // Trigger limit order matching check for this tick price
      // Run asynchronously to not block the main tick loop
      orderMatchingService.checkLimitOrders(symbol, stock.currentPrice).catch(err => {
        console.error(`Error matching limit orders for ${symbol}:`, err);
      });
    }
  }, 1000);
}

/**
 * initReplica() — called on backend API replicas (START_SIMULATOR=false).
 *
 * - Populates activeStocks from the Redis hash (set by the simulator) so REST
 *   API endpoints can resolve stock prices without hitting the DB.
 * - Subscribes to the stock_price_updates Pub/Sub channel so that in-memory
 *   data stays synchronized with every simulator tick.
 */
async function initReplica() {
  console.log('[Replica] Initializing stock data from Redis...');

  // Seed defaults so REST endpoints are never empty even before first Redis write
  for (const stock of STOCKS_CONFIG) {
    activeStocks[stock.symbol] = {
      symbol: stock.symbol,
      name: stock.name,
      currentPrice: stock.basePrice,
      prevClosePrice: stock.basePrice,
      high: stock.basePrice,
      low: stock.basePrice,
      changePercent: 0,
      volatility: stock.volatility,
      drift: stock.drift,
    };
  }

  // Try to load current prices from Redis (populated by simulator)
  try {
    const all = await redisClient.hGetAll('stock_prices');
    if (all && Object.keys(all).length > 0) {
      for (const [symbol, raw] of Object.entries(all)) {
        try {
          activeStocks[symbol] = JSON.parse(raw);
        } catch (_) {}
      }
      console.log('[Replica] Loaded stock prices from Redis successfully.');
    } else {
      console.log('[Replica] No Redis stock prices yet — using config defaults.');
    }
  } catch (err) {
    console.error('[Replica] Failed to load stock prices from Redis:', err);
  }

  // Subscribe to stock_price_updates channel to keep activeStocks in sync
  try {
    subscriberClient = createClient({
      url: process.env.REDIS_URL || 'redis://localhost:6379',
    });
    subscriberClient.on('error', (err) =>
      console.error('[Replica] Redis subscriber error:', err)
    );
    await subscriberClient.connect();

    await subscriberClient.subscribe('stock_price_updates', (message) => {
      try {
        const { symbol, stock } = JSON.parse(message);
        if (symbol && stock) {
          activeStocks[symbol] = stock;
        }
      } catch (err) {
        console.error('[Replica] Failed to parse stock_price_updates message:', err);
      }
    });

    console.log('[Replica] Subscribed to stock_price_updates channel.');
  } catch (err) {
    console.error('[Replica] Failed to connect subscriber client:', err);
  }
}

const getStocks = () => Object.values(activeStocks);
const getStock = (symbol) => activeStocks[symbol];

module.exports = {
  seedHistoricalData,
  startSimulation,
  initReplica,
  getStocks,
  getStock
};
