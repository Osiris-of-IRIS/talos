/**
 * The SSP `this-system` component (PO decision 2026-12-05, ADR-0023 amendment, ADR-0041 setting
 * `ssp.seedThisSystemComponent`, default on): OSCAL's reserved component type for "the system as a
 * whole". It is the one component TALOS seeds instead of importing it from a component-definition;
 * by-components may reference it like any other system-implementation component.
 *
 * Schema-valid by construction (ADR-0040): uuid, type, title, description and status.state are the
 * fields the NIST 1.2.3 SSP schema requires on a component. Title and description are document
 * content (user-editable), not UI text, so they are not translated (docs/conventions.md).
 * Decision IDs: ADR-0023, ADR-0040, ADR-0041.
 */
import type { SystemComponent, SystemSecurityPlan } from '@/models/ssp';

export const THIS_SYSTEM_COMPONENT_TYPE = 'this-system';
export const THIS_SYSTEM_TITLE = 'This System';
export const THIS_SYSTEM_DESCRIPTION =
  'The system described by this SSP as a whole. Reference it from a control for what the system implements as a whole rather than through an imported component.';

export function isThisSystemComponent(component: SystemComponent): boolean {
  return component.type === THIS_SYSTEM_COMPONENT_TYPE;
}

export function createThisSystemComponent(): SystemComponent {
  return {
    uuid: globalThis.crypto.randomUUID(),
    type: THIS_SYSTEM_COMPONENT_TYPE,
    title: THIS_SYSTEM_TITLE,
    description: THIS_SYSTEM_DESCRIPTION,
    status: { state: 'operational' },
  };
}

/** The SSP with a `this-system` component first — unchanged (same object) when it already has one. */
export function withThisSystemComponent(ssp: SystemSecurityPlan): SystemSecurityPlan {
  if (ssp.systemImplementation.components.some(isThisSystemComponent)) return ssp;
  return {
    ...ssp,
    systemImplementation: {
      ...ssp.systemImplementation,
      components: [createThisSystemComponent(), ...ssp.systemImplementation.components],
    },
  };
}
