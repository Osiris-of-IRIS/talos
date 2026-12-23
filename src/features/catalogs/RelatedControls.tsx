// The controls of other standards mapped to a catalog's control, per mapping, each a link to its row.
// Decision IDs: ADR-0073 §2.
import { Link } from 'react-router-dom';
import { relatedTo } from '@/data/mappingRelations';
import { relationshipName } from '@/features/mappings/relationshipName';
import type { Control } from '@/models/control';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import type { CatalogRelations } from './useCatalogRelations';

export function RelatedControls({ control, relations }: { control: Control; relations?: CatalogRelations }) {
  const { t } = useI18n();
  const all = relations ? relatedTo(relations.related, control) : [];
  if (all.length === 0) return null;
  return (
    <div data-testid="related-controls">
      {[...new Set(all.map((r) => r.mappingUuid))].map((uuid) => (
        <small key={uuid} style={{ display: 'block' }}>
          <Icon name="mapping" /> {relations!.names.get(uuid)}:{' '}
          {all
            .filter((r) => r.mappingUuid === uuid)
            .map((r, i) => {
              const relationship = relationshipName(t, r.relationship);
              return (
                <span key={i}>
                  {i > 0 && ', '}
                  {r.direction === 'from-this' && `${relationship} `}
                  <Link to={`/mappings/${uuid}?tab=mappings&q=${encodeURIComponent(r.name)}`}>{r.name}</Link>
                  {r.direction === 'to-this' && ` (${t('mapping_rel_to_this', { relationship })})`}
                </span>
              );
            })}
        </small>
      ))}
    </div>
  );
}
