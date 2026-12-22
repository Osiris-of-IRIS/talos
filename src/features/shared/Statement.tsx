// Full statement of a control: every statement part with its nested items, markup and resolved
// params (ADR-0051 §4). The HTML comes from the XSS-safe renderer (ADR-0009) with escaped param
// spans, so dangerouslySetInnerHTML is the intended use. Decision IDs: ADR-0051, ADR-0009, ADR-0016.
import { useMemo } from 'react';
import { buildStatementTree, type ParamLayer, type StatementNode } from '@/models/paramResolution';
import { useParamLabels } from './useParamLabels';
import type { Control } from '@/models/control';

function Items({ nodes }: { nodes: StatementNode[] }) {
  if (nodes.length === 0) return null;
  return (
    <ol className="statement-items">
      {nodes.map((n, i) => (
        <li key={n.id ?? i} data-testid="statement-item">
          <span className="statement-item-label" data-testid="statement-item-label">
            {n.label}
          </span>{' '}
          <span className="statement-prose" dangerouslySetInnerHTML={{ __html: n.proseHtml }} />
          <Items nodes={n.children} />
        </li>
      ))}
    </ol>
  );
}

interface Props {
  control: Control;
  /** Value layers above the control's own params, highest precedence first (ADR-0051 §1). */
  layers?: ParamLayer[];
}

export function Statement({ control, layers = [] }: Props) {
  const labels = useParamLabels();
  const tree = useMemo(
    () => buildStatementTree(control, layers, labels),
    [control, layers, labels],
  );
  if (tree.length === 0) return null;
  return (
    <div className="statement" data-testid="statement">
      {tree.map((node, i) => (
        <div key={node.id ?? i}>
          <div className="statement-prose" dangerouslySetInnerHTML={{ __html: node.proseHtml }} />
          <Items nodes={node.children} />
        </div>
      ))}
    </div>
  );
}
