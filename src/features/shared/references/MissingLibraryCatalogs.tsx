// Offers the BSI library catalogs that workspace profiles import but the workspace does not have yet
// (ADR-0063 §4): without them controls show as bare ids and the dashboard's Risk Coverage is unmapped.
// One click imports each; nothing is written in the profiles — they resolve by document-id (ADR-0054).
// Decision IDs: ADR-0063, ADR-0054, ADR-0012, ADR-0078.
import { useEffect, useState } from 'react';
import { useI18n } from '@/shared/i18n';
import { missingLibraryCatalogs, profileSourceRecords } from '@/data/profileImportResolution';
import { ArtifactRepository } from '@/data/artifactRepository';
import type { StoredArtifact } from '@/data/db';
import { resolveSspImportProfile } from '@/data/talosRules';
import type { LibraryManifestEntry } from '@/data/libraryManifest';
import { useLibraryAdopt } from '@/features/library/useLibraryAdopt';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';
import { Icon } from '@/shared/icon/Icon';

interface Props {
  /** Change it when profiles were added elsewhere on the page. */
  refreshKey: number;
  /** Only what the baseline of this SSP needs, not every profile of the workspace (ADR-0078 §5). */
  ssp?: SystemSecurityPlan;
  onImported?: () => void;
}

/** The baseline of an SSP and the profiles it builds on. */
function baselineProfiles(ssp: SystemSecurityPlan, profiles: StoredArtifact<Profile>[], catalogs: StoredArtifact<Catalog>[]) {
  const baseline = resolveSspImportProfile(ssp.importProfile, ssp.backMatter, profiles);
  if (baseline.status !== 'workspace') return [];
  const sources = new Set(profileSourceRecords(baseline.profile, catalogs, profiles).map((r) => r.uuid));
  return profiles.filter((p) => sources.has(p.uuid));
}

export function MissingLibraryCatalogs({ refreshKey, ssp, onImported }: Props) {
  const { t } = useI18n();
  const [adopted, setAdopted] = useState(0);
  const [missing, setMissing] = useState<LibraryManifestEntry[]>([]);
  useEffect(() => {
    let active = true;
    // Both lists together: a half-loaded workspace would show a catalog as missing for a moment.
    void Promise.all([
      ArtifactRepository.forType<Profile>('profile').getAll(),
      ArtifactRepository.forType<Catalog>('catalog').getAll(),
    ]).then(([profiles, catalogs]) => {
      if (active) setMissing(missingLibraryCatalogs(ssp ? baselineProfiles(ssp, profiles, catalogs) : profiles, catalogs));
    });
    return () => {
      active = false;
    };
  }, [refreshKey, adopted, ssp]);
  const { adoptEntry, dialog, busy } = useLibraryAdopt();
  return (
    <>
      {missing.length > 0 && (
        <section data-testid="missing-library-catalogs" className="artifact-warning">
          {missing.map((entry) => (
            <p key={entry.path}>
              <Icon name="library" /> {t('missing_library_catalog', { title: entry.title })}{' '}
              <button
                type="button"
                data-testid="missing-library-catalog-import"
                disabled={busy}
                onClick={() => void adoptEntry(entry).then((r) => {
                    if (!r) return;
                    setAdopted((n) => n + 1);
                    onImported?.();
                  })}
              >
                {t('ssp_cd_reference_import')}
              </button>
            </p>
          ))}
        </section>
      )}
      {dialog}
    </>
  );
}
