import * as RNFS from '@dr.pogodin/react-native-fs';

import fetchParsed from './fetch';
import {routeNexusApiUrl} from './networkRouting';

type TorSpec = typeof import('react-native-nitro-tor').Tor;
type TorState = import('react-native-nitro-tor').TorStatus['state'];

const TOR_SOCKS_PORT = 9150;

// cache the loaded module result (null means "not available")
let cachedTor: TorSpec | null | undefined;

// lazily load the nitro-tor module
export const getTor = async (): Promise<TorSpec | null> => {
  if (cachedTor !== undefined) {
    return cachedTor;
  }
  try {
    const mod = await import('react-native-nitro-tor');
    return (cachedTor = mod.Tor);
  } catch {
    return (cachedTor = null);
  }
};

// NOTE: takes 30 to 60 seconds to start for the first time
export const startTor = async () => {
  const Tor = await getTor();

  if (!Tor) {
    console.log('NitroTor unavailable');
    return false;
  }

  try {
    // NOTE: ensure directory already exists, otherwise tor won't start
    const torDataDir = `${RNFS.DocumentDirectoryPath}/tor_data`;
    await RNFS.mkdir(torDataDir).catch(err => {
      if (__DEV__) {
        console.error('Failed to create tor data directory:', err);
      }
    });

    await Tor.daemon.start({
      dataDirectory: torDataDir,
      socksPort: TOR_SOCKS_PORT,
      bootstrapTimeoutMs: 300000,
    });
    if (__DEV__) {
      console.log('Tor initialized successfully');
    }
    return true;
  } catch (error) {
    console.error('Error starting Tor:', error);
    return false;
  }
};

export const stopTor = async () => {
  const Tor = await getTor();

  if (!Tor) {
    return false;
  }

  try {
    await Tor.daemon.stop();
    if (__DEV__) {
      console.log('Tor stopped successfully');
    }
    return true;
  } catch (error) {
    console.error('Error stopping Tor:', error);
    return false;
  }
};

// null when Tor is unavailable or its status could not be read
export const checkTorStatus = async (): Promise<TorState | null> => {
  const Tor = await getTor();

  if (!Tor) {
    return null;
  }

  try {
    const status = await Tor.daemon.getStatus();
    if (__DEV__) {
      console.log(`Current Tor service status: ${status.state}`);
    }
    return status.state;
  } catch (error) {
    console.error('Error checking Tor status:', error);
    return null;
  }
};

export const isTorReady = async () => {
  const Tor = await getTor();

  if (!Tor) {
    return false;
  }

  try {
    const status = await Tor.daemon.getStatus();
    if (__DEV__) {
      console.log(`Current Tor service status: ${status.state}`);
    }
    return status.state === 'running';
  } catch (error) {
    console.error('Error checking if Tor is ready:', error);
    return false;
  }
};

const fetchResolveWithTor = (
  url: string,
  fetchOptions: {[key: string]: any},
) => {
  return new Promise<any>(async (resolve, reject) => {
    try {
      const Tor = await getTor();

      if (!Tor) {
        throw new Error('Tor unavailable on device.');
      }

      // HTTP error statuses resolve; transport failures reject with TorError
      const isPost = fetchOptions.method === 'POST';
      const torResponse = await Tor.http.request({
        url: routeNexusApiUrl(url),
        method: isPost ? 'POST' : 'GET',
        headers: fetchOptions.headers || {},
        body: isPost ? fetchOptions.body || '' : undefined,
        timeoutMs: 30000,
      });
      if (torResponse.statusCode < 200 || torResponse.statusCode >= 300) {
        console.warn('Tor request failed with status:', torResponse.statusCode);
        throw new Error(
          `Tor request failed with status ${torResponse.statusCode}`,
        );
      }
      if (__DEV__) {
        console.log('Tor request passed successfully');
      }
      try {
        resolve(JSON.parse(torResponse.body));
      } catch {
        resolve(torResponse.body);
      }
    } catch (error) {
      reject(error);
    }
  });
};

export const fetchResolve = (
  url: string,
  fetchOptions: {[key: string]: any},
  useTor: boolean,
) => {
  return new Promise<any>(async (resolve, reject) => {
    try {
      if (useTor && (await isTorReady())) {
        try {
          const data = await fetchResolveWithTor(url, fetchOptions);
          resolve(data);
          return; // NOTE: exit if Tor request is successful
        } catch (torError) {
          console.warn(
            'Tor request failed, falling back to regular fetch:',
            torError,
          );
          // NOTE: proceed to fallback
        }
      }
      // NOTE: fallback to regular fetch if Tor is not used, not ready, or failed
      const data = await fetchParsed(url, fetchOptions);
      resolve(data);
    } catch (error) {
      reject(error);
    }
  });
};
