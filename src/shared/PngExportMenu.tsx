// "Save as PNG" with the choice of a background, for every drawing (ADR-0075 §6, ADR-0076 §5).
import { useI18n } from './i18n';
import { Popover } from './Popover';
import { Icon } from '@/shared/icon/Icon';

export type PngBackground = 'transparent' | 'black';

interface Props {
  /** Start of the test ids: `<name>-export-black`. */
  name: string;
  onExport: (background: PngBackground) => Promise<void>;
}

export function PngExportMenu({ name, onExport }: Props) {
  const { t } = useI18n();
  return (
    <Popover name={`${name}-export`} label={<><Icon name="download" /> {t('png_export')}</>}>
      {(close) =>
        (['transparent', 'black'] as const).map((background) => (
          <button
            key={background}
            type="button"
            className="popover-choice"
            data-testid={`${name}-export-${background}`}
            onClick={() => {
              close();
              void onExport(background);
            }}
          >
            {t(`png_export_${background}`)}
          </button>
        ))
      }
    </Popover>
  );
}
