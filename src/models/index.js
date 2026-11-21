// Chargement automatique des modèles Sequelize (un fichier par modèle dans ce dossier).
const fs = require('fs');
const path = require('path');
const { Sequelize } = require('sequelize');
const env = require('../config/env');
const { compatibiliteJson } = require('../utils/jsonColumn');
const dbConfig = require('../config/database')[env.nodeEnv] || require('../config/database').development;

const sequelize = new Sequelize(dbConfig.database, dbConfig.username, dbConfig.password, dbConfig);
const db = {};

fs.readdirSync(__dirname)
  .filter((file) => file !== 'index.js' && file.endsWith('.js'))
  .forEach((file) => {
    const model = require(path.join(__dirname, file))(sequelize, Sequelize.DataTypes);
    db[model.name] = model;
  });

Object.values(db).forEach((model) => {
  if (typeof model.associate === 'function') model.associate(db);
});

compatibiliteJson(db);

db.sequelize = sequelize;
db.Sequelize = Sequelize;

module.exports = db;
