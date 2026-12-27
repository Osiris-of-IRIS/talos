/** Whether the panel shows the chat (ADR-0116 §1). A store of its own, so that the overview does not load the chat. Decision IDs: ADR-0116, ADR-0074. */
import { create } from 'zustand';

export const usePanelView = create<{ chat: boolean }>(() => ({ chat: false }));
