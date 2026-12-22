/**
 * Groups are named by their label with the id on hover, on the catalog page and on a profile's Groups
 * tab; a profile's Modify diagnostics name controls by label (ADR-0016 §1, §6, amended 2026-12-19).
 * A source guard keeps raw group ids out of the pages.
 * Covers TEST-CTRL-06.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { GroupHeading } from '@/features/shared/GroupHeading';
import { ProfileGroupsTab } from '@/features/profiles/ProfileGroupsTab';
import { ProfileModifyTab } from '@/features/profiles/ProfileModifyTab';
import { resolveProfileEffectiveControls } from '@/data/profileImportResolution';
import type { StoredArtifact } from '@/data/db';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';

const ID = '_1bc1f4a2-238c-594b-a5d0-db7e2c3bebf6';
const CONTROL = '_b2000001-0000-4000-8000-000000000001';
const BSI = 'https://bsi.bund.de/ns/sdt';

describe('<GroupHeading>', () => {
  it('shows label and title, the id on hover and for screen readers', () => {
    render(<GroupHeading group={{ id: ID, title: 'Planung', props: [{ name: 'label', value: 'WLAN.1', ns: BSI }] }} />);
    const ref = screen.getByTestId('group-ref');
    expect(ref).toHaveTextContent(/^WLAN\.1/);
    expect(ref).toHaveAttribute('title', `id: ${ID}`);
    expect(ref.parentElement).toHaveTextContent('Planung');
  });

  it('falls back to the id, and shows the title alone without either', () => {
    const { rerender } = render(<GroupHeading group={{ id: 'ac', title: 'Access' }} />);
    expect(screen.getByTestId('group-ref')).toHaveTextContent(/^ac/);
    rerender(<GroupHeading group={{ title: 'Access' }} />);
    expect(screen.queryByTestId('group-ref')).toBeNull();
    expect(screen.getByText('Access')).toBeInTheDocument();
  });
});

describe('profile tabs', () => {
  const base: Profile = {
    uuid: 'p', metadata: { title: 'P', version: '1', oscalVersion: '1.2.3' }, imports: [{ href: '#c', includeAll: {} }],
  };

  it('Groups tab shows a group by the label BSI writes in its own namespace', () => {
    const profile: Profile = {
      ...base,
      merge: { custom: { groups: [{ id: ID, title: 'Planung', props: [{ name: 'label', value: 'WLAN.1', ns: BSI }] }] } },
    };
    render(<ProfileGroupsTab profile={profile} controlsById={new Map()} />);
    expect(screen.getByTestId('custom-group')).toHaveTextContent(/WLAN\.1.*Planung/);
    expect(screen.getByTestId('group-ref')).toHaveAttribute('title', `id: ${ID}`);
  });

  it('Modify diagnostics name the control by its label', () => {
    const catalog = {
      uuid: 'c', type: 'catalog', origin: 'user', createdAt: '', updatedAt: '',
      artifact: {
        uuid: 'c', metadata: { title: 'C', version: '1', oscalVersion: '1.2.3' },
        controls: [{ id: CONTROL, title: 'Inventory', props: [{ name: 'label', value: 'UPD.1' }] }],
      },
    } as StoredArtifact<Catalog>;
    const profile: Profile = { ...base, modify: { alters: [{ controlId: CONTROL, removes: [{ byName: 'guidance' }] }] } };
    render(<ProfileModifyTab profile={profile} resolution={resolveProfileEffectiveControls(profile, [catalog], [])} />);
    expect(screen.getByTestId('modify-diagnostic')).toHaveTextContent(/^UPD\.1:/);
  });
});

describe('source guard', () => {
  it('no page renders a group id as text', () => {
    const root = join(__dirname, '../../src');
    const hits = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.tsx'))
      .filter((f) => /<code>\{(g|group|sub)\.id\}/.test(readFileSync(join(root, f), 'utf8')));
    expect(hits).toEqual([]);
  });
});
