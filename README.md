# @pantry/client

TypeScript client for Pantry projects — database, auth and storage over the
same HTTP API Supabase/Appwrite-style apps already know.

## Install

```bash
npm install @pantry/client
# or
bun add @pantry/client
```

## Quickstart

```ts
import { createClient } from "@pantry/client";

// Project URL + anon (publishable) key from the console Connect page.
const client = createClient("https://pantry.example.com/v1/projects/prj_…", ANON_KEY);

// Database
const { data: tasks } = await client
  .from("tasks")
  .select()
  .eq("done", false)
  .order("title")
  .limit(10);

await client.from("tasks").insert({ title: "Ship SDK", done: false });
await client.from("tasks").update({ done: true }).eq("title", "Ship SDK");

// Auth (cookie in browsers; token pair in the body for SDK/mobile clients)
await client.auth.signUp({ email, password });
await client.auth.signIn({ email, password });
const user = await client.auth.getUser();
await client.auth.signOut();

// Storage
await client.storage.from("assets").upload("img/logo.png", file);
const blob = await client.storage.from("assets").download("img/logo.png");
const { signedUrl } = await client.storage.from("assets").signedUrl("img/logo.png", 3600);
```

Server-side, use the service key (it bypasses policies — never ship it to a
browser):

```ts
import { createServiceClient } from "@pantry/client";

const admin = createServiceClient(PROJECT_URL, SERVICE_KEY);
```

## Typed tables

Generate types from your collections (see `pantry types generate`), then:

```ts
import type { Database } from "./database.types";
const client = createClient<Database>(url, anonKey);
const { data } = await client.from("tasks").select(); // data: Task[]
```

## Errors

Failures throw `PantryError` with `.status`, `.code` and `.requestId`.

## API notes

- `from(table).update(...).eq(...)` resolves matching rows first, then PATCHes
  each one (the API has no bulk update). `insert` accepts an array and creates
  row by row. `delete()` needs a filter (or `byId`) and deletes matches.
- Credentials: browsers keep the `pantry_auth_token` cookie (`credentials:
  "include"`). Non-browser clients can pass `accessToken` or persist the
  `refresh_token` from sign-in and call `client.auth.refresh(...)`.
- No CORS setup is needed for the default project URL: data-plane responses
  from Pantry reflect the caller's origin unless the project sets an origin
  allowlist.
