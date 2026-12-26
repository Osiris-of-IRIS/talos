/**
 * SSP groups as a tree with their SSPs, and what a search leaves of it (ADR-0106 §5). Decision IDs: ADR-0001, ADR-0037, ADR-0087, ADR-0106. Covers TEST-SGRP-04.
 */
import { describe, expect, it } from 'vitest';
import { filterGroupTree, groupTree, type GroupNode } from '@/data/sspGroupTree';

const groups = [
  { uuid: 'it', title: 'IT-Systeme' },
  { uuid: 'server', title: 'Server', parentGroupUuid: 'it' },
  { uuid: 'laptop', title: 'Laptop', parentGroupUuid: 'it' },
  { uuid: 'rooms', title: 'Räume' },
];
const ssps = [
  { uuid: 's1', title: 'Domain Controller', groupUuids: ['it', 'server'] },
  { uuid: 's2', title: 'File store', groupUuids: ['server', 'it'] },
  { uuid: 's3', title: 'Printer', groupUuids: ['it'] },
  { uuid: 's4', title: 'Lost', groupUuids: ['deleted'] },
];
const tree = groupTree(groups, ssps);
const outline = (nodes: readonly GroupNode[]): unknown[] => nodes.map((n) => [n.group.uuid, n.total, n.ssps.map((s) => s.uuid), ...outline(n.children)]);

it('lists an SSP in the innermost of its groups and counts it once', () => {
  expect(outline(tree)).toEqual([
    ['it', 3, ['s3'], ['server', 2, ['s1', 's2']], ['laptop', 0, []]],
    ['rooms', 0, []],
  ]);
});

it('ends in a malformed cycle and shows its groups', () => {
  const cycle = [{ uuid: 'a', title: 'A', parentGroupUuid: 'b' }, { uuid: 'b', title: 'B', parentGroupUuid: 'a' }, { uuid: 'c', title: 'C', parentGroupUuid: 'gone' }];
  const found = new Set(JSON.stringify(outline(groupTree(cycle, []))).match(/[abc](?=")/g));
  expect([...found].sort()).toEqual(['a', 'b', 'c']);
});

describe('filterGroupTree', () => {
  const found = (text: string, withoutSsps = false) => {
    const { nodes, open } = filterGroupTree(tree, { text, withoutSsps });
    return [outline(nodes), [...open].sort()];
  };
  it('a group that fits keeps all that is in it, closed; the way to it is open', () => {
    expect(found('serv')).toEqual([[['it', 3, [], ['server', 2, ['s1', 's2']]]], ['it']]);
    expect(found('IT-sys')).toEqual([[outline(tree)[0]], []]);
  });
  it('an SSP that fits is shown in its open group', () => {
    expect(found('domain')).toEqual([[['it', 3, [], ['server', 2, ['s1']]]], ['it', 'server']]);
  });
  it('groups without SSPs, also with a search', () => {
    expect(found('', true)).toEqual([[['it', 3, [], ['laptop', 0, []]], ['rooms', 0, []]], ['it']]);
    expect(found('räu', true)).toEqual([[['rooms', 0, []]], []]);
    expect(found('domain', true)).toEqual([[], []]);
  });
  it('nothing asked changes nothing', () => expect(filterGroupTree(tree, { text: ' ', withoutSsps: false })).toEqual({ nodes: tree, open: new Set() }));
});
