/**
 * Keys that the player can set to want a hold, so that a stray tap does nothing: the key
 * itself, its letter on the keyboard, and the row in Settings that says which keys they are.
 *
 * Whether a key wants a hold is asked at every press, so a switch counts at once, also in the
 * puzzle that is open behind Settings. A tap on a key that wants one says so. While the hold is
 * under way the key has the class `holding`, which parts.css makes a gold light of. It goes out
 * as the hold goes off, with the finger still down, so in a game `:active` must not look the same.
 */
import { toast } from './panels.ts';
import { buttons, settingRow } from './settings.ts';
import { bindTap } from './taps.ts';

export interface HoldKey {
  /** What the key is called, in its title and in what is said about it. */
  name: string;
  /** More for its title, where the name does not say enough. */
  what?: string;
  needsHold: () => boolean;
  act: () => void;
  /** While this is true the key does nothing and says nothing, as in a pause. A disabled button never does. */
  off?: () => boolean;
  /** For a key that is pressed between two digits, such as Clear or Undo. See `quick` in taps.ts. */
  quick?: boolean;
  /** Two quick taps do as well as a hold. */
  twice?: boolean;
}

/** How each key gets its title. */
const titles = new WeakMap<Element, () => void>();

/** Makes a key of a button. */
export function holdKey(button: HTMLButtonElement, { name, what, needsHold, act, off, quick, twice = false }: HoldKey): void {
  const works = (): boolean => !button.disabled && !off?.();
  const press = (): void => {
    if (works()) act();
  };
  bindTap(button, {
    onTap: () => {
      if (!needsHold()) press();
      else if (works()) toast(`Hold ${name}${twice ? ', or tap it twice,' : ''} to use it.`);
    },
    onLong: press,
    doubleTap: () => twice && needsHold(),
    light: () => works() && needsHold(),
    quick,
  });
  const title = (): void => {
    button.title = `${name}${needsHold() ? ' (hold)' : ''}${what ? `: ${what}` : ''}`;
  };
  titles.set(button, title);
  title();
}

/**
 * The letter that stands for a key on the keyboard. It cannot be held like a button, and Shift
 * is what it has instead. A letter that stays down and repeats itself counts once.
 */
export function holdLetter(e: KeyboardEvent, { name, needsHold, act, off }: HoldKey): void {
  if (e.repeat || off?.()) return;
  if (e.shiftKey || !needsHold()) act();
  else toast(`${name} needs Shift+${e.key.toUpperCase()}.`);
}

/** The row in Settings. Each key has its own setting, which is on if the key wants a hold. */
export function holdRow<Name extends string>(settings: Record<Name, boolean>, keys: [setting: Name, label: string][], save: () => void): HTMLElement {
  const flip = (setting: Name): void => {
    settings[setting] = !settings[setting];
    save();
    for (const button of document.querySelectorAll('button')) titles.get(button)?.();
  };
  return settingRow(
    'Needs a hold',
    'So a stray tap does nothing.',
    buttons(keys.map(([setting, label]) => ({ label, on: () => settings[setting], press: () => flip(setting) }))),
  );
}
