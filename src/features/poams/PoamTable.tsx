// The POA&M items table (ADR-0059): in order (prerequisites first, then BSI effort 0, 1–5, none),
// with effort, prerequisites, related controls, owner, due date and status. Read-only on the
// detail page; with `onEdit` it is the POA&M's table editor (PO Q10). Decision IDs: ADR-0059, ADR-0016, ADR-0079, ADR-0101, ADR-0103, ADR-0114.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { MarkupView } from '@/shared/MarkupView';
import { ControlRef } from '@/features/shared/ControlRef';
import { StackableTable, StackCell, StackRow } from '@/features/shared/StackableTable';
import { resolveControl, type CatalogIndex } from '@/data/catalogResolution';
import { getReadableId } from '@/models/readableId';
import { OWNER_ROLE_ID, type PoamRow, type PoamRowEdit } from '@/data/poamRows';
import type { Metadata } from '@/models/oscalBase';
import { findPerson, personToParty } from '@/models/people';
import { documentRoles, rolesFor } from '@/models/roles';
import { useRoleNames } from '@/features/shared/responsible/useRoles';
import type { RiskCase } from '@/data/riskApproval';
import { Icon } from '@/shared/icon/Icon';
import { DecisionDialog, type Decision, type DecisionChange } from './DecisionDialog';
import { PoamStatusCell } from './PoamStatusCell';

/** Kept as typed until the field is left (or Enter): an owner is a party, not one per keystroke. */
function OwnerInput({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: string;
  onCommit: (owner: string) => void;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => {
    if (text.trim() !== value) onCommit(text);
  };
  return (
    <input
      list="poam-owners"
      aria-label={label}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
      }}
      data-testid="poam-owner"
    />
  );
}

interface Props {
  /** The uuid of the document. */
  poam: string;
  /** For the names of its roles. */
  metadata: Metadata;
  rows: PoamRow[];
  index: CatalogIndex | null;
  owners?: string[];
  /** Called with only the changed field(s); apply them to the latest draft (`withPoamRowPatch`). */
  onEdit?: (rowKey: string, patch: Partial<PoamRowEdit>) => void;
  /** Closed with proof, or the risk accepted: apply it to the latest draft (ADR-0101). Required to choose these two. */
  onDecide?: (change: DecisionChange) => void;
  /** By row: where its risk stands with the management, and the page for it (ADR-0103). */
  risks?: ReadonlyMap<string, RiskCase>;
  risksPath?: string;
}

export function PoamTable({ poam, metadata, rows, index, owners = [], onEdit, onDecide, risks, risksPath }: Props) {
  const { t } = useI18n();
  const { directory, nameOf } = useRoleNames(metadata);
  const roleIds = [...new Set([...documentRoles(metadata).map((r) => r.id).filter((id) => id !== OWNER_ROLE_ID), ...directory.roles.map((r) => r.id), ...rolesFor('task')])];
  const [hideClosed, setHideClosed] = useState(false);
  const [deciding, setDeciding] = useState<{ row: PoamRow; decision: Decision } | null>(null);
  const controlOf = (r: PoamRow) => (index ? resolveControl(index, r.controlId)?.control : undefined);
  const readable = (r: PoamRow) => {
    if (r.riskNumber) return r.riskNumber;
    const control = controlOf(r);
    return control ? getReadableId(control) : r.controlId;
  };
  const visible = rows.filter((r) => !hideClosed || r.status !== 'closed');
  const ref = (id: string) => (
    <ControlRef
      key={id}
      reference={id}
      control={index ? resolveControl(index, id)?.control : undefined}
      lookedUp={!!index}
    />
  );
  return (
    <div>
      <label>
        <input
          type="checkbox"
          checked={hideClosed}
          onChange={(e) => setHideClosed(e.target.checked)}
          data-testid="poam-hide-closed"
        />{' '}
        {t('poam_hide_closed')}
      </label>
      <datalist id="poam-owners">
        {[...new Set([...owners, ...directory.people.map((p) => p.name)])].map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
      <StackableTable testId="poam-table" columns={['#', t('ap_col_control'), t('poam_col_finding'), t('poam_col_effort'), t('poam_col_prerequisites'), t('poam_col_owner'), t('poam_col_due'), t('poam_col_status')]}>
        {visible.map((r) => {
          const name = readable(r);
          // A risk of the register is only decided there: what was approved must not change here.
          const editable = onEdit && !r.riskNumber;
          const edit = (patch: Partial<PoamRowEdit>) => onEdit?.(r.key, patch);
          return (
            <StackRow
              key={r.controlId}
              data-testid="poam-row"
              data-control-id={r.controlId}
              data-status={r.status}
            >
              <StackCell label="#">{rows.indexOf(r) + 1}</StackCell>
              <StackCell label={t('ap_col_control')}>{r.riskNumber ? <Link to={`/risks/${poam}/${encodeURIComponent(r.key)}`} data-testid="poam-register-link">{r.riskNumber}</Link> : ref(r.controlId)}</StackCell>
              <StackCell label={t('poam_col_finding')}>
                <strong>{r.title}</strong>
                <MarkupView value={r.evidence} label={t('poam_col_finding')} />
              </StackCell>
              <StackCell label={t('poam_col_effort')} data-testid="poam-effort">{r.effort ?? '—'}</StackCell>
              <StackCell label={t('poam_col_prerequisites')}>
                {r.prerequisites.length > 0 && (
                  <span data-testid="poam-prerequisites">
                    {t('poam_after')} {r.prerequisites.map(ref)}
                  </span>
                )}
                {r.cyclic && <small title={t('poam_cyclic_hint')}> <Icon name="warning" /> {t('poam_cyclic')}</small>}
                {r.related.length > 0 && (
                  <small data-testid="poam-related">
                    <br />
                    {t('poam_related')} {r.related.map(ref)}
                  </small>
                )}
              </StackCell>
              <StackCell label={t('poam_col_owner')}>
                {editable ? (
                  <>
                    <select
                      aria-label={t('poam_owner_role_aria', { control: name })}
                      value={r.ownerRole}
                      onChange={(e) => edit({ ownerRole: e.target.value, ownerRoleTitle: nameOf(e.target.value) })}
                      data-testid="poam-owner-role"
                    >
                      <option value="">{t('poam_owner_no_role')}</option>
                      {roleIds.map((id) => (
                        <option key={id} value={id}>
                          {nameOf(id)}
                        </option>
                      ))}
                    </select>
                    <OwnerInput
                      label={t('poam_owner_aria', { control: name })}
                      value={r.owner}
                      onCommit={(owner) => {
                        const known = findPerson(directory, owner);
                        edit(known ? { owner: known.name, ownerParty: personToParty(known) } : { owner });
                      }}
                    />
                  </>
                ) : (
                  [r.ownerRole && nameOf(r.ownerRole), r.owner].filter(Boolean).join(': ') || '—'
                )}
              </StackCell>
              <StackCell label={t('poam_col_due')}>
                {editable ? (
                  <input
                    type="date"
                    aria-label={t('poam_due_aria', { control: name })}
                    value={r.due}
                    onChange={(e) => edit({ due: e.target.value })}
                    data-testid="poam-due"
                  />
                ) : (
                  r.due || '—'
                )}
              </StackCell>
              <StackCell label={t('poam_col_status')}>
                <PoamStatusCell
                  row={r}
                  name={name}
                  risk={risks?.get(r.key)}
                  risksPath={risksPath}
                  onStatus={editable ? (status) => edit({ status }) : undefined}
                  onDecide={(decision) => setDeciding({ row: r, decision })}
                />
              </StackCell>
            </StackRow>
          );
        })}
      </StackableTable>
      {deciding && (
        <DecisionDialog
          {...deciding}
          name={readable(deciding.row)}
          control={controlOf(deciding.row)}
          risksPath={risksPath}
          onDecided={(change) => {
            onDecide?.(change);
            setDeciding(null);
          }}
          onCancel={() => setDeciding(null)}
        />
      )}
    </div>
  );
}
