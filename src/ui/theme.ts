import { ELEMENT_COLORS, type ElementId } from '../render/vfx';
import { hexToCss } from '../core/math';

/**
 * The UI accent follows the fighter on screen: their element's colour tints focus
 * streaks, primary buttons, bars and highlights (see ui/theme.css).
 */
export function setAccent(element: ElementId | 'none'): void {
  const c = ELEMENT_COLORS[element] ?? ELEMENT_COLORS.fire;
  const root = document.documentElement.style;
  root.setProperty('--acc', hexToCss(c.main));
  root.setProperty('--acc-2', hexToCss(c.light));
  root.setProperty('--acc-deep', hexToCss(c.dark));
}
