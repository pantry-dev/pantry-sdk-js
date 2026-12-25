# Changelog

All notable changes to `@shifyannnn/pantry-sdk` are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the project aims to follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- `insert([...])` now POSTs every row in order. Previously only the first
  element was sent and the rest were silently dropped. A failure midway
  throws and leaves earlier rows in place (the API has no transaction);
  an empty array sends no request.

### Added

- Select results carry `count`: the filtered total from the server list
  envelope (`total`), distinct from the returned page size. `.count()`
  remains as a chaining marker for Supabase-style code.
- Env-gated integration test (`PANTRY_SDK_IT_URL`) that provisions a
  throwaway project on a real Pantry server and exercises the SDK end
  to end (insert array, filtered select/count, update, policy denial,
  SQL, delete).
- Typed database schema & permissions on the client: `listCollections`,
  `getCollection`, `createCollection`, `deleteCollection`, `addField`,
  `listPermissions`, `setPermissions`, `deletePermissions` (service key
  required by the API).
- Query builder `or()`: combines the flat filter group with OR instead
  of AND.

### Removed

- `upsert()` — the API has no upsert endpoint; it previously aliased
  `insert()`. Use `insert()` to create and `update()` to change.

## [0.1.1] - 2026-12-24

### Added

- `createClient(url, anonKey)` and `createServiceClient(url, serviceKey)`:
  project URL parsing (full project URL or bare origin + `projectID`),
  automatic `X-Pantry-Key` header, end-user `Authorization: Bearer` token
  plumbing (`accessToken` / `onToken`), browser cookie credentials, and
  `{request_id,status,data|error}` envelope unwrapping into `PantryError`
  with `status`, `code`, and `requestId`.
- Database query builder (`client.from(table)`): `select`, filters
  (`eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `like`, `ilike`, `in`, `is`,
  `isNot`), `order`, `limit`, `range`, `byId`, `insert`, `update`,
  `delete`. Filtered update/delete resolve matching rows and PATCH/DELETE
  per row (the API has no bulk mutation).
- Read-only `sql()` on the service client (refused locally on anon clients).
- Auth end-user client: `signUp`, `signIn`, `signOut`, `getUser`,
  `refresh`, password reset request/reset, change password, email
  verification request/resend, magic link request/consume, OAuth
  providers list and start URL.
- Storage client: bucket list/create/update, object list/upload/download/
  remove/move (rename), and signed URLs.
- Realtime channel over SSE: `on`, `subscribe`, `send` (broadcast),
  `presence`, `unsubscribe`.
- Optional typed tables via the `Database` generic, generated with
  `pantry types generate`.
- Raw `httpClient` escape hatch for service-side administration routes
  the typed surface does not cover (schema, permissions, auth admin).
