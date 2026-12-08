import { File } from 'expo-file-system';

// The bytes of a local file (e.g. a photo from the image picker). Uploads send
// an ArrayBuffer: React Native's Blob and FormData uploads can arrive empty.
export function readFileBytes(uri: string): Promise<ArrayBuffer> {
  return new File(uri).arrayBuffer();
}
