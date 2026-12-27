/**
 * The authored content of the shipped Community Institute Auckland example documents (ADR-0063 §3): what a Community Institute Auckland
 * security officer would have written. `build.ts` turns it into OSCAL. Controls are named by their
 * Grundschutz++ label; the texts are TALOS's own, based on BSI's description of the example company
 * (tests/data/golden/community-institute/Beschreibung_Recplast.txt). No absolute dates in texts: dates move with
 * the day the example is loaded.
 */
import type { Goal } from '@/models/businessProcess';
import type { Impact, Likelihood, Treatment } from '@/models/riskLevel';

export type Status = 'implemented' | 'partial' | 'planned' | 'alternative' | 'not-applicable';

export interface ComponentContent {
  key: string;
  /** Own component: OSCAL type, title, description. */
  type?: string;
  title?: string;
  description?: string;
  remarks?: string;
  /** Component taken from BSI's Passwortrichtlinie, by its title there. */
  fromPasswortrichtlinie?: string;
  role?: string;
}

/** `[control label, component key, status, how it is implemented, remark on the status, param value]` */
export type ControlContent = [string, string, Status, string, string?, string?];

/** `[control label, outcome, days before loading, evidence, evidence link]` */
export type FindingContent = [string, 'satisfied' | 'not-satisfied', number, string, string?];

/** `[control label, status, due in days (negative = overdue), role, person, remediation]` */
export type PoamContent = [string, string, number, string, string, string];

/** `not-yet`: planned, and approved by the management or not. `never`: with the risk analysis, waiting for the management. */
export type RiskContent =
  | { control: string; kind: 'not-yet'; reason: string; approved: boolean }
  | { control: string; kind: 'never'; reason: string; description: string; likelihood: Likelihood; impact: Impact; impactReason: string; inPlace: string; treatment: Treatment; measures: string; residual: [Likelihood, Impact] };

/** `[control label, roles]`: BSI's controls that ask who is responsible. The value of the parameter follows from it. */
export type ResponsibilityContent = [string, string[]];

export interface SystemContent {
  key: string;
  assetId?: string;
  title: string;
  shortName: string;
  description: string;
  boundary: string;
  remarks: string;
  sensitivity: string;
  impact: [confidentiality: string, integrity: string, availability: string];
  authorizedDaysAgo?: number;
  informationTypes: [title: string, description: string][];
  thisSystem: string;
  components: ComponentContent[];
  users: [title: string, short: string, description: string, role: string][];
  controls: ControlContent[];
  /** Who answers for the system; the management approves its operation. */
  owner: [role: string, person: string];
  responsibilities?: ResponsibilityContent[];
  assessment?: {
    findings: FindingContent[];
    /** Findings of the audit before (older than a year): shown as outdated where not repeated. */
    previous: FindingContent[];
    poam: PoamContent[];
    /** What was decided about some of them (ADR-0103); the others are not classified yet. */
    risks?: RiskContent[];
  };
}

export const ROLES: [id: string, title: string][] = [
  ['information-system-security-officer', 'Informationssicherheitsbeauftragte Person (ISB)'],
  ['management', 'Geschäftsführung'],
  ['it-operations', 'IT-Betrieb'],
  ['finance', 'Finanzbuchhaltung (Fachabteilung)'],
  ['hr', 'Personalabteilung'],
  ['facility', 'Haustechnik'],
  ['production', 'Produktionsleitung'],
  ['sales', 'Vertriebsleitung'],
  ['development', 'Entwicklungsleitung'],
  ['purchasing', 'Einkaufsleitung'],
];

/** Made up, like the company. Production and sales have nobody yet: TALOS shows a gap where such a role is used. */
export const PEOPLE: [name: string, address: string, roles: string[]][] = [
  ['Nora Feldkamp', 'nora.feldkamp', ['information-system-security-officer', 'risk-owner']],
  ['Jonas Berg', 'jonas.berg', ['management', 'authorizing-official']],
  ['Selin Aydin', 'selin.aydin', ['it-operations']],
  ['Karla Nowak', 'karla.nowak', ['finance']],
  ['Tomasz Lind', 'tomasz.lind', ['hr']],
  ['Mirko Haas', 'mirko.haas', ['facility']],
  ['Ines Okoye', 'ines.okoye', ['assessor']],
  ['Emre Falk', 'emre.falk', ['development']],
  ['Priya Sommer', 'priya.sommer', ['purchasing']],
];

export const SYSTEMS: SystemContent[] = [
  {
    key: 'isms',
    owner: ['information-system-security-officer', 'Nora Feldkamp'],
    title: 'ISMS',
    shortName: 'ISMS',
    description:
      'Informationssicherheits-Managementsystem des Community Institute Auckland: Leitlinie, Organisation, Risikomanagement, Audits und Verbesserung für beide Standorte in Bonn und die Vertriebsbüros.',
    boundary:
      'Der gesamte Informationsverbund des Community Institute Auckland: Verwaltung Bad Godesberg, Produktion und Lager Beuel sowie die Vertriebsbüros Berlin, München und Paderborn.',
    remarks:
      'Übergreifende Anforderungen ohne Zielobjekt. Anforderungen an einzelne Systeme stehen in den Sicherheitskonzepten der jeweiligen Zielobjekte.',
    sensitivity: 'hoch',
    impact: ['hoch', 'hoch', 'normal'],
    authorizedDaysAgo: 210,
    informationTypes: [
      ['Strategische Informationen', 'Sicherheitsziele, Risikobehandlung und Managementberichte.'],
      ['Sicherheitsregeln', 'Leitlinie, Richtlinien und Verfahrensanweisungen des ISMS.'],
      ['Dokumentation', 'Auditberichte, Protokolle und Nachweise.'],
    ],
    thisSystem: 'Das ISMS des Community Institute Auckland als Ganzes.',
    components: [
      { key: 'leitlinie', type: 'policy', title: 'Leitlinie zur Informationssicherheit', description: 'Von der Geschäftsführung unterzeichnete Leitlinie mit Zielen, Geltungsbereich und Verantwortung. Im internen Wiki für alle Mitarbeitenden veröffentlicht.', role: 'management' },
      { key: 'team', type: 'process-procedure', title: 'IS-Management-Team', description: 'Monatliche Runde aus ISB, ICS-ISB, Datenschutz, kaufmännischem Bereich und IT-Leitung. Bereitet Entscheidungen der Geschäftsführung vor.', role: 'information-system-security-officer' },
      { key: 'risiko', type: 'process-procedure', title: 'Risikomanagementverfahren', description: 'Verfahren zur Risikobetrachtung in Anlehnung an den BSI-Standard 200-3 mit vierstufiger Bewertung von Eintrittshäufigkeit und Schadenshöhe.', role: 'information-system-security-officer' },
      { key: 'plan', type: 'plan', title: 'Umsetzungsplan Informationssicherheit', description: 'Liste aller offenen Maßnahmen mit Zuständigen, Fristen und Status. Wird im internen Ticketsystem gepflegt.', role: 'information-system-security-officer' },
    ],
    users: [
      ['Informationssicherheitsbeauftragte Person', 'ISB', 'Steuert das ISMS und berichtet direkt an die Geschäftsführung.', 'information-system-security-officer'],
      ['Geschäftsführung', 'GF', 'Trägt die Gesamtverantwortung und gibt Leitlinie und Risiken frei.', 'management'],
    ],
    controls: [
      ['GC.1.1', 'leitlinie', 'implemented', 'Die Leitlinie verankert das ISMS nach BSI Grundschutz++ für das gesamte Unternehmen. Der ISB prüft sie jährlich und bei größeren Änderungen.'],
      ['GC.1.2', 'leitlinie', 'implemented', 'Die Geschäftsführung hat Leitlinie und ISMS-Verfahren schriftlich freigegeben. Änderungen gelten erst nach erneuter Freigabe.'],
      ['GC.2.1', 'team', 'implemented', 'Gesetzliche Vorgaben, Anforderungen von Großkunden und die Lage der Standorte in Bonn sind in der Kontextanalyse erfasst.'],
      ['GC.5.1', 'leitlinie', 'partial', 'Sechs Sicherheitsziele sind festgelegt, zum Beispiel höchstens vier Stunden Ausfall der Auftragsverwaltung.', 'Für zwei Ziele (Awareness, Lieferanten) fehlen noch messbare Kennzahlen.'],
      ['GC.6.1', 'leitlinie', 'implemented', 'Der Anwendungsbereich umfasst alle Standorte, Geschäftsprozesse und Dienstleister. Ausschlüsse gibt es nicht.'],
      ['GC.9.1', 'team', 'implemented', 'ISB und ICS-ISB sind als Stabsstellen benannt. Das IS-Management-Team tagt monatlich, Vertretungen sind geregelt.'],
      ['GC.11.1', 'this-system', 'partial', 'ISMS-Dokumente liegen versioniert im internen Wiki, jede Seite hat eine verantwortliche Person.', 'Die automatische Erinnerung an fällige Prüfungen ist noch nicht eingerichtet.'],
      ['GC.12.1', 'risiko', 'implemented', 'Alle Risiken werden nach demselben Verfahren bewertet und einer Risikoeigentümerin oder einem Risikoeigentümer zugeordnet.', undefined, 'eine einheitliche Methodik nach BSI-Standard 200-3'],
      ['STM.1.1', 'team', 'implemented', 'Der Informationsverbund ist mit 97 Zielobjekten in 26 Objektarten erfasst und wird bei jeder Beschaffung ergänzt.'],
      ['STM.4.1', 'risiko', 'partial', 'Für Zielobjekte mit hohem Schutzbedarf in der Verwaltung liegen Risikobetrachtungen vor.', 'Die Risikobetrachtung für die Produktionssteuerung in Beuel steht noch aus.'],
      ['UMS.2.1', 'plan', 'implemented', 'Jede nicht umgesetzte Anforderung wird als Maßnahme mit Aufwand, Zuständigkeit und Frist in den Umsetzungsplan übernommen.'],
      ['UMS.6.1', 'plan', 'implemented', 'Der ISB prüft den Stand der Maßnahmen monatlich und meldet überfällige Punkte an das IS-Management-Team.'],
      ['PERF.3.1', 'team', 'partial', 'Ein Auditprogramm über drei Jahre ist beschlossen, das erste Jahr ist durchgeführt.', 'Für die Vertriebsbüros sind noch keine Audits terminiert.'],
      ['PERF.4.1', 'team', 'planned', 'Der erste vollständige Managementbericht wird nach Abschluss der laufenden Audits vorgelegt.', 'Gliederung und Kennzahlen sind abgestimmt.', 'jährlich'],
      ['VRB.2.1', 'plan', 'planned', 'Abweichungen aus Audits sollen künftig mit einer Ursachenanalyse (5-Why) bearbeitet werden.', 'Die Vorlage im Ticketsystem ist in Arbeit.'],
      ['SENS.1.1', 'team', 'implemented', 'Das Schulungskonzept legt je Rolle Inhalte und Häufigkeit fest. Es gilt für alle Standorte.'],
      ['REA.1.1', 'team', 'implemented', 'Sicherheitsvorfälle werden über eine zentrale Rufnummer und das Ticketsystem gemeldet und nach dem Vorfallsplan bearbeitet.'],
      ['BER.1.1', 'leitlinie', 'implemented', 'Die Richtlinie zum Berechtigungsmanagement regelt Beantragung, Freigabe, Änderung und Entzug von Zugängen.'],
      ['GC.9.1.1', 'team', 'implemented', 'Alle Rollen im ISMS sind mit Aufgaben und Befugnissen in der Leitlinie beschrieben und den Genannten schriftlich übertragen.'],
      ['GC.9.1.1.1', 'leitlinie', 'implemented', 'Die Geschäftsführung hat eine Informationssicherheitsbeauftragte bestellt. Die Stelle ist ihr direkt unterstellt und unabhängig vom IT-Betrieb.'],
      ['ASST.1.1.2', 'team', 'implemented', 'Der IT-Betrieb führt die Liste der Assets und setzt die Regeln dazu um.'],
      ['PERS.1.1.2', 'team', 'implemented', 'Die Personalabteilung ist für die Verfahren bei Einstellung, Wechsel und Austritt zuständig.'],
      ['SENS.1.1.2', 'team', 'partial', 'Die ISB plant die Schulungen, die Personalabteilung lädt ein.', 'Für die Vertriebsbüros ist die Vertretung noch offen.'],
      ['BER.1.1.2', 'team', 'implemented', 'Der IT-Betrieb richtet Zugänge ein und entzieht sie, nach Freigabe durch die Fachabteilungen.'],
      ['BES.1.1.2', 'team', 'implemented', 'Der Einkauf prüft bei jeder Beschaffung die Sicherheitsanforderungen und beteiligt die ISB ab 10.000 Euro.'],
      ['TEST.1.1.2', 'team', 'implemented', 'Der IT-Betrieb plant, testet und dokumentiert Änderungen. Größere Änderungen gibt die Fachabteilung frei.'],
      ['ARCH.1.1.2', 'team', 'implemented', 'Der IT-Betrieb plant Netze und Übergänge und hält den Netzplan aktuell.'],
      ['NOT.1.1.2', 'team', 'partial', 'Die ISB schreibt das Notfallhandbuch und plant die Übungen.', 'Für den Standort Beuel fehlt noch eine Vertretung.'],
      ['DET.1.1.2', 'team', 'partial', 'Der IT-Betrieb wertet Protokolle und Meldungen aus.', 'Am Wochenende gibt es noch keine Bereitschaft dafür.'],
      ['KONF.1.1.2', 'team', 'implemented', 'Der IT-Betrieb pflegt die Grundkonfigurationen und prüft Abweichungen.'],
      ['DEV.1.1.2', 'team', 'implemented', 'Die Entwicklungsleitung verantwortet die Regeln für sichere Entwicklung und benennt je Projekt eine Ansprechperson.'],
      ['REA.1.1.2', 'team', 'planned', 'Wer Sicherheitsvorfälle bearbeitet, wird mit dem neuen Vorfallsplan festgelegt.'],
    ],
    // REA.1.1.2 has nobody on purpose: a gap to find. DLS.1.1.2 is about services, and none of these systems is one (ADR-0107 §3).
    responsibilities: [
      ['GC.9.1.1', ['information-system-security-officer']],
      ['GC.9.1.1.1', ['information-system-security-officer']],
      ['ASST.1.1.2', ['it-operations']],
      ['PERS.1.1.2', ['hr']],
      ['SENS.1.1.2', ['information-system-security-officer', 'hr']],
      ['BER.1.1.2', ['it-operations']],
      ['BES.1.1.2', ['purchasing']],
      ['TEST.1.1.2', ['it-operations']],
      ['ARCH.1.1.2', ['it-operations']],
      ['NOT.1.1.2', ['information-system-security-officer']],
      ['DET.1.1.2', ['it-operations']],
      ['KONF.1.1.2', ['it-operations']],
      ['DEV.1.1.2', ['development']],
    ],
  },
  {
    key: 'S001',
    owner: ['it-operations', 'Selin Aydin'],
    assetId: 'S001',
    title: 'Domänen-Controller',
    shortName: 'DC',
    description:
      'Physischer Server mit Windows Server und Active Directory. Er authentifiziert alle Mitarbeitenden und Dienste des Community Institute Auckland und verteilt die Gruppenrichtlinien.',
    boundary:
      'Server S001 im Serverraum Bad Godesberg mit Betriebssystem, Active Directory und Agenten für Sicherung und Virenschutz. Nicht enthalten sind das Netz und der Serverraum selbst.',
    remarks: 'Hoher Schutzbedarf nach dem Maximumprinzip: Von der Anmeldung hängen alle zentralen Anwendungen ab.',
    sensitivity: 'hoch',
    impact: ['hoch', 'hoch', 'hoch'],
    authorizedDaysAgo: 120,
    informationTypes: [
      ['Identitäts- und Zugriffsdaten', 'Zugangskonten, Gruppen, Kennwort-Hashes und Anmeldeprotokolle aller Beschäftigten.'],
    ],
    thisSystem: 'Der Domänen-Controller S001 als Ganzes.',
    components: [
      { key: 'ad', type: 'software', title: 'Active Directory', description: 'Verzeichnisdienst für Anmeldung, Gruppen und Gruppenrichtlinien.', role: 'it-operations' },
      { key: 'gpo', type: 'policy', title: 'Härtungsrichtlinie Windows-Server', description: 'Gruppenrichtlinien und Betriebshandbuch mit der freigegebenen Grundkonfiguration aller Windows-Server.', role: 'it-operations' },
      { key: 'av', type: 'software', title: 'Virenschutz', description: 'Zentral verwalteter Virenschutz mit Echtzeitprüfung und täglicher Aktualisierung.', role: 'it-operations' },
      { key: 'wsus', type: 'service', title: 'Updateverwaltung Windows', description: 'Verteilt freigegebene Sicherheitsupdates an Windows-Systeme und meldet fehlende Updates.', role: 'it-operations' },
      { key: 'backup', type: 'service', title: 'Zentrale Datensicherung', description: 'Tägliche Sicherung auf den Backupserver, wöchentliche Kopie in das Datenträgerarchiv.', role: 'it-operations' },
    ],
    users: [
      ['Domänenadministration', 'Admin', 'Zwei Personen des IT-Betriebs mit getrennten Administrationskonten.', 'it-operations'],
    ],
    controls: [
      ['ASST.5.2', 'this-system', 'implemented', 'Der IT-Betrieb wartet den Server im monatlichen Wartungsfenster und prüft dabei Hardwaremeldungen und freien Speicher.', undefined, 'monatlich'],
      ['BER.3.10', 'ad', 'implemented', 'Nach fünf Fehlversuchen sperrt Active Directory das Konto für 15 Minuten.', undefined, '5'],
      ['BER.5.5', 'this-system', 'not-applicable', 'Der Server hat keine biometrischen Sensoren, eine Anmeldung per Biometrie ist nicht möglich.'],
      ['BER.5.6', 'gpo', 'implemented', 'Das vorinstallierte Administratorkonto ist umbenannt und deaktiviert, das Kennwort der Fernwartungskarte wurde bei der Inbetriebnahme geändert.'],
      ['DET.3.2', 'ad', 'partial', 'Sicherheitsereignisse werden auf dem Server protokolliert.', 'Die Protokolle reichen nur etwa 30 Tage zurück, ein zentraler Protokollserver fehlt.', '90 Tage'],
      ['DET.3.2.1', 'ad', 'implemented', 'Erfolgreiche und fehlgeschlagene Anmeldungen werden über die Überwachungsrichtlinie protokolliert.'],
      ['DET.5.11', 'wsus', 'implemented', 'Die Updateverwaltung meldet fehlende Updates täglich an den IT-Betrieb.', undefined, 'die Updateverwaltung Windows'],
      ['KONF.2.1', 'gpo', 'implemented', 'Die Grundkonfiguration ist im Betriebshandbuch beschrieben und als Gruppenrichtlinie umgesetzt.'],
      ['KONF.2.3', 'gpo', 'implemented', 'Die Checkliste zur Inbetriebnahme verlangt die Änderung aller voreingestellten Zugangsdaten. Sie ist für S001 abgezeichnet.'],
      ['KONF.2.4', 'gpo', 'partial', 'Nicht benötigte Rollen und Dienste sind entfernt.', 'Der Druckwarteschlangendienst und das veraltete Protokoll SMBv1 sind noch aktiv.'],
      ['KONF.2.5', 'gpo', 'planned', 'Ein automatischer Abgleich der Konfiguration mit der Härtungsrichtlinie wird eingeführt.', 'Das Werkzeug ist ausgewählt, die Einführung folgt im nächsten Quartal.', 'vierteljährlich'],
      ['KONF.4.5', 'ad', 'implemented', 'Der Server bezieht die Zeit von zwei freigegebenen Zeitservern und gibt sie an die Domäne weiter.'],
      ['KONF.5.1', 'ad', 'alternative', 'Die Anmeldung ist nur mit persönlichen Administrationskonten möglich.', 'Statt Smartcards schützt ein getrennter Administrationsrechner mit Einmalcode den Zugang.'],
      ['KONF.7.1', 'av', 'implemented', 'Die Echtzeitprüfung ist aktiv und kann am Server nicht abgeschaltet werden.'],
      ['KONF.7.15', 'gpo', 'implemented', 'Die Windows-Firewall lässt nur die für Active Directory nötigen Verbindungen zu.'],
      ['KONF.8.1', 'wsus', 'implemented', 'Neue Sicherheitsupdates werden täglich abgeglichen und nach Freigabe verteilt.'],
      ['NOT.4.2', 'backup', 'partial', 'Der Systemzustand wird täglich gesichert.', 'Eine Wiederherstellung des Verzeichnisdienstes wurde noch nie vollständig geübt.', 'täglich'],
      ['GEB.6.2.1', 'this-system', 'implemented', 'Der Server steht im abgeschlossenen Rack im Serverraum Bad Godesberg.'],
    ],
    assessment: {
      findings: [
        ['BER.3.10', 'satisfied', 21, 'Mit einem Testkonto geprüft: Sperre nach fünf Fehlversuchen, Entsperrung nach 15 Minuten.', 'https://wiki.community-institute.example/audits/s001/kontosperre'],
        ['BER.5.6', 'satisfied', 21, 'Vorinstalliertes Konto ist deaktiviert, die Fernwartungskarte lehnt das Werkskennwort ab.'],
        ['DET.3.2', 'not-satisfied', 21, 'Das älteste Sicherheitsereignis ist 31 Tage alt. Gefordert sind 90 Tage.', 'https://wiki.community-institute.example/audits/s001/protokolle'],
        ['DET.3.2.1', 'satisfied', 21, 'Stichprobe von zehn Anmeldungen, davon drei fehlgeschlagen: alle im Protokoll gefunden.'],
        ['DET.5.11', 'satisfied', 20, 'Bericht der Updateverwaltung vom Prüftag eingesehen, keine kritischen Updates offen.'],
        ['KONF.2.1', 'satisfied', 20, 'Betriebshandbuch und wirksame Gruppenrichtlinien stimmen in 40 von 40 geprüften Einstellungen überein.'],
        ['KONF.2.3', 'satisfied', 20, 'Abgezeichnete Checkliste zur Inbetriebnahme eingesehen.'],
        ['KONF.2.4', 'not-satisfied', 20, 'SMBv1 und der Druckwarteschlangendienst sind aktiv, eine Begründung liegt nicht vor.', 'https://wiki.community-institute.example/audits/s001/dienste'],
        ['KONF.2.5', 'not-satisfied', 20, 'Es gibt keinen regelmäßigen Abgleich. Die letzte manuelle Prüfung ist nicht dokumentiert.'],
        ['KONF.7.1', 'satisfied', 20, 'Testdatei (EICAR) wurde beim Speichern sofort blockiert und gemeldet.'],
        ['KONF.7.15', 'satisfied', 20, 'Portscan aus dem Client-Netz: nur die dokumentierten Ports antworten.'],
        ['NOT.4.2', 'not-satisfied', 19, 'Tägliche Sicherungen sind vorhanden. Ein Nachweis über eine Wiederherstellung fehlt.'],
      ],
      previous: [
        ['ASST.5.2', 'satisfied', 430, 'Wartungsprotokolle der letzten sechs Monate vollständig.'],
        ['KONF.4.5', 'satisfied', 430, 'Zeitquellen geprüft, Abweichung unter einer Sekunde.'],
        ['GEB.6.2.1', 'satisfied', 430, 'Begehung des Serverraums: Rack verschlossen.'],
      ],
      poam: [
        ['DET.3.2', 'remediating', 45, 'it-operations', 'Selin Aydin', 'Zentralen Protokollserver in Betrieb nehmen und die Ereignisse 90 Tage aufbewahren.'],
        ['KONF.2.4', 'open', -5, 'it-operations', 'Selin Aydin', 'Abhängigkeiten von SMBv1 prüfen, dann SMBv1 und den Druckwarteschlangendienst abschalten.'],
        ['KONF.2.5', 'open', 90, 'it-operations', 'Selin Aydin', 'Werkzeug zum Konfigurationsabgleich einführen und vierteljährlich auswerten.'],
        ['NOT.4.2', 'investigating', 60, 'it-operations', '', 'Wiederherstellung des Verzeichnisdienstes in einer getrennten Umgebung üben und dokumentieren.'],
      ],
      risks: [
        { control: 'DET.3.2', kind: 'not-yet', reason: 'Der Protokollserver ist bestellt, aber noch nicht geliefert.', approved: true },
        { control: 'KONF.2.5', kind: 'not-yet', reason: 'Das Werkzeug für den Abgleich wird gerade ausgewählt.', approved: false },
      ],
    },
  },
  {
    key: 'A008',
    owner: ['finance', 'Karla Nowak'],
    assetId: 'A008',
    title: 'Finanzbuchhaltung',
    shortName: 'FiBu',
    description:
      'Anwendung für Finanzbuchhaltung, Zahlungsverkehr und Jahresabschluss. Rund 50 Personen arbeiten damit, die Daten liegen auf dem DB-Server der Finanzbuchhaltung.',
    boundary:
      'Die Anwendung mit Client, Anwendungsdienst und Datenbank. Betriebssystem, Netz und Arbeitsplätze werden in eigenen Sicherheitskonzepten betrachtet.',
    remarks: 'Hoher Schutzbedarf bei Vertraulichkeit und Integrität. Ein Ausfall bis zu drei Tagen ist außerhalb des Jahresabschlusses tragbar.',
    sensitivity: 'hoch',
    impact: ['hoch', 'hoch', 'normal'],
    authorizedDaysAgo: 95,
    informationTypes: [
      ['Finanzdaten', 'Buchungen, Konten, Zahlungsläufe und Abschlüsse.'],
      ['Kundendaten', 'Rechnungsanschriften und Bankverbindungen von Kunden und Lieferanten.'],
    ],
    thisSystem: 'Die Finanzbuchhaltung als Ganzes.',
    components: [
      { key: 'app', type: 'software', title: 'Buchhaltungssoftware', description: 'Standardsoftware für Buchhaltung und Zahlungsverkehr mit eigenem Rollen- und Rechtekonzept.', role: 'finance' },
      { key: 'db', type: 'software', title: 'Datenbank der Finanzbuchhaltung', description: 'Datenbank auf dem DB-Server der Finanzbuchhaltung, nur vom Anwendungsdienst erreichbar.', role: 'it-operations' },
      { key: 'sso', type: 'service', title: 'Zentrale Anmeldung', description: 'Anmeldung über Active Directory auf dem Domänen-Controller.', role: 'it-operations' },
      { key: 'handbuch', type: 'guidance', title: 'Betriebshandbuch Finanzbuchhaltung', description: 'Beschreibt Grundkonfiguration, Rollen, Updates und Sicherung der Anwendung.', role: 'finance' },
    ],
    users: [
      ['Buchhaltung', 'FiBu', 'Erfasst Buchungen und Zahlungen. Zahlungen über 10.000 Euro geben zwei Personen frei.', 'finance'],
      ['Anwendungsbetreuung', 'AB', 'Pflegt Rollen, Mandanten und Updates der Anwendung.', 'it-operations'],
    ],
    controls: [
      ['ASST.2.4', 'app', 'planned', 'Die Softwarebestandteile sollen mit dem nächsten Wartungsvertrag vom Hersteller geliefert werden.', 'Die Anforderung ist in den Vertragsentwurf aufgenommen.'],
      ['BER.3.7', 'sso', 'implemented', 'Die Anmeldung läuft über Active Directory. Eigene Kennwörter der Anwendung gibt es nicht.'],
      ['BER.3.11', 'sso', 'implemented', 'Die Kontosperre des Verzeichnisdienstes gilt auch für die Anwendung.', undefined, '5'],
      ['BER.3.13', 'app', 'partial', 'Die Anwendung sperrt sich nach Inaktivität.', 'Die Frist steht noch auf 60 statt 15 Minuten.', '15 Minuten'],
      ['BER.5.7', 'app', 'implemented', 'Das Installationskonto des Herstellers ist deaktiviert und wird nur für Wartungen freigeschaltet.'],
      ['BER.5.11', 'db', 'implemented', 'Das Kennwort des Datenbankdienstes liegt verschlüsselt vor. Nur der Anwendungsdienst kann es lesen.'],
      ['DET.3.1', 'app', 'implemented', 'Anmeldungen, Stammdatenänderungen und Zahlungsfreigaben werden protokolliert.', undefined, '180 Tage'],
      ['DET.3.1.2', 'app', 'partial', 'Änderungen an Rollen werden protokolliert.', 'Direkte Zugriffe der Datenbankadministration werden nicht erfasst.'],
      ['KONF.6.6', 'app', 'implemented', 'Mandanten und Buchungskreise sind getrennt. Der Zugriff richtet sich nach der Rolle.'],
      ['KONF.6.7', 'app', 'implemented', 'Zahlungsfreigabe, Rollenpflege und Periodenabschluss sind eigenen Rollen vorbehalten.'],
      ['KONF.8.2', 'handbuch', 'alternative', 'Updates werden monatlich nach einem Test in der Testumgebung eingespielt.', 'Eine automatische Installation gefährdet den Periodenabschluss. Kritische Updates folgen innerhalb von drei Tagen.'],
      ['KONF.10.1', 'handbuch', 'implemented', 'Die Grundkonfiguration ist im Betriebshandbuch beschrieben und wird bei jedem Update geprüft.'],
      ['KONF.10.3', 'handbuch', 'implemented', 'Voreingestellte Zugangsdaten wurden bei der Einführung geändert, die Abnahme ist dokumentiert.'],
      ['KONF.11.1', 'sso', 'implemented', 'Ohne Anmeldung sind weder Daten noch Berichte erreichbar.'],
      ['KONF.14.1', 'db', 'partial', 'Die Verbindung vom Client zum Anwendungsdienst ist mit TLS 1.2 verschlüsselt.', 'Die Verbindung zur Datenbank ist noch unverschlüsselt.', 'BSI TR-02102-2'],
      ['NOT.4.3', 'db', 'implemented', 'Die Datenbank wird täglich vollständig und stündlich inkrementell gesichert. Die Wiederherstellung wird halbjährlich getestet.', undefined, 'täglich'],
    ],
    assessment: {
      findings: [
        ['BER.3.7', 'satisfied', 33, 'Anmeldung mit deaktiviertem Verzeichniskonto wird abgelehnt.'],
        ['BER.3.11', 'satisfied', 33, 'Kontosperre über die Anmeldemaske der Anwendung ausgelöst und bestätigt.'],
        ['BER.3.13', 'not-satisfied', 33, 'Die Sperre griff im Test erst nach 60 Minuten.', 'https://wiki.community-institute.example/audits/a008/sperre'],
        ['BER.5.7', 'satisfied', 33, 'Das Herstellerkonto ist deaktiviert, die letzte Freischaltung ist im Ticketsystem begründet.'],
        ['DET.3.1', 'satisfied', 32, 'Stichprobe von fünf Zahlungsfreigaben: alle mit Konto und Zeitpunkt protokolliert.'],
        ['DET.3.1.2', 'not-satisfied', 32, 'Ein testweise direkt in der Datenbank geänderter Datensatz erscheint in keinem Protokoll.'],
        ['KONF.6.6', 'satisfied', 32, 'Mit einem Testkonto der Buchhaltung war kein Zugriff auf den zweiten Mandanten möglich.'],
        ['KONF.6.7', 'satisfied', 32, 'Rollenmatrix geprüft: Zahlungsfreigabe und Rollenpflege sind nie in einer Hand.', 'https://wiki.community-institute.example/audits/a008/rollen'],
        ['KONF.8.2', 'satisfied', 32, 'Updateprotokolle der letzten sechs Monate geprüft. Kritische Updates kamen nach höchstens drei Tagen.'],
        ['KONF.14.1', 'not-satisfied', 31, 'Mitschnitt zwischen Anwendungsdienst und Datenbank zeigt Klartext.', 'https://wiki.community-institute.example/audits/a008/transport'],
        ['NOT.4.3', 'satisfied', 31, 'Protokoll der letzten Wiederherstellung eingesehen, Dauer 70 Minuten.'],
      ],
      previous: [
        ['KONF.10.1', 'satisfied', 410, 'Betriebshandbuch liegt vor und ist freigegeben.'],
        ['KONF.10.3', 'satisfied', 410, 'Abnahmeprotokoll der Einführung eingesehen.'],
      ],
      poam: [
        ['BER.3.13', 'remediating', 10, 'finance', 'Karla Nowak', 'Sperrfrist in der Grundkonfiguration auf 15 Minuten setzen und verteilen.'],
        ['DET.3.1.2', 'open', 75, 'it-operations', '', 'Überwachung administrativer Zugriffe in der Datenbank aktivieren.'],
        ['KONF.14.1', 'remediating', -12, 'it-operations', '', 'Zertifikat für den DB-Server ausstellen und TLS für die Datenbankverbindung erzwingen.'],
      ],
    },
  },
  {
    key: 'N901',
    owner: ['it-operations', 'Selin Aydin'],
    assetId: 'N901',
    title: 'Internes Netz',
    shortName: 'LAN',
    description:
      'Internes Netz der Standorte Bad Godesberg und Beuel. Eine Standleitung koppelt beide Standorte, die Vertriebsbüros sind über VPN angebunden.',
    boundary:
      'Switche, Router, Firewalls und WLAN-Access-Points beider Standorte mit ihren Netzsegmenten. Nicht enthalten sind der Internetanschluss und die angeschlossenen Endgeräte.',
    remarks: 'Der Schutzbedarf ergibt sich aus den übertragenen Daten der Server und der Produktionssteuerung.',
    sensitivity: 'hoch',
    impact: ['hoch', 'hoch', 'hoch'],
    informationTypes: [['Netzwerk-Verkehr', 'Alle zwischen den Standorten, Servern und Clients übertragenen Daten.']],
    thisSystem: 'Das interne Netz beider Standorte als Ganzes.',
    components: [
      { key: 'fw', type: 'hardware', title: 'Firewall', description: 'Firewall je Standort, trennt die internen Netzsegmente und den Übergang ins Internet.', role: 'it-operations' },
      { key: 'switch', type: 'hardware', title: 'Zentrale Switche', description: 'Verwaltete Switche in den Technikräumen Bad Godesberg und Beuel.', role: 'it-operations' },
      { key: 'wlan', type: 'hardware', title: 'WLAN-Access-Points', description: 'Zentral verwaltete Access-Points für Firmen- und Gastnetz.', role: 'it-operations' },
      { key: 'netzplan', type: 'plan', title: 'Netzplan', description: 'Aktueller Plan aller Segmente, Übergänge und Netzkomponenten im internen Wiki.', role: 'it-operations' },
    ],
    users: [['Netzadministration', 'Netz', 'Betreut Switche, Firewalls und WLAN beider Standorte.', 'it-operations']],
    controls: [
      ['ASST.2.2.1', 'switch', 'planned', 'Unbekannte Geräte sollen über die Netzzugangskontrolle erkannt und gemeldet werden.', 'Abhängig von der Einführung der Netzzugangskontrolle.'],
      ['ARCH.2.1', 'fw', 'implemented', 'Server, Clients, Produktion, Telefonie, Verwaltung der Netzkomponenten und Gäste liegen in eigenen Segmenten.'],
      ['ARCH.2.2', 'fw', 'implemented', 'Zwischen den Segmenten ist nur erlaubt, was im Regelwerk begründet ist.', undefined, 'des freigegebenen Firewall-Regelwerks'],
      ['ARCH.2.2.2', 'wlan', 'implemented', 'Das Gastnetz führt direkt ins Internet und hat keinen Übergang ins interne Netz.'],
      ['ARCH.2.2.3', 'fw', 'implemented', 'Clients erreichen Server nur über die Ports der freigegebenen Anwendungen.'],
      ['ARCH.2.2.5', 'fw', 'partial', 'Die Produktionssteuerung in Beuel liegt in einem eigenen Segment.', 'Der Fernwartungszugang des Anlagenherstellers ist noch dauerhaft geöffnet.'],
      ['ARCH.2.2.7', 'switch', 'partial', 'Switche und Firewalls werden aus einem eigenen Segment verwaltet.', 'Die Access-Points in Beuel sind noch aus dem Client-Netz erreichbar.'],
      ['ARCH.2.5', 'netzplan', 'implemented', 'Der Netzplan zeigt alle Segmente und Übergänge. Er wird bei jeder Änderung aktualisiert.'],
      ['ARCH.4.1', 'switch', 'planned', 'Geräte sollen sich künftig mit Zertifikat am Netz anmelden (IEEE 802.1X).', 'Der Test in der IT-Abteilung läuft.'],
      ['ARCH.5.1', 'fw', 'implemented', 'Verbindungen zwischen den Standorten und nach außen laufen über die Firewall und werden dort geprüft.'],
      ['ARCH.5.1.1', 'fw', 'implemented', 'Telnet, FTP und SMBv1 sind zwischen den Segmenten gesperrt.'],
      ['ARCH.8.1', 'switch', 'partial', 'In Bad Godesberg sind die zentralen Switche doppelt vorhanden.', 'In Beuel gibt es nur einen zentralen Switch, ein Ersatzgerät liegt bereit.'],
      ['DET.4.13', 'switch', 'implemented', 'Das Systemmanagement überwacht Erreichbarkeit und Auslastung und alarmiert den IT-Betrieb.', undefined, '99,5 % Erreichbarkeit im Monat'],
      ['GEB.6.3', 'switch', 'implemented', 'Alle zentralen Netzkomponenten stehen in abgeschlossenen Technikräumen.'],
    ],
  },
  {
    key: 'U001',
    owner: ['hr', 'Tomasz Lind'],
    assetId: 'U001',
    title: 'Mitarbeitende (alle Standorte)',
    shortName: 'Mitarbeitende',
    description:
      'Rund 500 Mitarbeitende des Community Institute Auckland in Verwaltung, Produktion und Vertrieb. Das Konzept beschreibt Schulung, Verhalten am Arbeitsplatz und den Umgang mit Passwörtern.',
    boundary:
      'Alle Personen mit Arbeitsvertrag an den Standorten Bad Godesberg und Beuel sowie in den Vertriebsbüros. Externe Dienstleister sind nicht enthalten.',
    remarks:
      'Die Vorgaben zu Passwörtern stammen aus der Passwortrichtlinie des BSI. Sie ist als Komponentendefinition eingebunden und kann aus der BSI-Bibliothek importiert werden.',
    sensitivity: 'normal',
    impact: ['normal', 'normal', 'normal'],
    authorizedDaysAgo: 60,
    informationTypes: [['Personaldaten', 'Schulungsnachweise, Verpflichtungserklärungen und Vertragsdaten.']],
    thisSystem: 'Die Gruppe aller Mitarbeitenden des Community Institute Auckland.',
    components: [
      { key: 'pw-richtlinie', fromPasswortrichtlinie: 'Passwortrichtlinie', role: 'information-system-security-officer' },
      { key: 'pw-manager', fromPasswortrichtlinie: 'Bereitgestellter Passwortmanager', role: 'it-operations' },
      { key: 'pw-recycling', fromPasswortrichtlinie: 'Blockieren von Passwort-Recycling', role: 'it-operations' },
      { key: 'pw-trivial', fromPasswortrichtlinie: 'Blockieren von Trivialpasswörtern', role: 'it-operations' },
      { key: 'schulung', type: 'process-procedure', title: 'Schulungsprogramm Informationssicherheit', description: 'Einführung am ersten Arbeitstag, jährliche Online-Schulung und simulierte Phishing-Mails.', role: 'information-system-security-officer' },
      { key: 'personal', type: 'process-procedure', title: 'Personalprozesse Eintritt und Austritt', description: 'Checklisten der Personalabteilung für Einstellung, Wechsel und Austritt.', role: 'hr' },
    ],
    users: [
      ['Mitarbeitende', 'MA', 'Alle Beschäftigten mit eigenem Zugangskonto.', 'hr'],
      ['Mitarbeitende der Produktion', 'Prod', 'Rund 310 Personen in Beuel, die sich gemeinsam genutzte Terminals teilen.', 'hr'],
    ],
    controls: [
      ['PERS.3.3', 'personal', 'implemented', 'Alle neuen Mitarbeitenden unterschreiben die Verpflichtung zu Betriebs- und Geschäftsgeheimnissen vor dem ersten Arbeitstag.'],
      ['PERS.3.7', 'personal', 'implemented', 'Die Einarbeitung folgt einer Checkliste und enthält eine Einführung in die Informationssicherheit.'],
      ['PERS.4.2', 'schulung', 'partial', 'Die Verwaltung nimmt jährlich an der Online-Schulung teil.', 'In der Produktion haben erst 60 Prozent teilgenommen, weil Zugänge fehlen.', 'jährlich'],
      ['PERS.6.1', 'personal', 'implemented', 'Beim Austritt stößt die Personalabteilung Rückgabe, Sperrung der Zugänge und Schlüsselabgabe an.'],
      ['SENS.2.2', 'schulung', 'implemented', 'Meldewege stehen im Wiki, auf Aushängen und auf der Rückseite der Werksausweise.'],
      ['SENS.4.1', 'pw-richtlinie', 'implemented', 'Die Passwortrichtlinie gilt für alle Mitarbeitenden und ist Teil der jährlichen Schulung.'],
      ['SENS.4.1.1', 'pw-richtlinie', 'implemented', 'Die Schulung zeigt, wie Passwörter verdeckt eingegeben werden. Laptops haben Blickschutzfolien.'],
      ['SENS.4.1.2', 'pw-richtlinie', 'implemented', 'Die Richtlinie untersagt, dienstliche Passwörter mehrfach oder privat zu verwenden.'],
      ['SENS.4.1.3', 'pw-richtlinie', 'implemented', 'Empfohlen werden Passphrasen ab 14 Zeichen. Der Passwortmanager erzeugt alle übrigen Passwörter.'],
      ['SENS.4.1.4', 'pw-richtlinie', 'partial', 'Passwörter dürfen nur im Passwortmanager gespeichert werden.', 'An Terminals in der Produktion wurden noch Notizzettel gefunden.'],
      ['SENS.4.1.5', 'pw-richtlinie', 'not-applicable', 'Biometrische Anmeldung ist auf allen dienstlichen Geräten abgeschaltet.'],
      ['SENS.4.1.6', 'pw-richtlinie', 'partial', 'Die Weitergabe persönlicher Zugangsdaten ist untersagt.', 'In zwei Schichten wurde ein persönliches Konto gemeinsam benutzt.'],
      ['BER.6.1', 'pw-manager', 'partial', 'Der Passwortmanager ist auf allen Laptops und PCs der Verwaltung installiert.', 'Die Terminals der Produktion folgen mit dem nächsten Gerätewechsel.'],
      ['BER.6.2', 'pw-recycling', 'implemented', 'Der Verzeichnisdienst lehnt die letzten 24 Passwörter eines Kontos ab.'],
      ['BER.6.3', 'pw-trivial', 'planned', 'Eine Sperrliste mit häufigen und bekannt gewordenen Passwörtern wird im Verzeichnisdienst eingerichtet.', 'Die Liste liegt vor, der Test beginnt nach dem Jahresabschluss.'],
      ['SENS.7.7', 'schulung', 'implemented', 'Phishing-Übungen und die Schulung behandeln verdächtige Anhänge. Eine Meldetaste ist im E-Mail-Programm eingebaut.'],
      ['SENS.8.2', 'schulung', 'implemented', 'Vertrauliche Unterlagen gehören vor dem Verlassen des Arbeitsplatzes in den Schrank. Abschließbare Rollcontainer sind vorhanden.'],
      ['SENS.9.1', 'schulung', 'implemented', 'Der Vertrieb ist geschult, unterwegs keine vertraulichen Daten offen zu bearbeiten.'],
    ],
    assessment: {
      findings: [
        ['PERS.3.3', 'satisfied', 14, 'Zwanzig zufällig gewählte Personalakten enthalten die unterschriebene Verpflichtung.'],
        ['PERS.4.2', 'not-satisfied', 14, 'Teilnahmequote 97 Prozent in der Verwaltung, 60 Prozent in der Produktion.', 'https://wiki.community-institute.example/audits/u001/schulungsquote'],
        ['PERS.6.1', 'satisfied', 14, 'Bei zehn Austritten wurden alle Zugänge am letzten Arbeitstag gesperrt.'],
        ['SENS.2.2', 'satisfied', 13, 'Zwölf Befragte an drei Standorten konnten den Meldeweg nennen.'],
        ['SENS.4.1', 'satisfied', 13, 'Richtlinie ist veröffentlicht, die Befragten kennen die wichtigsten Regeln.'],
        ['SENS.4.1.2', 'satisfied', 13, 'Verbot ist in der Richtlinie enthalten und den Befragten bekannt.'],
        ['SENS.4.1.4', 'not-satisfied', 13, 'Begehung der Produktion: an drei von zwölf Terminals klebten Passwörter.', 'https://wiki.community-institute.example/audits/u001/begehung'],
        ['SENS.4.1.6', 'not-satisfied', 13, 'Zwei Schichten nutzen ein gemeinsames persönliches Konto.'],
        ['BER.6.1', 'not-satisfied', 13, 'Der Passwortmanager fehlt auf allen zwölf Terminals der Produktion.'],
        ['BER.6.2', 'satisfied', 13, 'Ein zuvor benutztes Passwort wurde beim Wechsel abgelehnt.'],
        ['BER.6.3', 'not-satisfied', 13, 'Das Passwort „Auckland2024!“ wurde im Test angenommen.'],
        ['SENS.8.2', 'satisfied', 13, 'Abendliche Begehung der Verwaltung ohne Beanstandung.'],
      ],
      previous: [
        ['PERS.3.7', 'satisfied', 400, 'Checklisten der Einarbeitung vollständig.'],
        ['SENS.7.7', 'satisfied', 400, 'Phishing-Übung: 4 Prozent haben den Anhang geöffnet, 61 Prozent haben gemeldet.'],
      ],
      poam: [
        ['PERS.4.2', 'remediating', 40, 'hr', 'Tomasz Lind', 'Schulung für die Produktion als Präsenztermin je Schicht anbieten.'],
        ['SENS.4.1.4', 'remediating', -3, 'production', '', 'Notizzettel entfernen und betroffene Passwörter ändern.'],
        ['SENS.4.1.6', 'open', 30, 'production', '', 'Für jede Person ein eigenes Konto mit schneller Ummeldung per Werksausweis einrichten.'],
        ['BER.6.1', 'open', 120, 'it-operations', '', 'Terminals der Produktion austauschen und den Passwortmanager verteilen.'],
        ['BER.6.3', 'investigating', 50, 'it-operations', 'Selin Aydin', 'Sperrliste im Verzeichnisdienst testen und aktivieren.'],
      ],
      risks: [
        {
          control: 'SENS.4.1.6',
          kind: 'never',
          reason: 'An den Terminals der Produktion dauert eine Ummeldung zu lange. Der Hersteller bietet keine schnellere Anmeldung an.',
          description: 'Jemand ändert unter dem gemeinsamen Konto einen Auftrag. Niemand kann später feststellen, wer es war.',
          likelihood: 'frequent',
          impact: 'limited',
          impactReason: 'Ein falscher Auftrag kostet höchstens eine Schicht. Kunden bemerken davon nichts.',
          inPlace: 'Der Zugang zur Produktion ist mit Ausweisen gesichert. Die Terminals haben keinen Zugriff auf das Internet.',
          treatment: 'mitigate',
          measures: 'Das gemeinsame Konto darf nur Aufträge melden. Der Schichtplan zeigt, wer am Terminal gearbeitet hat.',
          residual: ['medium', 'limited'],
        },
      ],
    },
  },
  {
    key: 'R002',
    responsibilities: [['GEB.1.1.2', ['facility']], ['GEB.7.1', ['facility']]],
    owner: ['facility', 'Mirko Haas'],
    assetId: 'R002',
    title: 'Serverraum Bad Godesberg',
    shortName: 'SR-BG',
    description:
      'Serverraum im Verwaltungsgebäude Bad Godesberg. Hier stehen die zentralen Server der Verwaltung, darunter Domänen-Controller, Dateiserver und Datenbankserver.',
    boundary:
      'Der Raum mit Tür, Zutrittskontrolle, Stromversorgung, Klimatisierung und Brandmeldung. Nicht enthalten sind die Server selbst und der Technikraum.',
    remarks: 'Der Raum übernimmt den höchsten Schutzbedarf der darin betriebenen Server.',
    sensitivity: 'erhöht',
    impact: ['hoch', 'hoch', 'hoch'],
    informationTypes: [
      ['Systemdaten', 'Alle auf den Servern im Raum verarbeiteten Daten.'],
      ['Backup-Daten', 'Sicherungen vor der Auslagerung in das Datenträgerarchiv.'],
    ],
    thisSystem: 'Der Serverraum Bad Godesberg als Ganzes.',
    components: [
      { key: 'zutritt', type: 'physical', title: 'Zutrittskontrolle Serverraum', description: 'Stahltür mit elektronischem Schloss, Freigabe über den Werksausweis.', role: 'facility' },
      { key: 'usv', type: 'hardware', title: 'Unterbrechungsfreie Stromversorgung', description: 'USV für alle Server mit Überwachung und automatischem Herunterfahren.', role: 'facility' },
      { key: 'klima', type: 'hardware', title: 'Klimaanlage', description: 'Eigenes Klimagerät mit Messung von Temperatur und Luftfeuchtigkeit.', role: 'facility' },
      { key: 'brand', type: 'physical', title: 'Brandmeldung und Löschmittel', description: 'Rauchmelder mit Aufschaltung auf die Hauszentrale und CO₂-Feuerlöscher an der Tür.', role: 'facility' },
    ],
    users: [
      ['Zutrittsberechtigte des IT-Betriebs', 'IT', 'Sechs Personen mit dauerhafter Zutrittsberechtigung.', 'it-operations'],
      ['Haustechnik', 'HT', 'Wartet Strom, Klima und Brandschutz. Zutritt nur nach Anmeldung.', 'facility'],
    ],
    controls: [
      ['GEB.1.1.2', 'this-system', 'implemented', 'Die Haustechnik betreut Gebäude und Räume. Für den Serverraum stimmt sie sich mit dem IT-Betrieb ab.'],
      ['GEB.1.3', 'this-system', 'implemented', 'Die Geschäftsführung hat den Raum für den Betrieb von Servern mit hohem Schutzbedarf freigegeben.'],
      ['GEB.3.3', 'zutritt', 'implemented', 'Zutritt haben nur sechs Personen mit freigeschaltetem Werksausweis. Externe werden begleitet.'],
      ['GEB.3.3.2', 'zutritt', 'implemented', 'Das elektronische Schloss speichert Ausweis und Zeitpunkt jedes Zutritts für 90 Tage.'],
      ['GEB.3.6', 'zutritt', 'planned', 'Die Tür soll an die Einbruchmeldeanlage des Gebäudes angeschlossen werden.', 'Das Angebot liegt vor.', 'DIN EN 50131'],
      ['GEB.6.4', 'this-system', 'not-applicable', 'Ein normgerechtes Rechenzentrum ist für die Größe der Verwaltung nicht wirtschaftlich. Die Geschäftsführung hat die Entscheidung dokumentiert.', undefined, 'DIN EN 50600'],
      ['GEB.7.1', 'zutritt', 'implemented', 'Die Haustechnik verwaltet den Notschlüssel im Schlüsseltresor und dokumentiert jede Ausgabe.'],
      ['GEB.9.1', 'usv', 'implemented', 'Zwei getrennte Stromkreise versorgen die Racks. Die Anlage wird alle vier Jahre geprüft.'],
      ['GEB.9.1.3', 'usv', 'partial', 'Die USV überbrückt 20 Minuten und fährt die Server danach geordnet herunter.', 'Gefordert sind 30 Minuten, die Batterien werden ersetzt.', '30 Minuten'],
      ['GEB.10.1', 'klima', 'implemented', 'Das Klimagerät hält den Raum auf 22 bis 25 °C.', undefined, 'höchstens 27 °C'],
      ['GEB.10.1.2', 'klima', 'implemented', 'Temperatur und Luftfeuchtigkeit werden laufend gemessen. Bei Überschreitung erhält der IT-Betrieb eine Nachricht.', undefined, '27 °C und 60 % Luftfeuchtigkeit'],
      ['GEB.10.2', 'brand', 'implemented', 'Der Raum ist im Brandschutzkonzept des Gebäudes enthalten, Kartons und Papier sind verboten.'],
      ['GEB.10.2.5', 'brand', 'implemented', 'Rauchmelder in Raum und Zwischendecke alarmieren die Hauszentrale und den Bereitschaftsdienst.'],
      ['GEB.10.3', 'this-system', 'alternative', 'Über dem Raum verläuft eine Wasserleitung.', 'Die Leitung lässt sich nicht verlegen. Eine Auffangwanne mit Ablauf schützt die Racks.'],
      ['GEB.10.3.2', 'this-system', 'planned', 'Unter der Auffangwanne soll ein Wassermelder angebracht werden.', 'Wird mit dem Anschluss der Einbruchmeldeanlage beauftragt.'],
    ],
  },
];

type Rating = [Likelihood, Impact];
/**
 * Risks of the processes (ADR-0115 §5): one in each stage, so that the dashboard has something to show. `stage`: how far it is.
 * GP-03 and GP-05 have none, as TALOS names processes without an analysis.
 */
export interface ProcessRiskContent {
  process: string;
  threat: string;
  title: string;
  goals: Goal[];
  owner: string;
  description: string;
  inPlace: string;
  stage: 'found' | 'submitted' | 'approved' | 'done';
  rating?: Rating;
  impactReason?: string;
  treatment?: Treatment;
  measures?: string;
  /** In days. */
  due?: number;
  residual?: Rating;
  priority?: number;
}

export const PROCESS_RISKS: ProcessRiskContent[] = [
  {
    process: 'GP-06', threat: 'G 0.39', title: 'Schadprogramme legen die IT lahm', goals: ['confidentiality', 'integrity', 'availability'], owner: 'Selin Aydin', stage: 'submitted', priority: 1,
    description: 'Ein Schadprogramm kommt über eine E-Mail in das Netz und verschlüsselt die Server. Alle Standorte stehen still.',
    inPlace: 'Virenschutz auf allen Rechnern, tägliche Datensicherung.', rating: ['frequent', 'existential'], impactReason: 'Ohne IT gibt es weder Aufträge noch Fertigung. Nach wenigen Tagen drohen Vertragsstrafen.',
    treatment: 'mitigate', measures: 'Eine Kopie der Datensicherung liegt getrennt vom Netz. Makros aus E-Mails sind gesperrt.', due: 60, residual: ['medium', 'considerable'],
  },
  {
    process: 'GP-02', threat: 'G 0.1', title: 'Feuer in der Fertigung', goals: ['availability'], owner: 'Produktionsleitung', stage: 'approved', priority: 2,
    description: 'Ein Brand zerstört die Anlagen am Standort Beuel. Die Fertigung fällt für Wochen aus.',
    inPlace: 'Brandmelder und Feuerlöscher, jährliche Prüfung.', rating: ['rare', 'existential'], impactReason: 'Es gibt nur diese eine Fertigung.',
    treatment: 'transfer', measures: 'Eine Versicherung gegen Betriebsausfall und ein Vertrag mit einem Partnerbetrieb.', due: 90, residual: ['rare', 'limited'],
  },
  {
    process: 'GP-02', threat: 'G 0.22', title: 'Falsche Steuerdaten beschädigen Anlagen', goals: ['integrity'], owner: 'Produktionsleitung', stage: 'submitted', priority: 1,
    description: 'Jemand ändert über einen Fernzugang die Steuerdaten. Anlagen gehen kaputt, und Menschen können zu Schaden kommen.',
    inPlace: 'Der Fernzugang des Herstellers ist nur auf Anfrage offen.', rating: ['medium', 'existential'], impactReason: 'Verletzte Menschen und ein Stillstand von mehreren Wochen.',
    treatment: 'mitigate', measures: 'Ein eigenes Netz für die Steuerung. Änderungen gibt eine zweite Person frei.', due: 120, residual: ['medium', 'existential'],
  },
  {
    process: 'GP-04', threat: 'G 0.45', title: 'Verlust von Buchungsdaten', goals: ['integrity'], owner: 'Karla Nowak', stage: 'done',
    description: 'Eine defekte Datenbank macht die Buchungen der letzten Tage unbrauchbar.',
    inPlace: 'Tägliche Datensicherung.', rating: ['medium', 'considerable'], impactReason: 'Fristen für das Finanzamt lassen sich nicht halten.',
    treatment: 'mitigate', measures: 'Die Rücksicherung wird jedes Quartal geübt.', due: -20, residual: ['rare', 'limited'],
  },
  {
    process: 'GP-01', threat: 'G 0.42', title: 'Betrug mit gefälschten Aufträgen', goals: ['confidentiality', 'integrity'], owner: 'Vertriebsleitung', stage: 'approved',
    description: 'Jemand gibt sich am Telefon als Kundin aus und lässt eine Lieferung umleiten.',
    inPlace: 'Rückruf bei neuen Adressen.', rating: ['very-frequent', 'limited'], impactReason: 'Der Schaden bleibt bei einer Lieferung.',
    treatment: 'mitigate', measures: 'Schulung des Vertriebs. Neue Lieferadressen bestätigt der Kunde schriftlich.', due: 30, residual: ['medium', 'limited'],
  },
  {
    process: 'GP-06', threat: 'G 0.33', title: 'Ausfall von Schlüsselpersonen in der IT', goals: ['availability'], owner: 'Selin Aydin', stage: 'found',
    description: 'Zwei Personen kennen die Server. Fallen beide aus, kann niemand eine Störung beheben.', inPlace: 'Ein Betriebshandbuch ist in Arbeit.',
  },
];
