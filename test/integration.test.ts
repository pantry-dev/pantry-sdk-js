import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, createServiceClient, type PantryClient } from "../src/index";

/**
 * Integration test against a real Pantry server (not a mock fetch).
 *
 * Gated by PANTRY_SDK_IT_URL so the normal unit run stays hermetic:
 *
 *   PANTRY_SDK_IT_URL=http://localhost:18080 bunx vitest run test/integration.test.ts
 *
 * The instance must have no SMTP configured (PANTRY_SMTP_HOST empty) so
 * signup auto-verifies and returns a session cookie; with a mailer the
 * signup stays pending and this suite cannot provision its throwaway
 * project. The suite creates its own user + project and deletes the
 * project afterwards.
 */
declare const process: { env: Record<string, string | undefined> };

const BASE = process.env.PANTRY_SDK_IT_URL?.replace(/\/+$/, "");

interface Envelope<T> {
  status?: string;
  data?: T;
  error?: { message?: string };
}

async function call<T>(
  path: string,
  init: RequestInit & { cookie?: string },
): Promise<{ status: number; body: Envelope<T>; cookie: string }> {
  const headers = new Headers(init.headers as HeadersInit | undefined);
  headers.set("Content-Type", "application/json");
  if (init.cookie) headers.set("Cookie", init.cookie);
  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  const setCookie = res.headers.getSetCookie?.()[0] ?? res.headers.get("set-cookie") ?? "";
  return {
    status: res.status,
    body: (await res.json()) as Envelope<T>,
    cookie: setCookie.split(";")[0],
  };
}

describe.skipIf(!BASE)("integration against a real Pantry server", () => {
  let cookie = "";
  let projectID = "";
  let projectURL = "";
  let service: PantryClient;
  let anon: PantryClient;

  beforeAll(async () => {
    const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
    const signup = await call("/v1/console/auth/signup", {
      method: "POST",
      body: JSON.stringify({
        email: `sdk-it-${suffix}@example.com`,
        name: "SDK Integration",
        password: "sdk-integration-pass-1",
      }),
    });
    expect(signup.status, JSON.stringify(signup.body)).toBe(201);
    cookie = signup.cookie;
    expect(cookie, "signup must return a session cookie (SMTP-less instance)").toContain("=");

    const created = await call<{
      id: string;
      default_keys: { anon_key: { plaintext: string }; service_key: { plaintext: string } };
    }>("/v1/console/projects", {
      method: "POST",
      cookie,
      body: JSON.stringify({ name: "SDK Integration" }),
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    projectID = created.body.data!.id;
    projectURL = `${BASE}/v1/projects/${projectID}`;
    const anonKey = created.body.data!.default_keys.anon_key.plaintext;
    const serviceKey = created.body.data!.default_keys.service_key.plaintext;
    expect(anonKey).toMatch(/^key_/);
    expect(serviceKey).toMatch(/^key_/);

    service = createServiceClient(projectURL, serviceKey);
    anon = createClient(projectURL, anonKey);

    // Schema goes through the service client's typed collections API.
    const collection = await service.createCollection("tasks", [
      { name: "title", type: "string", required: true },
      { name: "done", type: "boolean" },
    ]);
    expect(collection.name).toBe("tasks");
    expect(collection.fields.map((f) => f.name)).toEqual(["title", "done"]);
  }, 30_000);

  afterAll(async () => {
    if (!projectID || !cookie) return;
    await call(`/v1/console/projects/${projectID}`, { method: "DELETE", cookie }).catch(() => undefined);
  });

  it("inserts an array row by row", async () => {
    const { data, count } = await service.from("tasks").insert([
      { title: "first", done: false },
      { title: "second", done: true },
    ]);
    expect(data).toHaveLength(2);
    expect(count).toBe(2);
    expect(data[0]._id).toBeTruthy();
  });

  it("select filters server-side and count reports the filtered total", async () => {
    const open = await service.from("tasks").eq("done", false);
    expect(open.data).toHaveLength(1);
    expect(open.count).toBe(1);

    const page = await service.from("tasks").limit(1);
    expect(page.data).toHaveLength(1);
    expect(page.count).toBe(2);
  });

  it("updates through the SDK loop and reads the row back", async () => {
    const updated = await service.from("tasks").update({ done: true }).eq("title", "first");
    expect(updated.data).toHaveLength(1);
    const row = await service.from("tasks").byId(String(updated.data[0]._id));
    expect(row.data?.done).toBe(true);
  });

  it("denies the anon client by default policy", async () => {
    await expect(anon.from("tasks").select()).rejects.toMatchObject({ status: 403 });
  });

  it("runs the read-only SQL editor on the service client", async () => {
    const { columns, rows } = await service.sql("SELECT _id, title FROM c_tasks ORDER BY title");
    expect(columns).toEqual(["_id", "title"]);
    expect(rows.map((r) => r.title)).toEqual(["first", "second"]);
  });

  it("deletes filtered rows", async () => {
    await service.from("tasks").delete().eq("done", true);
    const remaining = await service.from("tasks").select();
    expect(remaining.count).toBe(0);
  });

  it("manages schema through the SDK", async () => {
    const notes = await service.createCollection("notes", [{ name: "body", type: "string", required: true }]);
    expect(notes.fields).toHaveLength(1);

    const names = (await service.listCollections()).map((c) => c.name);
    expect(names).toContain("notes");

    const updated = await service.addField("notes", { name: "pinned", type: "boolean" });
    expect(updated.fields.map((f) => f.name)).toEqual(["body", "pinned"]);

    const fetched = await service.getCollection("notes");
    expect(fetched.id).toBe(notes.id);

    await service.deleteCollection("notes");
    await expect(service.getCollection("notes")).rejects.toMatchObject({ status: 404 });
  });

  it("grants and revokes anon read through the SDK permissions API", async () => {
    await service.setPermissions("tasks", { subjectType: "anon", actions: ["read"] });
    const perms = await service.listPermissions("tasks");
    expect(perms).toHaveLength(1);
    expect(perms[0]).toMatchObject({ subject_type: "anon", subject_id: "*" });

    // The same anon client that was denied earlier can now read (0 rows left).
    const seen = await anon.from("tasks").select();
    expect(seen.count).toBe(0);

    await service.deletePermissions("tasks", "anon");
    expect(await service.listPermissions("tasks")).toHaveLength(0);
    await expect(anon.from("tasks").select()).rejects.toMatchObject({ status: 403 });
  });
});
