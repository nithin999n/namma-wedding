/**
 * PM2 process file for production (see deploy/README.md).
 *   pm2 startOrReload /var/www/nammawedding/current/ecosystem.config.js --update-env
 *
 * One process ("fork" mode) on purpose: the "use cache" data cache lives in process memory, so a single
 * process keeps cached pages (e.g. plans) consistent after admin edits. 2 GB RAM is plenty for one.
 * `cwd` is the `current` symlink, so each reload starts whichever release deploy/update.sh switched to.
 */
const APP_ROOT = process.env.APP_ROOT || "/var/www/nammawedding";

module.exports = {
  apps: [
    {
      name: "nammawedding",
      cwd: `${APP_ROOT}/current`,
      script: "node_modules/next/dist/bin/next",
      // Listen on localhost only; Nginx is the public entry point.
      args: "start --hostname 127.0.0.1 --port 3000",
      exec_mode: "fork",
      instances: 1,
      env: { NODE_ENV: "production" },
      max_memory_restart: "800M",
      kill_timeout: 10000,
      restart_delay: 3000,
      max_restarts: 10,
      time: true,
      out_file: `${APP_ROOT}/logs/app.out.log`,
      error_file: `${APP_ROOT}/logs/app.err.log`,
      merge_logs: true,
    },
  ],
};
