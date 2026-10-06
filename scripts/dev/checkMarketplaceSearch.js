const fs = require('fs');
const { createRequire } = require('module');
const path = require('path');
const functionsRequire = createRequire(path.join(__dirname, '..', '..', 'functions', 'package.json'));
const { algoliasearch } = functionsRequire('algoliasearch');

const envPath = path.join(__dirname, '..', '..', 'functions', '.env');
const env = Object.fromEntries(
  fs.readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const separator = line.indexOf('=');
      return [line.slice(0, separator), line.slice(separator + 1)];
    })
    .filter(([key]) => key),
);

const client = algoliasearch(env.ALGOLIA_APP_ID, env.ALGOLIA_SEARCH_API_KEY);
client.searchSingleIndex({
  indexName: env.ALGOLIA_SERVICES_INDEX || 'inevents_services',
  searchParams: { query: '', hitsPerPage: 1 },
}).then((response) => {
  console.log('LOCAL_SEARCH_KEY_OK', JSON.stringify({
    hits: response.hits?.length || 0,
    total: response.nbHits || 0,
  }));
}).catch((error) => {
  console.error('LOCAL_SEARCH_KEY_FAILED', error?.status || 'NO_STATUS');
  process.exit(1);
});
