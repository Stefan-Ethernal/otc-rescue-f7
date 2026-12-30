import type { ImportLineError, IneligibilityReason } from '@otc/contract';
import type { z } from 'zod';
import { deskIneligibleShape, errorShape, importInvalidShape } from './shapes';

/** After this long a request counts as unanswered. A file takes a while on a slow connection. */
const ANSWER_LIMIT_MS = 30_000;
const UPLOAD_LIMIT_MS = 120_000;

export interface ApiInit {
  method?: string;
  json?: unknown;
  csv?: Blob;
}

/**
 * The API answered with an error. Or its answer could not be read, with the code `UNREADABLE_ANSWER`:
 * the status is then perhaps that of a proxy, and proves nothing about what the API did. Or the file
 * to send could not be read, with `UNREADABLE_FILE` and the status 0.
 */
export class ApiFailure extends Error {
  override readonly name = 'ApiFailure';
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  /** `message` is for the person at the screen. */
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** No answer came. Whether the request arrived is unknown. */
export class NetworkFailure extends Error {
  override readonly name = 'NetworkFailure';
  /** The connection was there, but the time for an answer ran out. */
  readonly timedOut: boolean;

  constructor(cause?: unknown) {
    super('OTC Rescue did not answer. Check your connection and try again.', { cause });
    this.timedOut = cause instanceof DOMException && cause.name === 'TimeoutError';
  }
}

/**
 * Whether it is unknown what became of the request: no answer came, or one that cannot be read, which
 * may be that of a proxy.
 */
export function isUnanswered(error: unknown): boolean {
  return (
    error instanceof NetworkFailure ||
    (error instanceof ApiFailure && error.code === 'UNREADABLE_ANSWER')
  );
}

/**
 * Whether the API itself refused, so that nothing was done. Any other failure leaves that open. So does
 * a 401: the session is checked before anything else, so when a request is repeated, it does not say
 * whether the first attempt was carried out.
 */
export function isRefusal(error: unknown): boolean {
  return (
    error instanceof ApiFailure &&
    error.code !== 'UNREADABLE_ANSWER' &&
    error.status !== 401 &&
    error.status >= 400 &&
    error.status < 500
  );
}

const notSignedInListeners = new Set<() => void>();

/** Calls the listener whenever `api` or `download` is refused for want of a session. */
export function onNotSignedIn(listener: () => void): () => void {
  notSignedInListeners.add(listener);
  return () => {
    notSignedInListeners.delete(listener);
  };
}

/** Whether there is no session. Wrong credentials are a 401 too, but say nothing about one. */
export function isNotSignedIn(error: unknown): boolean {
  return error instanceof ApiFailure && error.code === 'NOT_SIGNED_IN';
}

/**
 * Sends a request and parses the answer; a 204 parses as `undefined`. Throws an `ApiFailure` or a
 * `NetworkFailure`. When the session has ended, the application leads to signing in by itself.
 */
export function api<T>(path: string, schema: z.ZodType<T>, init: ApiInit = {}): Promise<T> {
  return reportingNotSignedIn(request(path, schema, init));
}

/** Fetches a file, with the same failures as `api`. */
export function download(path: string): Promise<{ bytes: ArrayBuffer; fileName: string }> {
  return reportingNotSignedIn(requestFile(path));
}

/** `api` for the session itself: nobody is told when there is none. */
export async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  init: ApiInit = {},
): Promise<T> {
  const response = await send(path, init);
  const result = schema.safeParse(await bodyOf(response));
  if (!result.success) throw unreadable(response.status);
  return result.data;
}

async function requestFile(path: string): Promise<{ bytes: ArrayBuffer; fileName: string }> {
  const response = await send(path, {});
  // A proxy in between may answer with a page of its own.
  if (response.headers.get('Content-Type')?.includes('text/html') ?? true) {
    throw unreadable(response.status);
  }
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const fileName = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? 'otc-rescue.csv';
  return { bytes: await answered(response.arrayBuffer()), fileName };
}

async function reportingNotSignedIn<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (isNotSignedIn(error)) for (const listener of notSignedInListeners) listener();
    throw error;
  }
}

/** The answer when it is a success; every other one is thrown. */
async function send(path: string, { method = 'GET', json, csv }: ApiInit): Promise<Response> {
  const init: RequestInit = {
    method,
    signal: AbortSignal.timeout(csv ? UPLOAD_LIMIT_MS : ANSWER_LIMIT_MS),
  };
  if (csv) {
    init.headers = { 'Content-Type': 'text/csv' };
    init.body = await bytesOf(csv);
  } else if (json !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(json);
  }
  const response = await answered(fetch(path, init));
  if (response.ok) return response;

  const error = errorShape.safeParse(await bodyOf(response));
  if (!error.success) throw unreadable(response.status);
  const { code, message, details } = error.data;
  throw new ApiFailure(response.status, code, message, details);
}

/**
 * Reads the file before it is sent. A browser refuses a file that was edited after it was chosen,
 * and sending it would fail like a dead network.
 */
async function bytesOf(file: Blob): Promise<ArrayBuffer> {
  try {
    return await file.arrayBuffer();
  } catch {
    throw new ApiFailure(
      0,
      'UNREADABLE_FILE',
      'The file cannot be read. It may have changed since you chose it. Choose it again.',
    );
  }
}

/** The network can fail before an answer comes and also in the middle of one. */
async function answered<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    throw new NetworkFailure(error);
  }
}

async function bodyOf(response: Response): Promise<unknown> {
  const text = await answered(response.text());
  if (response.status === 204) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    throw unreadable(response.status);
  }
}

function unreadable(status: number): ApiFailure {
  const message =
    status >= 500
      ? 'OTC Rescue cannot answer at the moment. Wait a little and try again.'
      : 'OTC Rescue sent an answer that this page cannot read. Reload the page and try again.';
  return new ApiFailure(status, 'UNREADABLE_ANSWER', message);
}

/** The wrong lines of a refused import; empty when it is another failure. */
export function importErrors(error: unknown): ImportLineError[] {
  if (!(error instanceof ApiFailure) || error.code !== 'IMPORT_INVALID') return [];
  return importInvalidShape.safeParse(error.details).data?.errors ?? [];
}

/** Why the desk cannot take the trade; empty when it is another failure. */
export function deskReasons(error: unknown): IneligibilityReason[] {
  if (!(error instanceof ApiFailure) || error.code !== 'DESK_INELIGIBLE') return [];
  return deskIneligibleShape.safeParse(error.details).data?.reasons ?? [];
}
