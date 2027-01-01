import { tasks } from './world.ts';

export const saveKey = 'olaf-day-v1';
export const durableMarks = ['crumbs', 'duvet', 'desk', 'glass', 'paper', 'remote', 'scratch'] as const;
type Mark = typeof durableMarks[number];
type Counters = [number, number, number, number, number, number];

export interface Checkpoint {
  chapter: number;
  task: number;
  stats: Counters;
  mess: Mark[];
  seed: number;
  done: boolean;
  hunger: number;
  energy: number;
  boredom: number;
  affection: number;
  water: boolean;
  secure: boolean;
}

export type CheckpointView = Readonly<Omit<Checkpoint, 'stats' | 'mess'>> & {
  readonly stats: Readonly<Counters>;
  readonly mess: readonly Mark[];
};

export function freshCheckpoint(seed: number): Checkpoint {
  return {
    chapter: 0, task: 0, stats: [0, 0, 0, 0, 0, 0], mess: [], seed, done: false,
    hunger: .65, energy: .9, boredom: .55, affection: .35, water: false, secure: false,
  };
}

export function copyCheckpoint(s: CheckpointView): Checkpoint {
  return {
    chapter: s.chapter, task: s.task, stats: [...s.stats], mess: [...s.mess],
    seed: s.seed, done: s.done, hunger: s.hunger, energy: s.energy,
    boredom: s.boredom, affection: s.affection, water: s.water, secure: s.secure,
  };
}

type ValidSave = { kind: 'valid'; checkpoint: CheckpointView; repaired: boolean };
type DecodedSave = ValidSave | { kind: 'missing' | 'malformed' | 'unsupported' };
type SaveRead = DecodedSave | { kind: 'unavailable'; cached: ValidSave | undefined };
type SaveWrite = 'saved' | 'changed' | 'protected' | 'unavailable';

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function index(value: unknown, length: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < length;
}

export function isDurableMark(mark: unknown): mark is Mark {
  return durableMarks.some(known => known === mark);
}

export function decodeSave(raw: string | null, nextSeed: () => number): DecodedSave {
  if (raw === null) return { kind: 'missing' };
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { kind: 'malformed' };
  }

  if (!record(value)) return { kind: 'malformed' };
  if (Object.hasOwn(value, 'version') && value.version !== 1) return { kind: 'unsupported' };
  const { chapter, task, stats, mess, seed } = value;
  if (!index(chapter, tasks.length) || !index(task, tasks[chapter]!.length) ||
      !Array.isArray(stats) || stats.length !== 6 || !Array.isArray(mess)) {
    return { kind: 'malformed' };
  }

  const checkpoint = freshCheckpoint(index(seed, 2 ** 32) ? seed : nextSeed());
  checkpoint.chapter = chapter;
  checkpoint.task = task;
  checkpoint.stats = stats.map((count: unknown) =>
    typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : 0) as Counters;
  checkpoint.mess = [...new Set(mess.filter(isDurableMark))];
  for (const need of ['hunger', 'energy', 'boredom', 'affection'] as const) {
    const saved = value[need];
    if (typeof saved === 'number' && Number.isFinite(saved)) checkpoint[need] = Math.max(0, Math.min(1, saved));
  }
  checkpoint.water = value.water === true;
  checkpoint.secure = value.secure === true;
  checkpoint.done = value.done === true && chapter === tasks.length - 1 && task === tasks[chapter]!.length - 1;

  const repaired = stats.some((count, i) => count !== checkpoint.stats[i]) ||
    mess.length !== checkpoint.mess.length ||
    (['seed', 'hunger', 'energy', 'boredom', 'affection', 'water', 'secure', 'done'] as const)
      .some(field => Object.hasOwn(value, field) && value[field] !== checkpoint[field]);
  return { kind: 'valid', checkpoint, repaired };
}

type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>;

export class SaveStore {
  private observed: string | null | undefined;
  private verified: ValidSave | undefined;
  private protectedRecord = false;
  private refusedUnobservedStart = false;

  private readonly storage: () => StorageAccess;
  private readonly nextSeed: () => number;

  constructor(storage: () => StorageAccess, nextSeed: () => number) {
    this.storage = storage;
    this.nextSeed = nextSeed;
  }

  read(): SaveRead {
    let raw: string | null;
    try {
      raw = this.storage().getItem(saveKey);
    } catch {
      return { kind: 'unavailable', cached: this.verified };
    }
    // A legacy save without a seed gets the same fallback throughout this page session.
    if (raw === this.observed && this.verified) return this.verified;

    this.observed = raw;
    this.refusedUnobservedStart = false;
    const result = decodeSave(raw, this.nextSeed);
    this.verified = result.kind === 'valid' ? result : undefined;
    this.protectedRecord = result.kind === 'malformed' || result.kind === 'unsupported';
    return result;
  }

  write(checkpoint: CheckpointView, replace = false): SaveWrite {
    return this.commit(checkpoint, replace, this.observed);
  }

  // An unverified new day may be kept only when an explicit retry proves there is no record.
  writeIfMissing(checkpoint: CheckpointView): SaveWrite {
    if (this.refusedUnobservedStart || typeof this.observed === 'string') return 'changed';
    const result = this.commit(checkpoint, false, null);
    if (result === 'changed') this.refusedUnobservedStart = true;
    return result;
  }

  private commit(checkpoint: CheckpointView, replace: boolean, expected: string | null | undefined): SaveWrite {
    if (this.protectedRecord && !replace) return 'protected';
    if (expected === undefined) return 'unavailable';
    try {
      const storage = this.storage();
      if (storage.getItem(saveKey) !== expected) return 'changed';
      const snapshot = copyCheckpoint(checkpoint);
      const raw = JSON.stringify(snapshot);
      storage.setItem(saveKey, raw);
      this.observed = raw;
      this.protectedRecord = false;
      this.verified = { kind: 'valid', checkpoint: snapshot, repaired: false };
      return 'saved';
    } catch {
      return 'unavailable';
    }
  }
}
