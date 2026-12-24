import { encodeQuery, storagePath, type HttpClient } from "./http";
import type { Bucket, BucketView, StorageObject } from "./types";

export interface SignedUrlResult {
  signedUrl: string;
  path: string;
  expiresAt: number;
}

interface SignedUrlResponse {
  signed_url?: string;
  url?: string;
  path?: string;
  expires_at?: number | string;
}

export class StorageClient {
  constructor(private readonly http: HttpClient) {}

  from(bucket: string): BucketClient {
    return new BucketClient(this.http, bucket);
  }

  async listBuckets(): Promise<Bucket[]> {
    const data = await this.http.request<{ items: Bucket[] }>(
      "GET",
      this.http.projectURL("storage", "/buckets"),
    );
    return data.items ?? [];
  }

  async createBucket(name: string, opts: { maxFileMB?: number } = {}): Promise<Bucket> {
    return this.http.request<Bucket>("POST", this.http.projectURL("storage", "/buckets"), {
      body: { name, ...(opts.maxFileMB !== undefined ? { max_file_mb: opts.maxFileMB } : {}) },
    });
  }
}

export class BucketClient {
  constructor(
    private readonly http: HttpClient,
    private readonly bucket: string,
  ) {}

  private url(path: string): string {
    return this.http.projectURL("storage", path);
  }

  async list(prefix = "", opts: { limit?: number; offset?: number } = {}): Promise<BucketView> {
    return this.http.request<BucketView>(
      "GET",
      `${this.url(storagePath(this.bucket))}${encodeQuery({
        prefix: prefix || undefined,
        limit: opts.limit,
        offset: opts.offset,
      })}`,
    );
  }

  async upload(path: string, data: BodyInit, opts: { contentType?: string } = {}): Promise<StorageObject> {
    return this.http.request<StorageObject>("PUT", this.url(storagePath(this.bucket, path)), {
      body: data,
      headers: opts.contentType ? { "Content-Type": opts.contentType } : undefined,
    });
  }

  async download(path: string): Promise<Blob> {
    return this.http.blob("GET", this.url(storagePath(this.bucket, path)));
  }

  async remove(path: string): Promise<void> {
    await this.http.request<unknown>("DELETE", this.url(storagePath(this.bucket, path)));
  }

  async move(from: string, to: string): Promise<StorageObject> {
    return this.http.request<StorageObject>("PATCH", this.url(storagePath(this.bucket, from)), {
      body: { path: to },
    });
  }

  /**
   * Mint a signed URL (requires the backend signed-URL endpoint). When the
   * server does not implement it, an explanatory error is thrown.
   */
  async signedUrl(path: string, expiresIn = 3600): Promise<SignedUrlResult> {
    const data = await this.http.request<SignedUrlResponse>(
      "POST",
      this.url(`${storagePath(this.bucket, path)}/signed-url`),
      { body: { expires_in: expiresIn } },
    );
    const signed = data.signed_url ?? data.url ?? "";
    return {
      signedUrl: signed.startsWith("http") ? signed : `${this.http.baseUrl}${signed}`,
      path: data.path ?? path,
      expiresAt: typeof data.expires_at === "number" ? data.expires_at : Number(data.expires_at ?? 0),
    };
  }
}
