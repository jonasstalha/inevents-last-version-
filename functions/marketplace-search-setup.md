# Marketplace Search Setup

## Configure Algolia

Create an Algolia application and an Admin API key with indexing, settings, search, browse, and delete permissions. Keep the Admin key on the server; never place it in the React Native app.

Copy `.env.example` to `.env` in this folder and set `ALGOLIA_APP_ID` and `ALGOLIA_SEARCH_API_KEY`. The Search key is read-only and is used only by the Functions search client. Keep the index names at their defaults unless you changed them in Algolia.

Use the Algolia Write API key only as the `ALGOLIA_ADMIN_API_KEY` Firebase Functions secret. Since that key was pasted into chat, revoke/regenerate it in Algolia before storing the replacement. The Firebase CLI prompts for its value; enter it there, not in the app or source files:

```powershell
firebase functions:secrets:set ALGOLIA_ADMIN_API_KEY --project inevents-2fe56
```

Deploy only the Marketplace functions. A full Functions deployment also validates existing SMTP secrets used by `sendVerificationEmail`, which are unrelated to Marketplace search:

```powershell
firebase deploy --only "functions:searchMarketplace,functions:syncMarketplaceService,functions:syncMarketplaceServiceRating,functions:syncMarketplaceArtist,functions:rebuildMarketplaceSearchIndexes" --project inevents-2fe56
```

## Index Existing Records

New and changed services, service comments, and artist profiles are synchronized by Firestore triggers. Existing records need a one-time admin rebuild after Functions are deployed. The rebuild reads each service's comments to calculate its rating and review count, so the card ratings and rating filters are populated even for services indexed before reviews were added. Sign into the app as a user whose Firestore `users/{uid}.role` is `admin`, then invoke `rebuildMarketplaceSearchIndexes` repeatedly, passing back each returned cursor until `done` is `true`:

```ts
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '@/src/firebase/firebaseConfig';

const rebuild = httpsCallable(getFunctions(app), 'rebuildMarketplaceSearchIndexes');
let cursor: unknown = null;
let result: { done: boolean; cursor: unknown };
do {
  const response = await rebuild({ cursor });
  result = response.data as typeof result;
  cursor = result.cursor;
} while (!result.done);
```

The first rebuild call configures and clears both Algolia indexes before indexing. Run it before directing users to the new marketplace. Each call indexes at most 20 services or 50 user profiles and returns a Firestore document cursor for the next call.

## Behavior and Limits

Marketplace browse requests use Algolia's cursor-based Browse API and return at most 20 summaries. Typed text queries use Algolia's relevance-ranked, typo-tolerant Search API; the index is configured for up to 10,000 paginated hits. Category, city/region, price, and rating filters are applied by Algolia. Firestore rules are unchanged and no new Firestore composite indexes are required for these marketplace searches.

The indexes contain only fields needed for cards, search, and filters. Full service records and reviews are fetched from Firestore only after opening a service. Search requires network access and a populated Algolia index; offline search is not provided.
