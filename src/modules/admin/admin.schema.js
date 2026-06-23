const { z } = require('zod');

const getUsersSchema = z.object({
  page: z
    .string()
    .optional()
    .default('1')
    .transform(Number)
    .pipe(z.number().int().positive('Page must be a positive integer')),
  limit: z
    .string()
    .optional()
    .default('20')
    .transform(Number)
    .pipe(z.number().int().min(1).max(100, 'Limit cannot exceed 100')),
  role: z
    .enum(['customer', 'driver', 'delivery_partner', 'vendor', 'admin'])
    .optional(),
  search: z.string().trim().max(60).optional(),
  isBanned: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => (val === undefined ? undefined : val === 'true')),
  sort: z
    .enum(['createdAt', '-createdAt', 'name', '-name', 'lastActive', '-lastActive'])
    .optional()
    .default('-createdAt'),
});

const updateUserSchema = z.object({
  isBanned: z.boolean().optional(),
  banReason: z.string().trim().max(500, 'Ban reason too long').optional(),
  role: z
    .enum(['customer', 'driver', 'delivery_partner', 'vendor', 'admin'])
    .optional(),
});

const getDashboardSchema = z.object({
  startDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .optional(),
  endDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .optional(),
});

const getOrdersSchema = z.object({
  page: z.string().optional().default('1').transform(Number).pipe(z.number().int().positive()),
  limit: z.string().optional().default('20').transform(Number).pipe(z.number().int().min(1).max(100)),
  status: z.enum(['pending', 'accepted', 'in_progress', 'delivered', 'cancelled']).optional(),
  orderType: z.enum(['grocery', 'medicine', 'vegetables', 'rides', 'dairy', 'clothes', 'water_lpg', 'services']).optional(),
  sort: z.enum(['createdAt', '-createdAt', 'total', '-total']).optional().default('-createdAt'),
});

module.exports = {
  getUsersSchema,
  updateUserSchema,
  getDashboardSchema,
  getOrdersSchema,
};
