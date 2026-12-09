import * as RNFS from '@dr.pogodin/react-native-fs';
import {getDocumentAsync} from 'expo-document-picker';
import {
  launchImageLibraryAsync,
  UIImagePickerPreferredAssetRepresentationMode,
} from 'expo-image-picker';

import {copyLndLog} from '../utils/lndLog';

export interface SupportFile {
  uri: string;
  name: string;
  type: string;
}

export function filePath(uri: string) {
  return uri.startsWith('file://') ? decodeURIComponent(uri.slice(7)) : uri;
}

export function supportAttachmentName(url: string) {
  const name = url.split(/[?#]/)[0].split('/').pop() || '';
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

export async function pickSupportFile(
  source: 'photo' | 'file',
): Promise<SupportFile | undefined> {
  if (source === 'photo') {
    const result = await launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
      preferredAssetRepresentationMode:
        UIImagePickerPreferredAssetRepresentationMode.Compatible,
    });
    if (result.canceled) return;
    const photo = result.assets[0];
    const filename = filePath(photo.uri).split('/').pop();
    return {
      uri: photo.uri,
      name: photo.fileName || filename || 'photo',
      type: photo.mimeType || 'application/octet-stream',
    };
  }

  const result = await getDocumentAsync({copyToCacheDirectory: true});
  if (result.canceled) return;
  const file = result.assets[0];
  return {
    uri: file.uri,
    name: file.name,
    type: file.mimeType || 'application/octet-stream',
  };
}

export async function prepareSupportLog(): Promise<SupportFile> {
  const path = await copyLndLog();
  return {uri: `file://${path}`, name: 'nexus-lnd-log.txt', type: 'text/plain'};
}

export function discardSupportFile(file: SupportFile | undefined) {
  if (!file) return;
  const path = filePath(file.uri);
  if (path.startsWith(`${RNFS.CachesDirectoryPath}/`)) {
    return RNFS.unlink(path).catch(() => {});
  }
}
