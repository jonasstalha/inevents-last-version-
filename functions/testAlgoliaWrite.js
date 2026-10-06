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

(async () => {
  const client = algoliasearch(env.ALGOLIA_APP_ID, adminKey);
  try {
    const settings = await client.setSettings({
      indexName: env.ALGOLIA_SERVICES_INDEX,
      indexSettings: {
        searchableAttributes: ['unordered(title)'],
        attributesForFaceting: ['filterOnly(type)'],
      },
    });
    console.log('SETTINGS_OK', JSON.stringify(settings));
    const clear = await client.clearObjects({ indexName: env.ALGOLIA_SERVICES_INDEX });
    console.log('CLEAR_OK', JSON.stringify(clear));
  } catch (error) {
    console.error('WRITE_ERR');
    console.error(error && error.status ? `STATUS ${error.status}` : 'NO_STATUS');
    console.error(error && error.message ? error.message : error);
    process.exit(1);
  }
})();
