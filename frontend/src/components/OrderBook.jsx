import React from 'react';
import { useSocket } from '../context/SocketContext';
import { Layers } from 'lucide-react';

export default function OrderBook({ symbol }) {
  const { orderBooks, prices } = useSocket();

  const activeBook = orderBooks[symbol] || { bids: [], asks: [] };
  const activePrice = prices[symbol]?.price || 0;
  const isUp = (prices[symbol]?.changePercent || 0) >= 0;

  // Render a depth row (Ask / Bid)
  const renderRow = (price, quantity, maxQty, type) => {
    // Percentage width for background bar representation
    const widthPct = Math.min(100, (quantity / maxQty) * 100);
    const priceColor = type === 'bid' ? 'var(--color-up)' : 'var(--color-down)';
    
    return (
      <div key={`${type}-${price}`} className="orderbook-row" style={{ zIndex: 1, position: 'relative' }}>
        <div 
          className={`orderbook-depth-bg ${type}`} 
          style={{ width: `${widthPct}%` }}
        />
        <span style={{ color: priceColor, position: 'relative', zIndex: 1 }}>
          ${price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
        <span style={{ textAlign: 'right', color: 'var(--text-primary)', position: 'relative', zIndex: 1 }}>
          {quantity.toLocaleString()}
        </span>
      </div>
    );
  };

  // Find max volume to scale the background depth bars
  const allOrders = [...activeBook.bids, ...activeBook.asks];
  const maxQty = allOrders.length > 0 ? Math.max(...allOrders.map(o => o.quantity)) : 1;

  // Layout asks in descending order (highest ask on top, lowest ask right above current price)
  const sortedAsks = [...activeBook.asks].sort((a, b) => b.price - a.price);
  const sortedBids = [...activeBook.bids].sort((a, b) => b.price - a.price);

  return (
    <div className="glass-panel" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '15px' }}>
        <Layers size={16} style={{ color: 'var(--color-brand)' }} />
        Order Book
      </h3>

      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: '300px' }}>
        {/* Table Headers */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, paddingBottom: '6px', borderBottom: '1px solid var(--border-color)' }}>
          <span>PRICE (USD)</span>
          <span style={{ textAlign: 'right' }}>SIZE</span>
        </div>

        {/* Ask Orders (Red) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', padding: '6px 0', justifyContent: 'flex-end', flex: 1 }}>
          {sortedAsks.length === 0 ? (
            <div style={{ textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>No asks</div>
          ) : (
            sortedAsks.map(o => renderRow(o.price, o.quantity, maxQty, 'ask'))
          )}
        </div>

        {/* Current Mid Price Spread */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '8px',
          margin: '4px 0',
          borderTop: '1px solid var(--border-color)',
          borderBottom: '1px solid var(--border-color)',
          background: 'rgba(255,255,255,0.02)',
          borderRadius: '6px'
        }}>
          <span className="mono" style={{
            fontSize: '15px',
            fontWeight: 800,
            color: isUp ? 'var(--color-up)' : 'var(--color-down)'
          }}>
            ${activePrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
          <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
            Spread: {activeBook.asks.length > 0 && activeBook.bids.length > 0
              ? `$${parseFloat((activeBook.asks[0].price - activeBook.bids[0].price).toFixed(2))}`
              : '$0.00'}
          </span>
        </div>

        {/* Bid Orders (Green) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', padding: '6px 0', flex: 1 }}>
          {sortedBids.length === 0 ? (
            <div style={{ textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>No bids</div>
          ) : (
            sortedBids.map(o => renderRow(o.price, o.quantity, maxQty, 'bid'))
          )}
        </div>
      </div>
    </div>
  );
}
