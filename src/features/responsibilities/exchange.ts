/**
 * Telling people what they are responsible for, and reading what they send back (ADR-0100 §2–§4). A mail holds a short text; everything
 * else is a file that the person opens in TALOS. An answer only proposes: it is checked against what the person is responsible for now, and
 * somebody accepts each change. The file comes from outside and is not trusted. Decision IDs: ADR-0100, ADR-0092.
 */
import { Validator, type Schema } from '@cfworker/json-schema';
import { loadPeople } from '@/data/peopleStore';
import { dutiesOf, loadDuties, type DocumentRef, type Duty } from '@/data/responsibilityOverview';
import { SUBJECT_KINDS, type ResponsibleSubject } from '@/data/responsiblePlaces';
import { UserError } from '@/models/appMessage';
import { IMPLEMENTATION_STATUS_VALUES } from '@/models/implementationStatus';
import { omit } from '@/models/omit';
import { EMAIL, type Person } from '@/models/people';
import { logger } from '@/shared/logger';
import { addProposals, useAutomation, type Proposal, type ResponsibilityProposal } from '@/features/automation/store';

const FORMAT = 'talos-responsibilities';
const VERSION = 1;
/** Mail programs and browsers cut longer links. */
export const MAX_MAILTO = 1900;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

export const DECISIONS = ['confirm', 'decline', 'other'] as const;
export type Decision = (typeof DECISIONS)[number];
export interface Answer {
  decision: Decision;
  other?: { name: string; email?: string };
  status?: string;
  description?: string;
  note?: string;
}
export interface ExchangeItem {
  id: string;
  document: DocumentRef;
  subject: ResponsibleSubject;
  roleId: string;
  role: string;
  title: string;
  requires?: string;
  due?: string;
  component?: { uuid: string; title: string };
  status?: string;
  description?: string;
  answer?: Answer;
}
export interface Exchange {
  format: typeof FORMAT;
  version: number;
  created: string;
  person: Pick<Person, 'uuid' | 'name' | 'email'>;
  roles: string[];
  items: ExchangeItem[];
}

const text = (maxLength: number, minLength = 0): Schema => ({ type: 'string', maxLength, minLength });
const object = (properties: Record<string, Schema>, required: string[]): Schema => ({ type: 'object', properties, required, additionalProperties: false });
const NAME: Schema = { ...text(300, 1), pattern: '\\S' };
const LONG = text(50_000);
const NAMED = object({ uuid: text(100, 1), title: text(1000) }, ['uuid', 'title']);
const SCHEMA: Schema = object(
  {
    format: { const: FORMAT },
    version: { const: VERSION },
    created: text(40),
    person: object({ uuid: text(100, 1), name: NAME, email: text(300) }, ['uuid', 'name']),
    roles: { type: 'array', maxItems: 200, items: text(1000) },
    items: {
      type: 'array',
      maxItems: 5000,
      items: object(
        {
          id: text(500, 1),
          document: object({ type: text(60, 1), uuid: text(100, 1), title: text(1000) }, ['type', 'uuid', 'title']),
          subject: object({ kind: { enum: [...SUBJECT_KINDS] }, id: text(200) }, ['kind']),
          roleId: text(300, 1),
          role: text(1000),
          title: text(1000),
          requires: LONG,
          due: text(10),
          component: NAMED,
          status: text(100),
          description: LONG,
          answer: object(
            {
              decision: { enum: [...DECISIONS] },
              other: object({ name: NAME, email: { ...text(300), pattern: EMAIL.source } }, ['name']),
              status: { enum: [...IMPLEMENTATION_STATUS_VALUES] },
              description: LONG,
              note: text(5000),
            },
            ['decision'],
          ),
        },
        ['id', 'document', 'subject', 'roleId', 'role', 'title'],
      ),
    },
  },
  ['format', 'version', 'created', 'person', 'roles', 'items'],
);
const validator = new Validator(SCHEMA, '2020-12');

function itemOf({ id, document, subject, roleId, roleTitle, title, requires, due, implementation }: Duty, nameOf: (roleId: string) => string): ExchangeItem {
  const { component, status, description } = implementation ?? {};
  return {
    id, document, subject, roleId, role: roleTitle ?? nameOf(roleId), title,
    ...(requires ? { requires } : {}),
    ...(due ? { due } : {}),
    ...(component ? { component } : {}),
    ...(status ? { status } : {}),
    ...(description ? { description } : {}),
  };
}

export const makeRequest = (person: Person, duties: readonly Duty[], roles: string[], nameOf: (roleId: string) => string = (id) => id): Exchange => ({
  format: FORMAT,
  version: VERSION,
  created: new Date().toISOString(),
  person: { uuid: person.uuid, name: person.name, ...(person.email ? { email: person.email } : {}) },
  roles,
  items: dutiesOf(person, duties).map((d) => itemOf(d, nameOf)),
});

/** The file to send back: the same one with the answers. */
export const answerOf = (request: Exchange, answers: ReadonlyMap<string, Answer>): Exchange => ({
  ...request,
  created: new Date().toISOString(),
  items: request.items.map((item) => ({ ...omit(item, 'answer'), ...(answers.has(item.id) ? { answer: answers.get(item.id) } : {}) })),
});

/** @throws UserError */
export function readExchange(content: string): Exchange {
  let json: Exchange | null = null;
  if (content.length <= MAX_FILE_BYTES) {
    try {
      json = JSON.parse(content) as Exchange;
    } catch {
      // Refused below.
    }
  }
  if (json?.format === FORMAT && typeof json.version === 'number' && json.version > VERSION) throw new UserError('answer-file-newer', {}, 'The file has a newer format.');
  const valid = json !== null && validator.validate(json).valid && json.items.every((i) => i.answer?.decision !== 'other' || i.answer.other);
  if (!valid) throw new UserError('answer-file-invalid', {}, 'Not a file with responsibilities.');
  return json!;
}

export function mailtoLink(address: string, subject: string, body: string): string {
  const start = `mailto:${encodeURIComponent(address)}?subject=${encodeURIComponent(subject)}&body=`;
  const lines = body.replace(/\r?\n/g, '\r\n');
  // By characters, not by units: half an emoji cannot be encoded.
  let length = 0;
  let encoded = '';
  for (const character of lines) {
    const next = encodeURIComponent(character);
    length += next.length;
    if (start.length + length > MAX_MAILTO) break;
    encoded += next;
  }
  return start + encoded;
}

const sameAnswer = (a: ResponsibilityProposal, b: Proposal) =>
  b.kind === 'responsibility' && b.state === 'open' && b.dutyId === a.dutyId && b.decision === a.decision && b.person.uuid === a.person.uuid && b.other?.name === a.other?.name;

/** The answers of a file as proposals. `unknown`: what the person is not, or no longer, responsible for. */
export async function proposeAnswers({ person: sender, items }: Exchange): Promise<{ proposed: number; unknown: number }> {
  const [{ people }, all] = await Promise.all([loadPeople(), loadDuties()]);
  // Who somebody is, the list of this workspace says, not the file.
  const person = people.find((p) => p.uuid === sender.uuid);
  const duties = new Map((person ? all.filter((d) => person.roleIds.includes(d.roleId) || dutiesOf(person, [d]).length > 0) : []).map((d) => [d.id, d]));
  const already = useAutomation.getState().proposals;
  const runs = new Map<string, string>();
  const proposals: Proposal[] = [];
  let unknown = 0;
  for (const { answer, document, subject, roleId } of items) {
    if (!answer) continue;
    const duty = [...duties.values()].find((d) => d.document.uuid === document.uuid && d.subject.kind === subject.kind && d.subject.id === subject.id && d.roleId === roleId);
    if (!person || !duty) {
      unknown++;
      continue;
    }
    const run = runs.get(duty.document.uuid) ?? globalThis.crypto.randomUUID();
    runs.set(duty.document.uuid, run);
    const common = () => ({
      id: globalThis.crypto.randomUUID(),
      run,
      created: new Date().toISOString(),
      source: person.name,
      reason: answer.note ?? '',
      document: { uuid: duty.document.uuid, title: duty.document.title },
      state: 'open' as const,
    });
    const responsibility: ResponsibilityProposal = {
      kind: 'responsibility',
      ...common(),
      dutyId: duty.id,
      type: duty.document.type,
      subject: duty.subject,
      title: duty.title,
      role: { id: duty.roleId, title: duty.roleTitle ?? duty.roleId },
      decision: answer.decision,
      person: { uuid: person.uuid, name: person.name },
      ...(answer.decision === 'other' ? { other: answer.other! } : {}),
    };
    const confirmed = answer.decision === 'confirm' && duty.people.some((p) => p.uuid === person.uuid);
    if (!confirmed && !already.some((p) => sameAnswer(responsibility, p))) proposals.push(responsibility);

    const { implementation: before, controlId } = duty;
    if (answer.decision !== 'confirm' || !before || !controlId) continue;
    const after = { ...((answer.status ?? before.status) ? { status: answer.status ?? before.status } : {}), description: answer.description ?? before.description };
    if (after.status === before.status && after.description === before.description) continue;
    const { component, ...was } = before;
    const repeated = already.some((p) => p.kind === 'implementation' && p.state === 'open' && p.document.uuid === duty.document.uuid && p.control.id === controlId && p.after.status === after.status && p.after.description === after.description);
    if (!repeated) proposals.push({ kind: 'implementation', ...common(), control: { id: controlId, label: duty.title }, component, before: was, after });
  }
  await addProposals(proposals);
  logger.info('Answers read', ['ADR-0100'], { component: 'responsibilities', event: 'answers_read', answers: items.filter((i) => i.answer).length, proposed: proposals.length, unknown });
  return { proposed: proposals.length, unknown };
}
