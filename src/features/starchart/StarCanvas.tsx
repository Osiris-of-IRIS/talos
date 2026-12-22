// The canvas of the starchart: connects StarView to React. Decision IDs: ADR-0075.
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { useUserSettings } from '@/shared/useUserSettings';
import { StarView, type Hover, type StarViewOptions } from './StarView';

export interface StarCanvasHandle {
  show: (star: number) => void;
  zoom: (factor: number) => void;
  fit: () => void;
  toPng: (background: 'transparent' | 'black') => Promise<Blob>;
}
interface Props {
  options: StarViewOptions;
  pinned: number | null;
  onHover: (hover: Hover | null) => void;
  onPick: (star: number | null) => void;
  label: string;
  describedBy: string;
  ref: Ref<StarCanvasHandle>;
}

export function StarCanvas({ options, pinned, onHover, onPick, label, describedBy, ref }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<StarView>(null);
  const callbacks = useRef({ onHover, onPick });
  useEffect(() => {
    callbacks.current = { onHover, onPick };
  });

  useEffect(() => {
    const created = new StarView(canvas.current!, {
      onHover: (hover) => callbacks.current.onHover(hover),
      onPick: (star) => callbacks.current.onPick(star),
    });
    view.current = created;
    return () => {
      created.destroy();
      view.current = null;
    };
  }, []);
  useEffect(() => view.current?.update(options), [options]);
  useEffect(() => view.current?.pin(pinned), [pinned, options]);

  // The theme sets an attribute on <html> in an effect of the app shell, which runs after this one.
  const { theme } = useUserSettings();
  useEffect(() => {
    const frame = requestAnimationFrame(() => view.current?.refreshColors());
    return () => cancelAnimationFrame(frame);
  }, [theme]);

  useImperativeHandle(ref, () => ({
    show: (star) => view.current?.show(star),
    zoom: (factor) => view.current?.zoom(factor),
    fit: () => view.current?.fit(),
    toPng: (background) => view.current!.toPng(background),
  }));

  return (
    <canvas ref={canvas} className="starchart-canvas" data-testid="starchart-canvas" role="application" tabIndex={0} aria-label={label} aria-describedby={describedBy} />
  );
}
