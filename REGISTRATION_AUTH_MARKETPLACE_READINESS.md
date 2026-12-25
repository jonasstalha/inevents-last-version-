# Registration, Authentication, and Marketplace Readiness

## Executive status

**Status: partially verified; not ready for a production marketplace rollout.**

Registration payloads, Auth-to-profile identity, auth-listener races, marketplace visibility, and client-side cache behavior have been corrected and covered by focused tests. The Expo web export succeeds. Production marketplace behavior is still gated on deploying the updated search/indexing functions and rebuilding the Algolia indexes. Production latency and live search behavior have not been measured.

No Firebase project configuration, Firestore rules, or production marketplace indexes were changed or deployed as part of this diagnostic work.

## Root causes and fixes

### Registration and profile writes

- The primary and alternate registration screens passed legal consent and artist details in the wrong argument positions. This left `storeName` undefined and could omit required consent. Both call sites now match the shared registration API.
- Registration writers now omit undefined optional properties recursively. Artist registrations receive safe defaults for `storeName`, `city`, and `categories`; optional values such as `storeBio` are omitted when absent. Firestore sentinel/class instances are preserved.
- Client and artist records are written to `users/{Firebase Auth UID}` with role-specific fields and required legal-consent records. Public self-registration cannot grant the admin role.
- If an email or Google registration creates an Auth account but its Firestore profile write fails, the new Auth account is removed rather than leaving an orphaned account. Google profile creation requires the actual authenticated UID; an email address is no longer used as a fallback document ID.
- The generic user creation path no longer creates placeholder profiles containing fabricated service/ticket documents.

### Authentication lifecycle and access control

- Profile resolution is tied to Firebase Auth initialization. Auth-listener results are versioned so a delayed profile read from an old session cannot overwrite a newer account; registration writes are handled as pending so the listener does not report a transient missing profile.
- Missing profile documents are no longer silently fabricated. Users without a profile receive an explicit error instead of bypassing consent requirements.
- The native Auth singleton is reused after Fast Refresh, and profile refresh reloads Firebase Auth before returning the refreshed verification state.
- Logout/account switching now attempts to remove the previous account's push-token fields. Failed cleanup is explicitly logged and does not prevent sign-out; a failed account switch restores the prior token when the original account remains active.
- Existing Firestore ownership and consent rules were not weakened or modified. Emulator validation confirmed own-UID profile writes/reads succeed while cross-user updates and profile creation without consent are denied.

### Marketplace search, visibility, and cache

- Marketplace search calls Algolia; the search callable does not fan out into Firestore reads. Public service records originate in `users/{artistId}/services/{serviceId}` and the indexing path now excludes hidden, inactive, unpublished, or unapproved listings.
- Search results now include publication visibility constraints. Search diagnostics record filters, pagination cursor, authentication-context presence, result totals, and backend/Algolia duration. Algolia clients are reused per function instance.
- A page size of seven can explain a seven-result response; smaller or empty pages can reflect filters, pagination, or missing/stale index data. The new logs expose these variables, but production logs were not available to establish which caused each reported response.
- Client cache policy is isolated and tested. Valid cached results can render while stale entries revalidate; fresh entries skip revalidation unless forced. Existing in-flight deduplication and request-generation guards prevent duplicate work and stale responses replacing newer searches.
- The AsyncStorage cache key was bumped so older cached results cannot bypass the new publication filter.

## Task-related files changed

- Auth and registration: `src/context/AuthContext.tsx`, `app/auth.tsx`, `app/auth-simple.tsx`, `src/firebase/firebaseAuth.ts`, `src/firebase/userService.ts`, `src/firebase/firebaseConfig.ts`, `src/firebase/firestoreData.ts`, `src/services/pushNotifications.ts`.
- Marketplace: `functions/marketplaceSearch.js`, `src/firebase/marketplaceSearchService.ts`, `src/firebase/marketplaceCachePolicy.ts`, `app/(client)/(tabs)/search.tsx`.
- Focused regression tests: `functions/marketplaceSearch.test.js`, `src/firebase/firestoreData.test.mjs`, `src/firebase/marketplaceCachePolicy.test.mjs`.

The worktree contained other unrelated changes; they are not included in this task-related file list.

## Validation results

| Check | Result |
|---|---|
| Cloud Functions, auth-payload, and cache tests | **38 passed, 0 failed** in the targeted run; includes 32 function tests, 2 undefined-sanitizer tests, and 4 cache-policy tests. |
| Marketplace search regression tests | **2 passed** for service/artist search pagination and publication visibility. |
| Auth/Firestore emulator flow | **Passed in the earlier targeted run:** client/artist profile writes and reads, login, logout/account switching; cross-user writes and no-consent profile creation were denied. |
| Expo web export | **Passed:** `npm run build:web`. |
| Targeted ESLint | **0 errors**; 10 existing warnings remain in `firebaseConfig.ts` (unused/duplicate imports). |
| Full TypeScript check | **Blocked by 12 existing repository diagnostics.** Two profile screens expect an unimplemented `deleteAccount` method in `AuthContext`; the remaining diagnostics concern order-service exports/input fields and typed route mismatches. |
| Combined rules regression suite | **One unrelated failure:** the existing admin-coupon test expects `manageAdminCoupon` in `functions/index.js`; the checked-in local function source does not match that test's expectation. The task-focused 38-test run passes. |

## Remaining risks and production steps

1. **Deploy and rebuild Algolia before enabling the new search filter.** Existing Algolia records do not have the new `isPublic` facet. Deploy the updated Cloud Functions, run the authorized marketplace-index rebuild, then verify service and artist searches against staging before production. Until rebuilt, otherwise-valid listings can disappear from search.
2. **Measure real latency.** Instrumentation is in place, but the reported approximately 4.5-second production latency was not reproduced or benchmarked against live Algolia/Cloud Functions.
3. **Run device acceptance tests.** Verify client and artist registration, existing-user login, profile retrieval, verification refresh, logout, account switching, and push-token reassignment on supported iOS and Android development builds.
4. **Resolve the existing type-check blockers** before treating the whole repository as release-ready. This includes the separate profile `deleteAccount` API gap and unrelated order/routing diagnostics; those behaviors were not changed here.
5. **Verify legacy-account recovery.** Accounts left without a profile by previous failed registrations are intentionally not auto-created. Restore them through a consent-compliant support flow rather than weakening the Firestore rules.
