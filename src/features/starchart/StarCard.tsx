// What a star stands for: the control's text and its relationships. As a card next to the star while the
// pointer is on it, as a panel once it was clicked. Decision IDs: ADR-0075 §5, ADR-0016.
import { ControlDisplay } from '@/features/shared/ControlDisplay';
import { relationshipName } from '@/features/mappings/relationshipName';
import { useI18n } from '@/shared/i18n';
import { relationsOf, type EdgeKind, type StarGraph, type StarRelation } from './graph';
import { DASHED } from './palette';

export function Swatch({ kind }: { kind: EdgeKind }) {
  return <span className="starchart-swatch" data-kind={kind} data-dashed={DASHED.has(kind)} aria-hidden="true" />;
}

/** The relationship as read from this star: "subset of", "requires", "subset of this control". */
export function relationText(t: ReturnType<typeof useI18n>['t'], { edge, outgoing }: StarRelation): string {
  if (edge.kind === 'related') return t('starchart_rel_related');
  if (edge.kind === 'required') return t(outgoing ? 'starchart_rel_requires' : 'starchart_rel_required_by');
  const relationship = relationshipName(t, edge.relationship ?? '');
  return outgoing ? relationship : t('starchart_rel_incoming', { relationship });
}

/** Relationships that read the same, together. */
function groupRelations(t: ReturnType<typeof useI18n>['t'], relations: StarRelation[]) {
  const groups = new Map<string, { kind: EdgeKind; stars: Set<number> }>();
  for (const r of relations) {
    const text = relationText(t, r);
    const group = groups.get(text) ?? { kind: r.edge.kind, stars: new Set() };
    group.stars.add(r.star);
    groups.set(text, group);
  }
  return [...groups];
}

interface Props {
  graph: StarGraph;
  star: number;
  /** Set on the panel: relationships become buttons that lead to the other star. */
  onShow?: (star: number) => void;
}

export function StarCard({ graph, star, onShow }: Props) {
  const { t } = useI18n();
  const { control, name, galaxy } = graph.stars[star]!;
  const relations = groupRelations(t, relationsOf(graph, star));
  const names = (stars: Set<number>) => [...stars].map((s) => graph.stars[s]!.name);
  return (
    <>
      <p className="starchart-card-galaxy">{graph.galaxies[galaxy]!.title}</p>
      {control ? (
        <ControlDisplay control={control} full />
      ) : (
        <>
          <strong>{name}</strong>
          <p className="starchart-muted">{t('starchart_unknown_control')}</p>
        </>
      )}
      {relations.length > 0 ? (
        <ul className="starchart-relations" data-testid="starchart-relations">
          {relations.map(([text, { kind, stars }]) => (
            <li key={text}>
              <Swatch kind={kind} /> {text}:{' '}
              {onShow
                ? [...stars].map((s) => {
                    const other = graph.stars[s]!;
                    return (
                      <button key={s} type="button" title={other.title} onClick={() => onShow(s)} data-testid="starchart-relation">
                        {other.name}
                      </button>
                    );
                  })
                : `${names(stars).slice(0, 6).join(', ')}${stars.size > 6 ? ` +${stars.size - 6}` : ''}`}
            </li>
          ))}
        </ul>
      ) : (
        <p className="starchart-muted">{t('starchart_no_relations')}</p>
      )}
    </>
  );
}
