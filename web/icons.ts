/**
 * The drawings on the buttons. Drawn and not typed: as characters, a cog or a moon comes
 * out as a coloured emoji on some phones, arrows are missing from some fonts, and for a
 * triangle Windows goes through every font on the machine.
 *
 * All are on a grid of 16, and nearly all are drawn with the same pen, so that a row of
 * them reads as one set. They take the colour of the words around them. Their size comes
 * from the stylesheet, or is given in pixels where that says nothing.
 */

const NS = 'http://www.w3.org/2000/svg';

/** One part of a drawing: an SVG element with its attributes. */
export type Shape = [tag: string, attributes: Record<string, string | number>];

const pen = (width: number) => ({ fill: 'none', stroke: 'currentColor', 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });

/** A line along a path. */
export const line = (d: string, width = 1.6): Shape => ['path', { ...pen(width), d }];
/** What is inside a path, filled in. */
export const solid = (d: string): Shape => ['path', { fill: 'currentColor', d }];
export const ring = (cx: number, cy: number, r: number, width = 1.6): Shape => ['circle', { ...pen(width), cx, cy, r }];
export const dot = (cx: number, cy: number, r: number): Shape => ['circle', { fill: 'currentColor', cx, cy, r }];

/** A drawing from its parts. The games draw their own with it as well. */
export function icon(size: number | undefined, ...shapes: Shape[]): SVGSVGElement {
  const make = (tag: string, attributes: Record<string, string | number>): SVGElement => {
    const node = document.createElementNS(NS, tag) as SVGElement;
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
    return node;
  };
  const svg = make('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true', focusable: 'false', ...(size && { width: size, height: size }) });
  svg.append(...shapes.map(([tag, attributes]) => make(tag, attributes)));
  return svg as SVGSVGElement;
}

// ------------------------------------------------------------- the bar of the main page

/** How to play: a question mark in a ring. */
export const helpIcon = (size?: number): SVGSVGElement =>
  icon(size, ring(8, 8, 6.4), line('M6.1 6.2a1.95 1.95 0 1 1 2.75 1.78c-.55.25-.85.7-.85 1.3v.45'), dot(8, 11.6, 0.95));

/** Settings: a cog. For each of its eight teeth the foot, the two corners at the top, and the other foot. */
export function settingsIcon(size?: number): SVGSVGElement {
  const corners = [[5.1, -0.62], [6.9, -0.36], [6.9, 0.36], [5.1, 0.62]];
  const points = Array.from({ length: 32 }, (_, i) => {
    const [radius, turn] = corners[i % 4];
    const angle = ((2 * Math.floor(i / 4) + turn) * Math.PI) / 8 - Math.PI / 2;
    return `${(8 + radius * Math.cos(angle)).toFixed(2)} ${(8 + radius * Math.sin(angle)).toFixed(2)}`;
  });
  return icon(size, line(`M${points.join('L')}Z`, 1.4), ring(8, 8, 2.1, 1.4));
}

/** Stats: three bars, rising, on their baseline. */
export const statsIcon = (size?: number): SVGSVGElement => icon(size, line('M2.5 14h11M4.5 11.5V9M8 11.5V5.5M11.5 11.5V2.5'));

/** A dark theme: a crescent, one disc bitten out of another of the same size. */
export const moonIcon = (size?: number): SVGSVGElement => icon(size, line('M6.28 2.78A5.4 5.4 0 1 0 13.12 9.62A5.4 5.4 0 0 1 6.28 2.78Z'));

/** Day: the sun, with eight rays. */
export const sunIcon = (size?: number): SVGSVGElement =>
  icon(
    size,
    ring(8, 8, 3.1),
    line('M8 1.4v1.5M8 13.1v1.5M1.4 8h1.5M13.1 8h1.5M3.35 3.35l1.05 1.05M11.6 11.6l1.05 1.05M12.65 3.35l-1.05 1.05M4.4 11.6l-1.05 1.05'),
  );

// ------------------------------------------------------------------------ in a puzzle

/** The way out: an arrow to the left. */
export const backIcon = (size?: number): SVGSVGElement => icon(size, line('M13 8H3.2'), line('M7.4 3.8 3.2 8 7.4 12.2'));

/** The menu of a puzzle: three dots. */
export const moreIcon = (size?: number): SVGSVGElement => icon(size, dot(3.4, 8, 1.35), dot(8, 8, 1.35), dot(12.6, 8, 1.35));

export function pauseIcon(size?: number): SVGSVGElement {
  const bar = (x: number): Shape => ['rect', { fill: 'currentColor', x, y: 3.4, width: 2.4, height: 9.2, rx: 0.9 }];
  return icon(size, bar(4.6), bar(9));
}

export const playIcon = (size?: number): SVGSVGElement => icon(size, solid('M5.4 3.6 12.4 8l-7 4.4z'));

/** Undo: an arrow that doubles back on itself. */
export const undoIcon = (size?: number): SVGSVGElement => icon(size, line('M4 6.5h5.25a3.75 3.75 0 0 1 0 7.5H6.5'), line('M6.75 3.5 3.75 6.5 6.75 9.5'));

/** Redo: the same arrow the other way about. */
export const redoIcon = (size?: number): SVGSVGElement => icon(size, line('M12 6.5H6.75a3.75 3.75 0 0 0 0 7.5H9.5'), line('M9.25 3.5 12.25 6.5 9.25 9.5'));

/** Pencil marks: a pencil. */
export const marksIcon = (size?: number): SVGSVGElement => icon(size, line('M11 2.6a1.7 1.7 0 1 1 2.4 2.4L5.3 13.1 2 14l.9-3.3L11 2.6z'));

/** Empty the cell: a key with a cross in it. */
export const eraseIcon = (size?: number): SVGSVGElement =>
  icon(size, line('M13.8 3.3H5.8L1.4 8.2l4.4 5h8a1.2 1.2 0 0 0 1.2-1.2V4.5a1.2 1.2 0 0 0-1.2-1.2z'), line('M11.9 6.4 8.3 10'), line('M8.3 6.4 11.9 10'));

/** Check the board: a tick. */
export const checkIcon = (size?: number): SVGSVGElement => icon(size, line('M3 8.6 6.5 12 13 4.5'));

/** A hint: a bulb, because a question mark already stands for the help. */
export const hintIcon = (size?: number): SVGSVGElement =>
  icon(size, line('M5.9 11c0-1.2-2.4-2.3-2.4-4.9a4.5 4.5 0 0 1 9 0c0 2.6-2.4 3.7-2.4 4.9z'), line('M6.2 13h3.6M6.9 14.9h2.2'));

/** Where the time would be, while the clock is hidden: a stopwatch. */
export const clockIcon = (size = 20): SVGSVGElement =>
  icon(size, ring(8, 8.667, 5.333, 1.333), line('M8 5.667v3h2.333', 1.333), line('M6.333 1.667h3.333', 1.333));

/** Look through a panel: the chequered square that stands for what is not there. */
export const transparencyIcon = (size = 15): SVGSVGElement =>
  icon(
    size,
    ['path', { fill: 'currentColor', opacity: 0.75, d: 'M2 2h3v3H2zM8 2h3v3H8zM5 5h3v3H5zM11 5h3v3h-3zM2 8h3v3H2zM8 8h3v3H8zM5 11h3v3H5zM11 11h3v3h-3z' }],
    ['rect', { ...pen(1.3), x: 1.5, y: 1.5, width: 13, height: 13, rx: 2 }],
  );

// ------------------------------------------------------------------------------ lists

/** Throw something away: a bin. A cross would be read as "close". */
export const binIcon = (size = 17): SVGSVGElement =>
  icon(
    size,
    ...['M2.667 4.667h10.667', 'M6.667 2.667h2.667', 'M4.333 4.667l.667 8.133a1.2 1.2 0 0 0 1.2 1.2h3.6a1.2 1.2 0 0 0 1.2-1.2l.667-8.133', 'M6.8 7.067v4.4', 'M9.2 7.067v4.4'].map((d) => line(d, 1.267)),
  );

/** In front of a list that folds: a triangle, which points down while the list is open. */
export const foldIcon = (open: boolean, size?: number): SVGSVGElement => icon(size, solid(open ? 'M3 5h10l-5 7z' : 'M5 3v10l7-5z'));
