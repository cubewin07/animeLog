/**
 * HTTP for the new shell: JSON or multipart to Django's /api/, with readable errors.
 */

export const API_ROOT = '/api';

/** A failed request, with DRF's field errors kept so forms can show them next to the field. */
export class ApiError extends Error {
  readonly status: number;
  readonly fields: Record<string, string>;
  readonly body: unknown;

  constructor(status: number, message: string, fields: Record<string, string> = {}, body: unknown = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fields = fields;
    this.body = body;
  }
}

function asText(value: unknown): string {
  if (Array.isArray(value)) return value.map(asText).filter(Boolean).join(' ');
  if (value && typeof value === 'object') return Object.values(value).map(asText).filter(Boolean).join(' ');
  return value == null ? '' : String(value);
}

/** Turn a DRF error body into one sentence plus per-field messages. */
export function parseErrorBody(status: number, body: unknown): ApiError {
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const record = body as Record<string, unknown>;
    const fields: Record<string, string> = {};
    for (const [key, value] of Object.entries(record)) {
      if (key !== 'detail' && key !== 'non_field_errors') fields[key] = asText(value);
    }
    const general = asText(record.detail ?? record.non_field_errors ?? '');
    const first = Object.entries(fields)[0];
    const message = general || first?.[1] || fallbackMessage(status);
    return new ApiError(status, message, fields, body);
  }
  const text = asText(body);
  return new ApiError(status, text || fallbackMessage(status), {}, body);
}

function fallbackMessage(status: number): string {
  if (status === 404) return 'That item no longer exists.';
  if (status >= 500) return 'The server had a problem. Try again in a moment.';
  return `The request failed (${status}).`;
}

function csrfToken(): string | null {
  const match = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export type Query = Record<string, string | number | boolean | null | undefined>;

export function withQuery(path: string, query?: Query): string {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') params.append(key, String(value));
  }
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

type Body = { json?: unknown; form?: FormData };

async function request<T>(method: string, path: string, body: Body = {}, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = csrfToken();
  if (token) headers['X-CSRFToken'] = token;
  let payload: BodyInit | undefined;
  if (body.form) {
    payload = body.form;
  } else if (body.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body.json);
  }

  let response: Response;
  try {
    response = await fetch(`${API_ROOT}${path}`, { method, headers, body: payload, signal, credentials: 'same-origin' });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiError(0, "Can't reach AnimeLog. Check that the server is running.");
  }

  if (response.status === 204) return undefined as T;
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!response.ok) throw parseErrorBody(response.status, data);
  return data as T;
}

export const http = {
  get: <T>(path: string, query?: Query, signal?: AbortSignal) => request<T>('GET', withQuery(path, query), {}, signal),
  post: <T>(path: string, json?: unknown) => request<T>('POST', path, { json: json ?? {} }),
  patch: <T>(path: string, json: unknown) => request<T>('PATCH', path, { json }),
  delete: <T = void>(path: string, json?: unknown) => request<T>('DELETE', path, json === undefined ? {} : { json }),
  upload: <T>(path: string, form: FormData) => request<T>('POST', path, { form }),
};

/** One sentence for any error, for error states and toasts. */
export function describeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'Something went wrong.';
}
