/**
 * The libraries besides BSI's that TALOS offers, and which of their files (ADR-0112). Chosen by hand: official, free to use, JSON, and valid for
 * TALOS. A path starts with the prefix of its library, so that it is unique next to BSI's paths and relative links between files still work;
 * `src/data/librarySources.ts` turns it into an address. `gen-other-libraries.mjs` reads the files and writes src/data/library-others.json.
 */
const NIST = 'nist/nist.gov';
const rev5 = (name) => `${NIST}/SP800-53/rev5/json/NIST_SP-800-53_rev5_${name}.json`;
const ism = (name) => `ism/ISM_${name}.json`;

export const OTHER_LIBRARIES = {
  nist: {
    publisher: 'NIST',
    source: 'https://github.com/usnistgov/oscal-content',
    rawBase: 'https://raw.githubusercontent.com/usnistgov/oscal-content/main/',
    license: 'CC0-1.0',
    files: [
      [rev5('catalog'), 'NIST SP 800-53 Rev. 5'],
      [rev5('LOW-baseline_profile'), 'NIST SP 800-53 Rev. 5: LOW baseline'],
      [rev5('MODERATE-baseline_profile'), 'NIST SP 800-53 Rev. 5: MODERATE baseline'],
      [rev5('HIGH-baseline_profile'), 'NIST SP 800-53 Rev. 5: HIGH baseline'],
      [rev5('PRIVACY-baseline_profile'), 'NIST SP 800-53 Rev. 5: PRIVACY baseline'],
      [`${NIST}/CSF/v2.0/json/NIST_CSF_v2.0_catalog.json`, 'NIST Cybersecurity Framework 2.0'],
      [`${NIST}/SP800-171/rev3/json/NIST_SP800-171_rev3_catalog.json`, 'NIST SP 800-171 Rev. 3'],
      [`${NIST}/SP800-172/rev3/json/NIST_SP800-172_rev3_catalog.json`, 'NIST SP 800-172 Rev. 3'],
      [`${NIST}/SP800-218/ver1/json/NIST_SP800-218_ver1_catalog.json`, 'NIST SP 800-218: Secure Software Development Framework'],
      [`${NIST}/AI100-1/ver1/json/NIST_AI-RMF_v1_catalog.json`, 'NIST AI Risk Management Framework 1.0'],
    ],
  },
  ism: {
    publisher: 'ASD',
    source: 'https://github.com/AustralianCyberSecurityCentre/ism-oscal',
    rawBase: 'https://raw.githubusercontent.com/AustralianCyberSecurityCentre/ism-oscal/main/',
    license: 'CC-BY-4.0',
    files: [
      [ism('catalog'), 'Information security manual (ISM)'],
      [ism('NON_CLASSIFIED-baseline_profile'), 'ISM: Non-classified'],
      [ism('OFFICIAL_SENSITIVE-baseline_profile'), 'ISM: OFFICIAL: Sensitive'],
      [ism('PROTECTED-baseline_profile'), 'ISM: PROTECTED'],
      [ism('SECRET-baseline_profile'), 'ISM: SECRET'],
      [ism('TOP_SECRET-baseline_profile'), 'ISM: TOP SECRET'],
    ],
  },
};

/** One entry of the index. `text`: the file as fetched. The sha is the one git gives the file, as in BSI's index. */
export function otherLibraryEntry({ path, title, publisher, text, sha, details }) {
  const document = JSON.parse(text);
  const artifactType = Object.keys(document).find((k) => k !== '$schema');
  const { documentTitle, ...rest } = details(document);
  return {
    path,
    artifactType,
    title,
    category: artifactType === 'profile' ? 'Profil' : 'Anwenderkatalog',
    publisher,
    sha,
    size: Buffer.byteLength(text),
    language: 'en',
    ...rest,
    ...(documentTitle && documentTitle !== title ? { documentTitle } : {}),
  };
}

export const rawAddress = ({ rawBase }, path) => rawBase + path.slice(path.indexOf('/') + 1).split('/').map(encodeURIComponent).join('/');
