const db = require('../config/db');
const socketService = require('./socketService');

// Execute a market order immediately
async function executeMarketOrder(userId, symbol, side, quantity, currentPrice) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');

    // 1. Get user details for balance verification
    const userRes = await client.query('SELECT cash_balance FROM users WHERE id = $1 FOR UPDATE', [userId]);
    if (userRes.rows.length === 0) {
      throw new Error('User not found');
    }
    const cashBalance = parseFloat(userRes.rows[0].cash_balance);
    const totalCost = parseFloat((quantity * currentPrice).toFixed(2));

    if (side === 'BUY') {
      if (cashBalance < totalCost) {
        throw new Error(`Insufficient funds. Required: $${totalCost.toFixed(2)}, Available: $${cashBalance.toFixed(2)}`);
      }
      
      // Deduct cash balance
      await client.query('UPDATE users SET cash_balance = cash_balance - $1 WHERE id = $2', [totalCost, userId]);

      // Update holdings
      const holdingRes = await client.query('SELECT shares, average_buy_price FROM holdings WHERE user_id = $1 AND symbol = $2 FOR UPDATE', [userId, symbol]);
      if (holdingRes.rows.length > 0) {
        const currentShares = parseFloat(holdingRes.rows[0].shares);
        const currentAvg = parseFloat(holdingRes.rows[0].average_buy_price);
        const newShares = currentShares + quantity;
        const newAvg = parseFloat(((currentShares * currentAvg + totalCost) / newShares).toFixed(2));
        
        await client.query('UPDATE holdings SET shares = $1, average_buy_price = $2 WHERE user_id = $3 AND symbol = $4', [newShares, newAvg, userId, symbol]);
      } else {
        await client.query('INSERT INTO holdings (user_id, symbol, shares, average_buy_price) VALUES ($1, $2, $3, $4)', [userId, symbol, quantity, currentPrice]);
      }

    } else if (side === 'SELL') {
      // Verify holdings
      const holdingRes = await client.query('SELECT shares FROM holdings WHERE user_id = $1 AND symbol = $2 FOR UPDATE', [userId, symbol]);
      if (holdingRes.rows.length === 0 || parseFloat(holdingRes.rows[0].shares) < quantity) {
        throw new Error(`Insufficient shares. Required: ${quantity}, Available: ${holdingRes.rows.length > 0 ? holdingRes.rows[0].shares : 0}`);
      }

      const currentShares = parseFloat(holdingRes.rows[0].shares);
      const newShares = currentShares - quantity;

      if (newShares === 0) {
        await client.query('DELETE FROM holdings WHERE user_id = $1 AND symbol = $2', [userId, symbol]);
      } else {
        await client.query('UPDATE holdings SET shares = $1 WHERE user_id = $2 AND symbol = $3', [newShares, userId, symbol]);
      }

      // Add cash balance
      await client.query('UPDATE users SET cash_balance = cash_balance + $1 WHERE id = $2', [totalCost, userId]);
    }

    // 2. Insert completed order
    const orderRes = await client.query(
      `INSERT INTO orders (user_id, symbol, side, type, price, quantity, filled_quantity, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [userId, symbol, side, 'MARKET', currentPrice, quantity, quantity, 'COMPLETED']
    );
    const order = orderRes.rows[0];

    // 3. Insert trade execution log
    await client.query(
      `INSERT INTO trades (order_id, user_id, symbol, side, price, quantity)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [order.id, userId, symbol, side, currentPrice, quantity]
    );

    await client.query('COMMIT');

    // Get fresh portfolio/balance data to notify frontend
    const updatedUserRes = await client.query('SELECT cash_balance FROM users WHERE id = $1', [userId]);
    const updatedHoldingsRes = await client.query('SELECT * FROM holdings WHERE user_id = $1', [userId]);

    const updatedData = {
      cashBalance: parseFloat(updatedUserRes.rows[0].cash_balance),
      holdings: updatedHoldingsRes.rows.map(h => ({
        symbol: h.symbol,
        shares: parseFloat(h.shares),
        averageBuyPrice: parseFloat(h.average_buy_price)
      }))
    };

    // Notify user via Socket.io
    socketService.emitToUser(userId, 'order_executed', {
      order,
      ...updatedData
    });

    return { success: true, order, ...updatedData };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// Scans pending limit orders and executes any that cross the target simulated price
async function checkLimitOrders(symbol, currentPrice) {
  // Query all pending limit orders for this symbol
  const pendingRes = await db.query(
    "SELECT * FROM orders WHERE symbol = $1 AND type = 'LIMIT' AND status = 'PENDING'",
    [symbol]
  );

  const pendingOrders = pendingRes.rows;
  if (pendingOrders.length === 0) return;

  for (const order of pendingOrders) {
    const limitPrice = parseFloat(order.price);
    const quantity = parseFloat(order.quantity);
    let shouldTrigger = false;

    if (order.side === 'BUY' && currentPrice <= limitPrice) {
      shouldTrigger = true;
    } else if (order.side === 'SELL' && currentPrice >= limitPrice) {
      shouldTrigger = true;
    }

    if (shouldTrigger) {
      const client = await db.connect();
      try {
        await client.query('BEGIN');

        // Re-verify order status and lock row
        const verifyRes = await client.query(
          "SELECT status FROM orders WHERE id = $1 FOR UPDATE",
          [order.id]
        );
        if (verifyRes.rows.length === 0 || verifyRes.rows[0].status !== 'PENDING') {
          await client.query('COMMIT');
          client.release();
          continue; // Order was already filled or cancelled
        }

        const userId = order.user_id;
        const totalCost = parseFloat((quantity * limitPrice).toFixed(2)); // Standard limit order executes at limit price

        if (order.side === 'BUY') {
          const userRes = await client.query('SELECT cash_balance FROM users WHERE id = $1 FOR UPDATE', [userId]);
          const cashBalance = parseFloat(userRes.rows[0].cash_balance);

          if (cashBalance < totalCost) {
            // Cancel limit order due to insufficient balance at execution time
            await client.query("UPDATE orders SET status = 'CANCELLED' WHERE id = $1", [order.id]);
            await client.query('COMMIT');
            socketService.emitToUser(userId, 'order_cancelled', {
              orderId: order.id,
              reason: 'Insufficient cash balance at target trigger price.'
            });
            client.release();
            continue;
          }

          // Deduct cash
          await client.query('UPDATE users SET cash_balance = cash_balance - $1 WHERE id = $2', [totalCost, userId]);

          // Update holdings
          const holdingRes = await client.query(
            'SELECT shares, average_buy_price FROM holdings WHERE user_id = $1 AND symbol = $2 FOR UPDATE',
            [userId, symbol]
          );

          if (holdingRes.rows.length > 0) {
            const currentShares = parseFloat(holdingRes.rows[0].shares);
            const currentAvg = parseFloat(holdingRes.rows[0].average_buy_price);
            const newShares = currentShares + quantity;
            const newAvg = parseFloat(((currentShares * currentAvg + totalCost) / newShares).toFixed(2));
            
            await client.query(
              'UPDATE holdings SET shares = $1, average_buy_price = $2 WHERE user_id = $3 AND symbol = $4',
              [newShares, newAvg, userId, symbol]
            );
          } else {
            await client.query(
              'INSERT INTO holdings (user_id, symbol, shares, average_buy_price) VALUES ($1, $2, $3, $4)',
              [userId, symbol, quantity, limitPrice]
            );
          }

        } else if (order.side === 'SELL') {
          const holdingRes = await client.query(
            'SELECT shares FROM holdings WHERE user_id = $1 AND symbol = $2 FOR UPDATE',
            [userId, symbol]
          );

          if (holdingRes.rows.length === 0 || parseFloat(holdingRes.rows[0].shares) < quantity) {
            // Cancel limit order due to insufficient shares at execution time
            await client.query("UPDATE orders SET status = 'CANCELLED' WHERE id = $1", [order.id]);
            await client.query('COMMIT');
            socketService.emitToUser(userId, 'order_cancelled', {
              orderId: order.id,
              reason: 'Insufficient shares to execute limit sell.'
            });
            client.release();
            continue;
          }

          const currentShares = parseFloat(holdingRes.rows[0].shares);
          const newShares = currentShares - quantity;

          if (newShares === 0) {
            await client.query('DELETE FROM holdings WHERE user_id = $1 AND symbol = $2', [userId, symbol]);
          } else {
            await client.query('UPDATE holdings SET shares = $1 WHERE user_id = $2 AND symbol = $3', [newShares, userId, symbol]);
          }

          // Add cash
          await client.query('UPDATE users SET cash_balance = cash_balance + $1 WHERE id = $2', [totalCost, userId]);
        }

        // Update order status
        await client.query(
          "UPDATE orders SET status = 'COMPLETED', filled_quantity = $1 WHERE id = $2",
          [quantity, order.id]
        );

        // Record trade
        await client.query(
          `INSERT INTO trades (order_id, user_id, symbol, side, price, quantity)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [order.id, userId, symbol, order.side, limitPrice, quantity]
        );

        await client.query('COMMIT');

        // Fetch new states to notify user
        const updatedUserRes = await client.query('SELECT cash_balance FROM users WHERE id = $1', [userId]);
        const updatedHoldingsRes = await client.query('SELECT * FROM holdings WHERE user_id = $1', [userId]);

        const updatedData = {
          cashBalance: parseFloat(updatedUserRes.rows[0].cash_balance),
          holdings: updatedHoldingsRes.rows.map(h => ({
            symbol: h.symbol,
            shares: parseFloat(h.shares),
            averageBuyPrice: parseFloat(h.average_buy_price)
          }))
        };

        socketService.emitToUser(userId, 'order_executed', {
          order: { ...order, status: 'COMPLETED', filled_quantity: quantity },
          ...updatedData
        });

      } catch (err) {
        await client.query('ROLLBACK');
        console.error('Error executing limit order ID', order.id, err);
      } finally {
        client.release();
      }
    }
  }
}

module.exports = {
  executeMarketOrder,
  checkLimitOrders
};
