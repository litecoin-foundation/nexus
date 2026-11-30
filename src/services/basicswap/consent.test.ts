import {acceptTerms, consentDue, TERMS_VERSION} from './consent';

const mockFiles = new Map<string, string>();

jest.mock('@dr.pogodin/react-native-fs', () => ({
  exists: jest.fn((path: string) => Promise.resolve(mockFiles.has(path))),
  mkdir: jest.fn(() => Promise.resolve()),
  readFile: jest.fn((path: string) => Promise.resolve(mockFiles.get(path))),
  writeFile: jest.fn((path: string, body: string) => {
    mockFiles.set(path, body);
    return Promise.resolve();
  }),
}));
jest.mock('./config', () => ({MBSX_ROOT_DIR: '/docs/mbsx'}));

const PATH = '/docs/mbsx/terms_accepted';

describe('consent', () => {
  beforeEach(() => mockFiles.clear());

  it('is due until the terms are accepted, and not after', async () => {
    expect(await consentDue()).toBe(true);
    await acceptTerms();
    expect(JSON.parse(mockFiles.get(PATH)!).version).toBe(TERMS_VERSION);
    expect(await consentDue()).toBe(false);
  });

  it('is due again for an older version or an unreadable record', async () => {
    mockFiles.set(PATH, JSON.stringify({version: TERMS_VERSION - 1}));
    expect(await consentDue()).toBe(true);
    mockFiles.set(PATH, 'not json');
    expect(await consentDue()).toBe(true);
  });
});
