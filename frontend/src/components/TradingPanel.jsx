import React, { useState, useEffect } from 'react';
import { useSocket } from '../context/SocketContext';
import { ArrowRight, AlertCircle, CheckCircle } from 'lucide-react';

export default function TradingPanel({ symbol, token, cashBalance, holdings, onOrderPlaced }) {
  const { prices } = useSocket();
  const [side, setSide] = useState('BUY'); // BUY or SELL
  const [type, setType] = useState('MARKET'); // MARKET or LIMIT
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState(''); // Only active/editable for LIMIT order
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const activeStock = prices[symbol];
  const livePrice = activeStock?.price || 0;

  // Auto-fill limit price with live price when switching type or symbol
  useEffect(() => {
    if (type === 'LIMIT' && livePrice && !price) {
      setPrice(livePrice.toString());
    }
  }, [type, symbol, livePrice]);

  // Find owned shares for this symbol
  const holding = holdings.find(h => h.symbol === symbol);
  const sharesOwned = holding ? holding.shares : 0;

  const currentExecutionPrice = type === 'MARKET' ? livePrice : parseFloat(price) || 0;
  const totalCost = parseFloat((parseFloat(quantity || 0) * currentExecutionPrice).toFixed(2));

  const handlePercentageAllocation = (pct) => {
    if (!currentExecutionPrice || currentExecutionPrice <= 0) return;
    
    if (side === 'BUY') {
      const maxCash = cashBalance;
      const targetCash = maxCash * pct;
      const qty = parseFloat((targetCash / currentExecutionPrice).toFixed(4));
      setQuantity(qty > 0 ? qty.toString() : '');
    } else {
      const qty = parseFloat((sharesOwned * pct).toFixed(4));
      setQuantity(qty > 0 ? qty.toString() : '');
    }
  };

  const handleOrderSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const qty = parseFloat(quantity);
    const limitPrice = parseFloat(price);

    if (isNaN(qty) || qty <= 0) {
      setError('Please enter a valid quantity');
      return;
    }

    if (type === 'LIMIT' && (isNaN(limitPrice) || limitPrice <= 0)) {
      setError('Please enter a valid limit price');
      return;
    }

    if (side === 'BUY' && totalCost > cashBalance) {
      setError(`Insufficient cash balance ($${cashBalance.toFixed(2)} available)`);
      return;
    }

    if (side === 'SELL' && qty > sharesOwned) {
      setError(`Insufficient shares (${sharesOwned} owned)`);
      return;
    }

    setLoading(true);
    const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';

    try {
      const response = await fetch(`${apiUrl}/api/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          symbol,
          side,
          type,
          price: type === 'LIMIT' ? limitPrice : null,
          quantity: qty
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Failed to submit order');
      }

      setSuccess(
        type === 'MARKET'
          ? `Market order executed! ${side === 'BUY' ? 'Bought' : 'Sold'} ${qty} ${symbol}`
          : `Limit order placed successfully at $${limitPrice.toFixed(2)}`
      );
      setQuantity('');
      if (type === 'MARKET') setPrice('');
      
      // Trigger parent update
      onOrderPlaced();
    } catch (err) {
      setError(err.message || 'Order submission failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="glass-panel" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '15px' }}>
      <h3 style={{ fontSize: '15px', fontWeight: 700 }}>Place Order</h3>

      {/* Buy/Sell Toggles */}
      <div style={{ display: 'flex', background: 'var(--bg-input)', padding: '4px', borderRadius: '8px' }}>
        <button
          type="button"
          onClick={() => { setSide('BUY'); setError(''); setSuccess(''); }}
          style={{
            flex: 1,
            padding: '8px',
            borderRadius: '6px',
            background: side === 'BUY' ? 'var(--color-up)' : 'transparent',
            color: side === 'BUY' ? 'white' : 'var(--text-secondary)',
            fontWeight: 700
          }}
        >
          BUY
        </button>
        <button
          type="button"
          onClick={() => { setSide('SELL'); setError(''); setSuccess(''); }}
          style={{
            flex: 1,
            padding: '8px',
            borderRadius: '6px',
            background: side === 'SELL' ? 'var(--color-down)' : 'transparent',
            color: side === 'SELL' ? 'white' : 'var(--text-secondary)',
            fontWeight: 700
          }}
        >
          SELL
        </button>
      </div>

      {error && (
        <div style={{
          background: 'var(--color-down-glow)',
          border: '1px solid rgba(239, 68, 68, 0.15)',
          padding: '10px',
          borderRadius: '8px',
          color: 'var(--color-down)',
          fontSize: '12px',
          display: 'flex',
          gap: '6px'
        }}>
          <AlertCircle size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div style={{
          background: 'var(--color-up-glow)',
          border: '1px solid rgba(16, 185, 129, 0.15)',
          padding: '10px',
          borderRadius: '8px',
          color: 'var(--color-up)',
          fontSize: '12px',
          display: 'flex',
          gap: '6px'
        }}>
          <CheckCircle size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{success}</span>
        </div>
      )}

      <form onSubmit={handleOrderSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
        {/* Order Type Toggle */}
        <div>
          <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '6px', fontWeight: 600 }}>
            ORDER TYPE
          </label>
          <select value={type} onChange={(e) => { setType(e.target.value); setError(''); setSuccess(''); }}>
            <option value="MARKET">Market Order</option>
            <option value="LIMIT">Limit Order</option>
          </select>
        </div>

        {/* Limit Price (Conditional) */}
        {type === 'LIMIT' && (
          <div>
            <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '6px', fontWeight: 600 }}>
              LIMIT PRICE (USD)
            </label>
            <input
              type="number"
              step="0.01"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder={livePrice.toFixed(2)}
              required
            />
          </div>
        )}

        {/* Quantity */}
        <div>
          <label style={{ display: 'block', fontSize: '11px', color: 'var(--text-secondary)', marginBottom: '6px', fontWeight: 600 }}>
            QUANTITY
          </label>
          <input
            type="number"
            step="0.0001"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder="0.00"
            required
          />
        </div>

        {/* Quick Percent Buttons */}
        <div style={{ display: 'flex', gap: '6px' }}>
          {[0.1, 0.25, 0.5, 1.0].map((val) => (
            <button
              key={val}
              type="button"
              className="btn-secondary"
              onClick={() => handlePercentageAllocation(val)}
              style={{ flex: 1, padding: '5px 0', fontSize: '11px' }}
            >
              {val === 1.0 ? 'MAX' : `${val * 100}%`}
            </button>
          ))}
        </div>

        {/* Asset ownership status indicator */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '12px',
          color: 'var(--text-secondary)',
          background: 'rgba(255,255,255,0.01)',
          padding: '8px 10px',
          borderRadius: '8px',
          border: '1px dashed var(--border-color)'
        }}>
          <span>Available cash:</span>
          <span className="mono" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
            ${cashBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '12px',
          color: 'var(--text-secondary)',
          background: 'rgba(255,255,255,0.01)',
          padding: '8px 10px',
          borderRadius: '8px',
          border: '1px dashed var(--border-color)',
          marginTop: '-6px'
        }}>
          <span>Shares owned:</span>
          <span className="mono" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
            {sharesOwned.toFixed(4)}
          </span>
        </div>

        {/* Total calculation indicator */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          padding: '10px 0',
          borderTop: '1px solid var(--border-color)',
          marginTop: '5px'
        }}>
          <span style={{ fontWeight: 600, fontSize: '13px' }}>
            {side === 'BUY' ? 'Estimated Cost:' : 'Estimated Credit:'}
          </span>
          <span className="mono" style={{ fontSize: '18px', fontWeight: 800, color: side === 'BUY' ? 'white' : 'var(--color-up)' }}>
            ${totalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>

        {/* Action Button */}
        <button
          type="submit"
          className={side === 'BUY' ? 'btn-success' : 'btn-danger'}
          style={{ width: '100%', padding: '12px', gap: '8px' }}
          disabled={loading || livePrice === 0}
        >
          <span>{side === 'BUY' ? 'BUY' : 'SELL'} {symbol}</span>
          <ArrowRight size={16} />
        </button>
      </form>
    </div>
  );
}
