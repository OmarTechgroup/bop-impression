const path = require('path');
const express = require('express');
const expressLayouts = require('express-ejs-layouts');
const compression = require('compression');
const pinoHttp = require('pino-http');

const env = require('./config/env');
const logger = require('./config/logger');
const { sessionMiddleware } = require('./config/session');
const { helmetMiddleware, globalRateLimit, csrfProtection, csrfLocals } = require('./middlewares/security');
const { viewLocals } = require('./middlewares/locals');
const { flash } = require('./middlewares/flash');
const { loadUser } = require('./middlewares/auth');
const { notFound, errorHandler } = require('./middlewares/errorHandler');
const { uploadJustificatif } = require('./middlewares/upload');
const { createRouter } = require('./routes');

/**
 * Construit l'application Express.
 * @param {object} [options]
 * @param {import('express-session').Store} [options.sessionStore] store de sessions (mémoire par défaut)
 * @param {() => Promise<void>} [options.checkDb] vérification de la base pour /health
 */
function createApp({ sessionStore, checkDb } = {}) {
  const app = express();

  if (env.trustProxy) app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.set('views', path.join(__dirname, 'views'));
  app.set('view engine', 'ejs');
  app.use(expressLayouts);
  app.set('layout', 'layouts/main');

  app.use(
    pinoHttp({ logger, autoLogging: { ignore: (req) => req.url.startsWith('/css') || req.url.startsWith('/icons') } }),
  );
  app.use(helmetMiddleware());
  app.use(compression());

  // Le Service Worker doit être servi sans cache long pour être mis à jour.
  app.get('/sw.js', (req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.set('Service-Worker-Allowed', '/');
    res.sendFile(path.join(__dirname, '..', 'public', 'sw.js'));
  });
  app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: env.isProd ? '30d' : 0 }));

  app.use(globalRateLimit());
  // extended : champs imbriqués (comptage[B10000]) ; profondeur limitée.
  app.use(express.urlencoded({ extended: true, depth: 3, parameterLimit: 500, limit: '1mb' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(sessionMiddleware(sessionStore));
  app.use(flash);
  app.use(csrfLocals);
  // Formulaires avec fichier (multipart) : lus avant le contrôle CSRF, qui lit alors le champ _csrf.
  app.use('/depenses', uploadJustificatif);
  app.use(csrfProtection);
  app.use(loadUser);
  app.use(viewLocals);

  app.use(createRouter({ checkDb }));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
