import { Capacitor, registerPlugin } from '@capacitor/core';

export const isAndroidApp = Capacitor.getPlatform() === 'android';
const Gallery = registerPlugin<{ savePng(options: { filename: string; data: string }): Promise<void> }>('ScoreGallery');

export async function shareAndroid(text: string, url?: string, files?: string[]) {
  const { Share } = await import('@capacitor/share');
  await Share.share({ title: 'NEVER PRESS', text, url, files });
}

export async function prepareAndroidScore(filename: string, data: string) {
  const { Directory, Filesystem } = await import('@capacitor/filesystem');
  const { uri } = await Filesystem.writeFile({ path: filename, directory: Directory.Cache, data });
  const saved = await Gallery.savePng({ filename, data }).then(() => true, () => false);
  return { uri, saved };
}

export async function exportAndroid(filename: string, data: string) {
  const { Directory, Encoding, Filesystem } = await import('@capacitor/filesystem');
  const { Share } = await import('@capacitor/share');
  const { uri } = await Filesystem.writeFile({
    path: filename,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
    data,
  });
  await Share.share({ title: 'NEVER PRESS 테스트 기록', files: [uri] });
}
