const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const {
  localFrontendServer,
  productionFrontendServer,
} = require('./config/env');

const config = require('./config/env');
const routes = require('./routes');
const prisma = require('./config/prisma');
const { isOriginAllowed } = require('./utils/host');
const { createTenantMiddleware } = require('./middlewares/tenant.middleware');
const ApiError = require('./utils/ApiError');
const {
  errorConverter,
  errorHandler,
} = require('./middlewares/error.middleware');

const app = express();

if (config.nodeEnv === 'production') {
  app.set('trust proxy', config.trustProxyHops);
}

const parseOrigins = (value = '') =>
  value
    .split(',')
    .map(o => o.trim())
    .filter(Boolean);

const allowedOrigins = [
  ...parseOrigins(localFrontendServer),
  ...parseOrigins(productionFrontendServer),
];

app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      if (
        isOriginAllowed(origin, {
          allowedOrigins,
          baseDomain: config.baseDomain,
          allowHttp: config.nodeEnv !== 'production',
        })
      ) {
        return callback(null, true);
      }
      return callback(
        new ApiError(403, `Origin "${origin}" is not allowed by CORS`),
      );
    },
    credentials: true,
  }),
);
app.use(cookieParser());
app.set('query parser', 'extended');
app.use('/api/v1/anpr', express.json({ limit: '8mb' }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

if (config.nodeEnv !== 'test') {
  app.use(morgan('dev'));
}

app.get('/health', (req, res) => {
  res
    .status(200)
    .json({ status: 'success', message: 'Server is up', env: config.nodeEnv });
});

app.use(
  '/api/v1',
  createTenantMiddleware({
    findSite: subdomain => prisma.site.findUnique({ where: { subdomain } }),
    options: {
      baseDomain: config.baseDomain,
      adminSubdomain: config.adminSubdomain,
    },
  }),
  routes,
);

app.use((req, res, next) => {
  next(new ApiError(404, 'This endpoint does not exsits!'));
});

app.use(errorConverter);
app.use(errorHandler);

module.exports = app;
