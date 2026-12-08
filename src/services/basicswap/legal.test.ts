import {getTor, isTorReady} from '../../utils/tor';
import {fetchLegalText} from './legal';

jest.mock('../../utils/tor', () => ({
  getTor: jest.fn(),
  isTorReady: jest.fn(),
}));

const URL = 'https://coreswaps.com/terms.md';

describe('fetchLegalText', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as any;
  });

  it('with Tor off fetches directly and returns the body as text', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      text: () => Promise.resolve('# Terms'),
    });
    await expect(fetchLegalText(URL, false)).resolves.toBe('# Terms');
    expect(fetchMock.mock.calls[0][0]).toBe(URL);
    expect(getTor).not.toHaveBeenCalled();

    fetchMock.mockResolvedValue({ok: false, status: 404});
    await expect(fetchLegalText(URL, false)).rejects.toThrow('HTTP 404');
  });

  it('with Tor on fetches only through Tor, and nothing while it is not ready', async () => {
    const httpGet = jest.fn(() =>
      Promise.resolve({status_code: 200, body: '# Terms', error: ''}),
    );
    (getTor as jest.Mock).mockResolvedValue({httpGet});
    (isTorReady as jest.Mock).mockResolvedValue(true);
    await expect(fetchLegalText(URL, true)).resolves.toBe('# Terms');
    expect(httpGet).toHaveBeenCalledWith({
      url: URL,
      headers: '{}',
      timeout_ms: 30000,
    });
    expect(fetchMock).not.toHaveBeenCalled();

    httpGet.mockResolvedValue({status_code: 503, body: '', error: ''});
    await expect(fetchLegalText(URL, true)).rejects.toThrow('HTTP 503');

    (isTorReady as jest.Mock).mockResolvedValue(false);
    await expect(fetchLegalText(URL, true)).rejects.toThrow('Tor is not ready');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
