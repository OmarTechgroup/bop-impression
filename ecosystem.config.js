// PM2 : `pm2 start ecosystem.config.js --env production` (voir docs/deploiement.md).
// Mode cluster : les sessions sont en base MySQL, l'application est sans état.
module.exports = {
  apps: [
    {
      name: 'bop-gestion',
      script: 'src/server.js',
      instances: 2,
      exec_mode: 'cluster',
      max_memory_restart: '400M',
      kill_timeout: 10000,
      listen_timeout: 10000,
      time: true,
      env_production: {
        NODE_ENV: 'production',
        TRUST_PROXY: '1',
      },
    },
  ],
};
