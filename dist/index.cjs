"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var index_exports = {};
__export(index_exports, {
  AuthClient: () => AuthClient,
  BucketClient: () => BucketClient,
  HttpClient: () => HttpClient,
  PantryClient: () => PantryClient,
  PantryError: () => PantryError,
  QueryBuilder: () => QueryBuilder,
  RealtimeChannel: () => RealtimeChannel,
  StorageClient: () => StorageClient,
  createClient: () => createClient,
  createServiceClient: () => createServiceClient
});
module.exports = __toCommonJS(index_exports);

// src/auth.ts
var AuthClient = class {
  constructor(http) {
    this.http = http;
  }
  http;
  url(path) {
    return this.http.projectURL("auth", path);
  }
  emit(payload) {
    this.http.onToken?.({
      accessToken: payload.access_token,
      refreshToken: payload.refresh_token,
      user: payload.user
    });
  }
  async signUp(input) {
    const data = await this.http.request("POST", this.url("/signup"), {
      body: input
    });
    this.emit(data);
    return data;
  }
  async signIn(input) {
    const data = await this.http.request("POST", this.url("/login"), {
      body: input
    });
    this.emit(data);
    return data;
  }
  async signOut() {
    await this.http.request("POST", this.url("/logout"));
  }
  async getUser() {
    const data = await this.http.request("GET", this.url("/me"));
    return data.user;
  }
  async refresh(refreshToken) {
    const data = await this.http.request("POST", this.url("/refresh"), {
      body: { refresh_token: refreshToken }
    });
    this.emit(data);
    return data;
  }
  async requestPasswordReset(email) {
    await this.http.request("POST", this.url("/password-reset/request"), {
      body: { email }
    });
  }
  async resetPassword(token, newPassword) {
    await this.http.request("POST", this.url("/password-reset"), {
      body: { token, new_password: newPassword }
    });
  }
  async changePassword(currentPassword, newPassword) {
    await this.http.request("POST", this.url("/password"), {
      body: { current_password: currentPassword, new_password: newPassword }
    });
  }
  async verifyEmail(token) {
    const data = await this.http.request("POST", this.url("/verify-email"), {
      body: { token }
    });
    return data.user;
  }
  async resendVerification(email) {
    await this.http.request("POST", this.url("/verify-email/resend"), {
      body: { email }
    });
  }
  async requestMagicLink(email) {
    await this.http.request("POST", this.url("/magic-link/request"), {
      body: { email }
    });
  }
  async magicLink(token) {
    const data = await this.http.request("POST", this.url("/magic-link"), {
      body: { token }
    });
    this.emit(data);
    return data;
  }
  async providers() {
    const data = await this.http.request(
      "GET",
      this.url("/oauth/providers")
    );
    return data.providers ?? [];
  }
  /** URL that starts an OAuth round trip; redirect the browser there. */
  oauthStartURL(provider) {
    return this.url(`/oauth/${encodeURIComponent(provider)}/start`);
  }
};

// src/errors.ts
var PantryError = class extends Error {
  status;
  code;
  requestId;
  constructor(message, status, code, requestId) {
    super(message);
    this.name = "PantryError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
};

// src/http.ts
var HttpClient = class {
  baseUrl;
  projectPath;
  apiKey;
  fetchImpl;
  accessToken;
  onToken;
  serviceKeyFlag;
  constructor(options) {
    const trimmed = options.url.replace(/\/+$/, "");
    const projectMatch = /^(.*?)(\/v1\/projects\/[^/]+)\/?$/.exec(trimmed);
    if (projectMatch) {
      this.baseUrl = projectMatch[1];
      this.projectPath = projectMatch[2];
    } else {
      this.baseUrl = trimmed;
      const projectID = options.projectID ?? extractProjectID(trimmed);
      this.projectPath = options.projectPath ?? `/v1/projects/${projectID}`;
    }
    if (options.projectPath) {
      this.projectPath = options.projectPath.replace(/\/+$/, "");
    }
    this.apiKey = options.key;
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.accessToken = options.accessToken;
    this.onToken = options.onToken;
    this.serviceKeyFlag = options.serviceKey === true;
  }
  /** Whether this client was created as a privileged service client. */
  isServiceKey() {
    return this.serviceKeyFlag;
  }
  urlFor(path) {
    return `${this.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
  }
  projectURL(module2, suffix = "") {
    return this.urlFor(`${this.projectPath}/${module2}${suffix}`);
  }
  token() {
    if (typeof this.accessToken === "function") return this.accessToken();
    return this.accessToken;
  }
  async request(method, url, init = {}, opts = {}) {
    const headers = new Headers(init.headers);
    if (this.apiKey && !headers.has("X-Pantry-Key")) {
      headers.set("X-Pantry-Key", this.apiKey);
    }
    const token = this.token();
    if (token && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    let body;
    if (init.body !== void 0) {
      if (init.body instanceof FormData || init.body instanceof Blob || typeof init.body === "string" || init.body instanceof URLSearchParams) {
        body = init.body;
      } else if (init.body instanceof ArrayBuffer || ArrayBuffer.isView(init.body)) {
        body = init.body;
      } else {
        headers.set("Content-Type", "application/json");
        body = JSON.stringify(init.body);
      }
    }
    const response = await this.fetchImpl(url, {
      ...init,
      method,
      headers,
      body,
      credentials: init.credentials ?? "include"
    });
    if (opts.raw) {
      if (!response.ok) {
        throw new PantryError(`request failed (${response.status})`, response.status);
      }
      return await response.blob();
    }
    const text = await response.text();
    let parsed = null;
    if (text.trim() !== "") {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }
    if (!response.ok || parsed?.status === "error") {
      const message = parsed?.error?.message ?? `request failed (${response.status})`;
      throw new PantryError(message, response.status, parsed?.error?.code, parsed?.request_id);
    }
    return parsed?.data ?? void 0;
  }
  async blob(method, url) {
    return this.request(method, url, {}, { raw: true });
  }
};
function extractProjectID(url) {
  const match = /\/projects\/([^/]+)/.exec(url);
  if (match) return match[1];
  throw new Error(
    "PantryClient: pass a project URL like `https://host/v1/projects/<projectID>` or set projectID"
  );
}
function storagePath(bucket, objectPath) {
  const base = `/buckets/${encodeURIComponent(bucket)}`;
  if (!objectPath) return base;
  return `${base}/objects/${objectPath.split("/").map(encodeURIComponent).join("/")}`;
}
function encodeQuery(params) {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== void 0) search.set(k, String(v));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}
function asList(data) {
  if (Array.isArray(data)) return { items: data, total: data.length, limit: data.length, offset: 0 };
  return data ?? { items: [], total: 0, limit: 0, offset: 0 };
}

// src/query.ts
var OP_MAP = {
  eq: "eq",
  neq: "ne",
  ne: "ne",
  gt: "gt",
  gte: "gte",
  lt: "lt",
  lte: "lte",
  like: "like",
  ilike: "like",
  in: "in",
  nin: "nin",
  is: "eq",
  isnot: "ne"
};
function toFilter(conditions, op) {
  const group = { op, conditions };
  return JSON.stringify(group);
}
var QueryBuilder = class {
  constructor(http, table) {
    this.http = http;
    this.table = table;
  }
  http;
  table;
  conditions = [];
  groupOp = "and";
  sorts = [];
  rangeFrom;
  rangeCount;
  singleId;
  mode = "select";
  payload;
  add(field, op, value, values) {
    const mapped = OP_MAP[op] ?? op;
    if (mapped === "in" || mapped === "nin") {
      this.conditions.push({ field, op: mapped, values: values ?? (Array.isArray(value) ? value : [value]) });
    } else if (op === "is" || op === "isnot") {
      this.conditions.push({ field, op: mapped, value: value ?? null });
    } else {
      this.conditions.push({ field, op: mapped, value });
    }
    return this;
  }
  eq(field, value) {
    return this.add(field, "eq", value);
  }
  neq(field, value) {
    return this.add(field, "neq", value);
  }
  gt(field, value) {
    return this.add(field, "gt", value);
  }
  gte(field, value) {
    return this.add(field, "gte", value);
  }
  lt(field, value) {
    return this.add(field, "lt", value);
  }
  lte(field, value) {
    return this.add(field, "lte", value);
  }
  like(field, pattern) {
    return this.add(field, "like", pattern);
  }
  ilike(field, pattern) {
    return this.add(field, "like", pattern);
  }
  in(field, values) {
    return this.add(field, "in", void 0, values);
  }
  is(field, value) {
    return this.add(field, "is", value);
  }
  isNot(field, value) {
    return this.add(field, "isnot", value);
  }
  /**
   * Combine every condition added so far with OR instead of AND. The API
   * filter is one flat group, so this flips the whole group: there is no
   * mixed AND/OR nesting.
   */
  or() {
    this.groupOp = "or";
    return this;
  }
  order(field, opts = {}) {
    this.sorts.push({ field, desc: opts.ascending === false });
    return this;
  }
  limit(count) {
    this.rangeCount = count;
    return this;
  }
  range(from, to) {
    this.rangeFrom = from;
    if (to !== void 0) this.rangeCount = to - from + 1;
    return this;
  }
  /**
   * Supabase-style marker kept for chaining compatibility. The list endpoint
   * always returns the filtered total server-side, so every select result
   * carries it as `count` whether or not count() was called.
   */
  count() {
    return this;
  }
  /** Fetch one row by id. */
  byId(id) {
    this.singleId = id;
    this.mode = "select";
    return this.executeSingle();
  }
  insert(values) {
    this.mode = "insert";
    this.payload = values;
    return this;
  }
  update(values) {
    this.mode = "update";
    this.payload = values;
    return this;
  }
  delete() {
    this.mode = "delete";
    return this;
  }
  /** Supabase compatibility no-op (Pantry returns rows directly). */
  select(_columns) {
    return this;
  }
  then(onfulfilled, onrejected) {
    return this.execute().then(onfulfilled, onrejected);
  }
  rowsPath(suffix = "") {
    return this.http.projectURL("database", `/collections/${encodeURIComponent(this.table)}/rows${suffix}`);
  }
  queryString() {
    const params = {};
    if (this.conditions.length > 0) params.filter = toFilter(this.conditions, this.groupOp);
    if (this.sorts.length > 0) {
      params.sort = this.sorts.map((s) => `${s.desc ? "-" : ""}${s.field}`).join(",");
    }
    if (this.rangeCount !== void 0) params.limit = this.rangeCount;
    if (this.rangeFrom !== void 0) params.offset = this.rangeFrom;
    return encodeQuery(params);
  }
  async executeSingle() {
    const data = await this.http.request(
      "GET",
      `${this.rowsPath(`/${encodeURIComponent(this.singleId)}`)}`
    );
    return { data: data ?? null, error: null };
  }
  async execute() {
    if (this.mode === "insert") {
      const values = Array.isArray(this.payload) ? this.payload : [this.payload];
      const created = [];
      for (const value of values) {
        created.push(await this.http.request("POST", this.rowsPath(), { body: value }));
      }
      return { data: created, error: null, count: created.length };
    }
    if (this.mode === "update") {
      if (!this.singleId) {
        const listed = await this.listForUpdate();
        const updated = [];
        for (const row of listed) {
          const id = String(row._id);
          const data3 = await this.http.request("PATCH", this.rowsPath(`/${encodeURIComponent(id)}`), {
            body: this.payload
          });
          updated.push(data3);
        }
        return { data: updated, error: null, count: updated.length };
      }
      const data2 = await this.http.request(
        "PATCH",
        this.rowsPath(`/${encodeURIComponent(this.singleId)}`),
        { body: this.payload }
      );
      return { data: [data2], error: null, count: 1 };
    }
    if (this.mode === "delete") {
      if (this.singleId) {
        await this.http.request("DELETE", this.rowsPath(`/${encodeURIComponent(this.singleId)}`));
        return { data: [], error: null, count: 0 };
      }
      const listed = await this.listForUpdate();
      for (const row of listed) {
        const id = String(row._id);
        await this.http.request("DELETE", this.rowsPath(`/${encodeURIComponent(id)}`));
      }
      return { data: [], error: null, count: listed.length };
    }
    const data = await this.http.request(
      "GET",
      `${this.rowsPath()}${this.queryString()}`
    );
    const list = asList(data);
    return { data: list.items, error: null, count: list.total };
  }
  async listForUpdate() {
    const data = await this.http.request(
      "GET",
      `${this.rowsPath()}${this.queryString()}`
    );
    return asList(data).items;
  }
};

// src/realtime.ts
var RealtimeChannel = class {
  constructor(http, name, options = {}) {
    this.http = http;
    this.name = name;
    this.options = options;
  }
  http;
  name;
  options;
  handlers = /* @__PURE__ */ new Map();
  source = null;
  on(type, filter, cb) {
    void type;
    const key = `${filter.table ?? this.name}|${filter.event ?? "*"}`;
    const list = this.handlers.get(key) ?? [];
    list.push(cb);
    this.handlers.set(key, list);
    return this;
  }
  async subscribe() {
    const filter = [...this.handlers.keys()][0];
    const [table, event] = (filter ?? "*|*").split("|");
    const params = new URLSearchParams({
      table: table || this.name,
      ...event && event !== "*" ? { event } : {},
      ...this.options.clientID ? { client: this.options.clientID } : {}
    });
    const url = `${this.http.projectURL("realtime", "/subscribe")}?${params.toString()}`;
    const Ctor = this.options.eventSource ?? globalThis.EventSource;
    if (!Ctor) {
      throw new PantryError("EventSource is not available in this environment", 0);
    }
    this.source = new Ctor(url, { withCredentials: true });
    for (const kind of ["INSERT", "UPDATE", "DELETE", "broadcast"]) {
      this.source.addEventListener(kind, (e) => {
        let payload;
        try {
          payload = JSON.parse(e.data);
        } catch {
          return;
        }
        this.dispatch(payload);
      });
    }
    return this;
  }
  dispatch(payload) {
    for (const [key, cbs] of this.handlers) {
      const [table, event] = key.split("|");
      if (table && table !== "*" && table !== payload.table) continue;
      if (event && event !== "*" && event !== payload.type) continue;
      for (const cb of cbs) cb(payload);
    }
  }
  /** Broadcast a custom event to everyone subscribed to `channel`. */
  async send(event, payload = {}) {
    await this.http.request("POST", this.http.projectURL("realtime", "/broadcast"), {
      body: { channel: this.name, event, payload }
    });
  }
  async presence() {
    const data = await this.http.request(
      "GET",
      this.http.projectURL("realtime", `/presence?channel=${encodeURIComponent(this.name)}`)
    );
    return data.presence ?? {};
  }
  unsubscribe() {
    this.source?.close();
    this.source = null;
  }
};

// src/storage.ts
var StorageClient = class {
  constructor(http) {
    this.http = http;
  }
  http;
  from(bucket) {
    return new BucketClient(this.http, bucket);
  }
  async listBuckets() {
    const data = await this.http.request(
      "GET",
      this.http.projectURL("storage", "/buckets")
    );
    return data.items ?? [];
  }
  async createBucket(name, opts = {}) {
    return this.http.request("POST", this.http.projectURL("storage", "/buckets"), {
      body: {
        name,
        ...opts.maxFileMB !== void 0 ? { max_file_mb: opts.maxFileMB } : {},
        ...opts.public !== void 0 ? { public: opts.public } : {},
        ...opts.allowedMimes !== void 0 ? { allowed_mimes: opts.allowedMimes } : {}
      }
    });
  }
  async updateBucket(name, patch) {
    return this.http.request("PATCH", this.http.projectURL("storage", `/buckets/${encodeURIComponent(name)}`), {
      body: {
        ...patch.name !== void 0 ? { name: patch.name } : {},
        ...patch.maxFileMB !== void 0 ? { max_file_mb: patch.maxFileMB } : {},
        ...patch.public !== void 0 ? { public: patch.public } : {},
        ...patch.allowedMimes !== void 0 ? { allowed_mimes: patch.allowedMimes } : {}
      }
    });
  }
};
var BucketClient = class {
  constructor(http, bucket) {
    this.http = http;
    this.bucket = bucket;
  }
  http;
  bucket;
  url(path) {
    return this.http.projectURL("storage", path);
  }
  async list(prefix = "", opts = {}) {
    return this.http.request(
      "GET",
      `${this.url(storagePath(this.bucket))}${encodeQuery({
        prefix: prefix || void 0,
        limit: opts.limit,
        offset: opts.offset
      })}`
    );
  }
  async upload(path, data, opts = {}) {
    return this.http.request("PUT", this.url(storagePath(this.bucket, path)), {
      body: data,
      headers: opts.contentType ? { "Content-Type": opts.contentType } : void 0
    });
  }
  async download(path) {
    return this.http.blob("GET", this.url(storagePath(this.bucket, path)));
  }
  async remove(path) {
    await this.http.request("DELETE", this.url(storagePath(this.bucket, path)));
  }
  async move(from, to) {
    return this.http.request("PATCH", this.url(storagePath(this.bucket, from)), {
      body: { path: to }
    });
  }
  /**
   * Mint a signed URL. The object path travels in the body because the
   * object route is a catch-all (`*key`) and Gin forbids a suffix after it.
   */
  async signedUrl(path, expiresIn = 3600) {
    const data = await this.http.request(
      "POST",
      this.url(`/buckets/${encodeURIComponent(this.bucket)}/signed-url`),
      { body: { path, expires_in: expiresIn } }
    );
    const signed = data.signed_url ?? data.url ?? "";
    return {
      signedUrl: signed.startsWith("http") ? signed : `${this.http.baseUrl}${signed}`,
      path: data.path ?? path,
      expiresAt: typeof data.expires_at === "number" ? data.expires_at : Number(data.expires_at ?? 0)
    };
  }
};

// src/client.ts
var PantryClient = class {
  constructor(http) {
    this.http = http;
    this.auth = new AuthClient(http);
    this.storage = new StorageClient(http);
  }
  http;
  auth;
  storage;
  from(table) {
    return new QueryBuilder(this.http, table);
  }
  /**
   * Run one read-only SELECT inside this project's schema (service key
   * only). The anon/client key cannot use this: the server refuses it with
   * 403, so this throws locally with a clear message instead of a round
   * trip. Use `createServiceClient` for SQL.
   */
  async sql(query) {
    if (!this.http.isServiceKey()) {
      throw new Error(
        "sql() requires a service (server) key: use createServiceClient(...). Never embed it in a browser."
      );
    }
    const data = await this.http.request(
      "POST",
      this.http.projectURL("database", "/sql/query"),
      { body: { sql: query } }
    );
    return { columns: data.columns ?? [], rows: data.rows ?? [] };
  }
  /** Open a realtime channel (requires the realtime module enabled). */
  channel(name, options = {}) {
    return new RealtimeChannel(this.http, name, options);
  }
  // --- Schema (collections & fields; server key required by the API) -------
  /** List the project's collections with their fields. */
  async listCollections() {
    const data = await this.http.request(
      "GET",
      this.http.projectURL("database", "/collections")
    );
    return asList(data).items;
  }
  /** Fetch one collection (with fields) by name. */
  async getCollection(name) {
    return this.http.request(
      "GET",
      this.http.projectURL("database", `/collections/${encodeURIComponent(name)}`)
    );
  }
  /** Create a collection with the given fields. */
  async createCollection(name, fields) {
    return this.http.request("POST", this.http.projectURL("database", "/collections"), {
      body: { name, fields: fields.map(fieldBody) }
    });
  }
  /** Delete a collection and all of its rows. */
  async deleteCollection(name) {
    await this.http.request(
      "DELETE",
      this.http.projectURL("database", `/collections/${encodeURIComponent(name)}`)
    );
  }
  /** Add one field to an existing collection; returns the updated collection. */
  async addField(collection, field) {
    return this.http.request(
      "POST",
      this.http.projectURL("database", `/collections/${encodeURIComponent(collection)}/fields`),
      { body: fieldBody(field) }
    );
  }
  // --- Row permissions (server key required by the API) --------------------
  /** List the grants (permissions) of one collection. */
  async listPermissions(collection) {
    const data = await this.http.request(
      "GET",
      this.http.projectURL("database", `/collections/${encodeURIComponent(collection)}/permissions`)
    );
    return asList(data).items;
  }
  /** Create or replace one subject's grant on a collection. */
  async setPermissions(collection, permission) {
    return this.http.request(
      "PUT",
      this.http.projectURL("database", `/collections/${encodeURIComponent(collection)}/permissions`),
      {
        body: {
          subject_type: permission.subjectType,
          subject_id: permission.subjectId ?? "*",
          actions: permission.actions,
          ...permission.using !== void 0 ? { using: permission.using } : {},
          ...permission.check !== void 0 ? { check: permission.check } : {}
        }
      }
    );
  }
  /**
   * Remove every grant of one subject on a collection. For the `any`,
   * `anon`, and `authenticated` role subjects, omit subjectId (stored as "*").
   */
  async deletePermissions(collection, subjectType, subjectId = "*") {
    await this.http.request(
      "DELETE",
      this.http.projectURL("database", `/collections/${encodeURIComponent(collection)}/permissions`),
      { body: { subject_type: subjectType, subject_id: subjectId } }
    );
  }
  /** Raw escape hatch for service-side administration (collections, buckets). */
  get httpClient() {
    return this.http;
  }
};
function fieldBody(field) {
  return {
    name: field.name,
    type: field.type,
    ...field.required !== void 0 ? { required: field.required } : {},
    ...field.unique !== void 0 ? { unique: field.unique } : {},
    ...field.default !== void 0 ? { default: field.default } : {}
  };
}
function createClient(url, key, options = {}) {
  return new PantryClient(new HttpClient({ ...options, url, key }));
}
function createServiceClient(url, serviceKey, options = {}) {
  return new PantryClient(
    new HttpClient({ ...options, url, key: serviceKey, serviceKey: true })
  );
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  AuthClient,
  BucketClient,
  HttpClient,
  PantryClient,
  PantryError,
  QueryBuilder,
  RealtimeChannel,
  StorageClient,
  createClient,
  createServiceClient
});
