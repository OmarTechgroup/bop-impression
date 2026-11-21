const session = require('express-session');
const MySQLStoreFactory = require('express-mysql-session');
const env = require('./env');

/** Store de sessions MySQL (table `sessions` créée automatiquement). */
function createMySQLStore() {
  const MySQLStore = MySQLStoreFactory(session);
  return new MySQLStore({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    database: env.db.name,
    createDatabaseTable: true,
    clearExpired: true,
    checkExpirationInterval: 15 * 60 * 1000,
    expiration: env.session.maxAgeHours * 60 * 60 * 1000,
  });
}

function sessionMiddleware(store) {
  return session({
    name: 'bop.sid',
    secret: env.session.secret,
    store,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.isProd,
      maxAge: env.session.maxAgeHours * 60 * 60 * 1000,
    },
  });
}

module.exports = { createMySQLStore, sessionMiddleware };
