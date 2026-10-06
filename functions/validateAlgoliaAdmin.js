const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
process.chdir(__dirname);
const { algoliasearch } = require('algoliasearch');

const env = {};
for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
  if (!line || line.startsWith('#')) continue;
  const idx = line.indexOf('=');
  if (idx > 0) env[line.slice(0, idx)] = line.slice(idx + 1);
}

const adminKey = execSync('firebase functions:secrets:access ALGOLIA_ADMIN_API_KEY --project inevents-2fe56', {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe'],
}).trim();

const client = algoliasearch(env.ALGOLIA_APP_ID, adminKey);
client.listIndices().then((res) => {
  console.log('ALGOLIA_LIST_OK', res && res.items ? res.items.length : 0);
}).catch((error) => {
  console.error('ALGOLIA_LIST_ERR');
  console.error(error && error.status ? `STATUS ${error.status}` : 'NO_STATUS');
  console.error(error && error.message ? error.message : error);
  process.exit(1);
});
