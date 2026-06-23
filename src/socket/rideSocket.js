const jwt = require('jsonwebtoken');
const logger = require('../utils/logger');

// In-memory driver location store: driverId → { lat, lng, updatedAt }
// In production, use Redis for horizontal scaling
const driverLocations = new Map();
const driverSockets = new Map();   // driverId → socketId
const riderSockets = new Map();    // userId → socketId

/**
 * Authenticate socket connection via JWT in handshake query/auth.
 */
const authenticateSocket = (socket, next) => {
  try {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.query?.token;

    if (!token) {
      return next(new Error('Authentication token required'));
    }

    const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    socket.userId = decoded.userId;
    socket.userRole = decoded.role;
    next();
  } catch (err) {
    next(new Error('Invalid authentication token'));
  }
};

const initRideSocket = (io) => {
  const rideNamespace = io.of('/rides');

  rideNamespace.use(authenticateSocket);

  rideNamespace.on('connection', (socket) => {
    const { userId, userRole } = socket;
    logger.info(`[RideSocket] ${userRole} ${userId} connected`);

    if (userRole === 'driver') {
      driverSockets.set(userId, socket.id);
      socket.join(`driver:${userId}`);
    } else {
      riderSockets.set(userId, socket.id);
      socket.join(`rider:${userId}`);
    }

    // ── Driver: update location every 3 seconds ──
    socket.on('driver:location', (data) => {
      if (userRole !== 'driver') return;
      const { lat, lng, bearing } = data;
      if (typeof lat !== 'number' || typeof lng !== 'number') return;

      driverLocations.set(userId, { lat, lng, bearing: bearing || 0, updatedAt: Date.now() });

      // If driver is on an active ride, broadcast to rider
      if (data.rideId) {
        rideNamespace.to(`ride:${data.rideId}`).emit('driver:location:update', {
          driverId: userId,
          lat,
          lng,
          bearing: bearing || 0,
        });
      }
    });

    // ── Driver: go online/offline ──
    socket.on('driver:status', async ({ isOnline }) => {
      if (userRole !== 'driver') return;
      try {
        const Driver = require('../modules/rides/driver.model');
        await Driver.findOneAndUpdate({ userId }, { isOnline: !!isOnline });
        socket.emit('driver:status:ack', { isOnline: !!isOnline });
        logger.info(`Driver ${userId} is now ${isOnline ? 'online' : 'offline'}`);
      } catch (err) {
        logger.error(`driver:status error: ${err.message}`);
      }
    });

    // ── Driver: accept ride ──
    socket.on('ride:accept', async ({ rideId }) => {
      if (userRole !== 'driver') return;
      try {
        const rideService = require('../modules/rides/ride.service');
        const ride = await rideService.acceptRide(rideId, userId);

        // Put both parties in a shared room for the ride
        socket.join(`ride:${rideId}`);
        rideNamespace.to(`rider:${ride.riderId}`).emit('ride:accepted', {
          ride,
          driverLocation: driverLocations.get(userId) || null,
        });

        socket.emit('ride:accept:ack', { ride });
      } catch (err) {
        socket.emit('ride:error', { message: err.message });
        logger.error(`ride:accept error: ${err.message}`);
      }
    });

    // ── Driver: arrived at pickup ──
    socket.on('ride:arrived', async ({ rideId }) => {
      if (userRole !== 'driver') return;
      try {
        const rideService = require('../modules/rides/ride.service');
        await rideService.updateRideStatus(rideId, 'arrived', userId);
        rideNamespace.to(`ride:${rideId}`).emit('ride:driver_arrived', { rideId });
      } catch (err) {
        socket.emit('ride:error', { message: err.message });
      }
    });

    // ── Driver: start ride ──
    socket.on('ride:start', async ({ rideId }) => {
      if (userRole !== 'driver') return;
      try {
        const rideService = require('../modules/rides/ride.service');
        const ride = await rideService.updateRideStatus(rideId, 'ongoing', userId);
        rideNamespace.to(`ride:${rideId}`).emit('ride:started', { ride });
      } catch (err) {
        socket.emit('ride:error', { message: err.message });
      }
    });

    // ── Driver: complete ride ──
    socket.on('ride:complete', async ({ rideId }) => {
      if (userRole !== 'driver') return;
      try {
        const rideService = require('../modules/rides/ride.service');
        const ride = await rideService.completeRide(rideId, userId);
        rideNamespace.to(`ride:${rideId}`).emit('ride:completed', { ride });
        // Clean up room after brief delay
        setTimeout(() => {
          rideNamespace.in(`ride:${rideId}`).socketsLeave(`ride:${rideId}`);
        }, 10000);
      } catch (err) {
        socket.emit('ride:error', { message: err.message });
      }
    });

    // ── Rider: cancel ride ──
    socket.on('ride:cancel', async ({ rideId, reason }) => {
      try {
        const rideService = require('../modules/rides/ride.service');
        const ride = await rideService.cancelRide(rideId, userId, reason);
        rideNamespace.to(`ride:${rideId}`).emit('ride:cancelled', { ride, reason });
      } catch (err) {
        socket.emit('ride:error', { message: err.message });
      }
    });

    // ── Rider: join ride room (reconnect scenario) ──
    socket.on('ride:join', ({ rideId }) => {
      socket.join(`ride:${rideId}`);
    });

    // ── Chat within ride ──
    socket.on('chat:message', ({ rideId, message }) => {
      if (!message || !rideId) return;
      rideNamespace.to(`ride:${rideId}`).emit('chat:message', {
        senderId: userId,
        message: String(message).slice(0, 500),
        timestamp: new Date().toISOString(),
      });
    });

    // ── Disconnect cleanup ──
    socket.on('disconnect', () => {
      if (userRole === 'driver') {
        driverSockets.delete(userId);
        // Keep last known location for 5 minutes (greyed-out marker for riders)
        setTimeout(() => driverLocations.delete(userId), 5 * 60 * 1000);
      } else {
        riderSockets.delete(userId);
      }
      logger.info(`[RideSocket] ${userRole} ${userId} disconnected`);
    });
  });

  return rideNamespace;
};

// Export location store so REST endpoints can query nearby drivers
const getNearbyDriverLocations = (centerLat, centerLng, radiusKm = 5) => {
  const results = [];
  driverLocations.forEach((loc, driverId) => {
    const dist = haversineKm(centerLat, centerLng, loc.lat, loc.lng);
    if (dist <= radiusKm) {
      results.push({ driverId, ...loc, distanceKm: dist });
    }
  });
  return results.sort((a, b) => a.distanceKm - b.distanceKm);
};

const haversineKm = (lat1, lng1, lat2, lng2) => {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

module.exports = { initRideSocket, getNearbyDriverLocations };
