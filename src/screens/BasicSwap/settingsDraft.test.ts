import {readConfig, type MbsxConfig} from '../../services/basicswap';
import {defaultConfig} from '../../services/basicswap/config';
import {
  addServer,
  draftProblem,
  draftWarnings,
  editBridgeHost,
  editServer,
  persisted,
  removeServer,
} from './settingsDraft';

jest.mock('@dr.pogodin/react-native-fs', () => ({
  DocumentDirectoryPath: '/docs',
}));
jest.mock('../../services/basicswap/network', () => ({getNetwork: () => 'mainnet'}));
jest.mock('../../store/hooks', () => ({
  useAppDispatch: jest.fn(),
  useAppSelector: jest.fn(),
}));
jest.mock('../../services/basicswap', () => {
  const config = jest.requireActual('../../services/basicswap/config');
  return {
    applyConfig: jest.fn(),
    defaultConfig: config.defaultConfig,
    electrumUrlError: config.electrumUrlError,
    coinServers: config.coinServers,
    serverList: config.serverList,
    serverUrlError: config.serverUrlError,
    readConfig: jest.fn(),
  };
});

const shipped = (): MbsxConfig => defaultConfig();
const own = (): MbsxConfig => ({
  ...shipped(),
  bridge_pubkey: `02${'ab'.repeat(32)}`,
  bridge_host: 'ws://my.glue:9002',
});

describe('a certificate pin', () => {
  it('follows the swap server host it was saved for', () => {
    const saved = shipped();
    const pin = saved.bridge_cert_sha256;
    expect(pin).toBeDefined();

    const moved = editBridgeHost(saved, 'wss://my.glue:9002', saved);
    expect(moved.bridge_cert_sha256).toBeUndefined();
    const typing = editBridgeHost(moved, 'wss://glue.coreswaps.co', saved);
    expect(typing.bridge_cert_sha256).toBeUndefined();
    const back = editBridgeHost(typing, saved.bridge_host, saved);
    expect(back.bridge_cert_sha256).toBe(pin);
    expect(persisted(back)).toBe(persisted(saved));
    expect(
      editBridgeHost(moved, 'wss://', {...saved, bridge_host: ''})
        .bridge_cert_sha256,
    ).toBeUndefined();

    for (const sameHost of [
      'wss://GLUE.coreswaps.com:9003',
      'ws://glue.coreswaps.com:9002',
      'glue.coreswaps.com',
    ]) {
      expect(editBridgeHost(saved, sameHost, saved).bridge_cert_sha256).toBe(
        pin,
      );
    }

    const custom = {...own(), bridge_cert_sha256: undefined};
    const restored = editBridgeHost(
      shipped(),
      'wss://glue.coreswaps.com:9443',
      custom,
    );
    expect(restored.bridge_cert_sha256).toBe(pin);
    expect(
      editBridgeHost(restored, 'wss://other.glue:9002', custom)
        .bridge_cert_sha256,
    ).toBeUndefined();
    expect(
      editBridgeHost(restored, 'wss://my.glue:9002', custom).bridge_cert_sha256,
    ).toBeUndefined();
  });

  it("follows a server's host within its coin's saved servers", () => {
    const saved = shipped();
    const [pinned, other] = saved.coins.btc.electrumx;
    expect(pinned.cert_sha256).toBeDefined();
    const pinOf = (cfg: MbsxConfig, index = 0) =>
      cfg.coins.btc.electrumx[index].cert_sha256;

    const moved = editServer(
      saved,
      'btc',
      0,
      {url: 'ssl://electrum.example:50002'},
      saved,
    );
    expect(pinOf(moved)).toBeUndefined();
    const typing = editServer(
      moved,
      'btc',
      0,
      {url: 'ssl://electrum.bitar'},
      saved,
    );
    expect(pinOf(typing)).toBeUndefined();
    const back = editServer(typing, 'btc', 0, {url: pinned.url}, saved);
    expect(pinOf(back)).toBe(pinned.cert_sha256);
    expect(persisted(back)).toBe(persisted(saved));
    const mangled: MbsxConfig = JSON.parse(JSON.stringify(saved));
    mangled.coins.btc.electrumx[0].url = 'ssl://electrum.bitaroo.net';
    expect(
      pinOf(
        editServer(moved, 'btc', 0, {url: 'ssl://electrum.bitar'}, mangled),
      ),
    ).toBeUndefined();

    expect(
      pinOf(
        editServer(
          saved,
          'btc',
          0,
          {url: 'ssl://Electrum.Bitaroo.net:50003'},
          saved,
        ),
      ),
    ).toBe(pinned.cert_sha256);
    expect(pinOf(editServer(saved, 'btc', 0, {disabled: true}, saved))).toBe(
      pinned.cert_sha256,
    );
    expect(
      pinOf(editServer(saved, 'btc', 0, {url: other.url}, saved)),
    ).toBeUndefined();
    expect(
      pinOf(
        editServer(addServer(saved, 'btc'), 'btc', 2, {url: pinned.url}, saved),
        2,
      ),
    ).toBe(pinned.cert_sha256);
    expect(pinOf(editServer(saved, 'btc', 0, {url: pinned.url}, null))).toBe(
      pinned.cert_sha256,
    );
    expect(
      pinOf(editServer(moved, 'btc', 0, {url: pinned.url}, null)),
    ).toBeUndefined();
    expect(
      pinOf(
        editServer(
          saved,
          'btc',
          0,
          {url: saved.coins.part.electrumx[0].url},
          saved,
        ),
      ),
    ).toBeUndefined();
  });
});

describe('the swap server settings', () => {
  it('pass as shipped', () => {
    expect(draftProblem(shipped())).toBeNull();
  });

  it('refuse a malformed pubkey, address or port, but take another server', () => {
    const problem = (change: Partial<MbsxConfig>) =>
      draftProblem({...shipped(), ...change})?.message;
    expect(problem({bridge_pubkey: '02abc'})).toMatch('pubkey');
    expect(problem({bridge_pubkey: `04${'ab'.repeat(32)}`})).toMatch('pubkey');
    expect(problem({bridge_host: ''})).toMatch('is empty');
    expect(problem({bridge_host: 'https://my.glue:9002'})).toMatch(
      'must start wss:// or ws://',
    );
    expect(problem({bridge_port: NaN})).toMatch('port');
    expect(problem({bridge_port: 70000})).toMatch('port');
    expect(draftProblem({...own(), bridge_port: 9002})).toBeNull();
  });

  it('ask once before trusting another server, or an unencrypted one', async () => {
    (readConfig as jest.Mock).mockResolvedValue(shipped());
    expect(await draftWarnings(shipped(), persisted(shipped()))).toEqual([]);

    const warnings = await draftWarnings(own(), persisted(shipped()));
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toMatch('trusts');
    expect(warnings[1]).toMatch('unencrypted');

    (readConfig as jest.Mock).mockResolvedValue(own());
    expect(await draftWarnings(own(), persisted(own()))).toEqual([]);
  });

  it('checks and edits a Monero coin by its monerod list', () => {
    const withXmr = (urls?: string[]): MbsxConfig => {
      const config: MbsxConfig = JSON.parse(JSON.stringify(shipped()));
      config.coins.xmr.enabled = true;
      if (urls) {
        config.coins.xmr.monerod = urls.map(url => ({url}));
      }
      return config;
    };
    expect(draftProblem(withXmr())).toBeNull();
    expect(draftProblem(withXmr(['ssl://node.example:18089']))?.message).toBe(
      'Server url ssl://node.example:18089 for xmr must be http://host:port or https://host:port',
    );
    expect(draftProblem(withXmr(['']))?.message).toBe(
      'Empty server url for xmr',
    );

    const edited = editServer(
      withXmr(['https://node.example:18089']),
      'xmr',
      0,
      {disabled: true},
      null,
    );
    expect(edited.coins.xmr.monerod).toEqual([
      {url: 'https://node.example:18089', disabled: true},
    ]);
    expect(edited.coins.xmr.electrumx).toEqual([]);
    expect(addServer(edited, 'xmr').coins.xmr.monerod).toHaveLength(2);
    expect(removeServer(edited, 'xmr', 0).coins.xmr.monerod).toEqual([]);
  });

  it('asks once before a new plain http daemon on mainnet, but not an onion one', async () => {
    const withDaemon = (url: string): MbsxConfig => {
      const config: MbsxConfig = JSON.parse(JSON.stringify(shipped()));
      config.coins.xmr.enabled = true;
      config.coins.xmr.monerod?.push({url});
      return config;
    };
    (readConfig as jest.Mock).mockResolvedValue(shipped());
    expect(
      await draftWarnings(
        withDaemon('http://plain.example:18081'),
        persisted(shipped()),
      ),
    ).toEqual([
      expect.stringMatching(
        /^http:\/\/plain.example:18081 is reached over plain http:\/\//,
      ),
    ]);
    expect(
      await draftWarnings(
        withDaemon('http://abc.onion:18081'),
        persisted(shipped()),
      ),
    ).toEqual([]);
    expect(
      await draftWarnings(
        withDaemon('https://tls.example:18089'),
        persisted(shipped()),
      ),
    ).toEqual([]);
  });

  it('asks once before a new plain tcp server on mainnet', async () => {
    const withTcp = (): MbsxConfig => {
      const config: MbsxConfig = JSON.parse(JSON.stringify(shipped()));
      const coin = Object.values(config.coins).find(
        settings => settings.enabled === true,
      )!;
      coin.electrumx.push({url: 'tcp://plain.example:50001'});
      return config;
    };
    (readConfig as jest.Mock).mockResolvedValue(shipped());
    expect(await draftWarnings(withTcp(), persisted(shipped()))).toEqual([
      expect.stringMatching(
        /^tcp:\/\/plain.example:50001 is reached over plain tcp:\/\//,
      ),
    ]);
    expect(
      await draftWarnings(
        {...withTcp(), chain: 'regtest'},
        persisted(shipped()),
      ),
    ).toEqual([]);
    const withSsl: MbsxConfig = JSON.parse(JSON.stringify(withTcp()));
    Object.values(withSsl.coins).forEach(settings =>
      settings.electrumx.forEach(server => {
        server.url = server.url.replace('tcp://', 'ssl://');
      }),
    );
    expect(await draftWarnings(withSsl, persisted(shipped()))).toEqual([]);
    (readConfig as jest.Mock).mockResolvedValue(withTcp());
    expect(await draftWarnings(withTcp(), persisted(withTcp()))).toEqual([]);
  });
});
