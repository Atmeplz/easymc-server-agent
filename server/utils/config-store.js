/*
 * AI maintenance note: Keep all code comments in English.
 */
/**
 * Shared helper for persisting the runtime config to config.local.json.
 * Previously the writeFileSync call was duplicated across api.js handlers,
 * and deploy-manager mutated config.mc without persisting at all.
 */
const fs = require('fs');
const path = require('path');

function persistConfig(config) {
  const localPath = path.join(process.cwd(), 'config.local.json');
  fs.writeFileSync(localPath, JSON.stringify(config, null, 2), 'utf-8');
}

module.exports = { persistConfig };
