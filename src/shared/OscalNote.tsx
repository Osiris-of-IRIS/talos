// What a document, tab, assistant or field is in OSCAL, for those who asked for the background (ADR-0066, ADR-0084).
// Decision IDs: ADR-0084, ADR-0066.
import { useI18n } from './i18n';
import type { OscalNoteId } from './oscalNotes';
import { useUserSettings } from './useUserSettings';
import './oscalNote.css';

/** Text with `names` in backticks as code. */
const withNames = (text: string) => text.split('`').map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part));

/** `id`: for a field that is described by it. */
export function OscalNote({ about, id }: { about: OscalNoteId; id?: string }) {
  const { t } = useI18n();
  const { expert } = useUserSettings();
  if (!expert.showOscalDetails) return null;
  return (
    <small className="oscal-note" id={id} data-testid={`oscal-note-${about}`}>
      <b>OSCAL:</b> {withNames(t(`oscal_note_${about}`))}
    </small>
  );
}
