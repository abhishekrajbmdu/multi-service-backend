const jwt = require('jsonwebtoken');
const logger = require('../utils/logger');

const authenticateSocket = (socket, next) => {
  try {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    if (!token) return next(new Error('Authentication required'));
    const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    socket.userId = decoded.userId;
    socket.userRole = decoded.role;
    next();
  } catch {
    next(new Error('Invalid token'));
  }
};

const initOrderSocket = (io) => {
  const orderNamespace = io.of('/orders');
  orderNamespace.use(authenticateSocket);

  orderNamespace.on('connection', (socket) => {
    const { userId, userRole } = socket;
    logger.info(`[OrderSocket] ${userRole} ${userId} connected`);

    // Auto-join personal room for order updates
    socket.join(`user:${userId}`);

    // Vendor/Delivery joins their own room for incoming orders
    if (userRole === 'vendor') socket.join(`vendor:${userId}`);
    if (userRole === 'delivery_partner') socket.join(`delivery:${userId}`);

    // Customer subscribes to track an order
    socket.on('order:track', ({ orderId }) => {
      socket.join(`order:${orderId}`);
    });

    // Delivery partner updates location
    socket.on('delivery:location', ({ orderId, lat, lng }) => {
      if (userRole !== 'delivery_partner') return;
      orderNamespace.to(`order:${orderId}`).emit('delivery:location:update', {
        lat,
        lng,
        updatedAt: new Date().toISOString(),
      });
    });

    // Delivery partner confirms OTP (for Water/LPG module)
    socket.on('delivery:confirm_otp', async ({ orderId, otp }) => {
      if (userRole !== 'delivery_partner') return;
      try {
        const orderService = require('../modules/orders/order.service');
        const order = await orderService.confirmDeliveryOtp(orderId, userId, otp);
        orderNamespace.to(`order:${orderId}`).emit('order:delivered', { order });
        orderNamespace.to(`user:${order.customerId}`).emit('order:delivered', { order });
      } catch (err) {
        socket.emit('order:error', { message: err.message });
      }
    });

    // Vendor updates order status
    socket.on('order:status', async ({ orderId, status, note }) => {
      if (!['vendor', 'delivery_partner', 'admin'].includes(userRole)) return;
      try {
        const orderService = require('../modules/orders/order.service');
        const order = await orderService.updateOrderStatus(orderId, status, userId, note);
        orderNamespace.to(`order:${orderId}`).emit('order:status:update', { order });
        orderNamespace.to(`user:${order.customerId}`).emit('order:status:update', { order });
      } catch (err) {
        socket.emit('order:error', { message: err.message });
      }
    });

    socket.on('disconnect', () => {
      logger.info(`[OrderSocket] ${userRole} ${userId} disconnected`);
    });
  });

  // Helper to push order update to a customer from REST handler
  const emitOrderUpdate = (customerId, event, data) => {
    orderNamespace.to(`user:${customerId}`).emit(event, data);
  };

  const emitToVendor = (vendorId, event, data) => {
    orderNamespace.to(`vendor:${vendorId}`).emit(event, data);
  };

  return { orderNamespace, emitOrderUpdate, emitToVendor };
};

module.exports = { initOrderSocket };
