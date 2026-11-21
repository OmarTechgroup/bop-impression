const pino = require('pino');
const env = require('./env');

const logger = pino({
  level: env.logLevel,
  redact: ['req.headers.cookie', 'req.headers.authorization', 'req.body.password'],
  ...(env.isProd || env.isTest
    ? {}
    : { transport: { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss' } } }),
});

module.exports = logger;
