'use strict';
const path = require('node:path');

module.exports = {
  apps: [{
    name: 'drift-torrent-player',
    cwd: __dirname,
    script: path.join(__dirname, 'scripts', 'server.cjs'),
    args: ['start'],
    interpreter: process.execPath,
    exec_mode: 'fork',
    instances: 1,
    autorestart: true,
    watch: false,
    restart_delay: 3000,
    min_uptime: '10s',
    max_restarts: 10,
    kill_timeout: 10000,
    time: true,
    env: { NODE_ENV: 'production' },
  }],
};
