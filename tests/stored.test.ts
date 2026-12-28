import assert from 'node:assert/strict';
import test from 'node:test';

// Where the clocks change, so that a day of 23 hours is among those counted.
process.env.TZ = 'Europe/Zurich';

const store = new Map<string, string>();
let room = true;
let onlyForNow: true | undefined;
const agent = { userAgent: '', asked: 0 };
Object.assign(globalThis, {
  localStorage: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem(key: string, value: string) {
      if (!room) throw new DOMException('no room', 'QuotaExceededError');
      store.set(key, value);
    },
    removeItem: (key: string) => store.delete(key),
    get onlyForNow() {
      return onlyForNow;
    },
  },
});
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: {
    get userAgent() {
      return agent.userAgent;
    },
    storage: { persist: async () => Boolean((agent.asked += 1)) },
  },
});
const { askToKeep, openBackup, read, whenNotStored, write } = await import('../web/stored.ts');
const { dayNumber, daysWith } = await import('../web/days.ts');

test.beforeEach(() => {
  store.clear();
  room = true;
  onlyForNow = undefined;
});

test('what is written can be read, and what cannot be read is as good as nothing', () => {
  assert.equal(write('ks:v1:settings', { theme: 'night' }), true);
  assert.deepEqual(read('ks:v1:settings', {}), { theme: 'night' });
  assert.equal(read('ks:v1:other', 7), 7);
  store.set('ks:v1:settings', '{"theme":');
  assert.deepEqual(read('ks:v1:settings', {}), {});
});

test('a player whose browser has no room is told so, but not at every move', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
  const said: string[] = [];
  room = false;
  assert.equal(write('ks:v1:save', 1), false, 'nobody to tell it to yet');
  whenNotStored((words) => said.push(words));
  for (let move = 0; move < 5; move++) assert.equal(write('ks:v1:save', move), false);
  assert.deepEqual(said, ["This is not being saved. The browser's storage is full or switched off."]);
  t.mock.timers.tick(11 * 60_000);
  write('ks:v1:save', 6);
  assert.equal(said.length, 2);

  // The page has put something in the place of a storage that the browser refuses.
  t.mock.timers.tick(11 * 60_000);
  room = true;
  onlyForNow = true;
  assert.equal(write('ks:v1:save', 7), true, 'the game can go on with it');
  assert.equal(read('ks:v1:save', 0), 7);
  assert.equal(said.length, 3, 'but it will be gone with the page, so the player is told');
  onlyForNow = undefined;
  t.mock.timers.tick(11 * 60_000);
  write('ks:v1:save', 8);
  assert.equal(said.length, 3);
});

test('the browser is asked to keep it all, except the one that would ask the player', () => {
  agent.userAgent = 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36';
  askToKeep();
  assert.equal(agent.asked, 1);
  agent.userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0';
  askToKeep();
  assert.equal(agent.asked, 1);
});

const file = (text: string): Blob => new Blob([text]);
const open = (text: string, restore: (data: unknown) => unknown = (data) => data) =>
  openBackup(file(text), 'killer-sudoku', 'Killer Sudoku', restore);

test('a backup goes to the game as it is', async () => {
  assert.equal(await open('{"app":"killer-sudoku","history":{"1-1":{}}}', (data) => Object.keys((data as { history: object }).history).length), 1);
});

test('whatever is wrong with a file, the player gets a sentence', async () => {
  for (const other of ['hello', '', 'null', '[]', '{"history":{}}', '12']) {
    await assert.rejects(open(other), { message: 'That is not a Killer Sudoku backup.' }, other);
  }
  await assert.rejects(open('{"app":"kakuro"}'), { message: 'That backup is from another game, not Killer Sudoku.' });

  const good = '{"app":"killer-sudoku"}';
  await assert.rejects(open(good, () => { throw new Error('That backup is too old.'); }), { message: 'That backup is too old.' });
  await assert.rejects(open(good, (data) => (data as { saves: { id: string }[] }).saves[0].id), { message: 'That backup is damaged.' });

  const gone = { text: async () => { throw new DOMException('gone', 'NotFoundError'); } } as unknown as Blob;
  await assert.rejects(openBackup(gone, 'kakuro', 'Kakuro', () => 0), { message: 'That file could not be read.' });
});

// --------------------------------------------------------------- the day streak

/** Midday on a day in the player's own time zone. */
const on = (day: string, hour = 12): number => new Date(`${day}T${String(hour).padStart(2, '0')}:00`).getTime();

test('days follow one another, also when the clocks change', () => {
  for (const [a, b] of [['2027-03-27', '2027-03-28'], ['2027-03-28', '2027-03-29'], ['2027-10-31', '2027-11-01'], ['2027-12-31', '2028-01-01']]) {
    assert.equal(dayNumber(on(b, 0)) - dayNumber(on(a, 23)), 1, `${a} and ${b}`);
  }
});

test('the streak counts every day with a solved puzzle, whatever becomes of the best times', () => {
  // One puzzle solved on Monday, and again in a better time on Wednesday.
  let history = [on('2027-02-01')];
  const { rememberDay, streak, loadDays } = daysWith('ks:v1:days', () => history);
  rememberDay(on('2027-02-01'));
  rememberDay(on('2027-02-02'));
  rememberDay(on('2027-02-03'));
  history = [on('2027-02-03')];
  assert.equal(loadDays().length, 3);
  assert.equal(streak(on('2027-02-03')), 3);
  assert.equal(streak(on('2027-02-04', 7)), 3, 'not yet broken in the morning');
  assert.equal(streak(on('2027-02-05')), 0);
  rememberDay(on('2027-02-05'));
  assert.equal(streak(on('2027-02-05')), 1);
});

test('the first time, the days come from the history, and later what is missing', () => {
  const history = [on('2027-02-02'), on('2027-02-01'), on('2027-02-02', 20), Number.NaN];
  const { loadDays } = daysWith('sv:v1:days', () => history);
  assert.deepEqual(loadDays(), [dayNumber(on('2027-02-01')), dayNumber(on('2027-02-02'))]);
  history.push(on('2027-01-31'));
  assert.equal(loadDays().length, 3);
  assert.deepEqual(JSON.parse(store.get('sv:v1:days') ?? ''), loadDays());
});

test('a backup brings its days, or its history does', () => {
  let history = [on('2027-02-02')];
  const { loadDays, replaceDays, addDays } = daysWith('kk:v1:days', () => history);
  addDays([5, 'x', 7.5, null, 6]);
  assert.deepEqual(loadDays(), [5, 6, dayNumber(on('2027-02-02'))]);
  history = [];
  replaceDays([9, 8, 9]);
  assert.deepEqual(loadDays(), [8, 9]);
  history = [on('2027-02-01')];
  replaceDays(undefined);
  assert.deepEqual(loadDays(), [dayNumber(on('2027-02-01'))]);
});
