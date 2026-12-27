interface OtherLibrary {
  publisher: string;
  source: string;
  rawBase: string;
  license: string;
  files: [path: string, title: string][];
}
export const OTHER_LIBRARIES: Record<'nist' | 'ism', OtherLibrary>;
export function rawAddress(library: Pick<OtherLibrary, 'rawBase'>, path: string): string;
export function otherLibraryEntry(input: { path: string; title: string; publisher: string; text: string; sha: string; details: (doc: unknown) => object }): Record<string, unknown>;
