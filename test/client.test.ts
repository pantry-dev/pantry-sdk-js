import { describe, expect, it, vi } from "vitest";
import { createClient, createServiceClient, PantryError } from "../src/index";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeFetch(handler: (url: string, init: RequestInit) => Response) {
  return vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = typeof input === "string" ? input : input.toString();
    return handler(url, init);
  }) as unknown as typeof fetch;
}

describe("createClient", () => {
  it("derives base URL from a project URL", async () => {
    const fetchFn = makeFetch((url) => {
      expect(url).toBe("https://pantry.example.com/v1/projects/prj_1/database/collections/tasks/rows");
      return jsonResponse({
        request_id: "r1",
        status: "success",
        data: { items: [{ _id: "rec_1", title: "hi" }], total: 1, limit: 25, offset: 0 },
      });
    });
    const client = createClient("https://pantry.example.com/v1/projects/prj_1", "key_anon", {
      fetch: fetchFn,
    });
    const { data } = await client.from("tasks").select();
    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({ _id: "rec_1" });
  });

  it("sends anon key and filters", async () => {
    let seenKey = "";
    let seenUrl = "";
    const fetchFn = makeFetch((url, init) => {
      seenUrl = url;
      seenKey = (init.headers as Headers).get("X-Pantry-Key") ?? "";
      return jsonResponse({ request_id: "r2", status: "success", data: { items: [], total: 0, limit: 5, offset: 0 } });
    });
    const client = createClient("https://h/v1/projects/prj_1", "key_anon", { fetch: fetchFn });
    await client.from("tasks").eq("done", false).gte("priority", 1).order("title", { ascending: false }).limit(5);
    expect(seenKey).toBe("key_anon");
    expect(seenUrl).toContain("filter=");
    expect(seenUrl).toContain("limit=5");
    expect(decodeURIComponent(seenUrl)).toContain('"op":"eq"');
  });

  it("signIn returns tokens and emits onToken", async () => {
    const onToken = vi.fn();
    const fetchFn = makeFetch(() =>
      jsonResponse({
        request_id: "r3",
        status: "success",
        data: { user: { id: "eu_1" }, access_token: "tok", refresh_token: "ref" },
      }),
    );
    const client = createClient("https://h/v1/projects/prj_1", "key_anon", { fetch: fetchFn, onToken });
    const res = await client.auth.signIn({ email: "a@example.com", password: "password-123" });
    expect(res.access_token).toBe("tok");
    expect(onToken).toHaveBeenCalledWith(expect.objectContaining({ accessToken: "tok" }));
  });

  it("service client insert uses service key", async () => {
    let method = "";
    const fetchFn = makeFetch((_url, init) => {
      method = init.method ?? "";
      return jsonResponse({ request_id: "r4", status: "success", data: { _id: "rec_9", title: "x" } }, 201);
    });
    const client = createServiceClient("https://h/v1/projects/prj_1", "key_service", { fetch: fetchFn });
    const { data } = await client.from("tasks").insert({ title: "x" });
    expect(method).toBe("POST");
    expect(data[0]).toMatchObject({ _id: "rec_9" });
  });

  it("insert with an array POSTs every row in order", async () => {
    const bodies: string[] = [];
    const fetchFn = makeFetch((_url, init) => {
      bodies.push(String(init.body));
      const title = (JSON.parse(String(init.body)) as { title: string }).title;
      return jsonResponse({ request_id: "r8", status: "success", data: { _id: `rec_${title}`, title } }, 201);
    });
    const client = createServiceClient("https://h/v1/projects/prj_1", "key_service", { fetch: fetchFn });
    const { data, count } = await client.from("tasks").insert([{ title: "a" }, { title: "b" }]);
    expect(bodies).toEqual([JSON.stringify({ title: "a" }), JSON.stringify({ title: "b" })]);
    expect(data.map((r) => r.title)).toEqual(["a", "b"]);
    expect(count).toBe(2);
  });

  it("insert with an empty array makes no request", async () => {
    let calls = 0;
    const fetchFn = makeFetch(() => {
      calls++;
      return jsonResponse({ _id: "rec_x" }, 201);
    });
    const client = createClient("https://h/v1/projects/prj_1", "key_anon", { fetch: fetchFn });
    const { data, count } = await client.from("tasks").insert([]);
    expect(calls).toBe(0);
    expect(data).toEqual([]);
    expect(count).toBe(0);
  });

  it("select result carries the envelope total as count", async () => {
    const fetchFn = makeFetch(() =>
      jsonResponse({
        request_id: "r6",
        status: "success",
        data: { items: [{ _id: "rec_1" }, { _id: "rec_2" }], total: 42, limit: 2, offset: 0 },
      }),
    );
    const client = createClient("https://h/v1/projects/prj_1", "key_anon", { fetch: fetchFn });
    const { data, count } = await client.from("tasks").count().limit(2);
    expect(data).toHaveLength(2);
    expect(count).toBe(42);
  });

  it("or() flips the whole filter group to OR", async () => {
    let seenUrl = "";
    const fetchFn = makeFetch((url) => {
      seenUrl = url;
      return jsonResponse({
        request_id: "r6",
        status: "success",
        data: { items: [], total: 0, limit: 25, offset: 0 },
      });
    });
    const client = createClient("https://h/v1/projects/prj_1", "key_anon", { fetch: fetchFn });
    await client.from("tasks").eq("done", false).eq("title", "x").or();
    const filter = JSON.parse(new URL(seenUrl).searchParams.get("filter") ?? "{}") as {
      op: string;
      conditions: unknown[];
    };
    expect(filter.op).toBe("or");
    expect(filter.conditions).toHaveLength(2);
  });

  it("schema methods hit the collections endpoints", async () => {
    const seen: { method: string; url: string; body: string }[] = [];
    const fetchFn = makeFetch((url, init) => {
      seen.push({ method: init.method ?? "", url, body: String(init.body ?? "") });
      if (init.method === "GET" && url.endsWith("/collections")) {
        return jsonResponse({
          request_id: "r",
          status: "success",
          data: { items: [{ id: "col_1", name: "tasks", fields: [] }], total: 1, limit: 1, offset: 0 },
        });
      }
      return jsonResponse({
        request_id: "r",
        status: "success",
        data: { id: "col_1", name: "tasks", fields: [{ name: "title", type: "string" }] },
      }, init.method === "POST" ? 201 : 200);
    });
    const client = createServiceClient("https://h/v1/projects/prj_1", "key_service", { fetch: fetchFn });

    const collections = await client.listCollections();
    expect(collections.map((c) => c.name)).toEqual(["tasks"]);

    const created = await client.createCollection("tasks", [{ name: "title", type: "string", required: true }]);
    expect(created.name).toBe("tasks");
    expect(seen[1].method).toBe("POST");
    expect(seen[1].url).toContain("/database/collections");
    expect(JSON.parse(seen[1].body)).toEqual({
      name: "tasks",
      fields: [{ name: "title", type: "string", required: true }],
    });

    await client.addField("tasks", { name: "done", type: "boolean" });
    expect(seen[2].method).toBe("POST");
    expect(seen[2].url).toContain("/database/collections/tasks/fields");
    expect(JSON.parse(seen[2].body)).toEqual({ name: "done", type: "boolean" });

    await client.deleteCollection("tasks");
    expect(seen[3].method).toBe("DELETE");
    expect(seen[3].url).toContain("/database/collections/tasks");
  });

  it("permission methods hit the permissions endpoints and normalize role subjects", async () => {
    const seen: { method: string; url: string; body: string }[] = [];
    const fetchFn = makeFetch((url, init) => {
      seen.push({ method: init.method ?? "", url, body: String(init.body ?? "") });
      if (init.method === "GET") {
        return jsonResponse({
          request_id: "r",
          status: "success",
          data: { items: [{ collection: "tasks", subject_type: "anon", subject_id: "*", actions: ["read"] }], total: 1, limit: 1, offset: 0 },
        });
      }
      return jsonResponse({
        request_id: "r",
        status: "success",
        data: { collection: "tasks", subject_type: "anon", subject_id: "*", actions: ["read"] },
      });
    });
    const client = createServiceClient("https://h/v1/projects/prj_1", "key_service", { fetch: fetchFn });

    const perms = await client.listPermissions("tasks");
    expect(perms[0].subject_type).toBe("anon");

    await client.setPermissions("tasks", { subjectType: "anon", actions: ["read"] });
    expect(seen[1].method).toBe("PUT");
    expect(seen[1].url).toContain("/database/collections/tasks/permissions");
    expect(JSON.parse(seen[1].body)).toEqual({ subject_type: "anon", subject_id: "*", actions: ["read"] });

    await client.deletePermissions("tasks", "anon");
    expect(seen[2].method).toBe("DELETE");
    expect(JSON.parse(seen[2].body)).toEqual({ subject_type: "anon", subject_id: "*" });
  });

  it("has no upsert (the API has no upsert endpoint)", () => {
    const client = createClient("https://h/v1/projects/prj_1", "key_anon");
    expect((client.from("tasks") as unknown as Record<string, unknown>).upsert).toBeUndefined();
  });

  it("throws PantryError with status and code", async () => {
    const fetchFn = makeFetch(() =>
      jsonResponse(
        { request_id: "r5", status: "error", error: { code: "forbidden", message: "no permission" } },
        403,
      ),
    );
    const client = createClient("https://h/v1/projects/prj_1", "key_anon", { fetch: fetchFn });
    await expect(client.from("tasks").select()).rejects.toBeInstanceOf(PantryError);
    await expect(client.auth.getUser()).rejects.toMatchObject({ status: 403, code: "forbidden" });
  });

  it("sql() runs on the service client and refuses the anon client", async () => {
    let seenUrl = "";
    const fetchFn = makeFetch((url) => {
      seenUrl = url;
      return jsonResponse({
        request_id: "r7",
        status: "success",
        data: { columns: ["_id", "title"], rows: [{ _id: "rec_1", title: "hi" }], total: 1 },
      });
    });

    const svc = createServiceClient("https://h/v1/projects/prj_1", "key_service", { fetch: fetchFn });
    const result = await svc.sql("SELECT _id, title FROM c_tasks LIMIT 10");
    expect(seenUrl).toBe("https://h/v1/projects/prj_1/database/sql/query");
    expect(result.columns).toEqual(["_id", "title"]);
    expect(result.rows).toHaveLength(1);

    // The anon client refuses locally: no request is made at all.
    let calls = 0;
    const counting = makeFetch(() => {
      calls += 1;
      return jsonResponse({ request_id: "r8", status: "success", data: {} });
    });
    const anon = createClient("https://h/v1/projects/prj_1", "key_anon", { fetch: counting });
    await expect(anon.sql("SELECT 1 AS ok")).rejects.toThrow(/service.*key/i);
    expect(calls).toBe(0);
  });

  it("realtime subscribe puts the key and token in the EventSource URL", async () => {
    let seenUrl = "";
    class FakeEventSource {
      constructor(url: string) {
        seenUrl = url;
      }
      addEventListener() {}
      close() {}
    }
    const fetchFn = makeFetch(() => jsonResponse({ request_id: "r9", status: "success", data: {} }));
    const client = createClient("https://h/v1/projects/prj_1", "key_anon_123", {
      fetch: fetchFn,
      accessToken: () => "tok-abc",
    });
    await client
      .channel("tasks", { eventSource: FakeEventSource as never })
      .on("postgres_changes", { event: "INSERT", table: "tasks" }, () => {})
      .subscribe();
    const url = new URL(seenUrl);
    expect(url.pathname).toBe("/v1/projects/prj_1/realtime/subscribe");
    expect(url.searchParams.get("table")).toBe("tasks");
    expect(url.searchParams.get("event")).toBe("INSERT");
    expect(url.searchParams.get("key")).toBe("key_anon_123");
    expect(url.searchParams.get("access_token")).toBe("tok-abc");
  });

  it("storage upload hits the object path", async () => {
    let seenUrl = "";
    const fetchFn = makeFetch((url) => {
      seenUrl = url;
      return jsonResponse(
        { request_id: "r6", status: "success", data: { bucket: "assets", path: "img/logo.png" } },
        201,
      );
    });
    const client = createClient("https://h/v1/projects/prj_1", "key_anon", { fetch: fetchFn });
    await client.storage.from("assets").upload("img/logo.png", "bytes", { contentType: "image/png" });
    expect(seenUrl).toContain("/storage/buckets/assets/objects/img/logo.png");
  });
});
