const { createClient } = require('redis');
require('dotenv').config();

const client = createClient({
  url: process.env.REDIS_URL || 'redis://localhost:6379',
});

client.on('error', (err) => console.error('Redis Client Error:', err));
client.on('connect', () => console.log('Redis client connecting...'));
client.on('ready', () => console.log('Redis client connected and ready'));

(async () => {
  try {
    await client.connect();
  } catch (err) {
    console.error('Failed to initialize Redis connection:', err);
  }
})();

module.exports = client;
