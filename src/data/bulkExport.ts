/**
 * Bulk zip-bundle download for a selected set of OSCAL artifacts (ADR-0027) — realizes the
 * "export bundle (zip or JSON manifest) of the whole workspace" ADR-0004 already planned but
 * never implemented; `fflate` was installed for this from the start but had no caller until now.
 * Pure zip-building logic is separated from the DOM download trigger for testability, mirroring
 * `fileIo.ts`'s `serializeArtifact`/`downloadArtifact` split.
 */
import { zipSync, strToU8 } from 'fflate';
import { serializeArtifact, defaultFilename } from './fileIo';
import { serializeAssetsCsv, serializeAssetWorkspaceJson, type Asset, type AssetType } from '@/models/asset';
import type { StoredArtifact } from './db';

export interface BuildZipResult {
  /** `null` for an empty batch — caller should not trigger a download. */
  zipBytes: Uint8Array<ArrayBuffer> | null;
}

export interface BuildZipOptions {
  /** Records exported as drafts (not compliant, ADR-0040): their entry gets the `-draft` suffix. */
  draftUuids?: ReadonlySet<string>;
}

/**
 * Build a zip of every record in the batch. Nothing is skipped any more: a record without a valid
 * creator is a draft like any other non-compliant one (PO decision 2026-12-05, ADR-0019/0040
 * amendments); the caller asked the user about drafts first (`useBulkExportDownload`).
 */
export function buildArtifactsZip(records: StoredArtifact[], options: BuildZipOptions = {}): BuildZipResult {
  const files: Record<string, Uint8Array> = {};
  const usedNames = new Set<string>();

  for (const record of records) {
    let filename = defaultFilename(record, { draft: options.draftUuids?.has(record.uuid) ?? false });
    // defaultFilename already includes a uuid8 suffix, making collisions effectively impossible —
    // guard anyway rather than silently letting one entry clobber another in the rare case it happens.
    if (usedNames.has(filename)) {
      filename = `${record.uuid}-${filename}`;
    }
    usedNames.add(filename);
    files[filename] = strToU8(serializeArtifact(record));
  }

  if (Object.keys(files).length === 0) {
    return { zipBytes: null };
  }
  return { zipBytes: zipSync(files, { level: 6 }) };
}

/** Trigger a browser download of the zip bundle (thin DOM wrapper). A no-op for an empty batch. */
export function downloadArtifactsAsZip(
  records: StoredArtifact[],
  zipFilename: string,
  options: BuildZipOptions = {},
): void {
  const { zipBytes } = buildArtifactsZip(records, options);
  if (!zipBytes) return;

  const blob = new Blob([zipBytes], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = zipFilename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Trigger a browser download of assets serialized back to their CSV shape (ADR-0027). Assets
 * aren't OSCAL documents (no export-validation to skip on), so a single CSV — not a zip — is the
 * natural bulk-download format, matching how they were uploaded in the first place.
 */
export function downloadAssetsAsCsv(assets: Asset[], filename: string): void {
  const blob = new Blob([serializeAssetsCsv(assets)], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Trigger a browser download of the whole asset workspace (types + assets) as the bespoke
 * combined JSON document (ADR-0031) — the alternative to the three-file CSV trio.
 */
export function downloadAssetWorkspaceJson(types: AssetType[], assets: Asset[], filename: string): void {
  const blob = new Blob([serializeAssetWorkspaceJson(types, assets)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
