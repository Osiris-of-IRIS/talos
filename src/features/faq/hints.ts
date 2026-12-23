// The questions TALOS asks where they come up (ADR-0093). At most six. The question is `faq_hint_<id>` of the common texts.
export const FAQ_HINTS = ['data-where', 'data-lost', 'compliance', 'companion-safe', 'ai-providers'] as const;
export type FaqHintId = (typeof FAQ_HINTS)[number];
