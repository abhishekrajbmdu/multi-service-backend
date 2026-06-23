const User = require('../auth/auth.model');
const Order = require('../orders/order.model');
const ApiResponse = require('../../utils/apiResponse');
const logger = require('../../utils/logger');

// ─── Get paginated user list with filters ────────────────────────────────────

const getUsers = async ({ page, limit, role, search, isBanned, sort }) => {
  const filter = {};

  if (role) {
    filter.role = role;
  }

  if (isBanned !== undefined) {
    filter.isBanned = isBanned;
  }

  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { phone: { $regex: escaped, $options: 'i' } },
      { name: { $regex: escaped, $options: 'i' } },
    ];
  }

  // Parse sort string: "-createdAt" → { createdAt: -1 }
  let sortObj = { createdAt: -1 };
  if (sort) {
    const desc = sort.startsWith('-');
    const field = desc ? sort.slice(1) : sort;
    sortObj = { [field]: desc ? -1 : 1 };
  }

  const skip = (page - 1) * limit;

  const [users, total] = await Promise.all([
    User.find(filter)
      .sort(sortObj)
      .skip(skip)
      .limit(limit)
      .select('-__v')
      .lean(),
    User.countDocuments(filter),
  ]);

  return ApiResponse.paginate({ data: users, total, page, limit });
};

// ─── Get single user by ID ──────────────────────────────────────────────────

const getUserById = async (userId) => {
  const user = await User.findById(userId)
    .select('+refreshTokens +fcmTokens -__v')
    .lean();

  if (!user) {
    throw Object.assign(new Error('User not found'), { statusCode: 404 });
  }

  // Strip actual token values for security — only expose metadata
  if (user.refreshTokens) {
    user.refreshTokens = user.refreshTokens.map((rt) => ({
      deviceInfo: rt.deviceInfo,
      createdAt: rt.createdAt,
      expiresAt: rt.expiresAt,
    }));
  }

  return user;
};

// ─── Update user (ban/unban/role change) ─────────────────────────────────────

const updateUser = async (userId, updates) => {
  const user = await User.findById(userId).select('+refreshTokens');
  if (!user) {
    throw Object.assign(new Error('User not found'), { statusCode: 404 });
  }

  // Handle banning
  if (updates.isBanned !== undefined) {
    user.isBanned = updates.isBanned;

    if (updates.isBanned) {
      user.banReason = updates.banReason || 'Banned by admin';
      // Clear all refresh tokens to force logout
      user.refreshTokens = [];
      logger.info(`User ${userId} banned. Reason: ${user.banReason}`);
    } else {
      user.banReason = undefined;
      logger.info(`User ${userId} unbanned`);
    }
  }

  // Handle role change
  if (updates.role) {
    const previousRole = user.role;
    user.role = updates.role;
    logger.info(`User ${userId} role changed: ${previousRole} → ${updates.role}`);
  }

  await user.save();

  // Return user without sensitive fields
  const updated = user.toObject();
  delete updated.refreshTokens;
  delete updated.__v;
  return updated;
};

// ─── Drivers ─────────────────────────────────────────────────────────────────

const getDrivers = async ({ page, limit, search, isBanned, sort }) => {
  const filter = { role: 'driver' };
  if (isBanned !== undefined) filter.isBanned = isBanned;
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { phone: { $regex: escaped, $options: 'i' } },
      { name:  { $regex: escaped, $options: 'i' } },
    ];
  }
  let sortObj = { createdAt: -1 };
  if (sort) {
    const desc = sort.startsWith('-');
    const field = desc ? sort.slice(1) : sort;
    sortObj = { [field]: desc ? -1 : 1 };
  }
  const skip = (page - 1) * limit;
  const [drivers, total] = await Promise.all([
    User.find(filter).sort(sortObj).skip(skip).limit(limit).select('-__v').lean(),
    User.countDocuments(filter),
  ]);
  return ApiResponse.paginate({ data: drivers, total, page, limit });
};

// ─── Orders ──────────────────────────────────────────────────────────────────

const getOrders = async ({ page, limit, status, orderType, sort }) => {
  const filter = {};
  if (status)    filter.status    = status;
  if (orderType) filter.orderType = orderType;
  let sortObj = { createdAt: -1 };
  if (sort) {
    const desc = sort.startsWith('-');
    const field = desc ? sort.slice(1) : sort;
    sortObj = { [field]: desc ? -1 : 1 };
  }
  const skip = (page - 1) * limit;
  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort(sortObj)
      .skip(skip)
      .limit(limit)
      .populate('customerId', 'name phone email')
      .populate('driverId', 'name phone')
      .lean(),
    Order.countDocuments(filter),
  ]);
  return ApiResponse.paginate({ data: orders, total, page, limit });
};

// ─── Dashboard stats ─────────────────────────────────────────────────────────

const getDashboardStats = async () => {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const weekStart = new Date(todayStart);
  weekStart.setDate(weekStart.getDate() - weekStart.getDay());

  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const [totalUsers, usersByRole, newUsersToday, newUsersThisWeek, newUsersThisMonth, bannedUsers,
         activeDrivers, todayOrders, totalRevenue] =
    await Promise.all([
      User.countDocuments(),
      User.aggregate([
        { $group: { _id: '$role', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      User.countDocuments({ createdAt: { $gte: todayStart } }),
      User.countDocuments({ createdAt: { $gte: weekStart } }),
      User.countDocuments({ createdAt: { $gte: monthStart } }),
      User.countDocuments({ isBanned: true }),
      User.countDocuments({ role: 'driver', isBanned: false }),
      Order.countDocuments({ createdAt: { $gte: todayStart } }),
      Order.aggregate([{ $group: { _id: null, total: { $sum: '$total' } } }]),
    ]);

  const roleBreakdown = {};
  usersByRole.forEach((entry) => { roleBreakdown[entry._id] = entry.count; });

  return {
    totalUsers,
    usersByRole: roleBreakdown,
    newUsersToday,
    newUsersThisWeek,
    newUsersThisMonth,
    bannedUsers,
    activeDrivers,
    todayOrders,
    revenue: totalRevenue[0]?.total || 0,
  };
};

// ─── Recent users ────────────────────────────────────────────────────────────

const getRecentUsers = async (limit = 10) => {
  const users = await User.find()
    .sort({ createdAt: -1 })
    .limit(limit)
    .select('phone name email role profilePhoto isProfileComplete isBanned createdAt')
    .lean();

  return users;
};

// ─── User growth chart data ──────────────────────────────────────────────────

const getUserGrowth = async (startDate, endDate) => {
  const end = endDate ? new Date(endDate) : new Date();
  // Default to 30 days ago if no start date
  const start = startDate
    ? new Date(startDate)
    : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);

  // Set end to end of day
  end.setHours(23, 59, 59, 999);

  const growth = await User.aggregate([
    {
      $match: {
        createdAt: { $gte: start, $lte: end },
      },
    },
    {
      $group: {
        _id: {
          $dateToString: { format: '%Y-%m-%d', date: '$createdAt' },
        },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
    {
      $project: {
        _id: 0,
        date: '$_id',
        count: 1,
      },
    },
  ]);

  return {
    startDate: start.toISOString().split('T')[0],
    endDate: end.toISOString().split('T')[0],
    data: growth,
  };
};

module.exports = {
  getUsers,
  getUserById,
  updateUser,
  getDrivers,
  getOrders,
  getDashboardStats,
  getRecentUsers,
  getUserGrowth,
};
