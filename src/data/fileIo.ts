/**
 * OSCAL file I/O — parse uploaded documents and serialize for download. Pure functions are
 * separated from the DOM download trigger for testability. Decision IDs: ADR-0004, ADR-0003.
 */
import { UserError } from '@/models/appMessage';
import { parseOscalDocument } from '@/models/envelope';
import { type ImportWarning, type OscalArtifactType } from '@/models/oscalBase';
import { buildExportDocument } from '@/models/exportDocument';
import { applyImportVersionPolicy } from './importVersionPolicy';
import type { Origin, StoredArtifact } from './db';

export interface ParsedUpload<T = unknown> {
  type: OscalArtifactType;
  record: StoredArtifact<T>;
  /** The file as parsed JSON, untouched (ADR-0061). */
  document: unknown;
  /** Non-blocking import warnings (e.g. off-version OSCAL, ADR-0007); localized by the UI. */
  warnings: ImportWarning[];
}

/** Parse uploaded OSCAL JSON text into a stored-artifact record (origin: imported). */
export function parseOscalUpload<T = unknown>(text: string, origin: Origin = 'imported'): ParsedUpload<T> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new UserError('json-invalid', {}, 'File is not valid JSON.');
  }
  const { type, artifact } = parseOscalDocument<T>(json);
  const a = artifact as { uuid?: unknown; metadata?: { title?: unknown; oscalVersion?: unknown } };
  if (typeof a.uuid !== 'string' || a.uuid.length === 0) {
    throw new UserError('oscal-uuid-missing', {}, 'OSCAL document is missing a top-level uuid.');
  }
  if (!a.metadata || typeof a.metadata.title !== 'string') {
    throw new UserError('oscal-title-missing', {}, 'OSCAL document is missing metadata.title.');
  }
  // ADR-0007: accept any 1.x (silent for 1.2.x patches, warn for other versions); throw on
  // non-1.x. The document is stored as-is, preserving its declared oscal-version.
  const warnings = applyImportVersionPolicy(a.metadata.oscalVersion, 'upload', { title: a.metadata.title });
  const ts = new Date().toISOString();
  return {
    type,
    document: json,
    record: { uuid: a.uuid, type, origin, createdAt: ts, updatedAt: ts, artifact },
    warnings,
  };
}

/**
 * Serialize a stored artifact to the OSCAL JSON text TALOS downloads (pretty-printed): exactly the
 * export document the compliance check validates (`buildExportDocument`: oscal-version normalized
 * to the authoring version, empty arrays dropped, `"$schema"` first — ADR-0040, ADR-0007).
 */
export function serializeArtifact(record: StoredArtifact): string {
  return JSON.stringify(buildExportDocument(record.type, record.artifact), null, 2);
}

/** A title as a part of a file name. */
export function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'artifact'
  );
}

/**
 * Default download filename: `<type>-<title-slug>-<uuid8>.json`; a draft (not compliant, ADR-0040)
 * gets a `-draft` suffix — only the name changes, never the content (PO decision 2026-12-05).
 */
export function defaultFilename(record: StoredArtifact, options: { draft?: boolean } = {}): string {
  const title = (record.artifact as { metadata?: { title?: string } })?.metadata?.title ?? 'artifact';
  return `${record.type}-${slugify(title)}-${record.uuid.slice(0, 8)}${options.draft ? '-draft' : ''}.json`;
}

/**
 * Trigger a browser download of the artifact as OSCAL JSON (thin DOM wrapper). Never blocked:
 * callers decide about drafts first (ADR-0040, `useExportDownload`) and pass the draft filename.
 */
export function downloadArtifact(record: StoredArtifact, filename?: string): void {
  downloadTextFile(serializeArtifact(record), filename ?? defaultFilename(record));
}

/** Trigger a browser download of `text` as a file (thin DOM wrapper, shared by every JSON download). */
export function downloadTextFile(text: string, filename: string, type = 'application/json'): void {
  const blob = new Blob([text], { type });
  downloadBlob(blob, filename);
}

/** Offers `blob` to the user as a file. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Read an uploaded file as text (`Blob.text()` where available, FileReader otherwise). */
export function readFileAsText(file: Blob): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsText(file);
  });
}
