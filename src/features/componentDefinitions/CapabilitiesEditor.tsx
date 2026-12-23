// Capabilities of a component-definition (ADR-0089): what several components do together. Properties, links and everything else
// this editor does not show are kept. Decision IDs: ADR-0089, ADR-0047, ADR-0028.
import { useState, type ReactNode } from 'react';
import type { Capability } from '@/models/componentDefinition';
import { useExpandedSet } from '@/shared/useExpandedSet';
import { useI18n } from '@/shared/i18n';
import { MarkupEditor } from '@/shared/MarkupEditor';
import { Field } from '@/shared/form/Field';
import { Icon } from '@/shared/icon/Icon';
import { IconButton } from '@/shared/icon/IconButton';
import { EmptyTab } from '@/features/shared/artifactPage/ArtifactTabs';

export interface ComponentOption {
  uuid: string;
  title: string;
}

interface Props {
  capabilities: readonly Capability[];
  /** The components of this document and of those it imports. */
  components: readonly ComponentOption[];
  onAdd: (capability: Capability) => void;
  onChange: (uuid: string, change: (c: Capability) => void) => void;
  onRemove: (uuid: string) => void;
  /** The editor of a capability's control-implementations. */
  renderImplementations: (capability: Capability) => ReactNode;
}

export function CapabilitiesEditor({ capabilities, components, onAdd, onChange, onRemove, renderImplementations }: Props) {
  const { t } = useI18n();
  const expanded = useExpandedSet();
  return (
    <section data-testid="cdef-capabilities">
      <p>
        <small><Icon name="tip" /> {t('cap_intro')}</small>
      </p>
      {capabilities.length === 0 && <EmptyTab>{t('cdef_capabilities_none')}</EmptyTab>}
      {capabilities.map((capability) => {
        const { uuid, name, description, remarks } = capability;
        const open = expanded.isExpanded(uuid);
        const change = (fn: (c: Capability) => void) => onChange(uuid, fn);
        return (
          <div key={uuid} className="collapsible-section" data-testid="capability">
            <button type="button" className="collapsible-toggle" data-testid="capability-toggle" aria-expanded={open} onClick={() => expanded.toggle(uuid)}>
              {open ? '▾' : '▸'} {name || t('cap_unnamed')}{' '}
              <small>· {t('cap_components_count', { count: capability.incorporatesComponents?.length ?? 0 })}</small>
            </button>
            {open && (
              <div className="collapsible-body">
                <Field label={t('common_name')} wide>
                  <input data-testid="capability-name" value={name} onChange={(e) => change((c) => (c.name = e.target.value))} />
                </Field>
                <Field label={t('common_description')} composite wide>
                  <MarkupEditor dataTestId="capability-description" ariaLabel={t('common_description')} rows={4} value={description} onChange={(v) => change((c) => (c.description = v))} />
                </Field>
                <IncorporatedComponents capability={capability} components={components} change={change} />
                {renderImplementations(capability)}
                <Field label={t('md_remarks_label')} composite wide>
                  <MarkupEditor
                    dataTestId="capability-remarks"
                    ariaLabel={t('md_remarks_label')}
                    rows={3}
                    value={remarks ?? ''}
                    onChange={(v) =>
                      change((c) => {
                        if (v) c.remarks = v;
                        else delete c.remarks;
                      })
                    }
                  />
                </Field>
                <button type="button" data-testid="capability-delete" onClick={() => onRemove(uuid)}>
                  <Icon name="delete" /> {t('cap_remove')}
                </button>
              </div>
            )}
          </div>
        );
      })}
      <button
        type="button"
        data-testid="capability-add"
        onClick={() => {
          const uuid = globalThis.crypto.randomUUID();
          onAdd({ uuid, name: '', description: '' });
          expanded.expand(uuid);
        }}
      >
        <Icon name="add" /> {t('cap_add')}
      </button>
    </section>
  );
}

function IncorporatedComponents({
  capability,
  components,
  change,
}: {
  capability: Capability;
  components: readonly ComponentOption[];
  change: (fn: (c: Capability) => void) => void;
}) {
  const { t } = useI18n();
  const [picked, setPicked] = useState('');
  const incorporated = capability.incorporatesComponents ?? [];
  const used = new Set(incorporated.map((c) => c.componentUuid));
  const offered = components.filter((c) => !used.has(c.uuid));
  const titleOf = (uuid: string) => components.find((c) => c.uuid === uuid)?.title ?? uuid;
  return (
    <fieldset>
      <legend>{t('cdef_capability_components')}</legend>
      {incorporated.map(({ componentUuid, description }, i) => (
        <div key={componentUuid} className="fields fields--bar" data-testid="capability-component">
          <Field label={titleOf(componentUuid)} hint={t('cap_component_hint')}>
            <input
              data-testid="capability-component-description"
              value={description}
              onChange={(e) => change((c) => (c.incorporatesComponents![i]!.description = e.target.value))}
            />
          </Field>
          <IconButton
            icon="close"
            label={t('cap_component_remove', { title: titleOf(componentUuid) })}
            onClick={() =>
              change((c) => {
                c.incorporatesComponents!.splice(i, 1);
                if (c.incorporatesComponents!.length === 0) delete c.incorporatesComponents;
              })
            }
          />
        </div>
      ))}
      {offered.length > 0 && (
        <div className="fields fields--bar">
          <Field label={t('cap_component_label')}>
            <select data-testid="capability-component-pick" value={picked} onChange={(e) => setPicked(e.target.value)}>
              <option value="">{t('cap_component_choose')}</option>
              {offered.map((c) => (
                <option key={c.uuid} value={c.uuid}>
                  {c.title}
                </option>
              ))}
            </select>
          </Field>
          <button
            type="button"
            data-testid="capability-component-add"
            disabled={!picked}
            onClick={() => {
              change((c) => (c.incorporatesComponents ??= []).push({ componentUuid: picked, description: '' }));
              setPicked('');
            }}
          >
            <Icon name="add" /> {t('cap_component_add')}
          </button>
        </div>
      )}
    </fieldset>
  );
}
