// A button that is only an icon: its name is spoken and shown as a tooltip. Decision IDs: ADR-0082, ADR-0011.
import type { ComponentProps } from 'react';
import { Icon, type IconName } from './Icon';

interface Props extends Omit<ComponentProps<'button'>, 'children' | 'title' | 'aria-label'> {
  icon: IconName;
  label: string;
}

export function IconButton({ icon, label, className, ...button }: Props) {
  return (
    <button type="button" {...button} className={className ? `icon-button ${className}` : 'icon-button'} aria-label={label} title={label}>
      <Icon name={icon} />
    </button>
  );
}
