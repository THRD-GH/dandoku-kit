/** The parts a game's pages are put together from: icons, the theme button, Settings, the unfinished games, the choice by number, Rewind and the foot of the main page. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { sleep } from './browser.ts';
import { smallPage } from './small-page.ts';

// These two are in the page. See small-page.ts.
declare const kit: typeof import('../web/dom.ts') &
  typeof import('../web/panels.ts') &
  typeof import('../web/icons.ts') &
  typeof import('../web/theme.ts') &
  typeof import('../web/settings.ts') &
  typeof import('../web/unfinished.ts') &
  typeof import('../web/number-picker.ts') &
  typeof import('../web/rewind.ts') &
  typeof import('../web/footer.ts');
declare const log: string[];

const page = await smallPage();
test.after(() => page.stop());

/** Longer than a second tap in the same place is waited for. */
const A_WHILE = 600;

/** A new page where everything is below each other and nothing is on top of anything. */
async function open<A extends unknown[]>(build: (...args: A) => void, ...args: A): Promise<void> {
  await page.open(() => {
    document.querySelector('style')!.textContent = `
      body { font: 14px/1.4 sans-serif; margin: 8px; }
      button, input { margin: 4px; min-height: 40px; }
      .overlay { position: fixed; inset: 0; background: rgb(0 0 0 / 0.3); }
      .panel { margin: 300px 20px; padding: 20px; background: white; }`;
  });
  await page.run(build, ...args);
}

const texts = (selector: string): Promise<string[]> => page.run((selector) => [...document.querySelectorAll(selector)].map((node) => node.textContent), selector);
const attribute = (selector: string, name: string): Promise<(string | null)[]> =>
  page.run((selector, name) => [...document.querySelectorAll(selector)].map((node) => node.getAttribute(name)), selector, name);
/** With a finger, on the button that says this or is called this. */
async function tap(label: string): Promise<void> {
  const spot = await page.run((label) => {
    const node = [...document.querySelectorAll('button')].findLast((it) => it.textContent === label || it.getAttribute('aria-label') === label);
    const box = node?.getBoundingClientRect();
    return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null;
  }, label);
  assert.ok(spot, `there is a button "${label}"`);
  await page.tap(spot);
  await sleep(50);
}
/** Choose a file, as the browser's own window would. */
const choose = (contents: string, name: string): Promise<void> =>
  page.run((contents, name) => {
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    const files = new DataTransfer();
    files.items.add(new File([contents], name));
    input.files = files.files;
    input.dispatchEvent(new Event('change'));
  }, contents, name);

// ---------------------------------------------------------------------- icons

test('every icon stays inside its square, and a screen reader hears nothing of it', async () => {
  await open(() => {});
  const wrong: string[] = await page.run(() => {
    const names = Object.keys(kit).filter((name) => name.endsWith('Icon')) as 'helpIcon'[];
    const drawn = names.flatMap((name) => (name as string) === 'foldIcon' ? [kit.foldIcon(true, 40), kit.foldIcon(false, 40)] : [kit[name](40)]);
    document.body.append(...drawn);
    const bad = drawn.filter((svg) => {
      const { x, y, width, height } = svg.getBBox();
      const inside = Math.min(x, y) >= 0.7 && Math.max(x + width, y + height) <= 15.3 && width > 4 && height > 1;
      return !inside || svg.clientWidth !== 40 || svg.getAttribute('aria-hidden') !== 'true';
    });
    return [`${drawn.length} drawn`, ...bad.map((svg) => svg.outerHTML)];
  });
  assert.deepEqual(wrong, ['20 drawn']);
});

// ---------------------------------------------------------------- theme button

test('the theme button goes to the dark theme that was last in use, and back to day', async () => {
  await open(() => {
    let settings: import('../web/theme.ts').ThemeSettings = { theme: 'day', darkTheme: 'contrast' };
    const set = (theme: import('../web/theme.ts').Theme): void => {
      log.push(theme);
      // A new object, as after a backup has been brought in.
      settings = { theme, darkTheme: theme === 'day' ? settings.darkTheme : theme };
      kit.paintThemeToggles(settings);
    };
    // One on the bar, and one that is a panel lying over it.
    document.body.append(kit.themeToggle(() => settings, set), kit.settingRow('Theme', null, kit.choice(kit.THEMES, () => settings.theme, set)));
  });
  const says = (): Promise<(string | null)[]> => attribute('.theme-toggle', 'aria-label');
  const picture = (): Promise<string> => page.run(() => document.querySelector('.theme-toggle')!.innerHTML);

  const moon = await picture();
  assert.deepEqual(await says(), ['Switch to high contrast']);
  await tap('Switch to high contrast');
  assert.deepEqual(await says(), ['Switch to day']);
  assert.notEqual(await picture(), moon);
  await tap('Switch to day');
  assert.deepEqual([await says(), await picture()], [['Switch to high contrast'], moon]);
  await tap('Night');
  await tap('Switch to day');
  assert.deepEqual(await says(), ['Switch to night']);
  assert.deepEqual(await page.log(4), ['contrast', 'day', 'night', 'day']);
});

// -------------------------------------------------------------------- settings

test('rows of buttons and switches show what is set, and a keyboard keeps its place', async () => {
  await open(() => {
    const set = { side: 'left', undo: true, check: false, mistakes: false };
    const flip = (key: 'undo' | 'check' | 'mistakes') => (): void => {
      set[key] = !set[key];
      log.push(JSON.stringify(set));
    };
    const { buttons, choice, sections, settingRow, switchRow } = kit;
    document.body.append(
      sections({
        Game: [
          switchRow('Flag mistakes', 'Marks a wrong entry at once.', () => set.mistakes, flip('mistakes')),
          settingRow('Needs a hold', 'So a stray tap does nothing.', buttons([{ label: 'Undo', on: () => set.undo, press: flip('undo') }, { label: 'Check', on: () => set.check, press: flip('check') }])),
        ],
        Display: [settingRow('Keypad', null, choice([{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }], () => set.side, (side) => (set.side = side)))],
      }),
    );
  });
  const pressed = async (): Promise<string[]> => {
    const [names, on] = [await texts('.setting .btn'), await attribute('.setting .btn', 'aria-pressed')];
    assert.deepEqual(await texts('.setting .btn.on'), names.filter((_, i) => on[i] === 'true'), 'what is on looks like it');
    return names.map((name, i) => `${name} ${on[i]}`);
  };

  assert.deepEqual(await attribute('.setting [role=group]', 'aria-label'), ['Needs a hold']);
  assert.deepEqual(await pressed(), ['Undo true', 'Check false']);
  await tap('Check');
  await tap('Undo');
  assert.deepEqual(await pressed(), ['Undo false', 'Check true']);

  // A switch is one button from end to end, and works with the keyboard too.
  await page.run(() => document.querySelector<HTMLElement>('[role=switch]')!.focus());
  await page.key(' ');
  assert.deepEqual(await attribute('[role=switch]', 'aria-checked'), ['true']);
  assert.equal((await texts('.switch.on')).length, 1);
  await page.key('Enter');
  assert.deepEqual(await attribute('[role=switch]', 'aria-checked'), ['false']);
  assert.equal(await page.run(() => document.activeElement?.getAttribute('role')), 'switch');
  assert.equal((await page.log(4)).at(-1), '{"side":"left","undo":false,"check":true,"mistakes":false}');

  await tap('Display');
  assert.deepEqual(await texts('.setting .label'), ['Keypad']);
  await tap('Right');
  assert.deepEqual(await pressed(), ['Left false', 'Right true']);
  await tap('Game');
  assert.deepEqual(await pressed(), ['Undo false', 'Check true']);
});

test('a choice can have pictures and locked buttons, and the line under a name can change', async () => {
  await open(() => {
    let back = 'classic';
    const line = document.createTextNode('1 win to go');
    const backs = [
      { value: 'classic', label: 'Classic', picture: kit.el('i') },
      { value: 'royal', label: 'Royal' },
      { value: 'aurora', label: 'Locked', disabled: true },
    ];
    const choose = (value: string): void => {
      back = value;
      line.data = `now ${value}`;
      log.push(value);
    };
    document.body.append(kit.settingRow('Card back', line, kit.choice(backs, () => back, choose)));
  });
  const shown = async (): Promise<string[][]> => [await texts('.btn.on'), await texts('.btn:disabled'), await texts('.setting .label small')];

  assert.deepEqual(await shown(), [['Classic'], ['Locked'], ['1 win to go']]);
  assert.deepEqual(await page.run(() => [...document.querySelectorAll('.btn')].map((node) => node.firstChild!.nodeName)), ['I', '#text', '#text']);
  await tap('Locked');
  await tap('Royal');
  assert.deepEqual([await page.log(1), await shown()], [['royal'], [['Royal'], ['Locked'], ['now royal']]]);
});

test('the background: a pattern, a photo of your own, and how far it is faded', async () => {
  await open(() => {
    const settings = { background: 'none', backgroundDim: 0.5 };
    let photo: string | null = null;
    HTMLInputElement.prototype.click = () => void log.push('asks for a file');
    const from = {
      BACKGROUNDS: [{ id: 'waves', name: 'Waves', image: 'data:image/svg+xml,<svg/>' }],
      customPhoto: () => photo,
      forgetPhoto: () => void (photo = null),
      keepPhoto: async (file: File) => {
        if (file.name === 'broken.txt') throw new Error('no picture');
        if (file.name === 'too-big.jpg') return false;
        photo = 'data:image/png,photo';
        return true;
      },
    };
    document.body.append(kit.backgroundRow(settings, from, () => log.push(`${settings.background} ${settings.backgroundDim}`)));
  });
  const on = (): Promise<string[]> => texts('.bg-thumb.on');
  const said = async (): Promise<string> => (await texts('.toast')).join();

  assert.deepEqual([await texts('.bg-thumb'), await on()], [['None', 'Waves', 'Upload…'], ['None']]);
  await tap('Waves');
  assert.deepEqual(await on(), ['Waves']);
  await tap('Upload…');
  assert.deepEqual([await page.log(2), await on()], [['waves 0.5', 'asks for a file'], ['Waves']]);

  await choose('x', 'broken.txt');
  await sleep(50);
  assert.equal(await said(), 'Could not read that image');
  await choose('x', 'too-big.jpg');
  await sleep(50);
  assert.deepEqual([await said(), await on()], ['Could not keep that photo. Storage is full or private.', ['Waves']]);
  await choose('x', 'me.jpg');
  await sleep(50);
  assert.deepEqual([await said(), await on(), await page.log(1)], ['Your photo is the background', ['Your photo'], ['custom 0.5']]);

  await page.run(() => {
    const dim = document.querySelector<HTMLInputElement>('.bg-dim input')!;
    dim.value = '29';
    dim.dispatchEvent(new Event('input'));
  });
  assert.deepEqual([await texts('.bg-dim output'), await page.log(1)], [['29%'], ['custom 0.29']]);
  await tap('Remove photo');
  assert.deepEqual([await texts('.bg-thumb'), await on(), await page.log(1)], [['None', 'Waves', 'Upload…'], ['None'], ['none 0.29']]);
});

test('a backup out, and one back in after a question', async () => {
  await open(() => {
    HTMLInputElement.prototype.click = () => void log.push('asks for a file');
    HTMLAnchorElement.prototype.click = function () {
      log.push(this.download);
    };
    document.body.append(
      kit.dataRow({
        app: 'some-game',
        name: 'Some Game',
        puzzle: 'deal',
        make: () => ({ app: 'some-game', saves: [] }),
        restore: (data) => {
          const { history, saves, damaged, said } = data as { history: number; saves: number; damaged: number; said?: string };
          return { history, saves, damaged, said };
        },
        restored: () => log.push('begins again'),
      }),
      kit.updateRow(),
    );
  });
  const said = async (): Promise<string> => (await texts('.toast')).join();
  const bring = async (data: object | string): Promise<string> => {
    await choose(typeof data === 'string' ? data : JSON.stringify(data), 'backup.json');
    await sleep(50);
    return said();
  };

  await tap('Export data');
  assert.deepEqual([await page.log(1), await said()], [['some-game-backup.json'], 'Backup downloaded']);
  await tap('Import data');
  assert.match((await texts('.panel p')).join(), /^Replace your history, settings and unfinished games/);
  await sleep(A_WHILE);
  await tap('Choose file');
  assert.deepEqual(await page.log(1), ['asks for a file']);

  assert.equal(await bring({ app: 'some-game', history: 12, saves: 1, damaged: 0 }), 'Restored 12 deals and 1 unfinished game.');
  assert.deepEqual(await page.log(1), ['begins again']);
  assert.equal(await bring({ app: 'some-game', history: 1, saves: 3, damaged: 2 }), 'Restored 1 deal and 3 unfinished games. 2 damaged games were left out.');
  assert.match(await bring({ app: 'some-game', history: 1, saves: 3, damaged: 1 }), / 1 damaged game was left out\.$/);
  assert.equal(await bring({ app: 'some-game', history: 0, saves: 0, damaged: 0, said: 'Only your settings came back.' }), 'Only your settings came back.');
  await page.log(3);
  assert.equal(await bring({ app: 'other' }), 'That backup is from another game, not Some Game.');
  assert.equal(await bring('hello'), 'That is not a Some Game backup.');
  assert.deepEqual(await page.log(), [], 'nothing begins again after a file that is no good');

  // Which build this is, and what asking for a new one says where there is no worker.
  assert.match((await texts('.setting small')).join(), /build abc1234 · .*2026.* This asks the site now/);
  await tap('Check for updates');
  await sleep(100);
  assert.match(await said(), /^This browser keeps no copy of the game/);
  // It is a long sentence, so it stays longer than a message does by itself.
  await sleep(2800);
  assert.match(await said(), /always has the latest version\.$/);
});

// ------------------------------------------------------------ unfinished games

test('an unfinished game is picked up with a tap, and thrown away after a question', async () => {
  await open(() => {
    const now = Date.now();
    const names = ['K2-104', 'K1-7'];
    const list = kit.unfinishedGames(
      () =>
        names.map((name, i) => ({
          name,
          what: 'Yellow belt · 6×6',
          savedAt: i === 0 ? now - 26 * 3_600_000 : undefined,
          elapsedMs: 65_000,
          done: i === 0 ? '45%' : undefined,
          question: `Throw away ${name}? Its marks go.`,
          resume: () => log.push(`plays ${name}`),
          discard: () => void names.splice(names.indexOf(name), 1),
        })),
      (left) => log.push(`${left} left`),
    );
    document.body.append(list);
  });
  assert.deepEqual(await texts('.summary'), ['2 unfinished games. Tap one to pick it up again, or the bin to throw it away.']);
  assert.deepEqual(await texts('.unfinished-row .statrow.open span'), ['K2-104', 'Yellow belt · 6×6', 'yesterday', '45% · (01:05)', 'K1-7', 'Yellow belt · 6×6', '', '(01:05)']);
  await tap('Resume K1-7');
  assert.deepEqual(await page.log(1), ['plays K1-7']);

  await tap('Throw away K2-104');
  assert.deepEqual(await texts('.panel p'), ['Throw away K2-104? Its marks go.']);
  await sleep(A_WHILE);
  await tap('Cancel');
  assert.equal((await texts('.unfinished-row')).length, 2);
  await sleep(A_WHILE);
  await tap('Throw away K2-104');
  await sleep(A_WHILE);
  await tap('Throw away');
  assert.deepEqual([await page.log(1), await texts('.toast')], [['1 left'], ['K2-104 thrown away']]);
  assert.deepEqual(await texts('.summary'), ['1 unfinished game. Tap it to pick it up again, or the bin to throw it away.']);
  await sleep(A_WHILE);
  await tap('Throw away K1-7');
  await sleep(A_WHILE);
  await tap('Throw away');
  assert.deepEqual([await page.log(1), await texts('.summary'), await texts('.unfinished-row')], [['0 left'], ['No unfinished games.'], []]);
});

test('a game can ask its questions its own way, and leave the time out of the list', async () => {
  await open(() => {
    HTMLInputElement.prototype.click = () => void log.push('asks for a file');
    const ask = (question: string, yes: () => void, label?: string): void => {
      log.push(`${question} [${label}]`);
      yes();
    };
    const games: import('../web/unfinished.ts').UnfinishedGame[] = [
      { name: 'KAM1-7', what: 'White belt', done: '1h 0c', question: 'Throw away KAM1-7?', resume: () => {}, discard: () => void games.pop() },
    ];
    document.body.append(
      kit.dataRow({ app: 'some-game', name: 'Some Game', make: () => ({}), restore: () => ({ history: 0, saves: 0, damaged: 0 }), restored: () => {}, ask }),
      kit.unfinishedGames(() => games, (left) => log.push(`${left} left`), ask),
    );
  });
  assert.deepEqual(await texts('.statrow.open span'), ['KAM1-7', 'White belt', '', '1h 0c']);
  await tap('Import data');
  await tap('Throw away KAM1-7');
  const [first, ...then] = await page.log(4);
  assert.match(first, /^Replace your history, .* \[Choose file\]$/);
  assert.deepEqual(then, ['asks for a file', 'Throw away KAM1-7? [Throw away]', '0 left']);
  assert.deepEqual(await texts('.panel'), [], 'the kit draws no question of its own');
});

test('all unfinished games are thrown away after one question, right for one and for many', async () => {
  const show = (count: number): Promise<void> =>
    open((count) => {
      // The game's own list, which gets shorter while they go.
      const games = Array.from({ length: count }, (_, i) => ({
        name: `K1-${i + 1}`,
        what: '',
        question: '',
        resume: () => {},
        discard: () => void log.push(`${games.shift()!.name} goes`),
      }));
      document.body.append(kit.throwAllAway(() => games, () => log.push(`${games.length} left`)));
    }, count);

  await show(3);
  await tap('Throw all away');
  const rest = 'Best times stay, and puzzles you have not solved go back into the pool.';
  assert.deepEqual(await texts('.panel p'), [`Throw away all 3 unfinished games? Their progress goes. ${rest}`]);
  assert.deepEqual(await page.log(), [], 'nothing before the answer');
  await sleep(A_WHILE);
  await tap('Throw away');
  assert.deepEqual([await page.log(4), await texts('.toast')], [['K1-1 goes', 'K1-2 goes', 'K1-3 goes', '0 left'], ['3 games thrown away']]);
  await sleep(A_WHILE);
  await tap('Throw all away');
  assert.deepEqual([await texts('.panel'), await texts('.toast')], [[], ['No unfinished games.']], 'nothing to ask about');

  await show(1);
  await tap('Throw all away');
  assert.deepEqual(await texts('.panel p'), [`Throw away the unfinished game? Its progress goes. ${rest}`]);
  await sleep(A_WHILE);
  await tap('Throw away');
  assert.deepEqual([await page.log(2), await texts('.toast')], [['K1-1 goes', '0 left'], ['1 game thrown away']]);
});

test('the way back to unfinished games, and which had to make room', async () => {
  await open(() => {});
  assert.deepEqual(await page.run(() => [kit.resumeWords(['K2-104']), kit.resumeWords(['K2-104', 'K1-7'])]), ['Resume K2-104', '2 unfinished games']);
  const says = async (...names: string[]): Promise<string[]> => {
    await page.run((names) => kit.sayRemoved(names, 40), names);
    return texts('.toast');
  };
  assert.deepEqual(await says(), [], 'none had to');
  const kept = 'Only 40 unfinished games are kept. The oldest';
  assert.deepEqual(await says('K1-7'), [`${kept}, K1-7, was removed.`]);
  assert.deepEqual(await says('K1-7', 'K1-9'), [`${kept}, K1-7 and K1-9, were removed.`]);
  assert.deepEqual(await says('K1-1', 'K1-2', 'K1-3', 'K1-4'), [`${kept} 4 were removed.`], 'no message of many lines');
});

// ------------------------------------------------------------------- by number

test('a puzzle by its number, from the list or typed in', async () => {
  const picker = (size: number, played: number[]): Promise<void> =>
    open((size, played) => {
      const free = Array.from({ length: size }, (_, i) => i + 1).filter((n) => !played.includes(n));
      document.body.append(kit.numberPicker({ size, free, underWay: (n) => n === 3, name: (n) => `K1-${n}`, play: (n) => log.push(`plays ${n}`) }));
    }, size, played);
  const type = async (number: string): Promise<string> => {
    await page.run((number) => (document.querySelector<HTMLInputElement>('.picker-jump input')!.value = number), number);
    await tap('Go');
    return (await texts('.toast')).join();
  };

  // The whole of the first hundred has been played, and number 3 is still under way.
  await picker(230, Array.from({ length: 100 }, (_, i) => i + 1));
  assert.deepEqual([await texts('.picker-ranges .btn'), await texts('.picker-ranges .btn:disabled'), await texts('.picker-ranges .on')], [['1–100', '101–200', '201–230'], ['1–100'], ['101–200']]);
  assert.deepEqual(await texts('.summary'), ['130 of 230 available · showing 101 to 200']);
  await tap('201–230');
  const shown = await texts('.picker .btn');
  assert.deepEqual([shown.length, shown[0], shown.at(-1)], [30, 'K1-201', 'K1-230']);
  assert.deepEqual(await attribute('.picker-ranges .btn', 'aria-pressed'), ['false', 'false', 'true']);
  await tap('K1-202');
  assert.deepEqual(await page.log(1), ['plays 202']);

  for (const wrong of ['', '0', '231', '2.5']) assert.equal(await type(wrong), 'Pick a number between 1 and 230', wrong);
  assert.equal(await type('7'), 'K1-7 has been played. Put it back in Stats.');
  assert.deepEqual(await page.log(), []);
  await type('3');
  await type('150');
  await page.run(() => document.querySelector<HTMLInputElement>('.picker-jump input')!.focus());
  await page.key('Enter');
  assert.deepEqual(await page.log(3), ['plays 3', 'plays 150', 'plays 150']);

  await picker(12, [1, 2]);
  assert.deepEqual([await texts('.picker-ranges'), await texts('.summary')], [[], ['10 of 12 available']], 'no hundreds for a dozen');
  await picker(2, [1, 2]);
  assert.deepEqual([await texts('.picker .btn'), await texts('.summary')], [[], ['Every puzzle here has been played. Put some back in Stats.']]);

  // Where any of them can be played once more, and none is put back in Stats.
  await open(() => {
    const allPlayed = 'Every deal here has been played.';
    document.body.append(kit.numberPicker({ size: 2, free: [], underWay: () => true, name: (n) => `SL1-${n}`, play: (n) => log.push(`plays ${n}`), allPlayed }));
  });
  assert.deepEqual(await texts('.summary'), ['Every deal here has been played.']);
  await type('2');
  assert.deepEqual(await page.log(1), ['plays 2']);
});

test('Rewind asks first, and says how far it went', async () => {
  const question = (moves: string) => `Rewind takes the board back ${moves}, to the last position where everything was still right. Redo puts it all back if you change your mind.`;
  await open(() => kit.offerRewind('3 wrong entries', 1, () => void log.push('back')));
  assert.deepEqual(await texts('.panel h2, .panel p, .panel button'), ['3 wrong entries', question('1 move'), 'Leave it', 'Rewind']);
  await tap('Leave it');
  assert.deepEqual([await texts('.panel'), await page.log()], [[], []]);
  await page.run(() => kit.offerRewind('Rewind', 4, () => void log.push('back')));
  await sleep(A_WHILE);
  assert.deepEqual(await texts('.panel p'), [question('4 moves')]);
  await tap('Rewind');
  assert.deepEqual([await texts('.panel'), await page.log(), await texts('.toast')], [[], ['back'], ['Wound back 4 moves']]);
  await page.run(() => kit.offerRewind('1 wrong entry', 0, () => void log.push('back')));
  assert.deepEqual([await texts('.panel'), await texts('.toast')], [[], ['1 wrong entry: no history to wind back']]);
});

test('Rewind keeps off the cells that Check has marked, if it is told where they are', async () => {
  await open(() => {
    const box = (top: number, height: number) => kit.el('div', { style: `position: absolute; left: 0; top: ${top}px; width: 300px; height: ${height}px` });
    const [board, buttons, wrong] = [box(0, 300), box(320, 200), box(250, 40)];
    document.querySelector('#app')!.append(board, buttons, wrong);
    document.querySelector('style')!.textContent += '.panel { position: absolute; box-sizing: border-box; margin: 0; }';
    kit.offerRewind('1 wrong entry', 2, () => {}, { board, buttons, spots: [wrong], widest: 300 });
  });
  const top = await page.run(() => document.querySelector('.hint-sheet .panel.hint')?.getBoundingClientRect().top);
  assert.ok(top >= 290, `the panel begins at ${top}, and the cell ends at 290`);
});

// --------------------------------------------------------- the foot of the main page

test('the foot of the main page leads to the other games, and says which build this is', async () => {
  await open(() => document.querySelector('#app')!.append(kit.footer()));
  const [link, build] = await texts('.main-footer > *');
  assert.equal(link, 'More games on DanDoku ›');
  assert.match(build, /^build abc1234 · .*2026/);
  // A game can be at any address, but always one folder below the home page.
  assert.deepEqual(await attribute('.main-footer a', 'href'), ['../']);
});
