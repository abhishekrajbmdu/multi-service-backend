require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const compression = require('compression');
const mongoSanitize = require('express-mongo-sanitize');
const hpp = require('hpp');

const logger = require('./utils/logger');
const { errorHandler, notFound } = require('./middleware/error.middleware');
const { apiLimiter } = require('./middleware/rateLimit.middleware');

// ─── Route imports ────────────────────────────────────────────────────────────
const authRouter = require('./modules/auth/auth.router');
// Additional module routers (imported as they are built):
// const rideRouter = require('./modules/rides/ride.router');
// const groceryRouter = require('./modules/grocery/grocery.router');
// const medicineRouter = require('./modules/medicine/medicine.router');
// const vegetableRouter = require('./modules/vegetables/vegetable.router');
// const clothesRouter = require('./modules/clothes/clothes.router');
// const dairyRouter = require('./modules/dairy/dairy.router');
// const waterLpgRouter = require('./modules/water-lpg/waterLpg.router');
// const servicesRouter = require('./modules/services/services.router');
const adminRouter = require('./modules/admin/admin.router');
// const paymentRouter = require('./modules/payments/payment.router');

const app = express();

// ─── Security middleware ──────────────────────────────────────────────────────
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false, // Configured separately for API
  })
);

app.use(
  cors({
    origin: (origin, callback) => {
      const allowed = process.env.ALLOWED_ORIGINS?.split(',').map((o) => o.trim()) || [];
      // Allow requests with no origin (mobile apps, curl, etc.)
      if (!origin || allowed.includes('*') || allowed.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`CORS: origin ${origin} not allowed`));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
  })
);

// ─── Body parsing ─────────────────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ─── Data sanitization ────────────────────────────────────────────────────────
app.use(mongoSanitize()); // Prevent NoSQL injection
app.use(hpp());           // Prevent HTTP parameter pollution

// ─── Compression ──────────────────────────────────────────────────────────────
app.use(compression());

// ─── Request logging ──────────────────────────────────────────────────────────
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
} else {
  app.use(
    morgan('combined', {
      stream: { write: (msg) => logger.http(msg.trim()) },
      skip: (req) => req.url === '/health',
    })
  );
}

// ─── Health check (no auth, no rate limit) ───────────────────────────────────
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    env: process.env.NODE_ENV,
  });
});

// ─── Global rate limiter ──────────────────────────────────────────────────────
app.use('/api/', apiLimiter);

// ─── API routes ───────────────────────────────────────────────────────────────
app.use('/api/v1/auth', authRouter);
// app.use('/api/v1/rides', rideRouter);
// app.use('/api/v1/grocery', groceryRouter);
// app.use('/api/v1/medicine', medicineRouter);
// app.use('/api/v1/vegetables', vegetableRouter);
// app.use('/api/v1/clothes', clothesRouter);
// app.use('/api/v1/dairy', dairyRouter);
// app.use('/api/v1/water-lpg', waterLpgRouter);
// app.use('/api/v1/services', servicesRouter);
app.use('/api/v1/admin', adminRouter);
// app.use('/api/v1/payments', paymentRouter);

// ─── 404 + global error handler (must be last) ───────────────────────────────
app.use(notFound);
app.use(errorHandler);

module.exports = app;
