import { AuthClient } from "./auth";
import { HttpClient, type PantryClientOptions } from "./http";
import { QueryBuilder } from "./query";
import { StorageClient } from "./storage";
import type { Row } from "./types";

/**
 * Generated database shape from `pantry types generate`. When provided, row
 * types are checked against collection names and fields.
 */
export interface Database {
  tables: Record<string, Record<string, unknown>>;
}

type TableName<DB> = DB extends { tables: infer T } ? Extract<keyof T, string> : string;
type TableRow<DB, Name extends string> = DB extends { tables: Record<Name, infer R> }
  ? R & Row
  : Row;

export class PantryClient<DB = Database> {
  readonly auth: AuthClient;
  readonly storage: StorageClient;

  constructor(private readonly http: HttpClient) {
    this.auth = new AuthClient(http);
    this.storage = new StorageClient(http);
  }

  from<T extends TableName<DB>>(table: T): QueryBuilder<TableRow<DB, T>>;
  from(table: string): QueryBuilder<Row>;
  from(table: string): QueryBuilder<Row> {
    return new QueryBuilder<Row>(this.http, table);
  }

  /** Raw escape hatch for service-side administration (collections, buckets). */
  get httpClient(): HttpClient {
    return this.http;
  }
}

/**
 * Create a client for browser/server apps with the publishable anon key.
 *
 * ```ts
 * const client = createClient("https://host/v1/projects/prj_…", ANON_KEY)
 * const { data } = await client.from("tasks").select().eq("done", false)
 * ```
 */
export function createClient<DB = Database>(
  url: string,
  key?: string,
  options: Omit<PantryClientOptions, "url" | "key"> = {},
): PantryClient<DB> {
  return new PantryClient<DB>(new HttpClient({ ...options, url, key }));
}

/** Create a privileged client (service key; never ship to a browser). */
export function createServiceClient<DB = Database>(
  url: string,
  serviceKey: string,
  options: Omit<PantryClientOptions, "url" | "key"> = {},
): PantryClient<DB> {
  return new PantryClient<DB>(new HttpClient({ ...options, url, key: serviceKey }));
}
