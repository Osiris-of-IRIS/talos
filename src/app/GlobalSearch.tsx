/**
 * App-wide search (T-036 follow-up, ADR-0013): a persistent sidebar search box, backed by
 * `useEntitySearch` in `types` mode across every artifact type with a real detail page. Unlike
 * `<EntitySearchField>` (a controlled form-field value), this is fire-and-forget — there's no
 * value to hold, typing just narrows a dropdown, and picking a result navigates straight to that
 * artifact's detail page and resets the box, ready for the next search. Below the documents come questions of the FAQ, whose texts load
 * with the first search (ADR-0093).
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { documentPath } from '@/features/shared/documentPath';
import { useI18n } from '@/shared/i18n';
import { logger } from '@/shared/logger';
import { useEntitySearch, type ArtifactSearchData, type SearchItem } from '@/shared/useEntitySearch';
import type { OscalArtifactType } from '@/models/oscalBase';
import '@/shared/entitySearch.css'; // the list of results; other pages may not have loaded it
import './globalSearch.css';

const SEARCHABLE_TYPES: OscalArtifactType[] = ['catalog', 'componentDefinition', 'systemSecurityPlan', 'mappingCollection'];

const MAX_QUESTIONS = 3;
interface Question {
  id: string;
  question: string;
}

/** Found questions of the FAQ; none while it loads or when it cannot be loaded, as the documents are found without it. */
function useQuestions(query: string): Question[] {
  const { language } = useI18n();
  const [questions, setQuestions] = useState<Question[]>([]);
  useEffect(() => {
    if (!query.trim()) return setQuestions([]);
    let active = true;
    import('@/features/faq/texts')
      .then(({ findQuestions }) => findQuestions(language, query, MAX_QUESTIONS))
      .then(
        (found) => active && setQuestions(found),
        (error: unknown) => logger.warn('FAQ could not be searched', ['ADR-0093'], { component: 'GlobalSearch', error: String(error) }),
      );
    return () => {
      active = false;
    };
  }, [query, language]);
  return questions;
}

export function GlobalSearch() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const { query, setQuery, results, refresh } = useEntitySearch({ types: SEARCHABLE_TYPES });
  const questions = useQuestions(query);
  const total = results.length + questions.length;

  function go(path: string) {
    setQuery('');
    setOpen(false);
    navigate(path);
  }
  const select = (item: SearchItem) => go(documentPath((item.data as ArtifactSearchData).type, (item.data as ArtifactSearchData).uuid));
  const selectQuestion = ({ id }: Question) => go(`/faq?question=${id}`);

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || total === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlighted((h) => Math.min(h + 1, total - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlighted((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = results[highlighted];
      const question = questions[highlighted - results.length];
      if (item) select(item);
      else if (question) selectQuestion(question);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  }

  const showResults = open && query.trim().length > 0;

  return (
    <div className="global-search entity-search">
      <input
        data-testid="global-search-input"
        aria-label={t('global_search_aria')}
        placeholder={t('global_search_placeholder')}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setHighlighted(0);
          setOpen(true);
        }}
        onFocus={() => {
          setOpen(true);
          // <GlobalSearch> lives in the sidebar for the whole app session — it never remounts on
          // hash-only route changes, so the IndexedDB-backed index (fetched once on mount by
          // useEntitySearch) would otherwise go stale the moment any artifact is created/edited
          // after first paint.
          void refresh();
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      {showResults && (
        <ul className="entity-search-results" data-testid="global-search-results">
          {total === 0 ? (
            <li className="global-search-empty">{t('global_search_no_results')}</li>
          ) : (
            results.map((item, i) => {
              const data = item.data as ArtifactSearchData;
              return (
                <li
                  key={item.id}
                  data-testid="es-result"
                  className={i === highlighted ? 'entity-search-result--highlighted' : undefined}
                  // mousedown (not click) fires before the input's onBlur closes the dropdown.
                  onMouseDown={(e) => {
                    e.preventDefault();
                    select(item);
                  }}
                >
                  {item.title}
                  <small> ({t(`document_type_${data.type}`)})</small>
                </li>
              );
            })
          )}
          {questions.map((question, i) => (
            <li
              key={question.id}
              data-testid="faq-result"
              className={results.length + i === highlighted ? 'entity-search-result--highlighted' : undefined}
              onMouseDown={(e) => {
                e.preventDefault();
                selectQuestion(question);
              }}
            >
              {question.question}
              <small> ({t('faq_title')})</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
