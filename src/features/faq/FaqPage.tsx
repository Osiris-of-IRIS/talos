// Frequently asked questions (ADR-0093): by category, with a search. The open question is part of the address, so that a hint, a mail or a
// ticket can lead to it. Decision IDs: ADR-0093, ADR-0085.
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { Markup } from '@/shared/Markup';
import { FAQ } from './entries';
import { matchingIds } from './search';
import { useFaqTexts } from './useFaqTexts';
import './faq.css';

const ISSUES = 'https://github.com/osiris-of-iris/talos/issues';
const ENTRIES = new Map(FAQ.flatMap((c) => c.entries.map((e) => [e.id, e])));
const IDS = [...ENTRIES.keys()];

export function FaqPage() {
  const { t } = useI18n();
  const texts = useFaqTexts();
  const [query, setQuery] = useState('');
  const [params, setParams] = useSearchParams();
  const open = params.get('question');
  const clicked = useRef(false);
  const ready = texts !== null;
  useEffect(() => {
    // Someone who followed a link has to be led there; who clicked is there already.
    if (ready && open && !clicked.current) document.getElementById(open)?.scrollIntoView?.({ block: 'start' });
    clicked.current = false;
  }, [ready, open]);

  const found = texts ? matchingIds(IDS, texts, query) : [];
  const entry = (id: string) => (
    <details key={id} id={id} open={open === id} className="faq-entry" data-testid="faq-entry">
      <summary
        data-testid="faq-question"
        onClick={(e) => {
          e.preventDefault(); // the address decides what is open
          clicked.current = true;
          setParams(open === id ? {} : { question: id }, { replace: true });
        }}
      >
        {texts![`${id}.q`]}
      </summary>
      <Markup value={texts![`${id}.a`]} multiline />
      {ENTRIES.get(id)?.links && (
        <p className="faq-links">
          {ENTRIES.get(id)!.links!.map(({ to, label }) => (
            <Link key={to} to={to}>
              {t(label)}
            </Link>
          ))}
        </p>
      )}
    </details>
  );

  return (
    <main aria-busy={!texts}>
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1>
        <Icon name="help" /> {t('faq_title')}
      </h1>
      <p>{t('faq_intro')}</p>
      <Field label={t('faq_search')}>
        <input type="search" data-testid="faq-search" value={query} onChange={(e) => setQuery(e.target.value)} />
      </Field>
      <p role="status" data-testid="faq-count">
        {query.trim() && texts && (found.length > 0 ? t('faq_count', { count: found.length, total: IDS.length }) : t('faq_none'))}
      </p>
      {query.trim() && (
        <button type="button" data-testid="faq-reset" onClick={() => setQuery('')}>
          {t('faq_reset')}
        </button>
      )}
      {texts &&
        (query.trim()
          ? found.map(entry)
          : FAQ.map((c) => (
              <section key={c.id}>
                <h2>{t(`faq_category_${c.id}`)}</h2>
                {c.entries.map((e) => entry(e.id))}
              </section>
            )))}
      <p>
        {t('faq_ask')}{' '}
        <a href={ISSUES} target="_blank" rel="noopener noreferrer">
          {t('faq_ask_link')}
        </a>
      </p>
    </main>
  );
}
