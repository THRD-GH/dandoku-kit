/**
 * What can go behind a game's screens: six patterns the games draw themselves,
 * or a photo of the player's own.
 *
 * The patterns are SVG made when the game starts, so there is nothing to
 * download. A photo is made smaller and kept in this browser's storage. It never
 * leaves the device.
 *
 * The drawing is up to the game's stylesheet. It gets the class "has-bg" on the
 * body, with the picture in --bg-image and how far to fade it in --bg-dim.
 */

const svg = (w: number, h: number, body: string): string =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`,
  )}`;

/** Random numbers that are the same on every device, so that a pattern is too. */
const seeded = (seed: number): (() => number) => {
  let t = seed >>> 0;
  return () => {
    t = (t + 1831565813) >>> 0;
    let e = Math.imul(t ^ (t >>> 15), 1 | t);
    e = (e + Math.imul(e ^ (e >>> 7), 61 | e)) ^ e;
    return ((e ^ (e >>> 14)) >>> 0) / 4294967296;
  };
};

/** Waves in overlapping fans. */
function seigaiha(): string {
  const fan = (cx: number, cy: number): string =>
    [18, 14, 10, 6, 2]
      .map((r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#dbe8ee" stroke-width="1.6"/>`)
      .join('');
  return svg(
    800,
    600,
    `<defs><pattern id="p" width="40" height="20" patternUnits="userSpaceOnUse">
      <rect width="40" height="20" fill="#3979a8"/>
      <circle cx="20" cy="20" r="20" fill="#3979a8"/>${fan(20, 20)}
      <circle cx="0" cy="10" r="20" fill="#3979a8"/>${fan(0, 10)}
      <circle cx="40" cy="10" r="20" fill="#3979a8"/>${fan(40, 10)}
    </pattern></defs><rect width="800" height="600" fill="url(#p)"/>`,
  );
}

/** Interlocking rings, the "seven treasures". */
function shippo(): string {
  const ring = (cx: number, cy: number): string =>
    `<circle cx="${cx}" cy="${cy}" r="20" fill="none" stroke="#17273d" stroke-width="1.4" opacity="0.55"/>`;
  return svg(
    800,
    600,
    `<defs><pattern id="p" width="40" height="40" patternUnits="userSpaceOnUse">
      <rect width="40" height="40" fill="#f4efe5"/>
      ${ring(20, 20)}${ring(0, 0)}${ring(40, 0)}${ring(0, 40)}${ring(40, 40)}
    </pattern></defs><rect width="800" height="600" fill="url(#p)"/>`,
  );
}

/** Straw mats with dark cloth borders. */
function tatami(): string {
  return svg(
    800,
    600,
    `<defs>
      <pattern id="w" width="6" height="4" patternUnits="userSpaceOnUse">
        <rect width="6" height="4" fill="#cbb982"/>
        <rect width="6" height="1" y="0" fill="#bda96f"/>
        <rect width="3" height="1" y="2" fill="#d8c893"/>
      </pattern>
      <pattern id="s" width="200" height="300" patternUnits="userSpaceOnUse">
        <rect width="200" height="300" fill="url(#w)"/>
        <rect x="0" y="0" width="4" height="300" fill="#2b3a2f"/>
        <rect x="0" y="0" width="200" height="4" fill="#2b3a2f"/>
      </pattern>
    </defs><rect width="800" height="600" fill="url(#s)"/>`,
  );
}

/** Handmade paper, cream with fibres in it. */
function washi(): string {
  const rnd = seeded(7);
  let fibres = '';
  for (let i = 0; i < 260; i++) {
    const x = rnd() * 800;
    const y = rnd() * 600;
    const len = 12 + rnd() * 60;
    const angle = rnd() * Math.PI;
    const x2 = x + Math.cos(angle) * len;
    const y2 = y + Math.sin(angle) * len;
    const opacity = 0.08 + rnd() * 0.18;
    fibres +=
      `<path d="M${x.toFixed(1)} ${y.toFixed(1)} ` +
      `Q${((x + x2) / 2 + (rnd() - 0.5) * 12).toFixed(1)} ${((y + y2) / 2 + (rnd() - 0.5) * 12).toFixed(1)} ` +
      `${x2.toFixed(1)} ${y2.toFixed(1)}" fill="none" stroke="#8a7d62" ` +
      `stroke-width="${(0.6 + rnd() * 1.2).toFixed(1)}" opacity="${opacity.toFixed(2)}"/>`;
  }
  return svg(800, 600, `<rect width="800" height="600" fill="#f1ead9"/>${fibres}`);
}

/** Ink: a few broad brush strokes over a dark wash. */
function sumi(): string {
  const rnd = seeded(3);
  let strokes = '';
  for (let i = 0; i < 7; i++) {
    const y = 40 + rnd() * 520;
    const x1 = -60 + rnd() * 200;
    const x2 = 600 + rnd() * 260;
    const bend = (rnd() - 0.5) * 180;
    strokes +=
      `<path d="M${x1.toFixed(0)} ${y.toFixed(0)} Q400 ${(y + bend).toFixed(0)} ` +
      `${x2.toFixed(0)} ${(y + (rnd() - 0.5) * 60).toFixed(0)}" fill="none" stroke="#f4efe5" ` +
      `stroke-width="${(18 + rnd() * 34).toFixed(0)}" stroke-linecap="round" ` +
      `opacity="${(0.05 + rnd() * 0.08).toFixed(2)}"/>`;
  }
  return svg(
    800,
    600,
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b2d44"/><stop offset="1" stop-color="#0e1826"/></linearGradient></defs>
    <rect width="800" height="600" fill="url(#g)"/>${strokes}`,
  );
}

/** The six belts, side by side at an angle. */
function obi(): string {
  const bands = ['#fffdfa', '#efc44f', '#6c9a72', '#3979a8', '#8a563b', '#17273d']
    .map((colour, i) => `<rect x="${-300 + i * 220}" y="-400" width="220" height="1400" fill="${colour}"/>`)
    .join('');
  return svg(
    800,
    600,
    `<rect width="800" height="600" fill="#17273d"/><g transform="rotate(-28 400 300)">${bands}</g>`,
  );
}

export interface BackgroundChoice {
  id: string;
  name: string;
  /** A data address, ready for url("..."). */
  image: string;
}

export const BACKGROUNDS: BackgroundChoice[] = [
  { id: 'seigaiha', name: 'Seigaiha', image: seigaiha() },
  { id: 'shippo', name: 'Shippō', image: shippo() },
  { id: 'tatami', name: 'Tatami', image: tatami() },
  { id: 'washi', name: 'Washi', image: washi() },
  { id: 'sumi', name: 'Sumi', image: sumi() },
  { id: 'belts', name: 'Obi', image: obi() },
];

/** The longest side a photo is kept at: plenty behind a board, and small enough to store. */
const PHOTO_MAX_PX = 1600;

/** The two settings a game keeps for this: "none", "custom" for the photo, or the id of a pattern. */
export interface BackgroundSettings {
  background: string;
  /** How far the picture is faded towards the page's own colour, from 0 to 1. */
  backgroundDim: number;
}

/**
 * The photo, and the background as a whole. The key is where the photo is kept.
 * It has to start with the game's own prefix, because the games share one
 * address and so one storage.
 */
export function backgroundsWith(photoKey: string) {
  /** The player's own photo, or null. */
  const customPhoto = (): string | null => {
    try {
      return localStorage.getItem(photoKey);
    } catch {
      return null;
    }
  };

  const forgetPhoto = (): void => {
    try {
      localStorage.removeItem(photoKey);
    } catch {
      // Storage is turned off, so there is no photo to forget.
    }
  };

  /** Make a photo smaller and keep it. False if there is no room for it, or no storage. */
  const keepPhoto = async (file: File): Promise<boolean> => {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, PHOTO_MAX_PX / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    try {
      localStorage.setItem(photoKey, canvas.toDataURL('image/jpeg', 0.82));
      return true;
    } catch {
      return false;
    }
  };

  /** Put the chosen background behind the page, or take it away. */
  const applyBackground = ({ background, backgroundDim }: BackgroundSettings): void => {
    const image = background === 'custom' ? customPhoto() : BACKGROUNDS.find(({ id }) => id === background)?.image;
    const { classList, style } = document.body;
    classList.toggle('has-bg', Boolean(image));
    if (image) {
      style.setProperty('--bg-image', `url("${image}")`);
      style.setProperty('--bg-dim', String(backgroundDim));
    } else {
      style.removeProperty('--bg-image');
      style.removeProperty('--bg-dim');
    }
  };

  return { customPhoto, forgetPhoto, keepPhoto, applyBackground };
}
