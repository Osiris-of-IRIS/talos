// The filter by BSI's attributes, kept in the address of the page. Decision IDs: ADR-0097 §10.
import { useSearchParams } from 'react-router-dom';
import { attributeFilterFrom, withAttributeFilter, type AttributeFilter } from '@/models/controlAttributes';

export function useAttributeFilter(): [AttributeFilter, (next: AttributeFilter) => void] {
  const [params, setParams] = useSearchParams();
  return [attributeFilterFrom(params), (next) => setParams((now) => withAttributeFilter(now, next), { replace: true })];
}
