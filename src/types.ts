/** Shared API envelope returned by Pantry (`{request_id,status,data|error}`). */

export interface PantryUser {
  id: string;
  email: string;
  name: string;
  status: string;
  email_verified: boolean;
  metadata?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface PantrySession {
  id: string;
  user_id: string;
  expires_at: string;
}

export interface TokenPayload {
  user?: PantryUser;
  session?: PantrySession;
  access_token?: string;
  refresh_token?: string;
  token_type?: string;
  expires_at?: string;
  refresh_expires_at?: string;
  verification_required?: boolean;
}

export interface ListResult<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export type Row = Record<string, unknown> & {
  _id: string;
  _created_at: string;
  _updated_at: string;
};

export interface Bucket {
  id: string;
  name: string;
  max_file_mb: number | null;
  created_at: string;
  updated_at: string;
}

export interface StorageObject {
  bucket: string;
  path: string;
  size_bytes: number;
  content_type: string;
  created_at: string;
  updated_at: string;
}

export type FieldType =
  | "string"
  | "text"
  | "integer"
  | "float"
  | "boolean"
  | "datetime"
  | "json";

/** A collection field as accepted by createCollection/addField. */
export interface FieldInput {
  name: string;
  type: FieldType;
  required?: boolean;
  unique?: boolean;
  default?: string;
}

export interface CollectionField extends FieldInput {
  required: boolean;
  unique: boolean;
  position: number;
}

export interface Collection {
  id: string;
  name: string;
  fields: CollectionField[];
  created_at: string;
  updated_at: string;
}

export type PermissionAction = "create" | "read" | "update" | "delete";

/** Row-policy filter group (`using`/`check`), e.g. `{"op":"and","conditions":[...]}`. */
export type PolicyFilter = Record<string, unknown>;

export interface Permission {
  collection: string;
  subject_type: string;
  subject_id: string;
  actions: PermissionAction[];
  created_at: string;
  using?: PolicyFilter;
  check?: PolicyFilter;
}

export interface SetPermissionInput {
  subjectType: "user" | "team" | "any" | "anon" | "authenticated";
  /** Required for user/team; ignored (stored as "*") for any/anon/authenticated. */
  subjectId?: string;
  actions: PermissionAction[];
  using?: PolicyFilter;
  check?: PolicyFilter;
}

export interface BucketView extends Omit<Bucket, "max_file_mb"> {
  max_file_mb: number | null;
  objects: StorageObject[];
  total: number;
  limit: number;
  offset: number;
}
