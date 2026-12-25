import { asList, encodeQuery, type HttpClient } from "./http";
import type { ListResult, Row } from "./types";

export type FilterOp =
  | "eq"
  | "neq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "like"
  | "ilike"
  | "in"
  | "nin"
  | "is"
  | "isnot";

type Condition = { field: string; op: string; value?: unknown; values?: unknown[] };
type Group = { op: "and" | "or"; conditions: Condition[] };

const OP_MAP: Record<string, string> = {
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
  isnot: "ne",
};

function toFilter(conditions: Condition[], op: "and" | "or"): string {
  const group: Group = { op, conditions };
  return JSON.stringify(group);
}

/**
 * Supabase-style query builder for one collection (table).
 *
 * ```ts
 * const { data } = await client.from("tasks").select().eq("done", false).order("title").limit(10)
 * ```
 */
export class QueryBuilder<RowType = Row> implements PromiseLike<{ data: RowType[]; error: null }> {
  private conditions: Condition[] = [];
  private groupOp: "and" | "or" = "and";
  private sorts: { field: string; desc: boolean }[] = [];
  private rangeFrom?: number;
  private rangeCount?: number;
  private singleId?: string;
  private mode: "select" | "insert" | "update" | "delete" = "select";
  private payload: unknown;

  constructor(
    private readonly http: HttpClient,
    private readonly table: string,
  ) {}

  private add(field: string, op: FilterOp, value?: unknown, values?: unknown[]): this {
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

  eq(field: string, value: unknown): this {
    return this.add(field, "eq", value);
  }
  neq(field: string, value: unknown): this {
    return this.add(field, "neq", value);
  }
  gt(field: string, value: unknown): this {
    return this.add(field, "gt", value);
  }
  gte(field: string, value: unknown): this {
    return this.add(field, "gte", value);
  }
  lt(field: string, value: unknown): this {
    return this.add(field, "lt", value);
  }
  lte(field: string, value: unknown): this {
    return this.add(field, "lte", value);
  }
  like(field: string, pattern: string): this {
    return this.add(field, "like", pattern);
  }
  ilike(field: string, pattern: string): this {
    return this.add(field, "like", pattern);
  }
  in(field: string, values: unknown[]): this {
    return this.add(field, "in", undefined, values);
  }
  is(field: string, value: unknown): this {
    return this.add(field, "is", value);
  }
  isNot(field: string, value: unknown): this {
    return this.add(field, "isnot", value);
  }

  /**
   * Combine every condition added so far with OR instead of AND. The API
   * filter is one flat group, so this flips the whole group: there is no
   * mixed AND/OR nesting.
   */
  or(): this {
    this.groupOp = "or";
    return this;
  }

  order(field: string, opts: { ascending?: boolean } = {}): this {
    this.sorts.push({ field, desc: opts.ascending === false });
    return this;
  }

  limit(count: number): this {
    this.rangeCount = count;
    return this;
  }

  range(from: number, to?: number): this {
    this.rangeFrom = from;
    if (to !== undefined) this.rangeCount = to - from + 1;
    return this;
  }

  /**
   * Supabase-style marker kept for chaining compatibility. The list endpoint
   * always returns the filtered total server-side, so every select result
   * carries it as `count` whether or not count() was called.
   */
  count(): this {
    return this;
  }

  /** Fetch one row by id. */
  byId(id: string): Promise<{ data: RowType | null; error: null }> {
    this.singleId = id;
    this.mode = "select";
    return this.executeSingle() as Promise<{ data: RowType | null; error: null }>;
  }

  insert(values: Record<string, unknown> | Record<string, unknown>[]): this {
    this.mode = "insert";
    this.payload = values;
    return this;
  }

  update(values: Record<string, unknown>): this {
    this.mode = "update";
    this.payload = values;
    return this;
  }

  delete(): this {
    this.mode = "delete";
    return this;
  }

  /** Supabase compatibility no-op (Pantry returns rows directly). */
  select(_columns?: string): this {
    return this;
  }

  then<TResult1 = { data: RowType[]; error: null; count: number }, TResult2 = never>(
    onfulfilled?: ((value: { data: RowType[]; error: null; count: number }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }

  private rowsPath(suffix = ""): string {
    return this.http.projectURL("database", `/collections/${encodeURIComponent(this.table)}/rows${suffix}`);
  }

  private queryString(): string {
    const params: Record<string, string | number | undefined> = {};
    if (this.conditions.length > 0) params.filter = toFilter(this.conditions, this.groupOp);
    if (this.sorts.length > 0) {
      params.sort = this.sorts
        .map((s) => `${s.desc ? "-" : ""}${s.field}`)
        .join(",");
    }
    if (this.rangeCount !== undefined) params.limit = this.rangeCount;
    if (this.rangeFrom !== undefined) params.offset = this.rangeFrom;
    return encodeQuery(params);
  }

  private async executeSingle(): Promise<{ data: RowType | null; error: null }> {
    const data = await this.http.request<RowType | null>(
      "GET",
      `${this.rowsPath(`/${encodeURIComponent(this.singleId as string)}`)}`,
    );
    return { data: (data ?? null) as RowType | null, error: null };
  }

  private async execute(): Promise<{ data: RowType[]; error: null; count: number }> {
    if (this.mode === "insert") {
      // The API creates one row per POST. An array payload is inserted row by
      // row in order; a failure midway throws and leaves earlier rows in place
      // (there is no transaction to roll back).
      const values = (Array.isArray(this.payload) ? this.payload : [this.payload]) as Record<string, unknown>[];
      const created: RowType[] = [];
      for (const value of values) {
        created.push(await this.http.request<RowType>("POST", this.rowsPath(), { body: value }));
      }
      return { data: created, error: null, count: created.length };
    }
    if (this.mode === "update") {
      if (!this.singleId) {
        // Filtered update: apply per matching row from a bounded list.
        const listed = await this.listForUpdate();
        const updated: RowType[] = [];
        for (const row of listed) {
          const id = String((row as Row)._id);
          const data = await this.http.request<RowType>("PATCH", this.rowsPath(`/${encodeURIComponent(id)}`), {
            body: this.payload,
          });
          updated.push(data);
        }
        return { data: updated, error: null, count: updated.length };
      }
      const data = await this.http.request<RowType>(
        "PATCH",
        this.rowsPath(`/${encodeURIComponent(this.singleId)}`),
        { body: this.payload },
      );
      return { data: [data], error: null, count: 1 };
    }
    if (this.mode === "delete") {
      if (this.singleId) {
        await this.http.request<unknown>("DELETE", this.rowsPath(`/${encodeURIComponent(this.singleId)}`));
        return { data: [], error: null, count: 0 };
      }
      const listed = await this.listForUpdate();
      for (const row of listed) {
        const id = String((row as Row)._id);
        await this.http.request<unknown>("DELETE", this.rowsPath(`/${encodeURIComponent(id)}`));
      }
      return { data: [], error: null, count: listed.length };
    }
    const data = await this.http.request<ListResult<RowType>>(
      "GET",
      `${this.rowsPath()}${this.queryString()}`,
    );
    const list = asList(data);
    return { data: list.items, error: null, count: list.total };
  }

  private async listForUpdate(): Promise<RowType[]> {
    const data = await this.http.request<ListResult<RowType>>(
      "GET",
      `${this.rowsPath()}${this.queryString()}`,
    );
    return asList(data).items;
  }
}
