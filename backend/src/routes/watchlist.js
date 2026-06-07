const express = require('express');
const router = express.Router();
const db = require('../config/db');
const auth = require('../middleware/auth');
const stockSimulator = require('../services/stockSimulator');

// GET /api/watchlist
// Returns the list of stocks watched by the user, populated with their current simulated price details.
router.get('/', auth, async (req, res) => {
  try {
    const userId = req.user.id;
    const result = await db.query('SELECT symbol FROM watchlist WHERE user_id = $1', [userId]);
    
    const symbols = result.rows.map(r => r.symbol);
    const watchedStocks = symbols.map(sym => {
      const stock = stockSimulator.getStock(sym);
      return stock || { symbol: sym, currentPrice: 0, changePercent: 0, error: 'Unavailable' };
    });

    res.json(watchedStocks);
  } catch (err) {
    console.error('Error fetching watchlist:', err);
    res.status(500).json({ message: 'Server error fetching watchlist' });
  }
});

// POST /api/watchlist
// Add a symbol to the user's watchlist
router.post('/', auth, async (req, res) => {
  const { symbol } = req.body;
  const userId = req.user.id;

  if (!symbol) {
    return res.status(400).json({ message: 'Symbol is required' });
  }

  const cleanSymbol = symbol.toUpperCase();

  try {
    const stock = stockSimulator.getStock(cleanSymbol);
    if (!stock) {
      return res.status(400).json({ message: 'Invalid symbol. Not traded on this simulator.' });
    }

    // Insert ignoring duplicate key constraint (primary key is user_id, symbol)
    await db.query(
      'INSERT INTO watchlist (user_id, symbol) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [userId, cleanSymbol]
    );

    res.status(201).json({ success: true, message: `Added ${cleanSymbol} to watchlist` });
  } catch (err) {
    console.error('Error adding to watchlist:', err);
    res.status(500).json({ message: 'Server error updating watchlist' });
  }
});

// DELETE /api/watchlist/:symbol
// Remove a symbol from the user's watchlist
router.delete('/:symbol', auth, async (req, res) => {
  const symbol = req.params.symbol.toUpperCase();
  const userId = req.user.id;

  try {
    await db.query('DELETE FROM watchlist WHERE user_id = $1 AND symbol = $2', [userId, symbol]);
    res.json({ success: true, message: `Removed ${symbol} from watchlist` });
  } catch (err) {
    console.error('Error deleting from watchlist:', err);
    res.status(500).json({ message: 'Server error updating watchlist' });
  }
});

module.exports = router;
