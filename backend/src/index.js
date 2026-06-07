const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { createAdapter } = require('@socket.io/redis-adapter');
const { createClient } = require('redis');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const db = require('./config/db');
const redisClient = require('./config/redis');
const socketService = require('./services/socketService');
const stockSimulator = require('./services/stockSimulator');

const app = express();
const server = http.createServer(app);

// Configure Socket.IO with CORS
const io = new Server(server, {
  cors: {
    origin: '*', // Allow all origins for the simulator
    methods: ['GET', 'POST'],
  },
});

app.use(cors());
app.use(express.json());

// Routes
const authRoutes = require('./routes/auth');
const portfolioRoutes = require('./routes/portfolio');
const orderRoutes = require('./routes/orders');
const stockRoutes = require('./routes/stocks');
const watchlistRoutes = require('./routes/watchlist');

app.use('/api/auth', authRoutes);
app.use('/api/portfolio', portfolioRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/stocks', stockRoutes);
app.use('/api/watchlist', watchlistRoutes);

// Health check endpoint — also exposes which instance handled the request
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    time: new Date(),
    instanceId: process.env.INSTANCE_ID || process.pid,
  });
});

// Database check and table self-creation (bulletproof setup helper)
async function initDatabaseSchema() {
  try {
    const checkTableQuery = `
      SELECT EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_name = 'users'
      );
    `;
    const res = await db.query(checkTableQuery);
    if (!res.rows[0].exists) {
      console.log('Database tables do not exist. Initializing tables via schema.sql...');
      const schemaPath = path.join(__dirname, 'schema.sql');
      if (fs.existsSync(schemaPath)) {
        const schemaSql = fs.readFileSync(schemaPath, 'utf8');
        await db.query(schemaSql);
        console.log('Database tables created successfully.');
      } else {
        console.warn('schema.sql file not found! Please create DB tables manually.');
      }
    } else {
      console.log('Database tables verified.');
    }
  } catch (err) {
    console.error('Error during database schema checks:', err);
  }
}

const PORT = process.env.PORT || 5000;
const START_SIMULATOR = process.env.START_SIMULATOR === 'true';

async function startServer() {
  try {
    // 1. Setup DB Schema
    await initDatabaseSchema();

    // 2. Attach Socket.IO Redis Adapter for horizontal pub/sub across all replicas
    //    Each Socket.IO node needs its own pub and sub Redis clients.
    const pubClient = createClient({ url: process.env.REDIS_URL || 'redis://localhost:6379' });
    const subClient = pubClient.duplicate();

    pubClient.on('error', (err) => console.error('Socket.IO Redis pub client error:', err));
    subClient.on('error', (err) => console.error('Socket.IO Redis sub client error:', err));

    await Promise.all([pubClient.connect(), subClient.connect()]);
    io.adapter(createAdapter(pubClient, subClient));
    console.log('Socket.IO Redis adapter connected — cross-node event propagation active.');

    // 3. Setup Socket.IO Server
    socketService.init(io);

    // 4. Conditionally run simulator or replica initializer
    if (START_SIMULATOR) {
      console.log('--- Running as SIMULATOR (price engine) ---');
      // Seed historical market data and start active price generation loops
      await stockSimulator.seedHistoricalData();
      stockSimulator.startSimulation();
    } else {
      console.log('--- Running as API REPLICA (load-balanced node) ---');
      // Sync in-memory stock state from Redis and subscribe to live price updates
      await stockSimulator.initReplica();
    }

    // 5. Listen on port
    server.listen(PORT, () => {
      console.log(
        `Stock Trading Simulator Backend running on port ${PORT} [${START_SIMULATOR ? 'SIMULATOR' : 'REPLICA'}]`
      );
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

startServer();
