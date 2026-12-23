/**
 * BSI's practices and what each is about (ADR-0080): read from the namespace CSV, looked up by the group's uuid.
 * Covers TEST-CATSTAR-01. Decision IDs: ADR-0080, ADR-0039.
 */
import { describe, it, expect } from 'vitest';
import { practiceFocus } from '@/data/practices';
import { parsePractices } from '@/models/practice';

const CSV = `"Kürzel","Begriff","Definition","UUID","Schwerpunkt","Nummerierung","auch bekannt als"
"GC","Governance","Two
lines, with a comma","B843AF63-e2a3-4dcd-ab8e-fe66dde9b138","Methodik",1,""
"RRM","Rahmenwerk","x","e11d2135-134a-431a-aefa-b3dcccebb9be"," Risiko ",6,""
"PERS","Personal","x","8c802b3e-567c-4dd2-a7d0-c915659deb57","Organisatorisch",11,""
"KONF","Konfiguration","x","8e46d34c-5145-44f8-882e-790e2dcffa09","Technisch",22,""
"EXMP","Beispiel","x","9d330062-5c39-4bb0-bef2-62ab66414aa5","Sonstige",24,""
"","No uuid","x","","Technisch",25,""
`;

describe('BSI practices (TEST-CATSTAR-01)', () => {
  it('reads what each practice is about; others are left out', () => {
    expect(parsePractices(CSV)).toEqual({
      'b843af63-e2a3-4dcd-ab8e-fe66dde9b138': 'methodology',
      'e11d2135-134a-431a-aefa-b3dcccebb9be': 'risk',
      '8c802b3e-567c-4dd2-a7d0-c915659deb57': 'organizational',
      '8e46d34c-5145-44f8-882e-790e2dcffa09': 'technical',
    });
  });

  it('refuses a file without the columns it needs', () => {
    expect(() => parsePractices('"a","b"\n"1","2"\n')).toThrow(/Schwerpunkt/);
  });

  it('knows a group by its id or its alt-identifier, not by its name', () => {
    expect(practiceFocus({ id: '_8e46d34c-5145-44f8-882e-790e2dcffa09', title: 'x' })).toBe('technical');
    expect(practiceFocus({ id: 'KONF', title: 'x', props: [{ name: 'alt-identifier', value: '8E46D34C-5145-44f8-882e-790e2dcffa09' }] })).toBe('technical');
    expect(practiceFocus({ id: 'KONF', title: 'Konfiguration' })).toBeUndefined();
    expect(practiceFocus({ title: 'x' })).toBeUndefined();
  });
});
