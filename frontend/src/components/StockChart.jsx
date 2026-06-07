import React, { useState, useEffect } from 'react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { useSocket } from '../context/SocketContext';
import { RefreshCw, TrendingUp, TrendingDown } from 'lucide-react';

export default function StockChart({ symbol, token }) {
  const { prices } = useSocket();
  const [chartData, setChartData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [timeframe, setTimeframe] = useState('1H'); // UI placeholder toggles

  const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';

  // Fetch historical candle bars
  const fetchHistory = async () => {
    if (!symbol) return;
    setLoading(true);
    try {
      const response = await fetch(`${apiUrl}/api/stocks/${symbol}/candles`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });
      const data = await response.json();
      if (response.ok) {
        // Format for Recharts
        const formatted = data.map(c => ({
          time: new Date(c.time * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          rawTime: c.time,
          price: c.close,
          open: c.open,
          high: c.high,
          low: c.low,
          volume: c.volume
        }));
        setChartData(formatted);
      }
    } catch (err) {
      console.error('Failed to load chart candles:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, [symbol]);

  // Update chart real-time with incoming socket ticks
  useEffect(() => {
    if (!symbol || chartData.length === 0) return;

    const activeTick = prices[symbol];
    if (!activeTick) return;

    // Update the last element's price to match the live tick
    setChartData(prev => {
      if (prev.length === 0) return prev;
      const copy = [...prev];
      const last = copy[copy.length - 1];
      
      // Update price
      last.price = activeTick.price;
      if (activeTick.price > last.high) last.high = activeTick.price;
      if (activeTick.price < last.low) last.low = activeTick.price;
      
      return copy;
    });
  }, [prices, symbol]);

  const activeStock = prices[symbol];
  const livePrice = activeStock?.price || (chartData.length > 0 ? chartData[chartData.length - 1].price : 0);
  const changePercent = activeStock?.changePercent || 0;
  const isUp = changePercent >= 0;

  // Custom tooltips for premium feel
  const CustomTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div style={{
          background: 'rgba(17, 24, 39, 0.95)',
          border: '1px solid var(--border-color)',
          padding: '12px',
          borderRadius: '8px',
          boxShadow: 'var(--shadow-sm)',
          fontSize: '12px'
        }}>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '4px' }}>Time: {data.time}</p>
          <p style={{ fontWeight: 700, color: 'white', fontSize: '14px', fontFamily: 'var(--font-mono)' }}>
            Price: ${data.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <div style={{ marginTop: '6px', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '6px', display: 'flex', gap: '8px' }}>
            <span>O: <span className="mono">${data.open}</span></span>
            <span>H: <span className="mono">${data.high}</span></span>
            <span>L: <span className="mono">${data.low}</span></span>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="glass-panel" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '15px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '20px', fontWeight: 800 }}>{symbol}</span>
            <span style={{
              fontSize: '11px',
              padding: '2px 6px',
              borderRadius: '4px',
              background: 'rgba(255,255,255,0.05)',
              color: 'var(--text-secondary)'
            }}>
              Live
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginTop: '6px' }}>
            <span className="mono" style={{ fontSize: '28px', fontWeight: 800 }}>
              ${livePrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span style={{
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              color: isUp ? 'var(--color-up)' : 'var(--color-down)',
              fontWeight: 600,
              fontSize: '14px'
            }}>
              {isUp ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
              {isUp ? '+' : ''}{changePercent}%
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          {['1M', '5M', '1H', '1D'].map((tf) => (
            <button
              key={tf}
              type="button"
              className={`btn-secondary`}
              onClick={() => setTimeframe(tf)}
              style={{
                padding: '6px 12px',
                fontSize: '11px',
                background: tf === timeframe ? 'var(--color-brand)' : 'transparent',
                borderColor: tf === timeframe ? 'var(--color-brand)' : 'var(--border-color)',
                color: tf === timeframe ? 'white' : 'var(--text-secondary)'
              }}
            >
              {tf}
            </button>
          ))}
          <button
            type="button"
            className="btn-secondary"
            onClick={fetchHistory}
            style={{ padding: '6px' }}
            title="Refresh history"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      <div style={{ height: '320px', width: '100%' }}>
        {loading && chartData.length === 0 ? (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%', color: 'var(--text-secondary)' }}>
            Loading chart history...
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 10, right: 5, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="colorPrice" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={isUp ? 'var(--color-up)' : 'var(--color-down)'} stopOpacity={0.25}/>
                  <stop offset="95%" stopColor={isUp ? 'var(--color-up)' : 'var(--color-down)'} stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" vertical={false} />
              <XAxis
                dataKey="time"
                stroke="var(--text-muted)"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                dy={10}
              />
              <YAxis
                domain={['auto', 'auto']}
                stroke="var(--text-muted)"
                fontSize={11}
                tickLine={false}
                axisLine={false}
                tickFormatter={(val) => `$${val.toFixed(0)}`}
              />
              <Tooltip content={<CustomTooltip />} />
              <Area
                type="monotone"
                dataKey="price"
                stroke={isUp ? 'var(--color-up)' : 'var(--color-down)'}
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#colorPrice)"
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
