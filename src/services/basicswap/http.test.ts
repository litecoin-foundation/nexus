import {getTor, isTorReady} from '../../utils/tor';
import {httpGet} from './http';

jest.mock('../../utils/tor', () => ({
  getTor: jest.fn(),
  isTorReady: jest.fn(),
}));

const URL = 'https://coreswaps.com/terms.md';

describe('httpGet', () => {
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
    await expect(httpGet(URL, false)).resolves.toBe('# Terms');
    expect(fetchMock.mock.calls[0][0]).toBe(URL);
    expect(getTor).not.toHaveBeenCalled();

    fetchMock.mockResolvedValue({ok: false, status: 404});
    await expect(httpGet(URL, false)).rejects.toThrow('HTTP 404');
  });

  it('with Tor on fetches only through Tor, and nothing while it is not ready', async () => {
    const request = jest.fn(() =>
      Promise.resolve({statusCode: 200, headers: {}, body: '# Terms'}),
    );
    (getTor as jest.Mock).mockResolvedValue({http: {request}});
    (isTorReady as jest.Mock).mockResolvedValue(true);
    await expect(httpGet(URL, true)).resolves.toBe('# Terms');
    expect(request).toHaveBeenCalledWith({
      url: URL,
      headers: {},
      timeoutMs: 30000,
    });

    request.mockResolvedValue({statusCode: 503, headers: {}, body: ''});
    await expect(httpGet(URL, true)).rejects.toThrow('HTTP 503');

    (isTorReady as jest.Mock).mockResolvedValue(false);
    await expect(httpGet(URL, true)).rejects.toThrow('Tor is not ready');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
