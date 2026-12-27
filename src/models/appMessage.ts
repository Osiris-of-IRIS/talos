// What the layers without texts have to say to the user: a code with parameters, worded by `src/shared/messages.ts` as
// `message_<code>` of the language files. No English sentence reaches the page. Decision IDs: ADR-0095, ADR-0012.
export const MESSAGE_CODES = [
  // Files
  'json-invalid',
  'file-too-large',
  'oscal-not-object',
  'oscal-wrapper-count',
  'oscal-type-unknown',
  'oscal-type-wrong',
  'oscal-uuid-missing',
  'oscal-title-missing',
  'library-type-unsupported',
  'library-type-wrong',
  'csv-column-twice',
  'csv-row-too-long',
  'csv-field-missing',
  'assets-json-shape',
  // People and their answers
  'people-file-invalid',
  'answer-file-invalid',
  'answer-file-newer',
  // Excel files
  'excel-file-invalid',
  'excel-file-too-large',
  'excel-not-ours',
  'excel-newer',
  'excel-columns',
  'excel-too-many',
  'excel-other-workspace',
  // Results of a tool
  'result-date',
  // Actions
  'action-no-proof',
  'risk-acceptance-incomplete',
  'risk-classification-incomplete',
  'risk-analysis-incomplete',
  'risk-not-permanent',
  'risk-not-waiting',
  'risk-approval-incomplete',
  'risk-return-incomplete',
  'risk-owner-missing',
  'risk-moved-on',
  'risk-exception-reason',
  'risk-method-names',
  'risk-method-matrix',
  // Assets
  'asset-id-twice',
  'asset-type-twice',
  'asset-type-unknown',
  'asset-relation-unknown',
  // Processes and protection need
  'process-id-twice',
  'need-reason-missing',
  // SSP bootstrap
  'bootstrap-profile-unresolved',
  'bootstrap-profile-empty',
  'bootstrap-profile-withdrawn',
  'bootstrap-catalog-empty',
  'bootstrap-catalog-withdrawn',
  'bootstrap-categories-unknown',
  'bootstrap-no-isms',
  'bootstrap-asset-no-category',
  'bootstrap-asset-no-control',
  'bootstrap-no-information-types',
  'bootstrap-responsibility-nowhere',
  // Language models
  'model-status',
  'model-key',
  'model-busy',
  'model-refused',
  'model-unreachable',
  'model-broken-off',
  'model-none',
  'model-empty',
  'model-no-answer',
] as const;
export type MessageCode = (typeof MESSAGE_CODES)[number];

export interface AppMessage {
  code: MessageCode;
  params: Record<string, string | number>;
}

/** An error the user can do something about. `message` is English, for logs and programs. */
export class UserError extends Error implements AppMessage {
  constructor(
    readonly code: MessageCode,
    readonly params: AppMessage['params'],
    message: string,
  ) {
    super(message);
    this.name = 'UserError';
  }
}
