const express = require('express');
const router = express.Router();
const db = require('../config/db');
const auth = require('../middleware/auth');
const stockSimulator = require('../services/stockSimulator');
const orderMatchingService = require('../services/orderMatchingService');

// POST /api/orders
// Place a buy/sell order (MARKET or LIMIT)
router.post('/', auth, async (req, res) => {
  const { symbol, side, type, price, quantity } = req.body;
  const userId = req.user.id;

  // Validation
  if (!symbol || !side || !type || !quantity || parseFloat(quantity) <= 0) {
    return res.status(400).json({ message: 'Invalid order parameters' });
  }

  const cleanSide = side.toUpperCase();
  const cleanType = type.toUpperCase();
  const numQuantity = parseFloat(quantity);
  const numPrice = price ? parseFloat(price) : null;

  if (cleanSide !== 'BUY' && cleanSide !== 'SELL') {
    return res.status(400).json({ message: 'Side must be BUY or SELL' });
  }

  if (cleanType !== 'MARKET' && cleanType !== 'LIMIT') {
    return res.status(400).json({ message: 'Type must be MARKET or LIMIT' });
  }

  if (cleanType === 'LIMIT' && (!numPrice || numPrice <= 0)) {
    return res.status(400).json({ message: 'Price is required for LIMIT orders and must be positive' });
  }

  try {
    // Check if the stock exists in the simulator
    const stock = stockSimulator.getStock(symbol.toUpperCase());
    if (!stock) {
      return res.status(400).json({ message: `Symbol ${symbol} is not available for trading` });
    }

    const currentPrice = stock.currentPrice;

    if (cleanType === 'MARKET') {
      // Execute market order immediately
      const result = await orderMatchingService.executeMarketOrder(
        userId,
        symbol.toUpperCase(),
        cleanSide,
        numQuantity,
        currentPrice
      );
      return res.status(200).json(result);
    } else {
      // For LIMIT orders: check if user has resources at placement time
      if (cleanSide === 'BUY') {
        const userRes = await db.query('SELECT cash_balance FROM users WHERE id = $1', [userId]);
        const cashBalance = parseFloat(userRes.rows[0].cash_balance);
        const totalCost = numQuantity * numPrice;
        if (cashBalance < totalCost) {
          return res.status(400).json({ message: `Insufficient cash balance to place this order ($${totalCost.toFixed(2)} needed, $${cashBalance.toFixed(2)} available)` });
        }
      } else {
        const holdingRes = await db.query('SELECT shares FROM holdings WHERE user_id = $1 AND symbol = $2', [userId, symbol.toUpperCase()]);
        const sharesOwned = holdingRes.rows.length > 0 ? parseFloat(holdingRes.rows[0].shares) : 0;
        if (sharesOwned < numQuantity) {
          return res.status(400).json({ message: `Insufficient shares to place sell order (${numQuantity} needed, ${sharesOwned} owned)` });
        }
      }

      // Insert pending limit order into database
      const orderRes = await db.query(
        `INSERT INTO orders (user_id, symbol, side, type, price, quantity, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'PENDING') RETURNING *`,
        [userId, symbol.toUpperCase(), cleanSide, 'LIMIT', numPrice, numQuantity]
      );
      
      const order = orderRes.rows[0];

      return res.status(201).json({
        success: true,
        message: 'Limit order placed successfully',
        order
      });
    }
  } catch (err) {
    console.error('Order placement error:', err);
    res.status(500).json({ message: err.message || 'Server error placing order' });
  }
});

// GET /api/orders/pending
// Get all pending limit orders for the logged-in user
router.get('/pending', auth, async (req, res) => {
  try {
    const result = await db.query(
      "SELECT * FROM orders WHERE user_id = $1 AND status = 'PENDING' ORDER BY created_at DESC",
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching pending orders:', err);
    res.status(500).json({ message: 'Server error fetching pending orders' });
  }
});

// GET /api/orders/history
// Get all executed or cancelled orders for the logged-in user
router.get('/history', auth, async (req, res) => {
  try {
    const result = await db.query(
      "SELECT * FROM orders WHERE user_id = $1 AND status IN ('COMPLETED', 'CANCELLED') ORDER BY created_at DESC LIMIT 50",
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching order history:', err);
    res.status(500).json({ message: 'Server error fetching order history' });
  }
});

// POST /api/orders/:id/cancel
// Cancel a pending limit order
router.post('/:id/cancel', auth, async (req, res) => {
  const orderId = req.params.id;
  const userId = req.user.id;

  try {
    const orderRes = await db.query('SELECT * FROM orders WHERE id = $1 AND user_id = $2', [orderId, userId]);
    if (orderRes.rows.length === 0) {
      return res.status(404).json({ message: 'Order not found or unauthorized' });
    }

    const order = orderRes.rows[0];
    if (order.status !== 'PENDING') {
      return res.status(400).json({ message: `Cannot cancel order with status: ${order.status}` });
    }

    await db.query("UPDATE orders SET status = 'CANCELLED' WHERE id = $1", [orderId]);

    res.json({
      success: true,
      message: 'Order cancelled successfully',
      orderId
    });
  } catch (err) {
    console.error('Cancel order error:', err);
    res.status(500).json({ message: 'Server error cancelling order' });
  }
});

module.exports = router;
