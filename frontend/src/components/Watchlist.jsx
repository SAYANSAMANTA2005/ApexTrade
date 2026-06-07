import React, { useState, useEffect } from 'react';
import { useSocket } from '../context/SocketContext';
import { Star, Plus, X, Search, TrendingUp, TrendingDown } from 'lucide-react';

export default function Watchlist({ token, selectedSymbol, onSelectSymbol }) {
  const { prices, tickFlags } = useSocket();
  const [watchlist, setWatchlist] = useState([]);
  const [allStocks, setAllStocks] = useState([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';

  // Fetch all stocks list
  const fetchAllStocks = async () => {
    try {
      const response = await fetch(`${apiUrl}/api/stocks`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await response.json();
      if (response.ok) {
        setAllStocks(data);
      }
    } catch (err) {
      console.error('Error fetching stocks:', err);
    }
  };

  // Fetch user watchlist
  const fetchWatchlist = async () => {
    try {
      const response = await fetch(`${apiUrl}/api/watchlist`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await response.json();
      if (response.ok) {
        setWatchlist(data);
        // If nothing is selected yet, default select the first watchlist item
        if (!selectedSymbol && data.length > 0) {
          onSelectSymbol(data[0].symbol);
        }
      }
    } catch (err) {
      console.error('Error fetching watchlist:', err);
    }
  };

  useEffect(() => {
    fetchWatchlist();
    fetchAllStocks();
  }, [token]);

  // Sync watchlist items with live socket prices
  const mergedWatchlist = watchlist.map((item) => {
    const liveStock = prices[item.symbol];
    return {
      symbol: item.symbol,
      name: item.name || liveStock?.name || '',
      price: liveStock?.price || item.currentPrice || 0,
      changePercent: liveStock?.changePercent || item.changePercent || 0,
    };
  });

  const handleAddWatchlist = async (symbol) => {
    try {
      const response = await fetch(`${apiUrl}/api/watchlist`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ symbol }),
      });
      if (response.ok) {
        setSearchQuery('');
        setSearchOpen(false);
        fetchWatchlist();
      }
    } catch (err) {
      console.error('Add watchlist err:', err);
    }
  };

  const handleRemoveWatchlist = async (e, symbol) => {
    e.stopPropagation(); // Avoid selecting the item
    try {
      const response = await fetch(`${apiUrl}/api/watchlist/${symbol}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (response.ok) {
        setWatchlist(prev => prev.filter(w => w.symbol !== symbol));
      }
    } catch (err) {
      console.error('Remove watchlist err:', err);
    }
  };

  // Filter stocks that are NOT currently in the watchlist
  const searchResults = allStocks
    .filter(s => !watchlist.some(w => w.symbol === s.symbol))
    .filter(s => 
      s.symbol.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.name.toLowerCase().includes(searchQuery.toLowerCase())
    );

  return (
    <div className="glass-panel" style={{ padding: '20px', height: '100%', display: 'flex', flexDirection: 'column', gap: '15px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '16px' }}>
          <Star size={18} fill="var(--color-brand)" stroke="var(--color-brand)" />
          Watchlist
        </h3>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => setSearchOpen(!searchOpen)}
          style={{ padding: '6px' }}
        >
          {searchOpen ? <X size={14} /> : <Plus size={14} />}
        </button>
      </div>

      {searchOpen && (
        <div style={{ position: 'relative' }}>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ticker symbol..."
              style={{ paddingLeft: '32px', fontSize: '13px' }}
              autoFocus
            />
          </div>
          {searchQuery && (
            <div className="glass-panel" style={{
              position: 'absolute',
              top: '42px',
              left: 0,
              right: 0,
              maxHeight: '200px',
              overflowY: 'auto',
              zIndex: 10,
              padding: '8px',
              background: 'var(--bg-input)'
            }}>
              {searchResults.length === 0 ? (
                <div style={{ padding: '8px', color: 'var(--text-muted)', fontSize: '12px', textAlign: 'center' }}>
                  No symbols found
                </div>
              ) : (
                searchResults.map(stock => (
                  <div
                    key={stock.symbol}
                    onClick={() => handleAddWatchlist(stock.symbol)}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      transition: 'background var(--transition-fast)'
                    }}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.05)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '13px' }}>{stock.symbol}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>{stock.name}</div>
                    </div>
                    <Plus size={14} style={{ color: 'var(--color-brand)' }} />
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', overflowY: 'auto', flex: 1 }}>
        {mergedWatchlist.length === 0 ? (
          <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '20px 0', fontSize: '13px' }}>
            Watchlist is empty. Search above to add tickers!
          </div>
        ) : (
          mergedWatchlist.map((stock) => {
            const isSelected = stock.symbol === selectedSymbol;
            const flashClass = tickFlags[stock.symbol] === 'up' 
              ? 'flash-up' 
              : tickFlags[stock.symbol] === 'down' 
              ? 'flash-down' 
              : '';
            const isUp = stock.changePercent >= 0;

            return (
              <div
                key={stock.symbol}
                className={`glass-panel ${flashClass}`}
                onClick={() => onSelectSymbol(stock.symbol)}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '12px 14px',
                  cursor: 'pointer',
                  borderColor: isSelected ? 'var(--color-brand)' : 'var(--border-color)',
                  background: isSelected ? 'var(--color-brand-glow)' : 'var(--bg-card)',
                  borderRadius: '12px',
                  position: 'relative',
                  overflow: 'hidden'
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: '14px' }}>{stock.symbol}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)', maxWidth: '120px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {stock.name}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ textAlign: 'right' }}>
                    <div className="mono" style={{ fontWeight: 600, fontSize: '13px' }}>
                      ${stock.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'flex-end',
                      gap: '2px',
                      fontSize: '11px',
                      fontWeight: 600,
                      color: isUp ? 'var(--color-up)' : 'var(--color-down)'
                    }}>
                      {isUp ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
                      {isUp ? '+' : ''}{stock.changePercent}%
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => handleRemoveWatchlist(e, stock.symbol)}
                    style={{
                      background: 'transparent',
                      color: 'var(--text-muted)',
                      padding: '4px',
                      borderRadius: '50%'
                    }}
                    onMouseEnter={e => e.currentTarget.style.color = 'var(--color-down)'}
                    onMouseLeave={e => e.currentTarget.style.color = 'var(--text-muted)'}
                  >
                    <X size={12} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
