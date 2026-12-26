// The head of a document page and an editor (ADR-0106 §1–§2): the title takes the room there is, the actions of the whole document stand at the
// top right. Where there is little room an action is only its icon; its name is spoken and a tooltip. Decision IDs: ADR-0106, ADR-0047, ADR-0011.
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { Icon, type IconName } from '@/shared/icon/Icon';
import { Popover } from '@/shared/Popover';
import './artifactHeader.css';

interface ActionProps {
  icon: IconName;
  label: string;
  /** What stands on the button, if shorter. It has to be a part of `label`. */
  short?: string;
  /** Where it leads, or what it does. */
  to?: string;
  /** Another website. */
  href?: string;
  /** State of the link. */
  linkState?: unknown;
  onClick?: () => void;
  disabled?: boolean;
  describedBy?: string;
  /** The label is always visible: a tooltip would only repeat it. */
  plain?: boolean;
  testId: string;
}
export type MenuEntry = Omit<ActionProps, 'short' | 'describedBy' | 'plain'>;

export function HeaderAction({ icon, label, short = label, to, href, linkState, onClick, disabled, describedBy, plain, testId }: ActionProps) {
  const same = { 'aria-label': label, title: plain ? undefined : label, 'data-testid': testId };
  const content = (
    <>
      <Icon name={icon} /> <span className="action-label">{short}</span>
    </>
  );
  if (to) return <Link to={to} state={linkState} className="button-link" {...same}>{content}</Link>;
  if (href) return <a href={href} target="_blank" rel="noopener noreferrer" className="button-link" {...same}>{content}</a>;
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-describedby={describedBy} {...same}>
      {content}
    </button>
  );
}

/** "Save" of an editor. `hint`: why it cannot be used. */
export function SaveAction({ testId, onSave, disabled, hint }: { testId: string; onSave: () => void; disabled?: boolean; hint?: string | false }) {
  const { t } = useI18n();
  const id = useId();
  return (
    <>
      {hint && <small id={id}>{hint}</small>}
      <HeaderAction icon="save" label={t('common_save')} onClick={onSave} disabled={disabled} describedBy={hint ? id : undefined} plain testId={testId} />
    </>
  );
}

function Entry({ entry: { icon, label, to, href, linkState, onClick, disabled, testId }, close }: { entry: MenuEntry; close: () => void }) {
  const content = (
    <>
      <Icon name={icon} /> {label}
    </>
  );
  if (to) return <Link to={to} state={linkState} className="popover-choice" data-testid={testId}>{content}</Link>;
  if (href) return <a href={href} target="_blank" rel="noopener noreferrer" className="popover-choice" onClick={close} data-testid={testId}>{content}</a>;
  return (
    <button
      type="button"
      className="popover-choice"
      disabled={disabled}
      data-testid={testId}
      onClick={() => {
        close();
        onClick?.();
      }}
    >
      {content}
    </button>
  );
}

interface HeaderProps {
  icon: IconName;
  title: ReactNode;
  /** `HeaderAction`s, the most important first. */
  children?: ReactNode;
  /** The others, behind "⋯". */
  menu?: readonly MenuEntry[];
  /** Stays visible while one scrolls. */
  sticky?: boolean;
}

export function ArtifactHeader({ icon, title, children, menu = [], sticky }: HeaderProps) {
  const { t } = useI18n();
  return (
    <div className="artifact-header-room" data-sticky={sticky}>
      <header className={sticky ? 'artifact-header artifact-header--sticky' : 'artifact-header'}>
        <h1>
          <Icon name={icon} /> {title}
        </h1>
        <div className="artifact-actions">
          {children}
          {menu.length > 0 && (
            <Popover name="artifact-more" label={<Icon name="more" />} spoken={t('artifact_more_actions')}>
              {(close) => menu.map((entry) => <Entry key={entry.testId} entry={entry} close={close} />)}
            </Popover>
          )}
        </div>
      </header>
    </div>
  );
}
