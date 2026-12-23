// The icons of TALOS: thin lines in the colour of the text, bronze where a feature is named (ADR-0082). Decision IDs: ADR-0082, ADR-0011.
import { ICON_PATHS } from './paths';
import './icon.css';

export type IconName = keyof typeof ICON_PATHS;

/** `label`: only where the icon says something the text beside it does not. */
export function Icon({ name, label }: { name: IconName; label?: string }) {
  return (
    <svg className="icon" data-icon={name} viewBox="0 0 24 24" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      {label && <title>{label}</title>}
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}
