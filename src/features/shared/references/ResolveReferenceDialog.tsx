// "Resolve reference" dialog (ADR-0054 §2; PO 2026-12-14): for a reference the shared resolver
// could not settle, offer the BSI library match (Adopt), the ambiguous candidates, picking an
// existing document (workspace or BSI library, with search: ADR-0064 §3), uploading a file, or loading a URL (imported like an upload; recorded as a link
// when it cannot be downloaded, PO Q1). The caller decides what "resolved" writes (`onResolved`,
// `onExternal`) — usually `bindReference` / `bindExternalUrl` on the referring document.
// Ambiguous candidates show type, version and last-modified (PO 2026-12-14).
// Decision IDs: ADR-0054, ADR-0064, ADR-0043, ADR-0012.
import { errorMessage } from '@/shared/messages';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Modal } from '@/shared/Modal';
import { formatVersionDate } from '@/models/publishedVersion';
import { useI18n } from '@/shared/i18n';
import { useToast } from '@/shared/toast';
import { ArtifactRepository } from '@/data/artifactRepository';
import { readFileAsText } from '@/data/fileIo';
import type { StoredArtifact } from '@/data/db';
import type { BackMatter, OscalArtifactType } from '@/models/oscalBase';
import { getLibraryManifest, type LibraryManifestEntry } from '@/data/libraryLoader';
import {
  candidateFromRecord,
  resolveReference,
  type ReferenceMatch,
  type ReferenceResolution,
} from '@/data/referenceResolution';
import { importReferenceTarget, importReferenceTargetFromUrl, ReferenceImportError } from '@/data/referenceImport';
import { useLibraryAdopt } from '@/features/library/useLibraryAdopt';
import { pickerItems } from '@/data/referencePicker';
import { ReferencePicker } from './ReferencePicker';
import { useLibraryStore } from '@/features/library/store';
import { useAnnounceBsiFindings } from '@/features/shared/bsiRules/BsiFindingsProvider';
import { useIdentityResolver } from '@/features/shared/identity/useIdentityResolver';
import { FileField } from '@/shared/form/FileField';
import { Icon } from '@/shared/icon/Icon';

export interface ResolveReferenceDialogProps {
  open: boolean;
  onClose: () => void;
  /** The reference as written (`#<resource>`, a URL, a path, a uuid). */
  href: string;
  backMatter?: BackMatter;
  /** Library path of the referring document (relative rlinks). */
  baseLibraryPath?: string;
  targetTypes: readonly OscalArtifactType[];
  onResolved: (target: StoredArtifact) => void | Promise<void>;
  onExternal: (url: string) => void | Promise<void>;
  /** Documents never offered or matched (the referring document itself, import cycles). */
  exclude?: (record: StoredArtifact) => boolean;
  /** Last check before binding (cycle, compliance gate): `true`, or the reason it is refused. */
  admit?: (target: StoredArtifact) => Promise<true | string>;
}

const titleOf = (r: StoredArtifact) => (r.artifact as { metadata?: { title?: string } }).metadata?.title || r.uuid;

export function ResolveReferenceDialog(props: ResolveReferenceDialogProps) {
  const { open, onClose, href, backMatter, baseLibraryPath, targetTypes, onResolved, onExternal, exclude, admit } = props;
  const { t, language } = useI18n();
  const ids = useId();
  const { showToast } = useToast();
  const { adoptEntry, dialog: adoptDialog, busy: adopting } = useLibraryAdopt();
  const announceBsiFindings = useAnnounceBsiFindings();
  const { resolve: resolveIdentity, dialog: identityDialog } = useIdentityResolver();
  /** Documents the user may choose, and every loaded one (a loaded document hides its library twin). */
  const [records, setRecords] = useState<{ offered: StoredArtifact[]; all: StoredArtifact[] }>({ offered: [], all: [] });
  const [resolution, setResolution] = useState<ReferenceResolution<StoredArtifact> | null>(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const typesKey = targetTypes.join(',');
  // Callers pass `exclude` inline; read it through a ref so a new function does not reload.
  const excludeRef = useRef(exclude);
  excludeRef.current = exclude;

  useEffect(() => {
    if (!open) return;
    let active = true;
    void Promise.all(typesKey.split(',').map((type) => ArtifactRepository.forType(type as OscalArtifactType).getAll())).then(
      (lists) => {
        if (!active) return;
        const all = lists.flat();
        const offered = all.filter((r) => !excludeRef.current?.(r));
        setRecords({ offered, all });
        setResolution(
          resolveReference(
            { href, backMatter, baseLibraryPath },
            {
              targetTypes: typesKey.split(',') as OscalArtifactType[],
              candidates: offered.map((r) => candidateFromRecord(r)),
              library: getLibraryManifest().entries,
            },
          ),
        );
      },
    );
    return () => {
      active = false;
    };
  }, [open, href, backMatter, baseLibraryPath, typesKey]);

  async function finish(target: StoredArtifact) {
    const verdict = admit ? await admit(target) : true;
    if (verdict !== true) {
      setError(verdict);
      return;
    }
    await onResolved(target);
    showToast(t('resolve_ref_resolved_toast', { title: titleOf(target) }), 'success');
    onClose();
  }

  async function run(action: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (e) {
      if (e instanceof ReferenceImportError && e.code === 'wrong-type') {
        setError(t('resolve_ref_error_wrong_type', { got: t(`document_type_${e.params.got ?? ''}`) }));
      } else if (e instanceof ReferenceImportError) {
        setError(t('resolve_ref_error_not_imported'));
      } else {
        setError(errorMessage(t, e));
      }
    } finally {
      setBusy(false);
    }
  }

  async function adopt(entry: LibraryManifestEntry, type: OscalArtifactType) {
    await run(async () => {
      await adoptEntry(entry);
      const uuid = useLibraryStore.getState().identityResult?.uuid;
      const record = uuid ? await ArtifactRepository.forType(type).get(uuid) : undefined;
      if (record) await finish(record);
    });
  }

  async function loadUrl() {
    const target = url.trim();
    if (!target) return;
    setError(null);
    setBusy(true);
    let imported: StoredArtifact | undefined;
    try {
      imported = await importReferenceTargetFromUrl(target, targetTypes, resolveIdentity, undefined, (r) => void announceBsiFindings(r));
    } catch (e) {
      if (e instanceof ReferenceImportError) {
        setError(
          e.code === 'wrong-type' ? t('resolve_ref_error_wrong_type', { got: t(`document_type_${e.params.got ?? ''}`) }) : t('resolve_ref_error_not_imported'),
        );
      } else {
        // Could not download (network, CORS, HTTP error, not JSON): record it as a link (PO Q1).
        await onExternal(target);
        showToast(t('resolve_ref_url_recorded', { url: target }), 'warning');
        onClose();
      }
      setBusy(false);
      return;
    }
    // Loaded: from here on a refusal (admit) is reported, never turned into a link.
    await run(() => finish(imported!));
  }

  const resource = href.startsWith('#') ? backMatter?.resources?.find((r) => r.uuid === href.slice(1)) : undefined;
  const libraryMatches: ReferenceMatch<StoredArtifact>[] =
    resolution?.status === 'resolved' && resolution.match.kind === 'library'
      ? [resolution.match]
      : resolution?.status === 'ambiguous'
        ? resolution.candidates.filter((c) => c.kind === 'library')
        : [];
  // One workspace match the caller did not accept as it is: a suggestion to confirm (ADR-0064 §5).
  const suggested = resolution?.status === 'resolved' && resolution.match.kind === 'workspace' ? [resolution.match] : [];
  const ambiguous =
    resolution?.status === 'ambiguous' ? resolution.candidates.filter((c) => c.kind === 'workspace') : suggested;
  const picks = useMemo(
    () => pickerItems(records.offered, getLibraryManifest().entries, typesKey.split(',') as OscalArtifactType[], records.all),
    [records, typesKey],
  );
  const typeLabel = (type: OscalArtifactType) => t(`resolve_ref_type_${type}` as 'resolve_ref_type_catalog');
  /** Type · version · last modified — tells stored versions of one document apart (PO 2026-12-14). */
  const describe = (type: OscalArtifactType, version?: string, lastModified?: string) =>
    [
      typeLabel(type),
      version ? t('identity_line_version', { version }) : null,
      lastModified ? t('identity_line_modified', { date: formatVersionDate(lastModified, language) }) : null,
    ]
      .filter(Boolean)
      .join(' · ');
  const candidateMeta = (record: StoredArtifact, type: OscalArtifactType) => {
    const md = (record.artifact as { metadata?: { version?: string; lastModified?: string } }).metadata;
    return describe(type, md?.version, md?.lastModified);
  };
  const disabled = busy || adopting;

  return (
    <>
      <Modal open={open} onClose={onClose} title={t('resolve_ref_title')}>
        <div data-testid="resolve-ref-dialog">
          <section data-testid="resolve-ref-summary">
            <p>{t('resolve_ref_summary_label')}</p>
            <ul>
              {resource?.title && <li>{resource.title}</li>}
              {(resource?.documentIds ?? []).map((d) => (
                <li key={d.identifier}>
                  {t('resolve_ref_document_id')}: <code>{d.identifier}</code>
                </li>
              ))}
              {(resource?.rlinks ?? []).map((l) => (
                <li key={l.href}>
                  {t('resolve_ref_link')}: <code>{l.href}</code>
                </li>
              ))}
              {!resource && (
                <li>
                  <code>{href || '—'}</code>
                </li>
              )}
            </ul>
          </section>

          {libraryMatches.length > 0 && (
            <section data-testid="resolve-ref-library">
              <h4>{t('resolve_ref_library_heading')}</h4>
              {libraryMatches.map(
                (m) =>
                  m.kind === 'library' && (
                    <p key={m.entry.path}>
                      {m.entry.title} ({typeLabel(m.type)}){' '}
                      <button type="button" data-testid="resolve-ref-adopt" disabled={disabled} onClick={() => void adopt(m.entry, m.type)}>
                        {t('resolve_ref_adopt')}
                      </button>
                    </p>
                  ),
              )}
            </section>
          )}

          {ambiguous.length > 0 && (
            <section data-testid="resolve-ref-ambiguous">
              <h4>{t(suggested.length > 0 ? 'resolve_ref_suggested_heading' : 'resolve_ref_ambiguous_heading')}</h4>
              <ul>
                {ambiguous.map(
                  (m) =>
                    m.kind === 'workspace' && (
                      <li key={m.value.uuid}>
                        <button
                          type="button"
                          data-testid={`resolve-ref-candidate-${m.value.uuid}`}
                          disabled={disabled}
                          onClick={() => void run(() => finish(m.value))}
                        >
                          {titleOf(m.value)}
                        </button>{' '}
                        <small data-testid={`resolve-ref-candidate-meta-${m.value.uuid}`}>{candidateMeta(m.value, m.type)}</small>
                      </li>
                    ),
                )}
              </ul>
            </section>
          )}

          <section>
            <h4>{t('resolve_ref_pick_heading')}</h4>
            <ReferencePicker
              items={picks}
              disabled={disabled}
              describe={(i) => describe(i.type, i.version, i.lastModified)}
              onPick={(i) => void (i.origin === 'library' ? adopt(i.entry, i.type) : run(() => finish(i.record)))}
            />
          </section>

          <section>
            <FileField
              label={t('resolve_ref_upload_heading')}
              accept=".json,application/json"
              file={null}
              dataTestId="resolve-ref-upload"
              disabled={disabled}
              onFile={(file) => {
                if (file)
                  void run(async () =>
                    finish(
                      await importReferenceTarget(await readFileAsText(file), targetTypes, resolveIdentity, 'upload', (r) =>
                        void announceBsiFindings(r),
                        file.name,
                      ),
                    ),
                  );
              }}
            />
          </section>

          <section>
            <h4 id={`${ids}-url`}>{t('resolve_ref_url_heading')}</h4>
            <input
              type="url"
              data-testid="resolve-ref-url"
              aria-labelledby={`${ids}-url`}
              aria-describedby={`${ids}-url-hint`}
              value={url}
              placeholder="https://"
              onChange={(e) => setUrl(e.target.value)}
            />{' '}
            <button type="button" data-testid="resolve-ref-url-load" disabled={!url.trim() || disabled} onClick={() => void loadUrl()}>
              {t('resolve_ref_url_load')}
            </button>
            <p>
              <small id={`${ids}-url-hint`}>{t('resolve_ref_url_hint')}</small>
            </p>
          </section>

          {error && (
            <p role="alert" data-testid="resolve-ref-error" className="artifact-warning">
              <Icon name="warning" /> {error}
            </p>
          )}
          <p>
            <button type="button" onClick={onClose} data-testid="resolve-ref-cancel">
              {t('common_cancel')}
            </button>
          </p>
        </div>
      </Modal>
      {adoptDialog}
      {identityDialog}
    </>
  );
}
