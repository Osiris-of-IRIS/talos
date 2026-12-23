/**
 * Scope fields and read-only review status in the metadata editor and on read pages (ADR-0069).
 * Covers TEST-SCOPE-02.
 */
import { describe, expect, it } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MetadataEditor } from '@/features/shared/MetadataEditor';
import { MetadataView } from '@/features/shared/artifactPage/MetadataView';
import { createBlankProfile } from '@/features/profiles/blank';
import { BSI_PROPERTY_NS } from '@/models/bsiFindings';
import type { Profile } from '@/models/profile';
import { COMPONENT_DEFINITION_SCOPE, PROFILE_SCOPE, type ScopeField } from '@/models/scopeProps';
import type { Prop } from '@/models/oscalBase';

// adr_refs: ["ADR-0069"]

let current: Profile;
function Host({ props, scope = PROFILE_SCOPE }: { props?: Prop[]; scope?: readonly ScopeField[] | undefined }) {
  const [artifact, setArtifact] = useState<Profile>(() => {
    const blank = createBlankProfile();
    return { ...blank, metadata: { ...blank.metadata, props } };
  });
  current = artifact;
  return <MetadataEditor artifact={artifact} onChange={setArtifact} scopeFields={scope} />;
}

describe('metadata editor', () => {
  it('writes each scope field when it is left, as one BSI property', async () => {
    const user = userEvent.setup();
    render(<Host />);
    await user.type(screen.getByLabelText(/Target group/), 'KMU, KRITIS');
    await user.type(screen.getByLabelText(/^Norm implemented/), 'ISO 27001 ');
    await user.type(screen.getByLabelText(/^Product covered/), 'Keycloak');
    await user.tab();
    expect(current.metadata.props).toEqual([
      { name: 'scope_target_audience', value: 'KMU, KRITIS', ns: BSI_PROPERTY_NS },
      { name: 'scope_implements_norm', value: 'ISO 27001', ns: BSI_PROPERTY_NS },
      { name: 'scope_product', value: 'Keycloak', ns: BSI_PROPERTY_NS },
    ]);
  });

  it('a profile also has security level and target objects; a component-definition must not (ADR-0088)', () => {
    const { unmount } = render(<Host />);
    expect(screen.getByLabelText(/^Security level/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Target objects/)).toBeInTheDocument();
    unmount();
    render(<Host scope={COMPONENT_DEFINITION_SCOPE} />);
    expect(screen.getByLabelText(/^Product covered/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Security level/)).not.toBeInTheDocument();
  });

  it('leaving a field unchanged changes nothing, not even an older spelling', async () => {
    const user = userEvent.setup();
    const props = [{ name: 'norm', value: 'A' }, { name: 'norm', value: 'B' }];
    render(<Host props={props} />);
    const before = current;
    await user.click(screen.getByLabelText(/^Norm implemented/));
    await user.tab();
    expect(current).toBe(before);
  });

  it('shows the review status without a way to change it', () => {
    render(<Host props={[{ name: 'review-status', value: 'approved', ns: BSI_PROPERTY_NS }]} />);
    const status = screen.getByTestId('md-review-status');
    expect(status).toHaveTextContent('Approved');
    expect(status.querySelector('input, select, button')).toBeNull();
  });

  it('no review status, no line; no scope fields for other document types', () => {
    const { unmount } = render(<Host />);
    expect(screen.queryByTestId('md-review-status')).not.toBeInTheDocument();
    unmount();
    render(<Host scope={[]} />);
    expect(screen.queryByLabelText(/Target group/)).not.toBeInTheDocument();
  });
});

describe('metadata on read pages', () => {
  const view = (props: Prop[]) => render(<MetadataView metadata={{ ...createBlankProfile().metadata, props }} />);

  it('shows what the document has', () => {
    view([{ name: 'scope_product', value: 'Keycloak', ns: BSI_PROPERTY_NS }, { name: 'review-status', value: 'in_review', ns: BSI_PROPERTY_NS }]);
    expect(screen.getByTestId('metadata-scope-product')).toHaveTextContent('Keycloak');
    expect(screen.getByTestId('metadata-review-status')).toHaveTextContent('In review');
    expect(screen.queryByTestId('metadata-scope-norm')).not.toBeInTheDocument();
  });

  it('shows an unknown status as it is', () => {
    view([{ name: 'review-status', value: 'paused', ns: BSI_PROPERTY_NS }]);
    expect(screen.getByTestId('metadata-review-status')).toHaveTextContent('paused');
  });
});
