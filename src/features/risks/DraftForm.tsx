// Which threats matter for a process or an asset: TALOS lists them, the user chooses, and each becomes a risk to rate (ADR-0114 §4).
// Decision IDs: ADR-0114, ADR-0039.
import { useEffect, useMemo, useState } from 'react';
import type { StoredArtifact } from '@/data/db';
import { usePeople } from '@/data/peopleStore';
import { proposedThreats, type ProposedThreat, type ThreatFacts } from '@/data/riskDrafts';
import { addRisks, type RiskDraft } from '@/data/riskRegister';
import { DialogButtons } from '@/features/shared/DialogButtons';
import type { Party } from '@/models/oscalBase';
import { findPerson, personToParty } from '@/models/people';
import type { SystemSecurityPlan } from '@/models/ssp';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { errorMessage } from '@/shared/messages';
import { useToast } from '@/shared/toast';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import type { DraftTarget } from './MissingTab';
import { addToRegister, loadThreatFacts } from './riskData';
import '@/features/processes/processes.css';

interface Props {
  target: DraftTarget;
  home: StoredArtifact<SystemSecurityPlan>;
  /** Threats that are a risk of it already. */
  known: ReadonlySet<string>;
  onDone: () => void;
  onCancel: () => void;
}

export function DraftForm({ target, home, known, onDone, onCancel }: Props) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const directory = usePeople();
  const [facts, setFacts] = useState<ThreatFacts | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [own, setOwn] = useState('');
  const [busy, setBusy] = useState(false);
  useUnsavedChanges({ chosen, own });
  useEffect(() => {
    let active = true;
    loadThreatFacts().then((loaded) => active && setFacts(loaded), (e: unknown) => active && setFailed(e));
    return () => {
      active = false;
    };
  }, []);
  const threats = useMemo(() => (facts ? proposedThreats({ goals: target.goals, assetIds: target.assetIds }, facts) : []), [facts, target]);
  const groups = [
    ['unmet', threats.filter((x) => x.unmet > 0)],
    ['other', threats.filter((x) => x.unmet === 0)],
  ] as const;

  /** A person TALOS knows, else what the process says: often a unit. */
  function owner(): Party | undefined {
    const person = findPerson(directory, target.owner);
    if (person) return personToParty(person);
    return target.owner.trim() ? { uuid: globalThis.crypto.randomUUID(), type: 'organization', name: target.owner.trim() } : undefined;
  }
  function draftOf({ id, title, goals, controls, unmet }: ProposedThreat): RiskDraft {
    const { name } = target.subject;
    return {
      title: `${title}: ${name}`,
      subject: target.subject,
      threats: [id],
      goals,
      description: t('draft_description', { threat: title, name, goals: goals.map((g) => t(`attribute_${g}`)).join(', ') }),
      inPlace: controls > 0 ? t('draft_in_place', { met: controls - unmet, count: controls }) : '',
    };
  }
  async function add() {
    setBusy(true);
    const party = owner();
    const drafts: RiskDraft[] = [
      ...threats.filter((x) => chosen.includes(x.id)).map(draftOf),
      ...(own.trim() ? [{ title: own.trim(), subject: target.subject, threats: [], goals: target.goals, description: '', inPlace: '' }] : []),
    ].map((d) => (party ? { ...d, owner: party } : d));
    try {
      await addToRegister(home, (poam, highest) => addRisks(poam, drafts, highest), `Risks: ${drafts.length} added to the register`);
      showToast(t('draft_added', { count: drafts.length }), 'success');
      onDone();
    } catch (e) {
      showToast(errorMessage(t, e), 'error');
      setBusy(false);
    }
  }
  return (
    <div data-testid="draft-form">
      <p>{t('draft_intro')}</p>
      {!facts && !failed && <p aria-busy="true">{t('common_loading')}</p>}
      {failed !== null && <p role="alert">{errorMessage(t, failed)}</p>}
      {groups.map(
        ([id, list]) =>
          list.length > 0 && (
            <fieldset key={id} data-testid={`draft-${id}`}>
              <legend>{t(`draft_${id}`, { count: list.length })}</legend>
              <ul className="asset-choice">
                {list.map((x) => (
                  <li key={x.id}>
                    <label>
                      <input
                        type="checkbox"
                        disabled={known.has(x.id)}
                        checked={known.has(x.id) || chosen.includes(x.id)}
                        onChange={() => setChosen((c) => (c.includes(x.id) ? c.filter((y) => y !== x.id) : [...c, x.id]))}
                        data-testid="draft-threat"
                      />{' '}
                      {x.id} {x.title} <small>{known.has(x.id) ? t('draft_known') : x.unmet > 0 ? t('draft_unmet_count', { unmet: x.unmet, count: x.controls }) : ''}</small>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          ),
      )}
      <Field label={t('draft_own')} hint={t('draft_own_hint')} optional>
        <input value={own} onChange={(e) => setOwn(e.target.value)} data-testid="draft-own" />
      </Field>
      <DialogButtons disabled={busy || (chosen.length === 0 && !own.trim())} label={t('draft_add')} onConfirm={() => void add()} onCancel={onCancel} />
    </div>
  );
}
