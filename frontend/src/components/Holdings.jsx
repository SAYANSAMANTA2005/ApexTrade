import React, { useState, useEffect } from 'react';
import { Briefcase, ListFilter, Trash2, XCircle, Clock } from 'lucide-react';

export default function Holdings({ token, holdings, selectedSymbol, onSelectSymbol, onOrderCancelled }) {
  const [activeTab, setActiveTab] = useState('holdings'); // holdings, pending, history
  const [pendingOrders, setPendingOrders] = useState([]);
  const [historyOrders, setHistoryOrders] = useState([]);
  const [loading, setLoading] = useState(false);

  const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';

  const fetchPendingOrders = async () => {
    try {
      const response = await fetch(`${apiUrl}/api/orders/pending`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await response.json();
      if (response.ok) {
        setPendingOrders(data);
      }
    } catch (err) {
      console.error('Failed to load pending orders:', err);
    }
  };

  const fetchHistoryOrders = async () => {
    try {
      const response = await fetch(`${apiUrl}/api/orders/history`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await response.json();
      if (response.ok) {
        setHistoryOrders(data);
      }
    } catch (err) {
      console.error('Failed to load history:', err);
    }
  };

  useEffect(() => {
    if (activeTab === 'pending') {
      fetchPendingOrders();
    } else if (activeTab === 'history') {
      fetchHistoryOrders();
    }
  }, [activeTab, holdings]); // Re-fetch on tab change or when holdings updates (signaling trade execution)

  const handleCancelOrder = async (orderId) => {
    setLoading(true);
    try {
      const response = await fetch(`${apiUrl}/api/orders/${orderId}/cancel`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (response.ok) {
        setPendingOrders(prev => prev.filter(o => o.id !== orderId));
        onOrderCancelled();
      }
    } catch (err) {
      console.error('Cancel order error:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="glass-panel" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '15px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="tabs-header" style={{ marginBottom: 0, borderBottom: 'none', gap: '8px' }}>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'holdings' ? 'active' : ''}`}
            onClick={() => setActiveTab('holdings')}
            style={{ paddingBottom: '6px', fontSize: '13px' }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Briefcase size={14} />
              Open Positions ({holdings.length})
            </span>
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'pending' ? 'active' : ''}`}
            onClick={() => setActiveTab('pending')}
            style={{ paddingBottom: '6px', fontSize: '13px' }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Clock size={14} />
              Working Orders ({pendingOrders.length})
            </span>
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`}
            onClick={() => setActiveTab('history')}
            style={{ paddingBottom: '6px', fontSize: '13px' }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <ListFilter size={14} />
              Order History
            </span>
          </button>
        </div>
      </div>

      <div style={{ overflowX: 'auto', minHeight: '180px' }}>
        {activeTab === 'holdings' && (
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
            <thead>
              <tr style={{ color: 'var(--text-muted)', borderBottom: '1px solid var(--border-color)', height: '32px' }}>
                <th style={{ paddingBottom: '8px' }}>ASSET</th>
                <th style={{ paddingBottom: '8px' }}>SHARES</th>
                <th style={{ paddingBottom: '8px' }}>AVG COST</th>
                <th style={{ paddingBottom: '8px' }}>MARKET VALUE</th>
                <th style={{ paddingBottom: '8px', textAlign: 'right' }}>RETURN (P&L)</th>
              </tr>
            </thead>
            <tbody>
              {holdings.length === 0 ? (
                <tr>
                  <td colSpan="5" style={{ textAlign: 'center', color: 'var(--text-muted)', paddingTop: '40px' }}>
                    No active positions. Buy some shares to see them here!
                  </td>
                </tr>
              ) : (
                holdings.map((h) => {
                  const isProfit = h.profitLoss >= 0;
                  return (
                    <tr
                      key={h.symbol}
                      onClick={() => onSelectSymbol(h.symbol)}
                      style={{
                        height: '48px',
                        borderBottom: '1px solid var(--border-color)',
                        cursor: 'pointer',
                        transition: 'background var(--transition-fast)'
                      }}
                      onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.01)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    >
                      <td style={{ fontWeight: 700 }}>{h.symbol}</td>
                      <td className="mono">{h.shares.toFixed(4)}</td>
                      <td className="mono">${h.averageBuyPrice.toFixed(2)}</td>
                      <td className="mono">${h.marketValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 600, color: isProfit ? 'var(--color-up)' : 'var(--color-down)' }}>
                        {isProfit ? '+' : ''}${h.profitLoss.toFixed(2)} ({isProfit ? '+' : ''}{h.profitLossPercent}%)
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}

        {activeTab === 'pending' && (
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
            <thead>
              <tr style={{ color: 'var(--text-muted)', borderBottom: '1px solid var(--border-color)', height: '32px' }}>
                <th style={{ paddingBottom: '8px' }}>TICKER</th>
                <th style={{ paddingBottom: '8px' }}>TYPE</th>
                <th style={{ paddingBottom: '8px' }}>LIMIT PRICE</th>
                <th style={{ paddingBottom: '8px' }}>QTY</th>
                <th style={{ paddingBottom: '8px' }}>PLACED AT</th>
                <th style={{ paddingBottom: '8px', textAlign: 'right' }}>ACTION</th>
              </tr>
            </thead>
            <tbody>
              {pendingOrders.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)', paddingTop: '40px' }}>
                    No working limit orders.
                  </td>
                </tr>
              ) : (
                pendingOrders.map((o) => (
                  <tr key={o.id} style={{ height: '48px', borderBottom: '1px solid var(--border-color)' }}>
                    <td style={{ fontWeight: 700 }}>{o.symbol}</td>
                    <td style={{ fontWeight: 600, color: o.side === 'BUY' ? 'var(--color-up)' : 'var(--color-down)' }}>
                      LIMIT {o.side}
                    </td>
                    <td className="mono">${parseFloat(o.price).toFixed(2)}</td>
                    <td className="mono">{parseFloat(o.quantity).toFixed(4)}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>
                      {new Date(o.created_at).toLocaleTimeString()}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => handleCancelOrder(o.id)}
                        disabled={loading}
                        style={{ padding: '6px 10px', fontSize: '11px', color: 'var(--color-down)', borderColor: 'rgba(239, 68, 68, 0.2)' }}
                      >
                        <Trash2 size={12} style={{ marginRight: '4px' }} />
                        Cancel
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {activeTab === 'history' && (
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
            <thead>
              <tr style={{ color: 'var(--text-muted)', borderBottom: '1px solid var(--border-color)', height: '32px' }}>
                <th style={{ paddingBottom: '8px' }}>TICKER</th>
                <th style={{ paddingBottom: '8px' }}>SIDE</th>
                <th style={{ paddingBottom: '8px' }}>TYPE</th>
                <th style={{ paddingBottom: '8px' }}>PRICE</th>
                <th style={{ paddingBottom: '8px' }}>QTY</th>
                <th style={{ paddingBottom: '8px' }}>STATUS</th>
                <th style={{ paddingBottom: '8px', textAlign: 'right' }}>TIMESTAMP</th>
              </tr>
            </thead>
            <tbody>
              {historyOrders.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)', paddingTop: '40px' }}>
                    No transaction history.
                  </td>
                </tr>
              ) : (
                historyOrders.map((o) => {
                  const isCancelled = o.status === 'CANCELLED';
                  return (
                    <tr key={o.id} style={{ height: '44px', borderBottom: '1px solid var(--border-color)', opacity: isCancelled ? 0.6 : 1 }}>
                      <td style={{ fontWeight: 700 }}>{o.symbol}</td>
                      <td style={{ fontWeight: 600, color: o.side === 'BUY' ? 'var(--color-up)' : 'var(--color-down)' }}>
                        {o.side}
                      </td>
                      <td>{o.type}</td>
                      <td className="mono">${parseFloat(o.price || o.limit_price || 0).toFixed(2)}</td>
                      <td className="mono">{parseFloat(o.quantity).toFixed(4)}</td>
                      <td style={{
                        fontWeight: 600,
                        color: o.status === 'COMPLETED' ? 'var(--color-up)' : 'var(--text-muted)'
                      }}>
                        {o.status}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', color: 'var(--text-secondary)', fontSize: '11px' }}>
                        {new Date(o.created_at).toLocaleString()}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
