import type { Plugin } from 'vite';

export interface CompanionFile {
  source: string;
  sha256: string;
}
export function bundleCompanion(version: string): CompanionFile;
export function companionFilePlugin(file: CompanionFile): Plugin;
