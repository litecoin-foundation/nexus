import {getTor, isTorReady} from '../../utils/tor';

const TIMEOUT_MS = 30 * 1000;

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message = `HTTP ${status}`,
  ) {
    super(message);
  }
}

// With Tor on there is no direct fallback, unlike fetchResolve: it would
// reveal this device
export const httpGet = async (
  url: string,
  viaTor: boolean,
  headers: Record<string, string> = {},
): Promise<string> => {
  if (viaTor) {
    const tor = (await isTorReady()) ? await getTor() : null;
    if (!tor) {
      throw new Error('Tor is not ready');
    }
    const rv = await tor.http.request({url, headers, timeoutMs: TIMEOUT_MS});
    if (rv.statusCode < 200 || rv.statusCode >= 300) {
      throw new HttpError(rv.statusCode);
    }
    return rv.body;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {headers, signal: controller.signal});
    if (!res.ok) {
      throw new HttpError(res.status);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
};
