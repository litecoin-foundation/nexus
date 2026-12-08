import {getTor, isTorReady} from '../../utils/tor';

const TIMEOUT_MS = 30000;

export const fetchLegalText = async (
  url: string,
  viaTor: boolean,
): Promise<string> => {
  if (viaTor) {
    // No direct fallback, unlike fetchResolve: it would reveal this device
    const tor = (await isTorReady()) ? await getTor() : null;
    if (!tor) {
      throw new Error('Tor is not ready');
    }
    const rv = await tor.httpGet({url, headers: '{}', timeout_ms: TIMEOUT_MS});
    if (rv.status_code < 200 || rv.status_code >= 300) {
      throw new Error(rv.error || `HTTP ${rv.status_code}`);
    }
    return rv.body;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {signal: controller.signal});
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
};
