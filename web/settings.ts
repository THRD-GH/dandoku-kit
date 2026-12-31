/**
 * What a game's Settings are made of: a row of buttons, a switch, and the rows that are the
 * same in every game. What is set, and what has to happen then, is up to the game.
 *
 * The look is up to its stylesheet: `.setting` for a row, with the name in `.label` and a
 * line about it in `small`, and `.setting.stacked` where the buttons are underneath; `.tabs`
 * for a row of `.btn`, and `.switch`, both with `.on`; `.bg-grid`, `.bg-thumb` and `.bg-dim`
 * for the backgrounds; `.section-tabs` for the choice between the two sections.
 */
import { buildStamp, el } from './dom.ts';
import { confirmDialog, toast } from './panels.ts';
import { openBackup, saveFile } from './stored.ts';
import { askForUpdate } from './updates.ts';
import { many } from './words.ts';

/** What is on one button of a row. */
interface Option {
  label: string;
  /** A small picture of it, before the words. */
  picture?: Node;
  /** It is there to be seen, but not to be had now. */
  disabled?: boolean;
}

const button = (label: string, press: (button: HTMLButtonElement) => void, { picture, disabled = false }: Partial<Option> = {}): HTMLButtonElement => {
  const node = el('button', { class: 'btn', type: 'button', disabled }, picture, label);
  node.addEventListener('click', () => press(node));
  return node;
};

/**
 * Buttons that are each on or off, any number of them at once. They are painted where they
 * stand and never made anew, so that a keyboard keeps its place among them.
 */
export function buttons(options: (Option & { on: () => boolean; press: () => void })[]): HTMLElement {
  const paint = (): void => {
    for (const [i, { on }] of options.entries()) {
      row.children[i].classList.toggle('on', on());
      row.children[i].setAttribute('aria-pressed', String(on()));
    }
  };
  const row = el('div', { class: 'tabs', role: 'group' }, ...options.map((option) => button(option.label, () => (option.press(), paint()), option)));
  paint();
  return row;
}

/** Buttons of which exactly one is on. */
export const choice = <T extends string | number>(options: (Option & { value: T })[], current: () => T, choose: (value: T) => void): HTMLElement =>
  buttons(options.map((option) => ({ ...option, on: () => current() === option.value, press: () => choose(option.value) })));

/** The line about it is words, or something of the game's own whose words change. */
type Detail = string | Node | null;

const name = (title: string, detail: Detail): HTMLElement => el('span', { class: 'label' }, title, detail && el('small', {}, detail));

/** A row with its buttons, or whatever else it has, under its name. */
export function settingRow(title: string, detail: Detail, control: HTMLElement): HTMLElement {
  if (control.getAttribute('role') === 'group') control.setAttribute('aria-label', title);
  return el('div', { class: 'setting stacked' }, name(title, detail), control);
}

/** A row that is one switch from end to end. */
export function switchRow(title: string, detail: Detail, on: () => boolean, flip: () => void): HTMLElement {
  const knob = el('span', { class: 'switch', 'aria-hidden': 'true' });
  const row = el('button', { class: 'setting', type: 'button', role: 'switch' }, name(title, detail), knob);
  const paint = (): void => {
    knob.classList.toggle('on', on());
    row.setAttribute('aria-checked', String(on()));
  };
  row.addEventListener('click', () => {
    flip();
    paint();
  });
  paint();
  return row;
}

/** The rows in sections, one of them on the screen. Every row is made once, so it is as it was when its section comes back. */
export function sections(rows: Record<string, HTMLElement[]>): HTMLElement {
  const names = Object.keys(rows);
  let [shown] = names;
  const list = el('div', {}, ...rows[shown]);
  const tabs = choice(names.map((label) => ({ value: label, label })), () => shown, (label) => {
    shown = label;
    list.replaceChildren(...rows[label]);
  });
  return el('div', {}, el('div', { class: 'section-tabs' }, tabs), list);
}

// ------------------------------------------------- the rows that every game has

/** What a game's own backgrounds.ts has in it. See web/backgrounds.ts. */
export interface Backgrounds {
  BACKGROUNDS: readonly { id: string; name: string; image: string }[];
  customPhoto: () => string | null;
  forgetPhoto: () => void;
  keepPhoto: (file: File) => Promise<boolean>;
}

/**
 * What is behind the game: nothing, one of the patterns, or a photo of the player's own,
 * chosen by looking at small ones, and how far it is faded. It changes the two settings,
 * and `changed` keeps and shows them.
 */
export function backgroundRow(settings: { background: string; backgroundDim: number }, from: Backgrounds, changed: () => void): HTMLElement {
  const file = el('input', { type: 'file', accept: 'image/*', hidden: true });
  const thumb = (id: string, label: string, image: string | null, press = (): void => choose(id)) => {
    const node = el('button', { class: 'bg-thumb', type: 'button' }, el('span', {}, label));
    if (image) node.style.backgroundImage = `url("${image}")`;
    node.addEventListener('click', press);
    return { id, node };
  };
  const own = thumb('custom', '', null, () => (from.customPhoto() === null ? file.click() : choose('custom')));
  const thumbs = [thumb('none', 'None', null), ...from.BACKGROUNDS.map(({ id, name, image }) => thumb(id, name, image)), own];

  const paint = (): void => {
    const photo = from.customPhoto();
    own.node.style.backgroundImage = photo === null ? '' : `url("${photo}")`;
    own.node.firstElementChild!.textContent = photo === null ? 'Upload…' : 'Your photo';
    for (const { id, node } of thumbs) {
      node.classList.toggle('on', settings.background === id);
      node.setAttribute('aria-pressed', String(settings.background === id));
    }
  };
  const choose = (id: string): void => {
    settings.background = id;
    changed();
    paint();
  };

  file.addEventListener('change', async () => {
    const chosen = file.files?.[0];
    file.value = '';
    if (!chosen) return;
    try {
      if (await from.keepPhoto(chosen)) {
        choose('custom');
        toast('Your photo is the background');
      } else toast('Could not keep that photo. Storage is full or private.');
    } catch {
      toast('Could not read that image');
    }
  });
  const remove = (): void => {
    from.forgetPhoto();
    if (settings.background === 'custom') choose('none');
    else paint();
  };

  const percent = (): string => `${Math.round(settings.backgroundDim * 100)}`;
  const dim = el('input', { type: 'range', min: 0, max: 100, value: percent(), 'aria-label': 'Background dim' });
  const readout = el('output', {}, `${percent()}%`);
  dim.addEventListener('input', () => {
    settings.backgroundDim = Number(dim.value) / 100;
    readout.textContent = `${percent()}%`;
    changed();
  });

  paint();
  return settingRow(
    'Background',
    'Behind every screen. Your own photo stays on this device.',
    el(
      'div',
      {},
      el('div', { class: 'bg-grid', role: 'group', 'aria-label': 'Background' }, ...thumbs.map(({ node }) => node)),
      el('label', { class: 'bg-dim' }, 'Dim', dim, readout),
      el('div', { class: 'tabs', style: 'margin-top: 8px' }, button('Upload a photo', () => file.click()), button('Remove photo', remove), file),
    ),
  );
}

export interface Backup {
  /** What the game's backups say they are from, as in its vite.config.ts. The file is named after it too. */
  app: string;
  /** What the player calls the game. */
  name: string;
  /** What a puzzle is called in it, if that is something else, such as "deal". */
  puzzle?: string;
  /** Everything that goes into the file. */
  make: () => unknown;
  /**
   * Puts what was in one in its place, and counts it. If the numbers do not say enough, `said`
   * is what the player reads instead of them. It can throw an error with a sentence for the player.
   */
  restore: (data: unknown) => { history: number; saves: number; damaged: number; said?: string };
  /** It is all in its place: close Settings, and begin again with it. */
  restored: () => void;
  /** For a game that draws its questions its own way. */
  ask?: typeof confirmDialog;
}

/** Everything the game has stored, out into a file and back in from one. */
export function dataRow({ app, name, puzzle = 'puzzle', make, restore, restored, ask = confirmDialog }: Backup): HTMLElement {
  const file = el('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    file.value = '';
    if (!chosen) return;
    openBackup(chosen, app, name, restore).then(
      ({ history, saves, damaged, said }) => {
        restored();
        const out = damaged === 0 ? '' : ` ${many(damaged, 'damaged game was', 'damaged games were')} left out.`;
        toast(said ?? `Restored ${many(history, puzzle)} and ${many(saves, 'unfinished game')}.${out}`, 5000);
      },
      (error: Error) => toast(error.message, 5000),
    );
  });
  const save = button('Export data', () => {
    saveFile(`${app}-backup.json`, make());
    toast('Backup downloaded');
  });
  const load = button('Import data', () =>
    ask('Replace your history, settings and unfinished games with the ones in a backup file?', () => file.click(), 'Choose file'),
  );
  return settingRow('Your data', 'History, settings and unfinished games as a file you keep.', el('div', { class: 'tabs' }, save, load, file));
}

/** Which build this is, and the button that asks for a newer one. */
export const updateRow = (): HTMLElement =>
  settingRow(
    'This app',
    `${buildStamp()}. This asks the site now, and restarts the app if there is a new version.`,
    el('div', { class: 'tabs' }, button('Check for updates', (it) => void askForUpdate(it, (words) => toast(words, 5000)))),
  );
