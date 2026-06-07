import React, { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';

const SocketContext = createContext(null);

export const SocketProvider = ({ children }) => {
  const [socket, setSocket] = useState(null);
  const [prices, setPrices] = useState({});
  const [orderBooks, setOrderBooks] = useState({});
  const [tickFlags, setTickFlags] = useState({}); // Flags 'up' or 'down' trigger for animation flashes

  useEffect(() => {
    const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';
    const socketInstance = io(apiUrl);
    
    setSocket(socketInstance);

    socketInstance.on('connect', () => {
      console.log('Connected to socket gateway');
      const userStr = localStorage.getItem('user');
      if (userStr) {
        try {
          const user = JSON.parse(userStr);
          socketInstance.emit('join_user_room', user.id);
        } catch (e) {}
      }
    });

    socketInstance.on('stock_tick', (data) => {
      setPrices((prev) => {
        const prevPrice = prev[data.symbol]?.price;
        let trend = null;
        if (prevPrice !== undefined) {
          if (data.price > prevPrice) trend = 'up';
          else if (data.price < prevPrice) trend = 'down';
        }
        
        if (trend) {
          setTickFlags(prevFlags => ({ ...prevFlags, [data.symbol]: trend }));
          // Reset tick direction flag to clear animation after animation duration
          setTimeout(() => {
            setTickFlags(prevFlags => ({ ...prevFlags, [data.symbol]: null }));
          }, 850);
        }

        return {
          ...prev,
          [data.symbol]: data,
        };
      });
    });

    socketInstance.on('order_book', (data) => {
      setOrderBooks((prev) => ({
        ...prev,
        [data.symbol]: { bids: data.bids, asks: data.asks },
      }));
    });

    return () => {
      socketInstance.disconnect();
    };
  }, []);

  const joinUserRoom = (userId) => {
    if (socket) {
      socket.emit('join_user_room', userId);
    }
  };

  return (
    <SocketContext.Provider value={{ socket, prices, orderBooks, tickFlags, joinUserRoom }}>
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => useContext(SocketContext);
export default SocketContext;
