import React, { useState, useEffect } from 'react';
import { useSocket } from '../context/SocketContext';
import Watchlist from './Watchlist';
import StockChart from './StockChart';
import OrderBook from './OrderBook';
import TradingPanel from './TradingPanel';
import Holdings from './Holdings';
import { LogOut, RefreshCw, Radio, User, Wallet, DollarSign, TrendingUp, TrendingDown } from 'lucide-react';

export default function Dashboard({ user, token, onLogout }) {
  const { socket, prices } = useSocket();
  
  // State for active stock selection
  const [selectedSymbol, setSelectedSymbol] = useState('AAPL');
  
  // State for user metrics
  const [cashBalance, setCashBalance] = useState(user.cashBalance);
  const [holdings, setHoldings] = useState([]);
  
  // UI States
  const [isConnected, setIsConnected] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [systemAlert, setSystemAlert] = useState(null);

  const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';

  // Fetch complete portfolio metrics from REST endpoint
  const fetchPortfolio = async () => {
    setRefreshing(true);
    try {
      const response = await fetch(`${apiUrl}/api/portfolio`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await response.json();
      if (response.ok) {
        setCashBalance(data.cashBalance);
        setHoldings(data.holdings);
      }
    } catch (err) {
      console.error('Failed to load portfolio:', err);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchPortfolio();
  }, [token]);

  // Derive computed holdings and portfolio metrics inline during render
  const computedHoldings = holdings.map((h) => {
    const liveStock = prices[h.symbol];
    // Fallback hierarchy: live feed price -> REST endpoint current price -> cost basis average buy price -> 0
    const currentPrice = liveStock ? liveStock.price : (h.currentPrice || h.averageBuyPrice || 0);
    const shares = parseFloat(h.shares) || 0;
    const avgBuyPrice = parseFloat(h.averageBuyPrice) || 0;
    
    const marketValue = parseFloat((shares * currentPrice).toFixed(2));
    const costBasis = parseFloat((shares * avgBuyPrice).toFixed(2));
    const profitLoss = parseFloat((marketValue - costBasis).toFixed(2));
    const profitLossPercent = costBasis > 0 ? parseFloat(((profitLoss / costBasis) * 100).toFixed(2)) : 0;
    
    return {
      ...h,
      shares,
      averageBuyPrice: avgBuyPrice,
      currentPrice,
      marketValue,
      costBasis,
      profitLoss,
      profitLossPercent
    };
  });

  const totalHoldingsValue = parseFloat(computedHoldings.reduce((sum, h) => sum + h.marketValue, 0).toFixed(2));
  const totalCostBasis = parseFloat(computedHoldings.reduce((sum, h) => sum + h.costBasis, 0).toFixed(2));

  const portfolioValue = parseFloat((cashBalance + totalHoldingsValue).toFixed(2));
  const totalProfitLoss = parseFloat((totalHoldingsValue - totalCostBasis).toFixed(2));
  const totalProfitLossPercent = totalCostBasis > 0 ? parseFloat(((totalProfitLoss / totalCostBasis) * 100).toFixed(2)) : 0;

  // WebSocket listeners for direct real-time order fills
  useEffect(() => {
    if (!socket) return;

    setIsConnected(socket.connected);

    const onConnect = () => setIsConnected(true);
    const onDisconnect = () => setIsConnected(false);

    // Order execution toast notifications
    const onOrderExecuted = (data) => {
      // Audio or toast trigger can be done here. Let's set a banner notice!
      const sideText = data.order.side === 'BUY' ? 'Bought' : 'Sold';
      setSystemAlert({
        type: 'success',
        message: `Order Executed: ${sideText} ${data.order.quantity} shares of ${data.order.symbol} at $${parseFloat(data.order.price).toFixed(2)}`
      });

      // Instantly update local states with the socket payload for sub-millisecond response latency!
      setCashBalance(data.cashBalance);
      setHoldings(data.holdings);
      
      // Auto-clear banner alert after 6 seconds
      setTimeout(() => setSystemAlert(null), 6000);
    };

    const onOrderCancelled = (data) => {
      setSystemAlert({
        type: 'info',
        message: `Order Cancelled: ${data.reason}`
      });
      setTimeout(() => setSystemAlert(null), 6000);
      fetchPortfolio(); // Refresh orders checklist
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('order_executed', onOrderExecuted);
    socket.on('order_cancelled', onOrderCancelled);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('order_executed', onOrderExecuted);
      socket.off('order_cancelled', onOrderCancelled);
    };
  }, [socket, holdings, cashBalance]);

  const pnlIsUp = totalProfitLoss >= 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      
      {/* Header bar */}
      <header className="header-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '25px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{
              background: 'var(--color-brand)',
              padding: '6px',
              borderRadius: '8px',
              color: 'white',
              boxShadow: '0 0 10px rgba(59, 130, 246, 0.4)'
            }}>
              <TrendingUp size={20} />
            </div>
            <span style={{ fontSize: '18px', fontWeight: 800, letterSpacing: '-0.5px' }}>ApexTrade</span>
          </div>

          {/* Connection status badge */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--text-secondary)' }}>
            <Radio size={12} style={{ color: isConnected ? 'var(--color-up)' : 'var(--color-down)' }} />
            <span style={{ fontWeight: 500 }}>{isConnected ? 'LIVE FEED' : 'CONNECTING...'}</span>
          </div>
        </div>

        {/* Global Net Worth Dashboard Header */}
        <div style={{ display: 'flex', gap: '40px', alignItems: 'center' }}>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600 }}>PORTFOLIO VALUE</div>
            <div className="mono" style={{ fontSize: '20px', fontWeight: 800 }}>
              ${portfolioValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600 }}>TOTAL RETURN (P&L)</div>
            <div className="mono" style={{
              fontSize: '18px',
              fontWeight: 800,
              color: pnlIsUp ? 'var(--color-up)' : 'var(--color-down)',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              justifyContent: 'flex-end'
            }}>
              {pnlIsUp ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
              {pnlIsUp ? '+' : ''}${totalProfitLoss.toFixed(2)} ({pnlIsUp ? '+' : ''}{totalProfitLossPercent}%)
            </div>
          </div>

          <div style={{ textAlign: 'right', borderLeft: '1px solid var(--border-color)', paddingLeft: '20px' }}>
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600 }}>CASH BALANCE</div>
            <div className="mono" style={{ fontSize: '18px', fontWeight: 700, color: 'white', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <Wallet size={14} style={{ color: 'var(--text-muted)' }} />
              ${cashBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>
        </div>

        {/* User logout control */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 12px', background: 'rgba(255,255,255,0.03)', borderRadius: '20px', border: '1px solid var(--border-color)' }}>
            <User size={13} style={{ color: 'var(--text-muted)' }} />
            <span style={{ fontSize: '12px', fontWeight: 600 }}>{user.username}</span>
          </div>

          <button
            type="button"
            className="btn-secondary"
            onClick={fetchPortfolio}
            style={{ padding: '8px' }}
            title="Force refresh portfolio"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          </button>

          <button
            type="button"
            className="btn-danger"
            onClick={onLogout}
            style={{ padding: '8px 14px', fontSize: '12px', gap: '6px' }}
          >
            <LogOut size={13} />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      {/* Global alert banner */}
      {systemAlert && (
        <div style={{
          background: systemAlert.type === 'success' ? 'var(--color-up)' : 'var(--color-brand)',
          color: 'white',
          padding: '10px 20px',
          fontSize: '13px',
          fontWeight: 600,
          textAlign: 'center',
          boxShadow: '0 4px 15px rgba(0,0,0,0.2)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          gap: '10px'
        }}>
          <span>{systemAlert.message}</span>
          <button
            type="button"
            onClick={() => setSystemAlert(null)}
            style={{ background: 'transparent', color: 'white', padding: '2px', border: '1px solid rgba(255,255,255,0.3)' }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Grid Panels Container */}
      <main className="dashboard-grid">
        
        {/* Left Column: Watchlist */}
        <section className="sidebar-watchlist">
          <Watchlist
            token={token}
            selectedSymbol={selectedSymbol}
            onSelectSymbol={setSelectedSymbol}
          />
        </section>

        {/* Center Column: Chart & Open Positions */}
        <section className="center-col" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <StockChart
            symbol={selectedSymbol}
            token={token}
          />
          <Holdings
            token={token}
            holdings={computedHoldings}
            selectedSymbol={selectedSymbol}
            onSelectSymbol={setSelectedSymbol}
            onOrderCancelled={fetchPortfolio}
          />
        </section>

        {/* Right Column: Order Book & Trading Panel */}
        <section className="right-col" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <TradingPanel
            symbol={selectedSymbol}
            token={token}
            cashBalance={cashBalance}
            holdings={computedHoldings}
            onOrderPlaced={fetchPortfolio}
          />
          <OrderBook
            symbol={selectedSymbol}
          />
        </section>

      </main>
    </div>
  );
}
