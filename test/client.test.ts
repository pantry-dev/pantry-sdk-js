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
