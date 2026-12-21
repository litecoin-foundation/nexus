import AsyncStorage from '@react-native-async-storage/async-storage';
import * as RNFS from '@dr.pogodin/react-native-fs';
import * as Application from 'expo-application';
import * as SecureStore from 'expo-secure-store';
import {Platform} from 'react-native';
import {getSystemVersion} from 'react-native-device-info';
import {getCountry} from 'react-native-localize';
import {fetchRaw} from '../utils/fetch';

import {
  filePath,
  supportAttachmentName,
  type SupportFile,
} from './supportAttachments';

const HOST = 'https://support.nexuswallet.com';
const PORTAL = `${HOST}/hc/nexus-help-center`;
const WEBSITE_TOKEN = 'SH4YF5fA3sHFqhHvKt23aQzz';
const SIGN_URL = 'https://api.nexuswallet.com/api/support/sign';
const LEGACY_TOKEN_KEY = 'cwCookie';
const DEFAULT_UPLOAD_LIMIT_MB = 40;
const MESSAGE_AFTER_LIMIT = 100;
export const SUPPORT_LOG_DECLINED =
  'The user declined to share their LND logs.';
const sessionKey = (identifier: string) => `nexus.support.${identifier}`;

export async function clearSupportSession(identifier?: string) {
  await Promise.all([
    identifier && SecureStore.deleteItemAsync(sessionKey(identifier)),
    AsyncStorage.removeItem(LEGACY_TOKEN_KEY),
  ]);
}

export interface SupportArticle {
  id: number;
  title: string;
  content: string;
}

export interface SupportMessage {
  id: number;
  content: string | null;
  message_type: number;
  created_at: number;
  private?: boolean;
  content_attributes?: {in_reply_to?: number | null};
  attachments?: {
    id: number;
    data_url?: string;
    thumb_url?: string;
    file_type: string;
    file_size?: number;
  }[];
  sender?: {name?: string; type?: string};
}

export interface SupportSession {
  identifier: string;
  hash: string;
  token: string;
  uploadLimitMB: number;
  allowMessagesAfterResolved: boolean;
  attributes: ReturnType<typeof deviceAttributes>;
}

export function supportLogResponse(message: SupportMessage) {
  if (message.message_type !== 0 || !message.content_attributes?.in_reply_to)
    return;
  if (message.content === SUPPORT_LOG_DECLINED) return 'declined';
  if (message.attachments?.length) return 'shared';
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH';
  body?: object;
  token?: string;
  uploading?: boolean;
}

export class SupportFileError extends Error {
  constructor(readonly reason: 'too_large' | 'rejected') {
    super(reason);
  }
}

export class SupportDeliveryUnconfirmedError extends Error {
  constructor(readonly after: number) {
    super('Missing message confirmation');
  }
}

export class SupportConversationClosedError extends Error {
  constructor() {
    super('This support conversation is closed to replies');
  }
}

class SupportRequestError extends Error {
  constructor(readonly status: number) {
    super(`Support request failed (${status})`);
  }
}

async function request<T>(
  url: string,
  {method = 'GET', body, token, uploading = false}: RequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = {Accept: 'application/json'};
  const multipart = body instanceof FormData;
  if (body && !multipart) headers['Content-Type'] = 'application/json';
  if (token) headers['X-Auth-Token'] = token;
  const timeoutMs = uploading ? 120000 : 30000;
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const response = await fetchRaw(url, {
      method,
      headers,
      body: multipart ? body : body && JSON.stringify(body),
      signal: abort.signal,
    });
    if (uploading && response.status === 413)
      throw new SupportFileError('too_large');
    if (uploading && response.status === 422)
      throw new SupportFileError('rejected');
    if (!response.ok) throw new SupportRequestError(response.status);
    const text = await response.text();
    return JSON.parse(text || 'null');
  } finally {
    clearTimeout(timeout);
  }
}

export async function listSupportArticles(language: string) {
  const locale = language.split(/[-_]/)[0].toLowerCase() || 'en';
  const load = async (lang: string) => {
    const data = await request<{payload: SupportArticle[]}>(
      `${PORTAL}/${encodeURIComponent(lang)}/articles.json`,
    );
    if (!Array.isArray(data.payload)) throw new Error('Invalid article list');
    return data.payload;
  };
  const articles = await load(locale);
  return articles.length || locale === 'en' ? articles : load('en');
}

function deviceAttributes(identifier: string, language: string) {
  return {
    nexus_user_id: identifier,
    nexusversion: Application.nativeApplicationVersion,
    app_build: Application.nativeBuildVersion,
    device: Platform.OS,
    osversion: getSystemVersion(),
    country: getCountry(),
    app_language: language,
  };
}

function widgetUrl(path: string, query = '') {
  return `${HOST}/api/v1/widget/${path}?website_token=${WEBSITE_TOKEN}${query}`;
}

async function ownsLegacyContact(identifier: string, token: string) {
  try {
    const contact = await request<{identifier: string | null}>(
      widgetUrl('contact'),
      {token},
    );
    return contact.identifier === identifier;
  } catch (error) {
    // An expired widget token has no contact. The signer can restore the thread.
    if (
      error instanceof SupportRequestError &&
      (error.status === 401 || error.status === 404)
    )
      return false;
    throw error;
  }
}

export function isValidSupportEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export async function identifySupportContact(
  session: SupportSession,
  profile?: {name: string; email: string},
) {
  const {identifier, hash, token} = session;
  const result = await request<{
    id: number;
    has_email: boolean;
    has_name: boolean;
    widget_auth_token?: string;
  }>(widgetUrl('contact/set_user'), {
    method: 'PATCH',
    body: {
      identifier,
      identifier_hash: hash,
      custom_attributes: session.attributes,
      ...profile,
    },
    token,
  });
  if (!result.id) throw new Error('Unable to identify support contact');
  const verified = {...session, token: result.widget_auth_token || token};
  await SecureStore.setItemAsync(sessionKey(identifier), verified.token, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return {session: verified, hasProfile: result.has_email && result.has_name};
}

// A signed contact can resume verified conversations in this inbox on another
// installation. A legacy WebView cookie alone is never proof of ownership.
export async function openSupportChat(identifier: string, language: string) {
  if (!identifier) throw new Error('Missing wallet identity');
  const {hash} = await request<{hash: string}>(SIGN_URL, {
    method: 'POST',
    body: {identifier},
  });
  if (!hash) throw new Error('Missing support signature');
  const storedToken = await SecureStore.getItemAsync(sessionKey(identifier));
  const config = await request<{
    website_channel_config: {
      auth_token: string;
      allow_messages_after_resolved?: boolean;
    };
    global_config?: {MAXIMUM_FILE_UPLOAD_SIZE?: number | string};
  }>(widgetUrl('config'), {
    method: 'POST',
    token: storedToken ?? undefined,
  });
  const channel = config.website_channel_config;
  const token = channel?.auth_token;
  if (!token) throw new Error('Missing support session');
  const uploadLimit = Number(config.global_config?.MAXIMUM_FILE_UPLOAD_SIZE);
  let {session, hasProfile} = await identifySupportContact({
    identifier,
    hash,
    token,
    uploadLimitMB:
      Number.isFinite(uploadLimit) && uploadLimit > 0
        ? uploadLimit
        : DEFAULT_UPLOAD_LIMIT_MB,
    allowMessagesAfterResolved: channel.allow_messages_after_resolved !== false,
    attributes: deviceAttributes(identifier, language),
  });
  let conversation = await getSupportConversation(session);
  const legacyToken = await AsyncStorage.getItem(LEGACY_TOKEN_KEY);
  // Only an older unverified thread needs its original WebView session.
  if (
    !conversation?.id &&
    legacyToken &&
    (await ownsLegacyContact(identifier, legacyToken))
  ) {
    ({session, hasProfile} = await identifySupportContact({
      ...session,
      token: legacyToken,
    }));
    conversation = await getSupportConversation(session);
  }
  if (legacyToken) await AsyncStorage.removeItem(LEGACY_TOKEN_KEY);
  const needsFirstMessage = !conversation?.id;
  return {
    session,
    needsProfile: needsFirstMessage || !hasProfile,
    needsFirstMessage,
    resolved: conversation?.status === 'resolved',
  };
}

export function getSupportConversation(session: SupportSession) {
  return request<{id?: number; status?: string} | null>(
    widgetUrl('conversations'),
    {token: session.token},
  );
}

export async function getSupportMessages(
  session: SupportSession,
  cursor?: {before: number} | {after: number},
) {
  let query = '';
  if (cursor)
    query =
      'before' in cursor
        ? `&before=${cursor.before}`
        : `&after=${cursor.after}`;
  const response = await request<{payload: SupportMessage[]}>(
    widgetUrl('messages', query),
    {token: session.token},
  );
  if (!Array.isArray(response.payload))
    throw new Error('Invalid message history');
  return response.payload;
}

async function findSupportMessage(
  session: SupportSession,
  after: number,
  matches: (message: SupportMessage) => boolean,
) {
  let cursor = after;
  while (true) {
    const page = await getSupportMessages(session, {after: cursor});
    const match = page.find(matches);
    if (match || page.length < MESSAGE_AFTER_LIMIT) return match;
    const next = Math.max(...page.map(message => message.id));
    if (next <= cursor) throw new Error('Invalid support message cursor');
    cursor = next;
  }
}

export async function sendSupportMessage(
  session: SupportSession,
  content: string,
  {
    file,
    replyTo,
    retryAfter,
  }: {file?: SupportFile; replyTo?: number; retryAfter?: number} = {},
) {
  const fileSize = file
    ? Number((await RNFS.stat(filePath(file.uri))).size)
    : 0;
  if (fileSize > session.uploadLimitMB * 1024 * 1024)
    throw new SupportFileError('too_large');

  // Widget echo IDs aren't persisted. Take a history cursor for a new send,
  // or use the agent's request ID as the cursor for a log reply.
  const after =
    replyTo ??
    retryAfter ??
    Math.max(0, ...(await getSupportMessages(session)).map(item => item.id));
  const findDelivery = () =>
    findSupportMessage(session, after, item => {
      if (item.message_type !== 0) return false;
      if (replyTo !== undefined)
        return (
          item.content_attributes?.in_reply_to === replyTo &&
          !!supportLogResponse(item)
        );
      if (
        (item.content ?? '') !== content ||
        item.content_attributes?.in_reply_to
      )
        return false;
      if (!file) return !item.attachments?.length;
      const attachment = item.attachments?.[0];
      return (
        item.attachments?.length === 1 &&
        attachment?.file_size === fileSize &&
        !!attachment.data_url &&
        supportAttachmentName(attachment.data_url) === file.name
      );
    });

  if (retryAfter !== undefined || replyTo !== undefined) {
    const delivered = await findDelivery();
    if (delivered) return delivered;
  }

  const message = {
    content,
    timestamp: new Date().toISOString(),
    ...(replyTo === undefined ? {} : {reply_to: replyTo}),
  };
  let body: object = {message, custom_attributes: session.attributes};
  if (file) {
    const form = new FormData();
    for (const [key, value] of Object.entries(message))
      form.append(`message[${key}]`, String(value));
    for (const [key, value] of Object.entries(session.attributes)) {
      if (value != null) form.append(`custom_attributes[${key}]`, value);
    }
    form.append('message[attachments][]', file);
    body = form;
  }
  try {
    const sent = await request<SupportMessage>(widgetUrl('messages'), {
      method: 'POST',
      body,
      token: session.token,
      uploading: !!file,
    });
    if (sent?.id && (!file || sent.attachments?.length)) return sent;
  } catch (failure) {
    if (failure instanceof SupportFileError) throw failure;
    if (failure instanceof SupportRequestError) {
      if (failure.status === 403) {
        const conversation = await getSupportConversation(session).catch(
          () => null,
        );
        if (conversation?.status === 'resolved')
          throw new SupportConversationClosedError();
      }
      if (failure.status < 500 && failure.status !== 408) throw failure;
    }
  }
  // A failed POST may still have reached Chatwoot. Refresh once and leave any
  // further send to an explicit retry, which checks history again.
  const delivered = await findDelivery().catch(() => undefined);
  if (delivered) return delivered;
  throw new SupportDeliveryUnconfirmedError(after);
}

export function markSupportRead(session: SupportSession) {
  return request<void>(widgetUrl('conversations/update_last_seen'), {
    token: session.token,
    method: 'POST',
  });
}
