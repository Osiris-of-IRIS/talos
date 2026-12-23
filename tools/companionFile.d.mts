import type { Plugin } from 'vite';

export interface CompanionFile {
  source: string;
  version: string;
  sha256: string;
}
export function bundleCompanion(): CompanionFile;
export function companionFilePlugin(file: CompanionFile): Plugin;
