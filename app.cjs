// cPanel / Phusion Passenger production entry point for BanglaXpress
// Set "Application startup file" in cPanel -> Setup Node.js App to: app.cjs
// Run "npm run build:cpanel" after uploading or pulling updates.

const fs = require('fs');
const path = require('path');

try {
  if (process.cwd() !== __dirname) {
    process.chdir(__dirname);
  }
} catch {
  // Ignore chdir failure in restricted environments
}

if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = 'production';
}

const bundledServer = path.join(__dirname, 'cpanel-server.mjs');
const target = fs.existsSync(bundledServer) ? './cpanel-server.mjs' : './server.ts';

import(target).catch((err) => {
  console.error('[BanglaXpress cPanel Startup Error]', err);
  process.exit(1);
});
