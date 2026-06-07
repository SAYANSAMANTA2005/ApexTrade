const express = require('express');
const router = express.Router();
const db = require('../config/db');
const auth = require('../middleware/auth');
const stockSimulator = require('../services/stockSimulator');

// GET /api/portfolio
// Returns cash balance, holdings, overall portfolio value, cost basis, and total P&L.
router.get('/', auth, async (req, res) => {
  try {
    const userId = req.user.id;

    // Get user cash balance
    const userRes = await db.query('SELECT cash_balance FROM users WHERE id = $1', [userId]);
    if (userRes.rows.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }
    const cashBalance = parseFloat(userRes.rows[0].cash_balance);

    // Get holdings
    const holdingsRes = await db.query('SELECT symbol, shares, average_buy_price FROM holdings WHERE user_id = $1', [userId]);
    const dbHoldings = holdingsRes.rows;

    let totalHoldingsValue = 0;
    let totalCostBasis = 0;

    const holdings = dbHoldings.map((h) => {
      const symbol = h.symbol;
      const shares = parseFloat(h.shares);
      const avgPrice = parseFloat(h.average_buy_price);
      
      // Get current simulated price
      const stock = stockSimulator.getStock(symbol);
      const currentPrice = stock ? stock.currentPrice : avgPrice; // Fallback to purchase price if simulator hasn't started or doesn't support the ticker
      
      const marketValue = parseFloat((shares * currentPrice).toFixed(2));
      const costBasis = parseFloat((shares * avgPrice).toFixed(2));
      const profitLoss = parseFloat((marketValue - costBasis).toFixed(2));
      const profitLossPercent = costBasis > 0 ? parseFloat(((profitLoss / costBasis) * 100).toFixed(2)) : 0;

      totalHoldingsValue += marketValue;
      totalCostBasis += costBasis;

      return {
        symbol,
        shares,
        averageBuyPrice: avgPrice,
        currentPrice,
        marketValue,
        costBasis,
        profitLoss,
        profitLossPercent,
      };
    });

    const portfolioValue = parseFloat((cashBalance + totalHoldingsValue).toFixed(2));
    const totalProfitLoss = parseFloat((totalHoldingsValue - totalCostBasis).toFixed(2));
    const totalProfitLossPercent = totalCostBasis > 0 ? parseFloat(((totalProfitLoss / totalCostBasis) * 100).toFixed(2)) : 0;

    res.json({
      cashBalance,
      holdings,
      totalHoldingsValue: parseFloat(totalHoldingsValue.toFixed(2)),
      portfolioValue,
      totalProfitLoss,
      totalProfitLossPercent,
    });
  } catch (err) {
    console.error('Error fetching portfolio:', err);
    res.status(500).json({ message: 'Server error fetching portfolio data' });
  }
});

module.exports = router;
