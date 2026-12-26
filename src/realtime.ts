import type { HttpClient } from "./http";
import { PantryError } from "./errors";

export type PostgresChangeEvent = "INSERT" | "UPDATE" | "DELETE" | "*";

export interface PostgresChange {
  type: string;
  module?: string;
  table: string;
  record?: Record<string, unknown> | null;
  old_record?: Record<string, unknown> | null;
  path?: string;
}

export interface ReliableChannelOptions {
  /** Stable client id for presence; generated when omitted. */
  clientID?: string;
  /** Custom EventSource constructor (tests, React Native polyfill). */
  eventSource?: typeof EventSource;
}

type Handler = (payload: PostgresChange) => void;

/**
 * A realtime channel (Supabase-shaped), backed by SSE in v1.
 *
 * ```ts
 * const channel = client.channel("tasks-live")
 *   .on("postgres_changes", { event: "INSERT", table: "tasks" }, (payload) => {
 *     console.log(payload.record);
 *   })
 *   .subscribe();
 * ```
 */
export class RealtimeChannel {
  private handlers = new Map<string, Handler[]>();
  private source: EventSource | null = null;

  constructor(
    private readonly http: HttpClient,
    private readonly name: string,
    private readonly options: ReliableChannelOptions = {},
  ) {}

  on(
    type: "postgres_changes" | "broadcast" | "presence",
    filter: { event?: PostgresChangeEvent | string; table?: string; channel?: string },
    cb: Handler,
  ): this {
    void type;
    const key = `${filter.table ?? this.name}|${filter.event ?? "*"}`;
    const list = this.handlers.get(key) ?? [];
    list.push(cb);
    this.handlers.set(key, list);
    return this;
  }

  async subscribe(): Promise<this> {
    const filter = [...this.handlers.keys()][0];
    const [table, event] = (filter ?? "*|*").split("|");
    const params = new URLSearchParams({
      table: table || this.name,
      ...(event && event !== "*" ? { event } : {}),
      ...(this.options.clientID ? { client: this.options.clientID } : {}),
      // EventSource cannot set headers, so the subscribe endpoint also
      // accepts the publishable client key and the end-user token in the
      // query string. A server key here is ignored by the server.
      ...(this.http.apiKeyValue() ? { key: this.http.apiKeyValue() as string } : {}),
      ...(this.http.accessTokenValue()
        ? { access_token: this.http.accessTokenValue() as string }
        : {}),
    });
    const url = `${this.http.projectURL("realtime", "/subscribe")}?${params.toString()}`;
    const Ctor = this.options.eventSource ?? globalThis.EventSource;
    if (!Ctor) {
      throw new PantryError("EventSource is not available in this environment", 0);
    }
    this.source = new Ctor(url, { withCredentials: true } as EventSourceInit);

    for (const kind of ["INSERT", "UPDATE", "DELETE", "broadcast"]) {
      this.source.addEventListener(kind, (e: MessageEvent) => {
        let payload: PostgresChange;
        try {
          payload = JSON.parse(e.data) as PostgresChange;
        } catch {
          return;
        }
        this.dispatch(payload);
      });
    }
    return this;
  }

  private dispatch(payload: PostgresChange): void {
    for (const [key, cbs] of this.handlers) {
      const [table, event] = key.split("|");
      if (table && table !== "*" && table !== payload.table) continue;
      if (event && event !== "*" && event !== payload.type) continue;
      for (const cb of cbs) cb(payload);
    }
  }

  /** Broadcast a custom event to everyone subscribed to `channel`. */
  async send(event: string, payload: Record<string, unknown> = {}): Promise<void> {
    await this.http.request<unknown>("POST", this.http.projectURL("realtime", "/broadcast"), {
      body: { channel: this.name, event, payload },
    });
  }

  async presence(): Promise<Record<string, unknown>> {
    const data = await this.http.request<{ presence: Record<string, unknown> }>(
      "GET",
      this.http.projectURL("realtime", `/presence?channel=${encodeURIComponent(this.name)}`),
    );
    return data.presence ?? {};
  }

  unsubscribe(): void {
    this.source?.close();
    this.source = null;
  }
}
