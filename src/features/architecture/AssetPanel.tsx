// The chosen asset (ADR-0091): facts, the state of its SSP, its relations as ways to other assets, and the editor for them.
// Decision IDs: ADR-0091, ADR-0076.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { SspPosture } from '@/features/dashboard/posture';
import { ASSET_RELATIONS, type Asset, type AssetRelation, type AssetType } from '@/models/asset';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { useI18n } from '@/shared/i18n';
import { Field } from '@/shared/form/Field';
import { Icon } from '@/shared/icon/Icon';
import { IconButton } from '@/shared/icon/IconButton';
import { withRelation, type Architecture } from './model';
import { KIND_ICON, shareOf } from './state';

interface Props {
  id: string;
  architecture: Architecture;
  types: readonly AssetType[];
  state: SspPosture | undefined;
  dependents: ReadonlySet<string>;
  onChoose: (id: string | null) => void;
  onSave: (changed: Asset[]) => Promise<void>;
}

export function AssetPanel({ id, architecture, types, state, dependents, onChoose, onSave }: Props) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const node = architecture.nodes.get(id)!;
  const { asset } = node;
  const isPlace = (other: string) => architecture.nodes.get(other)!.kind === 'site';
  const ways: [label: string, ids: string[]][] = [
    [t('arch_relation_runsOn'), asset.runsOn ? node.parents : []],
    [t('arch_relation_locatedIn'), asset.locatedIn && architecture.nodes.has(asset.locatedIn) ? [asset.locatedIn] : []],
    [t('arch_relation_rooms'), node.children.filter(isPlace)],
    [t('arch_relation_inside'), node.children.filter((c) => !isPlace(c))],
    [t('arch_relation_connectedTo'), node.connectedTo],
    [t('arch_relation_usedBy'), node.usedBy],
    [t('arch_relation_uses'), node.uses],
  ];
  return (
    <aside className="arch-panel" data-testid="arch-panel" aria-label={asset.name}>
      <header>
        <h2>
          <Icon name={KIND_ICON[node.kind]} /> {asset.name}
        </h2>
        <IconButton icon="close" label={t('common_close')} onClick={() => onChoose(null)} />
      </header>
      <p>
        {types.find((x) => x.uuid === asset.assetType)?.title ?? asset.assetType} · {asset.assetId}
        {asset.securitySensitivityLevel && <> · {t('arch_sensitivity', { level: asset.securitySensitivityLevel })}</>}
      </p>
      {asset.description && asset.description !== asset.name && <p>{asset.description}</p>}

      {state ? (
        <dl className="arch-figures">
          <dt>{t('arch_view_implementation')}</dt>
          <dd>{shareOf('implementation', state) ?? '–'} %</dd>
          <dt>{t('arch_view_assessment')}</dt>
          <dd>{shareOf('assessment', state) ?? '–'} %</dd>
          <dt>{t('arch_view_open')}</dt>
          <dd>{state.overdue > 0 ? t('arch_open_overdue', { open: state.open, overdue: state.overdue }) : state.open}</dd>
        </dl>
      ) : (
        <p>{t('arch_no_ssp')}.</p>
      )}
      {state && (
        <p>
          <Link to={`/ssps/${state.uuid}`}>
            <Icon name="ssp" /> {t('arch_open_ssp')}
          </Link>
        </p>
      )}

      <p data-testid="arch-dependents">
        <strong>{t('arch_dependents', { count: dependents.size })}</strong> <small>{t('arch_dependents_hint')}</small>
      </p>

      {editing ? (
        <RelationsForm
          asset={asset}
          architecture={architecture}
          onCancel={() => setEditing(false)}
          onSave={async (changed) => {
            await onSave(changed);
            setEditing(false);
          }}
        />
      ) : (
        <>
          {ways
            .filter(([, ids]) => ids.length > 0)
            .map(([label, ids]) => (
              <section key={label}>
                <h3>{label}</h3>
                <ul className="arch-ways">
                  {ids.map((other) => (
                    <li key={other}>
                      <button type="button" onClick={() => onChoose(other)}>
                        <Icon name={KIND_ICON[architecture.nodes.get(other)!.kind]} /> {architecture.nodes.get(other)!.asset.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          {node.informationTypes.length > 0 && (
            <section>
              <h3>{t('arch_kind_information')}</h3>
              <p>{node.informationTypes.join(', ')}</p>
            </section>
          )}
          <button type="button" data-testid="arch-edit" onClick={() => setEditing(true)}>
            <Icon name="edit" /> {t('arch_edit')}
          </button>
        </>
      )}
    </aside>
  );
}

type Draft = Record<AssetRelation, string[]>;

function RelationsForm({ asset, architecture, onSave, onCancel }: { asset: Asset; architecture: Architecture; onSave: (changed: Asset[]) => Promise<void>; onCancel: () => void }) {
  const { t } = useI18n();
  const node = architecture.nodes.get(asset.assetId)!;
  const [draft, setDraft] = useState<Draft>(() => ({
    locatedIn: asset.locatedIn ? [asset.locatedIn] : [],
    runsOn: asset.runsOn ? node.parents : [],
    connectedTo: node.connectedTo,
    usedBy: node.usedBy,
  }));
  const [saving, setSaving] = useState(false);
  useUnsavedChanges(draft);
  const others = [...architecture.nodes.values()].filter((n) => n.asset.assetId !== asset.assetId).sort((a, b) => a.asset.name.localeCompare(b.asset.name));
  const name = (id: string) => architecture.nodes.get(id)?.asset.name ?? id;
  const set = (relation: AssetRelation, ids: string[]) => setDraft((d) => ({ ...d, [relation]: ids }));

  async function save() {
    setSaving(true);
    let assets = [...architecture.nodes.values()].map((n) => n.asset);
    const changed = new Map<string, Asset>();
    for (const relation of ASSET_RELATIONS) {
      for (const a of withRelation(assets, asset.assetId, relation, draft[relation])) changed.set(a.assetId, a);
      assets = assets.map((a) => changed.get(a.assetId) ?? a);
    }
    try {
      await onSave([...changed.values()]);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div data-testid="arch-form">
      {ASSET_RELATIONS.map((relation) => (
        <div key={relation}>
          {relation !== 'locatedIn' && draft[relation].length > 0 && (
            <ul className="icon-list">
              {draft[relation].map((id) => (
                <li key={id}>
                  {name(id)} <IconButton icon="close" label={t('arch_edit_remove', { name: name(id) })} onClick={() => set(relation, draft[relation].filter((x) => x !== id))} />
                </li>
              ))}
            </ul>
          )}
          <Field label={t(`arch_relation_${relation}`)}>
            <select
              data-testid={`arch-edit-${relation}`}
              value={relation === 'locatedIn' ? (draft.locatedIn[0] ?? '') : ''}
              onChange={(e) => {
                const id = e.target.value;
                if (relation === 'locatedIn') set(relation, id ? [id] : []);
                else if (id) set(relation, [...draft[relation], id]);
              }}
            >
              <option value="">{t(relation === 'locatedIn' ? 'arch_edit_nowhere' : 'arch_edit_add')}</option>
              {others
                .filter((n) => relation === 'locatedIn' ? n.kind === 'site' || n.kind === 'service' || n.asset.assetId === draft.locatedIn[0] : !draft[relation].includes(n.asset.assetId))
                .map((n) => (
                  <option key={n.asset.assetId} value={n.asset.assetId}>
                    {n.asset.name} ({n.asset.assetId})
                  </option>
                ))}
            </select>
          </Field>
        </div>
      ))}
      <p className="button-row">
        <button type="button" data-testid="arch-save" disabled={saving} onClick={() => void save()}>
          <Icon name="save" /> {t('common_save')}
        </button>
        <button type="button" onClick={onCancel}>
          {t('common_cancel')}
        </button>
      </p>
    </div>
  );
}
