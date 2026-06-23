const jwt = require('jsonwebtoken');
const logger = require('../utils/logger');
const mongoose = require('mongoose');

// Lazy-loaded Chat model (defined inline to avoid circular imports)
let Chat;
const getChatModel = () => {
  if (Chat) return Chat;
  const chatSchema = new mongoose.Schema(
    {
      participants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      contextType: { type: String, enum: ['ride', 'order', 'negotiation'] },
      contextId: mongoose.Schema.Types.ObjectId,
      messages: [
        {
          senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
          text: { type: String, maxlength: 1000 },
          type: { type: String, enum: ['text', 'image', 'audio'], default: 'text' },
          mediaUrl: String,
          readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
          createdAt: { type: Date, default: Date.now },
        },
      ],
      lastMessage: String,
      lastMessageAt: Date,
    },
    { timestamps: true }
  );
  chatSchema.index({ participants: 1 });
  chatSchema.index({ contextType: 1, contextId: 1 });
  Chat = mongoose.model('Chat', chatSchema);
  return Chat;
};

const authenticateSocket = (socket, next) => {
  try {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    if (!token) return next(new Error('Authentication required'));
    const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    socket.userId = decoded.userId;
    next();
  } catch {
    next(new Error('Invalid token'));
  }
};

const initChatSocket = (io) => {
  const chatNamespace = io.of('/chat');
  chatNamespace.use(authenticateSocket);

  chatNamespace.on('connection', (socket) => {
    const { userId } = socket;
    socket.join(`user:${userId}`);
    logger.info(`[ChatSocket] User ${userId} connected`);

    // Join a specific chat room
    socket.on('chat:join', ({ chatId }) => {
      socket.join(`chat:${chatId}`);
    });

    // Send a message
    socket.on('chat:message', async ({ chatId, text, type = 'text', mediaUrl }) => {
      if (!chatId || (!text && !mediaUrl)) return;

      try {
        const ChatModel = getChatModel();
        const message = {
          senderId: userId,
          text: text ? String(text).slice(0, 1000) : undefined,
          type,
          mediaUrl,
          readBy: [userId],
          createdAt: new Date(),
        };

        const chat = await ChatModel.findByIdAndUpdate(
          chatId,
          {
            $push: { messages: message },
            $set: { lastMessage: text || '📎 Attachment', lastMessageAt: new Date() },
          },
          { new: true }
        );

        if (!chat) {
          return socket.emit('chat:error', { message: 'Chat not found' });
        }

        // Broadcast to everyone in the room
        const outbound = { chatId, message: { ...message, senderId: userId } };
        chatNamespace.to(`chat:${chatId}`).emit('chat:message', outbound);

        // Notify participants not currently in the room
        chat.participants.forEach((participantId) => {
          if (String(participantId) !== String(userId)) {
            chatNamespace.to(`user:${participantId}`).emit('chat:notification', {
              chatId,
              senderId: userId,
              preview: text ? text.slice(0, 60) : '📎 Attachment',
            });
          }
        });
      } catch (err) {
        socket.emit('chat:error', { message: 'Failed to send message' });
        logger.error(`chat:message error: ${err.message}`);
      }
    });

    // Mark messages as read
    socket.on('chat:read', async ({ chatId }) => {
      try {
        const ChatModel = getChatModel();
        await ChatModel.updateOne(
          { _id: chatId },
          { $addToSet: { 'messages.$[].readBy': userId } }
        );
        chatNamespace.to(`chat:${chatId}`).emit('chat:read', { chatId, readBy: userId });
      } catch (err) {
        logger.error(`chat:read error: ${err.message}`);
      }
    });

    socket.on('disconnect', () => {
      logger.info(`[ChatSocket] User ${userId} disconnected`);
    });
  });

  return chatNamespace;
};

module.exports = { initChatSocket, getChatModel };
