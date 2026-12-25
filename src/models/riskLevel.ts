/**
 * How likely, how bad, and the level that follows: the scales and the matrix of BSI-Standard 200-3 (tables 8 and 9, figure 3). Fixed for
 * now; an institution's own scales come with the risk register. Texts: `risk_likelihood_<id>`, `risk_impact_<id>`, `risk_level_<id>`.
 * Pure. Decision IDs: ADR-0103 §3.
 */
export const LIKELIHOODS = ['rare', 'medium', 'frequent', 'very-frequent'] as const;
export const IMPACTS = ['negligible', 'limited', 'considerable', 'existential'] as const;
export type Likelihood = (typeof LIKELIHOODS)[number];
export type Impact = (typeof IMPACTS)[number];
export type RiskLevel = 'low' | 'medium' | 'high' | 'very-high';

/** One row per impact, one column per likelihood. */
const MATRIX: Record<Impact, readonly [RiskLevel, RiskLevel, RiskLevel, RiskLevel]> = {
  negligible: ['low', 'low', 'low', 'low'],
  limited: ['low', 'low', 'medium', 'high'],
  considerable: ['medium', 'medium', 'high', 'very-high'],
  existential: ['medium', 'high', 'very-high', 'very-high'],
};

export const riskLevel = (likelihood: Likelihood, impact: Impact): RiskLevel => MATRIX[impact][LIKELIHOODS.indexOf(likelihood)]!;

/** What is done about it: BSI's four options, by the names OSCAL has for the `type` of a response. */
export const TREATMENTS = ['mitigate', 'avoid', 'transfer', 'accept'] as const;
export type Treatment = (typeof TREATMENTS)[number];
