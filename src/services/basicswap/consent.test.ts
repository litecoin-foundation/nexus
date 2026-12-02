import {
  LEGAL_DOCUMENTS,
  LEGAL_KINDS,
  acceptTexts,
  changedKinds,
  consentDue,
  consentDueLocally,
  fetchedTexts,
  legalText,
  readAccepted,
  sha256Hex,
  type LegalTexts,
} from './consent';
import {fetchResolve} from '../../utils/tor';

const mockFiles = new Map<string, string>();
const mockServed = new Map<string, string | Error>();

jest.mock('@dr.pogodin/react-native-fs', () => ({
  exists: jest.fn((path: string) => Promise.resolve(mockFiles.has(path))),
  mkdir: jest.fn(() => Promise.resolve()),
  readFile: jest.fn((path: string) =>
    mockFiles.has(path)
      ? Promise.resolve(mockFiles.get(path))
      : Promise.reject(new Error(`ENOENT ${path}`)),
  ),
  writeFile: jest.fn((path: string, body: string) => {
    mockFiles.set(path, body);
    return Promise.resolve();
  }),
  unlink: jest.fn((path: string) => {
    mockFiles.delete(path);
    return Promise.resolve();
  }),
}));
jest.mock('./config', () => ({MBSX_ROOT_DIR: '/docs/mbsx'}));
jest.mock('react-native-quick-crypto', () => ({
  __esModule: true,
  default: jest.requireActual('node:crypto'),
}));
let mockTorReady = true;
const mockTorGet = jest.fn(({url}: {url: string}) => {
  const served = mockServed.get(url);
  return Promise.resolve(
    served instanceof Error
      ? {status_code: 0, error: served.message, body: null}
      : {status_code: 200, error: '', body: served},
  );
});
jest.mock('../../utils/tor', () => ({
  fetchResolve: jest.fn((url: string) => {
    const served = mockServed.get(url);
    return served instanceof Error
      ? Promise.reject(served)
      : Promise.resolve(served);
  }),
  getTor: jest.fn(() => Promise.resolve({httpGet: mockTorGet})),
  isTorReady: jest.fn(() => Promise.resolve(mockTorReady)),
}));

const TEXTS: LegalTexts = {
  terms: '# Terms\n\nOur Disclaimer sets out the risks.\n',
  privacy: '# Privacy\n\n| Term | Meaning |\n| --- | --- |\n',
  disclaimer: '# Disclaimer\n\nLast updated: \\[Date\\].\n',
};

const serve = (texts: {[kind: string]: string | Error}) => {
  for (const kind of LEGAL_KINDS) {
    mockServed.set(LEGAL_DOCUMENTS[kind].url, texts[kind]);
  }
};

const offline = () => serve({terms: new Error('offline')});

describe('consent', () => {
  beforeEach(() => {
    mockFiles.clear();
    mockServed.clear();
    mockTorReady = true;
    jest.mocked(fetchResolve).mockClear();
    mockTorGet.mockClear();
  });

  it('is due until all three texts are accepted, and not after', async () => {
    serve(TEXTS);
    expect(await consentDue(true)).toBe(true);
    expect(mockTorGet).toHaveBeenCalledWith({
      url: 'https://coreswaps.com/disclaimer.md',
      headers: '{}',
      timeout_ms: 30000,
    });
    expect(fetchResolve).not.toHaveBeenCalled();
    expect(fetchedTexts()).toEqual(TEXTS);

    await acceptTexts(fetchedTexts()!);
    const record = JSON.parse(mockFiles.get('/docs/mbsx/legal/accepted.json')!);
    for (const kind of LEGAL_KINDS) {
      expect(record[`${kind}_sha256`]).toBe(sha256Hex(TEXTS[kind]));
      expect(mockFiles.get(`/docs/mbsx/legal/accepted_${kind}.md`)).toBe(
        TEXTS[kind],
      );
    }
    expect(await consentDue(true)).toBe(false);
  });

  it('is due again when any text changes, naming the changed ones', async () => {
    serve(TEXTS);
    await consentDue(false);
    await acceptTexts(fetchedTexts()!);

    serve({...TEXTS, disclaimer: `${TEXTS.disclaimer}A new line.\n`});
    expect(await consentDue(false)).toBe(true);
    expect(
      changedKinds(fetchedTexts()!, (await readAccepted())!.texts),
    ).toEqual(['disclaimer']);
    expect(changedKinds(TEXTS, null)).toEqual(LEGAL_KINDS);
  });

  it('checks locally, never fetching: due with nothing accepted or a changed copy this session', async () => {
    const fetchedNothing = async (due: boolean) => {
      jest.mocked(fetchResolve).mockClear();
      mockTorGet.mockClear();
      expect(await consentDueLocally()).toBe(due);
      expect(fetchResolve).not.toHaveBeenCalled();
      expect(mockTorGet).not.toHaveBeenCalled();
    };
    offline();
    await consentDue(false);
    await fetchedNothing(true);

    serve(TEXTS);
    await consentDue(false);
    await acceptTexts(fetchedTexts()!);
    await fetchedNothing(false);

    serve({...TEXTS, privacy: `${TEXTS.privacy}| Hash | A digest |\n`});
    await consentDue(false);
    await fetchedNothing(true);
  });

  it('with Tor on, fetches only through Tor and takes Tor down as offline', async () => {
    serve(TEXTS);
    mockTorReady = false;
    expect(await consentDue(true)).toBe(true);
    expect(fetchedTexts()).toBeNull();

    await consentDue(false);
    await acceptTexts(fetchedTexts()!);
    serve({...TEXTS, terms: `${TEXTS.terms}A new line.\n`});
    expect(await consentDue(true)).toBe(false);
    mockTorReady = true;
    serve({...TEXTS, terms: new Error('timed out')});
    expect(await consentDue(true)).toBe(false);
    expect(mockTorGet).toHaveBeenCalled();
    expect(fetchResolve).toHaveBeenCalledTimes(LEGAL_KINDS.length);
  });

  it('takes a fetch past 5 seconds as offline', async () => {
    jest.useFakeTimers();
    try {
      jest
        .mocked(fetchResolve)
        .mockImplementationOnce(() => new Promise(() => {}));
      const due = consentDue(false);
      await jest.advanceTimersByTimeAsync(5000);
      expect(await due).toBe(true);
      expect(fetchedTexts()).toBeNull();

      serve(TEXTS);
      await consentDue(false);
      await acceptTexts(fetchedTexts()!);
      jest
        .mocked(fetchResolve)
        .mockImplementationOnce(() => new Promise(() => {}));
      const again = consentDue(false);
      await jest.advanceTimersByTimeAsync(5000);
      expect(await again).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it('lets the accepted texts stand offline, and blocks with none', async () => {
    offline();
    expect(await consentDue(false)).toBe(true);
    expect(fetchedTexts()).toBeNull();
    expect(await legalText('terms')).toBeNull();

    serve(TEXTS);
    await consentDue(false);
    await acceptTexts(fetchedTexts()!);
    offline();
    expect(await consentDue(false)).toBe(false);
    expect(await legalText('privacy')).toBe(TEXTS.privacy);
  });

  it('reads an accepted text that no longer matches its hash as nothing accepted', async () => {
    serve(TEXTS);
    await consentDue(false);
    await acceptTexts(fetchedTexts()!);
    mockFiles.set('/docs/mbsx/legal/accepted_terms.md', '# Something else\n');
    expect(await readAccepted()).toBeNull();
    offline();
    expect(await consentDue(false)).toBe(true);
  });

  it('refuses an empty or oversized text as a failed fetch', async () => {
    serve({...TEXTS, privacy: ''});
    expect(await consentDue(false)).toBe(true);
    expect(fetchedTexts()).toBeNull();
    serve({...TEXTS, terms: 'x'.repeat(256 * 1024 + 1)});
    expect(await consentDue(false)).toBe(true);
    expect(fetchedTexts()).toBeNull();
  });

  it('drops the record of the bundled texts once the fetched ones are accepted', async () => {
    mockFiles.set('/docs/mbsx/terms_accepted', '{"version": 1}');
    serve(TEXTS);
    expect(await consentDue(false)).toBe(true);
    await acceptTexts(fetchedTexts()!);
    expect(mockFiles.has('/docs/mbsx/terms_accepted')).toBe(false);
  });
});
