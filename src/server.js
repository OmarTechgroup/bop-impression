const env = require('./config/env');
const logger = require('./config/logger');
const { createApp } = require('./app');
const { createMySQLStore } = require('./config/session');
const { sequelize } = require('./models');

async function start() {
  const checkDb = () => sequelize.authenticate();

  try {
    await checkDb();
    logger.info(`Base MySQL connectée (${env.db.host}:${env.db.port}/${env.db.name})`);
  } catch (err) {
    logger.warn({ err: err.message }, 'Base MySQL injoignable au démarrage : /health renverra "degraded"');
  }

  const sessionStore = env.session.store === 'memory' ? undefined : createMySQLStore();
  if (!sessionStore) logger.warn('Sessions en mémoire (SESSION_STORE=memory) : à réserver au développement');

  const app = createApp({ sessionStore, checkDb });
  const server = app.listen(env.port, () => {
    logger.info(`${env.appName} démarré sur ${env.appUrl} (port ${env.port}, ${env.nodeEnv})`);
  });

  // Maintenance quotidienne : une seule instance (PM2 cluster : NODE_APP_INSTANCE = 0).
  if (process.env.NODE_APP_INSTANCE === undefined || process.env.NODE_APP_INSTANCE === '0') {
    const { purger } = require('./controllers/notifications.controller');
    const maintenance = () => purger().catch((err) => logger.error({ err }, 'Échec de la purge des notifications'));
    setTimeout(maintenance, 60 * 1000).unref();
    setInterval(maintenance, 24 * 60 * 60 * 1000).unref();
  }

  const shutdown = (signal) => {
    logger.info(`${signal} reçu, arrêt propre…`);
    server.close(async () => {
      await sequelize.close().catch(() => {});
      if (sessionStore && typeof sessionStore.close === 'function') await sessionStore.close().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start();
