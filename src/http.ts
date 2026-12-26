import { PantryError } from "./errors";
import type { ListResult } from "./types";

export interface PantryClientOptions {
  /**
   * Project API base. Either a full path
   * (`https://host/v1/projects/<projectID>`, the Supabase-style project URL) or
   * a bare instance origin with `projectID` set separately.
   */
  url: string;
  /** Project id; required when `url` is only the instance origin. */
  projectID?: string;
  /** Publishable anon (client) key or a service (server) key. */
  key?: string;
  /** Full path prefix override; defaults to the one derived from `url`/`projectID`. */
  projectPath?: string;
  /** Custom fetch implementation (tests, React Native). Defaults to global fetch. */
  fetch?: typeof fetch;
  /** Access token attached as `Authorization: Bearer …` when there is no cookie. */
  accessToken?: string | (() => string | undefined);
  /** Called after a successful sign-in/sign-up so the app can persist tokens. */
  onToken?: (payload: {
    accessToken?: string;
    refreshToken?: string;
    user?: unknown;
  }) => void;
  /**
   * Marks this client as holding a privileged service (server) key, set by
   * `createServiceClient`. Privileged operations (the SQL editor) check it
   * locally so an anon key fails fast with a clear message. The server
   * still verifies the key kind on every request.
   */
  serviceKey?: boolean;
}

export interface RequestInitLike extends Omit<RequestInit, "body"> {
  body?: unknown;
}

interface Envelope<T> {
  request_id?: string;
  status?: string;
  data?: T;
  error?: { code?: string; message?: string };
}

export class HttpClient {
  readonly baseUrl: string;
  readonly projectPath: string;
  private readonly apiKey?: string;
  private readonly fetchImpl: typeof fetch;
  private readonly accessToken?: PantryClientOptions["accessToken"];
  readonly onToken?: PantryClientOptions["onToken"];
  private readonly serviceKeyFlag: boolean;

  constructor(options: PantryClientOptions) {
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
  isServiceKey(): boolean {
    return this.serviceKeyFlag;
  }

  urlFor(path: string): string {
    return `${this.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
  }

  projectURL(module: string, suffix = ""): string {
    return this.urlFor(`${this.projectPath}/${module}${suffix}`);
  }

  private token(): string | undefined {
    if (typeof this.accessToken === "function") return this.accessToken();
    return this.accessToken;
  }

  /**
   * The configured API key, for transports that cannot set headers
   * (EventSource). Only safe to expose for a publishable client key; the
   * server ignores a server key presented in a URL.
   */
  apiKeyValue(): string | undefined {
    return this.apiKey;
  }

  /** The current end-user access token, for EventSource URLs. */
  accessTokenValue(): string | undefined {
    return this.token();
  }

  async request<T>(
    method: string,
    url: string,
    init: RequestInitLike = {},
    opts: { raw?: boolean } = {},
  ): Promise<T> {
    const headers = new Headers(init.headers as HeadersInit | undefined);
    if (this.apiKey && !headers.has("X-Pantry-Key")) {
      headers.set("X-Pantry-Key", this.apiKey);
    }
    const token = this.token();
    if (token && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    let body: BodyInit | undefined;
    if (init.body !== undefined) {
      if (init.body instanceof FormData || init.body instanceof Blob || typeof init.body === "string" || init.body instanceof URLSearchParams) {
        body = init.body as BodyInit;
      } else if (init.body instanceof ArrayBuffer || ArrayBuffer.isView(init.body)) {
        body = init.body as BodyInit;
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
      credentials: init.credentials ?? "include",
    });

    if (opts.raw) {
      if (!response.ok) {
        throw new PantryError(`request failed (${response.status})`, response.status);
      }
      return (await response.blob()) as T;
    }

    const text = await response.text();
    let parsed: Envelope<T> | null = null;
    if (text.trim() !== "") {
      try {
        parsed = JSON.parse(text) as Envelope<T>;
      } catch {
        parsed = null;
      }
    }

    if (!response.ok || parsed?.status === "error") {
      const message = parsed?.error?.message ?? `request failed (${response.status})`;
      throw new PantryError(message, response.status, parsed?.error?.code, parsed?.request_id);
    }

    return (parsed?.data ?? undefined) as T;
  }

  async blob(method: string, url: string): Promise<Blob> {
    return this.request<Blob>(method, url, {}, { raw: true });
  }
}

function extractProjectID(url: string): string {
  const match = /\/projects\/([^/]+)/.exec(url);
  if (match) return match[1];
  throw new Error(
    "PantryClient: pass a project URL like `https://host/v1/projects/<projectID>` or set projectID",
  );
}

export function storagePath(bucket: string, objectPath?: string): string {
  const base = `/buckets/${encodeURIComponent(bucket)}`;
  if (!objectPath) return base;
  return `${base}/objects/${objectPath.split("/").map(encodeURIComponent).join("/")}`;
}

export function encodeQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) search.set(k, String(v));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export function asList<T>(data: ListResult<T> | T[] | undefined): ListResult<T> {
  if (Array.isArray(data)) return { items: data, total: data.length, limit: data.length, offset: 0 };
  return data ?? { items: [], total: 0, limit: 0, offset: 0 };
}
