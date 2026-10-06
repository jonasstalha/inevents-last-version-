const fs = require('fs');
const path = require('path');
const lines = fs.readFileSync(path.join(__dirname, '..', '..', 'functions', '.env'), 'utf8').split(/\r?\n/);
for (const line of lines) {
  if (!line || line.startsWith('#')) continue;
  const eq = line.indexOf('=');
  if (eq > 0) process.env[line.slice(0, eq)] = line.slice(eq + 1);
}

const makeMarketplaceSearch = require(path.join(__dirname, '..', '..', 'functions', 'marketplaceSearch.js'));

const functions = {
  runWith: () => ({
    https: {
      onCall: (handler) => handler,
    },
    firestore: {
      document: () => ({
        onWrite: (handler) => handler,
      }),
    },
  }),
  https: {
    HttpsError: class HttpsError extends Error {
      constructor(code, message) {
        super(message);
        this.code = code;
      }
    },
  },
  config: () => ({
    algolia: {
      app_id: process.env.ALGOLIA_APP_ID,
      search_api_key: process.env.ALGOLIA_SEARCH_API_KEY,
      admin_api_key: process.env.ALGOLIA_ADMIN_API_KEY,
      services_index: process.env.ALGOLIA_SERVICES_INDEX,
      artists_index: process.env.ALGOLIA_ARTISTS_INDEX,
    },
  }),
};

const admin = {
  firestore: Object.assign(() => ({
    doc: () => ({
      get: async () => ({ exists: true, data: () => ({ role: 'admin' }) }),
    }),
    collection: () => ({
      orderBy: () => ({
        limit: () => ({
          get: async () => ({ empty: true, size: 0, docs: [] }),
        }),
      }),
    }),
  }), {
    FieldPath: { documentId: () => 'documentId' },
  }),
};

(async () => {
  const exported = makeMarketplaceSearch(functions, admin);
  try {
    const result = await exported.rebuildMarketplaceSearchIndexes({}, { auth: { uid: 'abc123' } });
    console.log('LOCAL_RESULT', JSON.stringify(result));
  } catch (error) {
    console.error('LOCAL_ERROR', error && error.message ? error.message : error);
    if (error && error.code) console.error('LOCAL_CODE', error.code);
    process.exit(1);
  }
})();
