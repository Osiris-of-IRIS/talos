/**
 * What the user's settings put into a new document: the default creator (ADR-0033) and the version
 * strategy (ADR-0072). Idempotent; a version that was typed already stays.
 */
import { FIRST_VERSION, initialVersion } from '@/models/documentVersion';
import type { OscalArtifact } from '@/models/oscalBase';
import { nowTimestamp } from '@/models/timestamps';
import type { UserSettings } from '@/models/userSettings';
import { applyDefaultCreator } from './defaultCreator';

export function applyDocumentDefaults<T extends OscalArtifact>(
  artifact: T,
  settings: Pick<UserSettings, 'creator' | 'documents'>,
): T {
  const next = applyDefaultCreator(artifact, settings.creator);
  if (next.metadata.version !== FIRST_VERSION || settings.documents.versioning === 'manual') return next;
  const version = initialVersion(settings.documents.versioning, next.metadata.lastModified ?? nowTimestamp());
  return { ...next, metadata: { ...next.metadata, version } };
}
