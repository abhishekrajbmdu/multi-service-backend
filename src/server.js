require('dotenv').config();
const http = require('http');
const { Server: SocketIOServer } = require('socket.io');

const app = require('./app');
const connectDB = require('./config/db');
const { initializeFirebase } = require('./config/firebase');
const logger = require('./utils/logger');
const { initRideSocket } = require('./socket/rideSocket');
const { initOrderSocket } = require('./socket/orderSocket');
const { initChatSocket } = require('./socket/chatSocket');

const PORT = process.env.PORT || 5000;

// ─── Bootstrap ────────────────────────────────────────────────────────────────
const bootstrap = async () => {
  // 1. Connect to MongoDB
  await connectDB();

  // 2. Initialize Firebase Admin (non-fatal if credentials missing in dev)
  initializeFirebase();

  // 3. Create HTTP server
  const server = http.createServer(app);

  // 4. Attach Socket.io
  const io = new SocketIOServer(server, {
    cors: {
      origin: process.env.ALLOWED_ORIGINS?.split(',').map((o) => o.trim()) || '*',
      credentials: true,
    },
    pingTimeout: 60000,
    pingInterval: 25000,
    transports: ['websocket', 'polling'],
  });

  // Make io available on the app for use in controllers
  app.set('io', io);

  // 5. Initialize socket namespaces
  initRideSocket(io);
  initOrderSocket(io);
  initChatSocket(io);

  // 6. Start listening
  server.listen(PORT, () => {
    logger.info(`🚀 RuralConnect API running on port ${PORT} [${process.env.NODE_ENV}]`);
    logger.info(`📡 Socket.io listening on ws://localhost:${PORT}`);
  });

  // ─── Graceful shutdown ─────────────────────────────────────────────────────
  const shutdown = async (signal) => {
    logger.info(`${signal} received. Starting graceful shutdown…`);
    server.close(async () => {
      logger.info('HTTP server closed');
      const mongoose = require('mongoose');
      await mongoose.connection.close();
      logger.info('MongoDB connection closed');
      process.exit(0);
    });
    // Force exit after 10 seconds
    setTimeout(() => process.exit(1), 10000);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  process.on('unhandledRejection', (reason, promise) => {
    logger.error(`Unhandled rejection at ${promise}: ${reason}`);
  });

  process.on('uncaughtException', (err) => {
    logger.error(`Uncaught exception: ${err.stack}`);
    process.exit(1);
  });
};

bootstrap();
