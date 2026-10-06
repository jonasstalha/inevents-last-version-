const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { pathToFileURL } = require('url');

const functionsDir = path.join(__dirname, '..', '..', 'functions');
const envFile = path.join(functionsDir, '.env');
const envText = fs.readFileSync(envFile, 'utf8');
const envVars = {};
for (const line of envText.split(/\r?\n/)) {
  if (!line || line.startsWith('#')) continue;
  const idx = line.indexOf('=');
  if (idx > 0) envVars[line.slice(0, idx)] = line.slice(idx + 1);
}

const appId = envVars.ALGOLIA_APP_ID;
const adminKey = execSync('firebase functions:secrets:access ALGOLIA_ADMIN_API_KEY --project inevents-2fe56', {
  cwd: path.join(__dirname, '..', '..'),
  encoding: 'utf8',
}).trim();

(async () => {
  const { algoliasearch } = await import(pathToFileURL(path.join(functionsDir, 'node_modules', 'algoliasearch', 'index.js')).href);
  const client = algoliasearch(appId, adminKey);
  try {
    const res = await client.listIndices();
    console.log('ALGOLIA_LIST_OK', res && res.items ? res.items.length : 0);
  } catch (error) {
    console.error('ALGOLIA_LIST_ERR');
    console.error(error && error.status ? `STATUS ${error.status}` : 'NO_STATUS');
    console.error(error && error.message ? error.message : error);
    process.exit(1);
  }
})();
