const { getMessaging } = require('../../config/firebase');
const logger = require('../../utils/logger');
const User = require('../auth/auth.model');

/**
 * Send a push notification to a single user (all their registered devices).
 */
const sendToUser = async (userId, { title, body, data = {} }) => {
  try {
    const user = await User.findById(userId).select('+fcmTokens');
    if (!user || !user.fcmTokens?.length) return;

    const messaging = getMessaging();
    if (!messaging) return;

    const message = {
      notification: { title, body },
      data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)])),
      android: {
        priority: 'high',
        notification: { sound: 'default', channelId: 'ruralconnect_default' },
      },
      apns: {
        payload: { aps: { sound: 'default', badge: 1 } },
      },
    };

    const results = await messaging.sendEachForMulticast({
      tokens: user.fcmTokens,
      ...message,
    });

    // Remove invalid tokens
    const invalidTokens = [];
    results.responses.forEach((resp, idx) => {
      if (!resp.success) {
        const errCode = resp.error?.code;
        if (
          errCode === 'messaging/registration-token-not-registered' ||
          errCode === 'messaging/invalid-registration-token'
        ) {
          invalidTokens.push(user.fcmTokens[idx]);
        }
      }
    });

    if (invalidTokens.length) {
      await User.findByIdAndUpdate(userId, {
        $pull: { fcmTokens: { $in: invalidTokens } },
      });
    }

    logger.info(`Push notification sent to user ${userId}: ${title}`);
  } catch (error) {
    logger.error(`Push notification failed for user ${userId}: ${error.message}`);
  }
};

/**
 * Send to a list of userIds.
 */
const sendToUsers = async (userIds, payload) => {
  await Promise.allSettled(userIds.map((id) => sendToUser(id, payload)));
};

/**
 * Broadcast to all users with a given role (use sparingly — admin function).
 */
const broadcast = async (role, payload) => {
  try {
    const users = await User.find(
      role ? { role, isBanned: false } : { isBanned: false }
    )
      .select('+fcmTokens')
      .lean();

    const userIds = users.map((u) => u._id);
    await sendToUsers(userIds, payload);
    logger.info(`Broadcast sent to ${userIds.length} users (role: ${role || 'all'})`);
  } catch (error) {
    logger.error(`Broadcast failed: ${error.message}`);
  }
};

module.exports = { sendToUser, sendToUsers, broadcast };
