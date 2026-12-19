module.exports = {
  apps: [
    {
      name: "tongitspinoy-profit-analyzer",
      cwd: "/var/www/jpaworx.com/drift-torrent-player",
      script: "node_modules/.bin/next",
      args: "start",
      script: "./node_modules/.bin/next",
      args: "start -p 7319",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "1G",
      env: {
        NODE_ENV: "production",
        PORT: 7319,
        HOSTNAME: "0.0.0.0",
      },
      error_file: "./logs/err.log",
      out_file: "./logs/out.log",
      time: true,
    },
  ],
};
