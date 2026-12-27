/**
 * How likely, how bad, and the level that follows: the scales and the matrix of BSI-Standard 200-3 (tables 8 and 9, figure 3). An institution
 * can have its own names, criteria and matrix (`riskMethod.ts`); the grades stay. Texts: `risk_likelihood_<id>`, `risk_impact_<id>`, `risk_level_<id>`.
 * Pure. Decision IDs: ADR-0103 §3, ADR-0114.
 */
export const LIKELIHOODS = ['rare', 'medium', 'frequent', 'very-frequent'] as const;
export const IMPACTS = ['negligible', 'limited', 'considerable', 'existential'] as const;
export type Likelihood = (typeof LIKELIHOODS)[number];
export type Impact = (typeof IMPACTS)[number];
export const RISK_LEVELS = ['low', 'medium', 'high', 'very-high'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

/** One row per impact, one column per likelihood. */
export type RiskMatrix = Readonly<Record<Impact, readonly [RiskLevel, RiskLevel, RiskLevel, RiskLevel]>>;
export const BSI_MATRIX: RiskMatrix = {
  negligible: ['low', 'low', 'low', 'low'],
  limited: ['low', 'low', 'medium', 'high'],
  considerable: ['medium', 'medium', 'high', 'very-high'],
  existential: ['medium', 'high', 'very-high', 'very-high'],
};

export const riskLevel = (likelihood: Likelihood, impact: Impact, matrix = BSI_MATRIX): RiskLevel => matrix[impact][LIKELIHOODS.indexOf(likelihood)]!;
export const isAbove = (level: RiskLevel, limit: RiskLevel): boolean => RISK_LEVELS.indexOf(level) > RISK_LEVELS.indexOf(limit);

/** What is done about it: BSI's four options, by the names OSCAL has for the `type` of a response. */
export const TREATMENTS = ['mitigate', 'avoid', 'transfer', 'accept'] as const;
export type Treatment = (typeof TREATMENTS)[number];
