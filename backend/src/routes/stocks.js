const express = require('express');
const router = express.Router();
const redisClient = require('../config/redis');
const stockSimulator = require('../services/stockSimulator');

// GET /api/stocks
// Returns the list of all active stocks with their current state (price, high, low, change, etc.)
router.get('/', (req, res) => {
  try {
    const stocks = stockSimulator.getStocks();
    res.json(stocks);
  } catch (err) {
    console.error('Error getting stocks list:', err);
    res.status(500).json({ message: 'Server error getting stocks list' });
  }
});

// GET /api/stocks/:symbol
// Returns a single stock's current info
router.get('/:symbol', (req, res) => {
  try {
    const symbol = req.params.symbol.toUpperCase();
    const stock = stockSimulator.getStock(symbol);
    if (!stock) {
      return res.status(404).json({ message: 'Stock not found' });
    }
    res.json(stock);
  } catch (err) {
    console.error('Error getting stock:', err);
    res.status(500).json({ message: 'Server error getting stock' });
  }
});

// GET /api/stocks/:symbol/candles
// Fetches the historical minute OHLCV candles from Redis for charts
router.get('/:symbol/candles', async (req, res) => {
  try {
    const symbol = req.params.symbol.toUpperCase();
    const stock = stockSimulator.getStock(symbol);
    if (!stock) {
      return res.status(404).json({ message: 'Stock not found' });
    }

    const redisKey = `candles:${symbol}`;
    const rawCandles = await redisClient.lRange(redisKey, 0, -1);
    
    const candles = rawCandles.map(c => JSON.parse(c));
    res.json(candles);
  } catch (err) {
    console.error('Error fetching candles:', err);
    res.status(500).json({ message: 'Server error fetching historical chart data' });
  }
});

module.exports = router;
