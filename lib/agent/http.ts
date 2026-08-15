export async function fetchWithTimeout(
  url: string,
  opts: RequestInit = {},
  timeoutMs = 8000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...opts,
      signal: controller.signal,
      headers: {
        "User-Agent": "Byte-Autonomous-Creator/1.0",
        ...(opts.headers ?? {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJson<T>(
  url: string,
  opts: RequestInit = {},
  timeoutMs = 8000,
): Promise<T> {
  const res = await fetchWithTimeout(url, opts, timeoutMs);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return (await res.json()) as T;
}

export async function fetchText(
  url: string,
  opts: RequestInit = {},
  timeoutMs = 10000,
): Promise<string> {
  const res = await fetchWithTimeout(url, opts, timeoutMs);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return await res.text();
}
