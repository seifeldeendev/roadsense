// A JSON POST to a Google Maps Platform web service (Places API (New), Routes
// API): API key and field mask go in headers, and every call has a timeout.
export type FetchJson = (
  url: string,
  init: { method: 'POST'; headers: Record<string, string>; body: string; signal: AbortSignal },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export class GoogleRequestError extends Error {
  constructor(
    message: string,
    // 0 when the service could not be reached at all (offline, timeout).
    readonly status: number,
  ) {
    super(message);
    this.name = 'GoogleRequestError';
  }
}

const TIMEOUT_MS = 8000;

export async function postGoogle(
  fetchJson: FetchJson,
  url: string,
  apiKey: string,
  fieldMask: string,
  body: unknown,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response: Awaited<ReturnType<FetchJson>>;
  try {
    response = await fetchJson(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': fieldMask },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    throw new GoogleRequestError('unreachable', 0);
  } finally {
    clearTimeout(timer);
  }
  // Refused (key not allowed for this API, quota, bad request): never shown as is.
  if (!response.ok) throw new GoogleRequestError(`refused (${response.status})`, response.status);
  return response.json();
}
