// Configuration partagée par l'application et sequelize-cli (voir .sequelizerc).
const env = require('./env');

const base = {
  username: env.db.user,
  password: env.db.password,
  database: env.db.name,
  host: env.db.host,
  port: env.db.port,
  dialect: 'mysql',
  // Stockage en UTC ; Dakar est à UTC+0.
  timezone: '+00:00',
  logging: env.db.logging ? console.log : false,
  define: {
    underscored: true,
    charset: 'utf8mb4',
    collate: 'utf8mb4_unicode_ci',
  },
  dialectOptions: {
    dateStrings: true,
    typeCast: true,
  },
  pool: { max: 10, min: 0, idle: 10000, acquire: 30000 },
  migrationStorageTableName: 'sequelize_meta',
  seederStorage: 'sequelize',
  seederStorageTableName: 'sequelize_data',
};

// Tests : SQLite en mémoire par défaut (aucune dépendance à un serveur MySQL).
// TEST_DB=mysql pour exécuter les tests sur une vraie base `<DB_NAME>_test`.
const test =
  process.env.TEST_DB === 'mysql'
    ? { ...base, database: `${env.db.name}_test` }
    : { dialect: 'sqlite', storage: ':memory:', logging: false, define: { underscored: true } };

module.exports = {
  development: { ...base },
  test,
  production: { ...base },
};
