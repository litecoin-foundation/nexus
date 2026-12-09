import AsyncStorage from '@react-native-async-storage/async-storage';
import * as RNFS from '@dr.pogodin/react-native-fs';
import * as SecureStore from 'expo-secure-store';
import * as DocumentPicker from 'expo-document-picker';
import * as PhotoPicker from 'expo-image-picker';
import {Platform} from 'react-native';
import {
  getSupportMessages,
  identifySupportContact,
  listSupportArticles,
  openSupportChat,
  sendSupportMessage,
  SUPPORT_LOG_DECLINED,
  SupportConversationClosedError,
  SupportDeliveryUnconfirmedError,
} from './support';
import {
  discardSupportFile,
  pickSupportFile,
  prepareSupportLog,
} from './supportAttachments';

jest.mock('uuid', () => ({v4: () => 'test-id'}));
jest.mock('@dr.pogodin/react-native-fs', () => ({
  CachesDirectoryPath: '/cache',
  DocumentDirectoryPath: '/documents',
  stat: jest.fn(),
  copyFile: jest.fn(),
  unlink: jest.fn(() => Promise.resolve()),
}));
jest.mock('expo-document-picker', () => ({getDocumentAsync: jest.fn()}));
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(),
  UIImagePickerPreferredAssetRepresentationMode: {Compatible: 'compatible'},
}));
const http = jest.fn();
const originalFetch = global.fetch;
const originalFormData = FormData;
const wallet = 'wallet-a';
const attributes = {
  nexus_user_id: wallet,
  nexusversion: '1.0.0',
  app_build: '1',
  device: 'ios' as const,
  osversion: '15.0',
  country: 'US',
  app_language: 'en',
};
const fileSession = {
  identifier: wallet,
  hash: 'signature',
  token: 'token',
  uploadLimitMB: 40,
  allowMessagesAfterResolved: true,
  attributes,
};
const config = (token: string) => ({
  website_channel_config: {auth_token: token},
  contact: {has_name: true, has_email: false},
});
const identified = {id: 23, has_name: true, has_email: true};
const reply = (data: unknown, status = 200) =>
  http.mockResolvedValueOnce({
    ok: status === 200,
    status,
    text: async () => JSON.stringify(data),
  });

beforeAll(() => {
  // Node's web FormData stringifies React Native's {uri, name, type} file part.
  Object.assign(global, {
    FormData: jest.requireActual('react-native/Libraries/Network/FormData')
      .default,
  });
});
beforeEach(async () => {
  jest.clearAllMocks();
  http.mockReset();
  global.fetch = http;
  await AsyncStorage.clear();
  jest.mocked(SecureStore.getItemAsync).mockResolvedValue(null);
});
afterAll(() => {
  global.fetch = originalFetch;
  Object.assign(global, {FormData: originalFormData});
});

it('reads the localized public Chatwoot article feed and falls back to English when empty', async () => {
  reply({payload: []});
  const article = {
    id: 14,
    title: 'Receiving Litecoin',
    content: '**Open Receive**',
  };
  reply({payload: [article]});
  expect(await listSupportArticles('fr-CA')).toEqual([article]);
  expect(http.mock.calls.map(([url]) => url)).toEqual(
    ['fr', 'en'].map(
      lang =>
        `https://support.nexuswallet.com/hc/nexus-help-center/${lang}/articles.json`,
    ),
  );
  expect(
    http.mock.calls.every(
      ([, options]) =>
        options.method === 'GET' && !options.headers['X-Auth-Token'],
    ),
  ).toBe(true);
});

it('uses the signed wallet identity, collects details before the first message, and sends device metadata', async () => {
  reply({hash: 'signature'});
  reply(config('new-token'));
  reply({...identified, has_email: false});
  reply({});
  const {session, needsProfile, needsFirstMessage} = await openSupportChat(
    wallet,
    'en',
  );
  expect(needsProfile).toBe(true);
  expect(needsFirstMessage).toBe(true);
  expect(http.mock.calls[0][0]).toBe(
    'https://api.nexuswallet.com/api/support/sign',
  );
  expect(JSON.parse(http.mock.calls[2][1].body)).toEqual({
    identifier: wallet,
    identifier_hash: 'signature',
    custom_attributes: attributes,
  });
  expect(
    http.mock.calls.filter(([url]) => url.includes('/messages')),
  ).toHaveLength(0);
  reply({...identified, widget_auth_token: 'verified-token'});
  const verified = await identifySupportContact(session, {
    name: 'Alex',
    email: 'alex@example.test',
  });
  expect(JSON.parse(http.mock.calls[4][1].body)).toEqual({
    identifier: wallet,
    identifier_hash: 'signature',
    custom_attributes: attributes,
    name: 'Alex',
    email: 'alex@example.test',
  });
  reply({payload: []});
  reply({
    id: 1,
    conversation_id: 7,
    message_type: 0,
    content: 'Hello',
    created_at: 1000,
  });
  await sendSupportMessage(verified.session, 'Hello');
  const [url, options] = http.mock.lastCall!;
  expect(url).toContain('/widget/messages?');
  expect(options.headers['X-Auth-Token']).toBe('verified-token');
  expect(JSON.parse(options.body)).toMatchObject({
    message: {content: 'Hello'},
    custom_attributes: attributes,
  });
});

it('identifies Android and reads the instance upload limit', async () => {
  const os = jest.replaceProperty(Platform, 'OS', 'android');
  try {
    reply({hash: 'signature'});
    reply({...config('token'), global_config: {MAXIMUM_FILE_UPLOAD_SIZE: '8'}});
    reply(identified);
    reply({id: 1});
    const connection = await openSupportChat(wallet, 'en');
    expect(connection.session.attributes.device).toBe('android');
    expect(connection.session.uploadLimitMB).toBe(8);
  } finally {
    os.restore();
  }
});

const file = {
  uri: 'file:///cache/proof%201.png',
  name: 'proof 1.png',
  type: 'image/png',
};
const receipt = {id: 22, attachments: [{id: 8, file_type: 'image'}]};
function fileSize(size: number) {
  jest
    .mocked(RNFS.stat)
    .mockResolvedValue({size} as Awaited<ReturnType<typeof RNFS.stat>>);
}

it('uses the system pickers, accepts cancellation and cleans up only cache copies', async () => {
  jest
    .mocked(PhotoPicker.launchImageLibraryAsync)
    .mockResolvedValue({canceled: true, assets: null});
  await expect(pickSupportFile('photo')).resolves.toBeUndefined();
  jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValue({
    canceled: false,
    assets: [
      {
        uri: 'file:///cache/doc.pdf',
        name: 'receipt.pdf',
        mimeType: 'application/pdf',
        lastModified: 0,
      },
    ],
  });
  const picked = await pickSupportFile('file');
  expect(picked).toEqual({
    uri: 'file:///cache/doc.pdf',
    name: 'receipt.pdf',
    type: 'application/pdf',
  });
  expect(DocumentPicker.getDocumentAsync).toHaveBeenCalledWith({
    copyToCacheDirectory: true,
  });
  await discardSupportFile(picked);
  await discardSupportFile({...file, uri: 'file:///documents/original.png'});
  expect(RNFS.unlink).toHaveBeenCalledTimes(1);
  expect(RNFS.unlink).toHaveBeenCalledWith('/cache/doc.pdf');
});

it('sends a cache snapshot of the same LND log exported by About', async () => {
  const log = await prepareSupportLog();
  expect(RNFS.copyFile).toHaveBeenCalledWith(
    '/documents/lndltc/logs/litecoin/mainnet/lnd.log',
    '/cache/nexus_logs_test-id.txt',
  );
  expect(log).toEqual({
    uri: 'file:///cache/nexus_logs_test-id.txt',
    name: 'nexus-lnd-log.txt',
    type: 'text/plain',
  });
  await discardSupportFile(log);
  expect(RNFS.unlink).toHaveBeenCalledWith('/cache/nexus_logs_test-id.txt');
});

it('sends native multipart files, captions and the same device attributes as text', async () => {
  fileSize(12);
  reply({payload: []});
  reply(receipt);
  await expect(
    sendSupportMessage(fileSession, 'Screenshot', {file}),
  ).resolves.toEqual(receipt);
  expect(RNFS.stat).toHaveBeenCalledWith('/cache/proof 1.png');
  const [, options] = http.mock.lastCall!;
  expect(options.headers['X-Auth-Token']).toBe('token');
  expect(options.body.getAll('message[attachments][]')).toEqual([file]);
  expect(options.body.getAll('message[content]')).toEqual(['Screenshot']);
  expect(options.body.getAll('custom_attributes[nexusversion]')).toEqual([
    '1.0.0',
  ]);
});

const logFile = {
  uri: 'file:///cache/log.txt',
  type: 'text/plain',
  name: 'nexus-lnd-log.txt',
};

it('sends logs as multipart replies and requires an attachment receipt', async () => {
  fileSize(12);
  reply({payload: []});
  reply(receipt);
  await sendSupportMessage(fileSession, '', {
    file: logFile,
    replyTo: 9,
  });
  const [, options] = http.mock.lastCall!;
  expect(options.headers['Content-Type']).toBeUndefined();
  expect(options.body.getAll('message[attachments][]')).toEqual([logFile]);
  expect(options.body.getAll('message[reply_to]')).toEqual(['9']);
  reply({payload: []});
  reply({id: 23});
  reply({payload: []});
  await expect(
    sendSupportMessage(fileSession, '', {file: logFile, replyTo: 10}),
  ).rejects.toThrow('confirmation');
});

it('checks file size before uploading', async () => {
  fileSize(41 * 1024 * 1024);
  await expect(
    sendSupportMessage(fileSession, '', {file}),
  ).rejects.toMatchObject({reason: 'too_large'});
  expect(http).not.toHaveBeenCalled();
});

it.each([true, false])(
  'checks ownership of the legacy token only when signed history is missing (match %s)',
  async matches => {
    await AsyncStorage.setItem('cwCookie', 'old-cookie');
    reply({hash: 'signature'});
    reply(config('fresh-token'));
    reply(identified);
    reply({});
    reply({identifier: matches ? wallet : 'other-wallet'});
    if (matches) {
      reply({...identified, widget_auth_token: 'migrated-token'});
      reply({id: 8, status: 'resolved'});
    }
    const {session, needsFirstMessage} = await openSupportChat(wallet, 'fr');
    expect(session.token).toBe(matches ? 'migrated-token' : 'fresh-token');
    expect(needsFirstMessage).toBe(!matches);
    expect(http.mock.calls[1][1].headers['X-Auth-Token']).toBeUndefined();
    expect(http.mock.calls[4][0]).toContain('/widget/contact?');
    expect(http.mock.calls[4][1].headers['X-Auth-Token']).toBe('old-cookie');
    expect(
      http.mock.calls.filter(([url]) => url.includes('/contact/set_user')),
    ).toHaveLength(matches ? 2 : 1);
    expect(await AsyncStorage.getItem('cwCookie')).toBeNull();
    reply({payload: [{id: 20}]});
    await expect(getSupportMessages(session, {before: 21})).resolves.toEqual([
      {id: 20},
    ]);
    expect(http.mock.lastCall?.[0]).toContain('&before=21');
  },
);

it('resumes verified history by signed identity and discards the legacy cookie', async () => {
  await AsyncStorage.setItem('cwCookie', 'old-cookie');
  reply({hash: 'signature'});
  reply({
    website_channel_config: {
      auth_token: 'fresh-token',
      allow_messages_after_resolved: false,
    },
  });
  reply({...identified, widget_auth_token: 'verified-token'});
  reply({id: 8, status: 'resolved'});

  const {session, needsProfile, resolved} = await openSupportChat(wallet, 'en');
  expect(session.token).toBe('verified-token');
  expect(session.allowMessagesAfterResolved).toBe(false);
  expect(needsProfile).toBe(false);
  expect(resolved).toBe(true);
  expect(http).toHaveBeenCalledTimes(4);
  expect(await AsyncStorage.getItem('cwCookie')).toBeNull();
  expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
    `nexus.support.${wallet}`,
    'verified-token',
    expect.anything(),
  );
});

const textMessage = {
  id: 20,
  message_type: 0,
  content: 'Hello',
  created_at: 1000,
};

it('reconciles a lost text acknowledgement against messages after the send cursor', async () => {
  reply({payload: [textMessage]});
  http.mockRejectedValueOnce(new Error('lost response'));
  const delivered = {...textMessage, id: 21};
  reply({payload: [{...textMessage, message_type: 1, id: 22}, delivered]});

  await expect(sendSupportMessage(fileSession, 'Hello')).resolves.toEqual(
    delivered,
  );
  expect(http.mock.calls[2][0]).toContain('&after=20');
  expect(http.mock.calls.map(([, options]) => options.method)).toEqual([
    'GET',
    'POST',
    'GET',
  ]);
});

it('checks an unconfirmed send again before retrying it', async () => {
  reply({payload: [textMessage]});
  http.mockRejectedValueOnce(new Error('lost response'));
  reply({payload: []});
  await expect(sendSupportMessage(fileSession, 'Hello')).rejects.toEqual(
    new SupportDeliveryUnconfirmedError(20),
  );

  const delivered = {...textMessage, id: 21};
  reply({payload: [delivered]});
  await expect(
    sendSupportMessage(fileSession, 'Hello', {retryAfter: 20}),
  ).resolves.toEqual(delivered);
  expect(
    http.mock.calls.filter(([, options]) => options.method === 'POST'),
  ).toHaveLength(1);
});

it('recognizes a delivered attachment by its filename and size', async () => {
  fileSize(12);
  reply({payload: []});
  reply({}, 502);
  const delivered = {
    ...textMessage,
    content: 'Screenshot',
    attachments: [
      {
        ...receipt.attachments[0],
        file_size: 12,
        data_url: 'https://support.nexuswallet.com/files/proof%201.png',
      },
    ],
  };
  reply({payload: [delivered]});
  await expect(
    sendSupportMessage(fileSession, 'Screenshot', {file}),
  ).resolves.toEqual(delivered);
});

it('checks for either response before posting another reply to a log request', async () => {
  const delivered = {
    ...textMessage,
    content: null,
    content_attributes: {in_reply_to: 9},
    attachments: receipt.attachments,
  };
  reply({payload: [delivered]});
  await expect(
    sendSupportMessage(fileSession, SUPPORT_LOG_DECLINED, {replyTo: 9}),
  ).resolves.toEqual(delivered);
  expect(http.mock.calls[0][0]).toContain('&after=9');
  expect(http.mock.calls[0][1].method).toBe('GET');
  expect(http).toHaveBeenCalledTimes(1);
});

it('recognizes a resolved chat that refuses replies without creating a conversation', async () => {
  reply({payload: [textMessage]});
  reply({error: 'Conversation is resolved'}, 403);
  reply({id: 8, status: 'resolved'});

  await expect(sendSupportMessage(fileSession, 'Hello')).rejects.toBeInstanceOf(
    SupportConversationClosedError,
  );
  expect(http.mock.calls[2][0]).toContain('/widget/conversations?');
  expect(http.mock.calls[2][1].method).toBe('GET');
});

it('stops before reading history when signed identification fails', async () => {
  reply({hash: 'invalid'});
  reply(config('token'));
  reply({error: 'HMAC failed'}, 401);
  await expect(openSupportChat(wallet, 'en')).rejects.toThrow('401');
  expect(http).toHaveBeenCalledTimes(3);
  expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
});
