/** Errors thrown by the Pantry client. */
export class PantryError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly requestId?: string;

  constructor(message: string, status: number, code?: string, requestId?: string) {
    super(message);
    this.name = "PantryError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}
