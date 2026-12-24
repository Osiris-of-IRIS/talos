// The switches for browser notifications (ADR-0090). The browser is asked when the first one is switched on, never before.
// Decision IDs: ADR-0090, ADR-0041.
import { useId, useState } from 'react';
import type { NotificationSettings as Value } from '@/models/userSettings';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { canNotify, mayNotify, notify } from './browserNotification';

const SWITCHES = [
  ['appUpdates', 'settings-notify-updates', 'settings_notify_updates_label'],
  ['overdue', 'settings-notify-overdue', 'settings_notify_overdue_label'],
] as const;

export function NotificationSettings({ value, onChange }: { value: Value; onChange: (next: Value) => void }) {
  const { t } = useI18n();
  const hint = useId();
  const [problem, setProblem] = useState<string | null>(null);
  const supported = canNotify();

  async function toggle(name: keyof Value, on: boolean) {
    setProblem(null);
    if (on) {
      if ((await Notification.requestPermission()) !== 'granted') return setProblem(t('settings_notify_denied'));
      if (!notify('example', t('notify_example_title'), t('notify_example_body'))) return setProblem(t('settings_notify_unsupported'));
    }
    onChange({ ...value, [name]: on });
  }

  const blocked = supported && (value.appUpdates || value.overdue) && !mayNotify();
  const message = problem ?? (!supported ? t('settings_notify_unsupported') : blocked ? t('settings_notify_denied') : null);
  return (
    <fieldset>
      <legend>{t('settings_notify_legend')}</legend>
      {SWITCHES.map(([name, testId, label]) => (
        <p key={name}>
          <label>
            <input type="checkbox" data-testid={testId} aria-describedby={hint} checked={value[name]} disabled={!supported && !value[name]} onChange={(e) => void toggle(name, e.target.checked)} /> {t(label)}
          </label>
        </p>
      ))}
      <p>
        <small id={hint}>{t('settings_notify_hint')}</small>
      </p>
      {message && (
        <p role="alert">
          <Icon name="warning" /> {message}
        </p>
      )}
    </fieldset>
  );
}
