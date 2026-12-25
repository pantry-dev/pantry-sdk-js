/** Shared API envelope returned by Pantry (`{request_id,status,data|error}`). */
interface PantryUser {
    id: string;
    email: string;
    name: string;
    status: string;
    email_verified: boolean;
    metadata?: Record<string, unknown>;
    created_at: string;
    updated_at: string;
}
interface PantrySession {
    id: string;
    user_id: string;
    expires_at: string;
}
interface TokenPayload {
    user?: PantryUser;
    session?: PantrySession;
    access_token?: string;
    refresh_token?: string;
    token_type?: string;
    expires_at?: string;
    refresh_expires_at?: string;
    verification_required?: boolean;
}
interface ListResult<T> {
    items: T[];
    total: number;
    limit: number;
    offset: number;
}
type Row = Record<string, unknown> & {
    _id: string;
    _created_at: string;
    _updated_at: string;
};
interface Bucket {
    id: string;
    name: string;
    max_file_mb: number | null;
    created_at: string;
    updated_at: string;
}
interface StorageObject {
    bucket: string;
    path: string;
    size_bytes: number;
    content_type: string;
    created_at: string;
    updated_at: string;
}
type FieldType = "string" | "text" | "integer" | "float" | "boolean" | "datetime" | "json";
/** A collection field as accepted by createCollection/addField. */
interface FieldInput {
    name: string;
    type: FieldType;
    required?: boolean;
    unique?: boolean;
    default?: string;
}
interface CollectionField extends FieldInput {
    required: boolean;
    unique: boolean;
    position: number;
}
interface Collection {
    id: string;
    name: string;
    fields: CollectionField[];
    created_at: string;
    updated_at: string;
}
type PermissionAction = "create" | "read" | "update" | "delete";
/** Row-policy filter group (`using`/`check`), e.g. `{"op":"and","conditions":[...]}`. */
type PolicyFilter = Record<string, unknown>;
interface Permission {
    collection: string;
    subject_type: string;
    subject_id: string;
    actions: PermissionAction[];
    created_at: string;
    using?: PolicyFilter;
    check?: PolicyFilter;
}
interface SetPermissionInput {
    subjectType: "user" | "team" | "any" | "anon" | "authenticated";
    /** Required for user/team; ignored (stored as "*") for any/anon/authenticated. */
    subjectId?: string;
    actions: PermissionAction[];
    using?: PolicyFilter;
    check?: PolicyFilter;
}
interface BucketView extends Omit<Bucket, "max_file_mb"> {
    max_file_mb: number | null;
    objects: StorageObject[];
    total: number;
    limit: number;
    offset: number;
}

interface PantryClientOptions {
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
interface RequestInitLike extends Omit<RequestInit, "body"> {
    body?: unknown;
}
declare class HttpClient {
    readonly baseUrl: string;
    readonly projectPath: string;
    private readonly apiKey?;
    private readonly fetchImpl;
    private readonly accessToken?;
    readonly onToken?: PantryClientOptions["onToken"];
    private readonly serviceKeyFlag;
    constructor(options: PantryClientOptions);
    /** Whether this client was created as a privileged service client. */
    isServiceKey(): boolean;
    urlFor(path: string): string;
    projectURL(module: string, suffix?: string): string;
    private token;
    request<T>(method: string, url: string, init?: RequestInitLike, opts?: {
        raw?: boolean;
    }): Promise<T>;
    blob(method: string, url: string): Promise<Blob>;
}

interface SignUpInput {
    email: string;
    password: string;
    name?: string;
    metadata?: Record<string, unknown>;
}
declare class AuthClient {
    private readonly http;
    constructor(http: HttpClient);
    private url;
    private emit;
    signUp(input: SignUpInput): Promise<TokenPayload>;
    signIn(input: {
        email: string;
        password: string;
    }): Promise<TokenPayload>;
    signOut(): Promise<void>;
    getUser(): Promise<PantryUser>;
    refresh(refreshToken: string): Promise<TokenPayload>;
    requestPasswordReset(email: string): Promise<void>;
    resetPassword(token: string, newPassword: string): Promise<void>;
    changePassword(currentPassword: string, newPassword: string): Promise<void>;
    verifyEmail(token: string): Promise<PantryUser>;
    resendVerification(email: string): Promise<void>;
    requestMagicLink(email: string): Promise<void>;
    magicLink(token: string): Promise<TokenPayload>;
    providers(): Promise<string[]>;
    /** URL that starts an OAuth round trip; redirect the browser there. */
    oauthStartURL(provider: string): string;
}

/**
 * Supabase-style query builder for one collection (table).
 *
 * ```ts
 * const { data } = await client.from("tasks").select().eq("done", false).order("title").limit(10)
 * ```
 */
declare class QueryBuilder<RowType = Row> implements PromiseLike<{
    data: RowType[];
    error: null;
}> {
    private readonly http;
    private readonly table;
    private conditions;
    private groupOp;
    private sorts;
    private rangeFrom?;
    private rangeCount?;
    private singleId?;
    private mode;
    private payload;
    constructor(http: HttpClient, table: string);
    private add;
    eq(field: string, value: unknown): this;
    neq(field: string, value: unknown): this;
    gt(field: string, value: unknown): this;
    gte(field: string, value: unknown): this;
    lt(field: string, value: unknown): this;
    lte(field: string, value: unknown): this;
    like(field: string, pattern: string): this;
    ilike(field: string, pattern: string): this;
    in(field: string, values: unknown[]): this;
    is(field: string, value: unknown): this;
    isNot(field: string, value: unknown): this;
    /**
     * Combine every condition added so far with OR instead of AND. The API
     * filter is one flat group, so this flips the whole group: there is no
     * mixed AND/OR nesting.
     */
    or(): this;
    order(field: string, opts?: {
        ascending?: boolean;
    }): this;
    limit(count: number): this;
    range(from: number, to?: number): this;
    /**
     * Supabase-style marker kept for chaining compatibility. The list endpoint
     * always returns the filtered total server-side, so every select result
     * carries it as `count` whether or not count() was called.
     */
    count(): this;
    /** Fetch one row by id. */
    byId(id: string): Promise<{
        data: RowType | null;
        error: null;
    }>;
    insert(values: Record<string, unknown> | Record<string, unknown>[]): this;
    update(values: Record<string, unknown>): this;
    delete(): this;
    /** Supabase compatibility no-op (Pantry returns rows directly). */
    select(_columns?: string): this;
    then<TResult1 = {
        data: RowType[];
        error: null;
        count: number;
    }, TResult2 = never>(onfulfilled?: ((value: {
        data: RowType[];
        error: null;
        count: number;
    }) => TResult1 | PromiseLike<TResult1>) | null, onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null): PromiseLike<TResult1 | TResult2>;
    private rowsPath;
    private queryString;
    private executeSingle;
    private execute;
    private listForUpdate;
}

type PostgresChangeEvent = "INSERT" | "UPDATE" | "DELETE" | "*";
interface PostgresChange {
    type: string;
    module?: string;
    table: string;
    record?: Record<string, unknown> | null;
    old_record?: Record<string, unknown> | null;
    path?: string;
}
interface ReliableChannelOptions {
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
declare class RealtimeChannel {
    private readonly http;
    private readonly name;
    private readonly options;
    private handlers;
    private source;
    constructor(http: HttpClient, name: string, options?: ReliableChannelOptions);
    on(type: "postgres_changes" | "broadcast" | "presence", filter: {
        event?: PostgresChangeEvent | string;
        table?: string;
        channel?: string;
    }, cb: Handler): this;
    subscribe(): Promise<this>;
    private dispatch;
    /** Broadcast a custom event to everyone subscribed to `channel`. */
    send(event: string, payload?: Record<string, unknown>): Promise<void>;
    presence(): Promise<Record<string, unknown>>;
    unsubscribe(): void;
}

interface SignedUrlResult {
    signedUrl: string;
    path: string;
    expiresAt: number;
}
declare class StorageClient {
    private readonly http;
    constructor(http: HttpClient);
    from(bucket: string): BucketClient;
    listBuckets(): Promise<Bucket[]>;
    createBucket(name: string, opts?: {
        maxFileMB?: number;
        public?: boolean;
        allowedMimes?: string[];
    }): Promise<Bucket>;
    updateBucket(name: string, patch: {
        name?: string;
        maxFileMB?: number;
        public?: boolean;
        allowedMimes?: string[];
    }): Promise<Bucket>;
}
declare class BucketClient {
    private readonly http;
    private readonly bucket;
    constructor(http: HttpClient, bucket: string);
    private url;
    list(prefix?: string, opts?: {
        limit?: number;
        offset?: number;
    }): Promise<BucketView>;
    upload(path: string, data: BodyInit, opts?: {
        contentType?: string;
    }): Promise<StorageObject>;
    download(path: string): Promise<Blob>;
    remove(path: string): Promise<void>;
    move(from: string, to: string): Promise<StorageObject>;
    /**
     * Mint a signed URL. The object path travels in the body because the
     * object route is a catch-all (`*key`) and Gin forbids a suffix after it.
     */
    signedUrl(path: string, expiresIn?: number): Promise<SignedUrlResult>;
}

/**
 * Generated database shape from `pantry types generate`. When provided, row
 * types are checked against collection names and fields.
 */
interface Database {
    tables: Record<string, Record<string, unknown>>;
}
type TableName<DB> = DB extends {
    tables: infer T;
} ? Extract<keyof T, string> : string;
type TableRow<DB, Name extends string> = DB extends {
    tables: Record<Name, infer R>;
} ? R & Row : Row;
declare class PantryClient<DB = Database> {
    private readonly http;
    readonly auth: AuthClient;
    readonly storage: StorageClient;
    constructor(http: HttpClient);
    from<T extends TableName<DB>>(table: T): QueryBuilder<TableRow<DB, T>>;
    from(table: string): QueryBuilder<Row>;
    /**
     * Run one read-only SELECT inside this project's schema (service key
     * only). The anon/client key cannot use this: the server refuses it with
     * 403, so this throws locally with a clear message instead of a round
     * trip. Use `createServiceClient` for SQL.
     */
    sql(query: string): Promise<{
        columns: string[];
        rows: Record<string, unknown>[];
    }>;
    /** Open a realtime channel (requires the realtime module enabled). */
    channel(name: string, options?: ReliableChannelOptions): RealtimeChannel;
    /** List the project's collections with their fields. */
    listCollections(): Promise<Collection[]>;
    /** Fetch one collection (with fields) by name. */
    getCollection(name: string): Promise<Collection>;
    /** Create a collection with the given fields. */
    createCollection(name: string, fields: FieldInput[]): Promise<Collection>;
    /** Delete a collection and all of its rows. */
    deleteCollection(name: string): Promise<void>;
    /** Add one field to an existing collection; returns the updated collection. */
    addField(collection: string, field: FieldInput): Promise<Collection>;
    /** List the grants (permissions) of one collection. */
    listPermissions(collection: string): Promise<Permission[]>;
    /** Create or replace one subject's grant on a collection. */
    setPermissions(collection: string, permission: SetPermissionInput): Promise<Permission>;
    /**
     * Remove every grant of one subject on a collection. For the `any`,
     * `anon`, and `authenticated` role subjects, omit subjectId (stored as "*").
     */
    deletePermissions(collection: string, subjectType: SetPermissionInput["subjectType"], subjectId?: string): Promise<void>;
    /** Raw escape hatch for service-side administration (collections, buckets). */
    get httpClient(): HttpClient;
}
/**
 * Create a client for browser/server apps with the publishable anon key.
 *
 * ```ts
 * const client = createClient("https://host/v1/projects/prj_…", ANON_KEY)
 * const { data } = await client.from("tasks").select().eq("done", false)
 * ```
 */
declare function createClient<DB = Database>(url: string, key?: string, options?: Omit<PantryClientOptions, "url" | "key">): PantryClient<DB>;
/** Create a privileged client (service key; never ship to a browser). */
declare function createServiceClient<DB = Database>(url: string, serviceKey: string, options?: Omit<PantryClientOptions, "url" | "key">): PantryClient<DB>;

/** Errors thrown by the Pantry client. */
declare class PantryError extends Error {
    readonly status: number;
    readonly code?: string;
    readonly requestId?: string;
    constructor(message: string, status: number, code?: string, requestId?: string);
}

export { AuthClient, type Bucket, BucketClient, type BucketView, type Collection, type CollectionField, type Database, type FieldInput, type FieldType, HttpClient, type ListResult, PantryClient, type PantryClientOptions, PantryError, type PantrySession, type PantryUser, type Permission, type PermissionAction, type PolicyFilter, type PostgresChange, type PostgresChangeEvent, QueryBuilder, RealtimeChannel, type Row, type SetPermissionInput, type SignedUrlResult, StorageClient, type StorageObject, type TokenPayload, createClient, createServiceClient };
