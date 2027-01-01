import assert from 'node:assert/strict';
import test from 'node:test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const savePath = process.env.OLAF_MODEL_DIR
  ? pathToFileURL(join(process.env.OLAF_MODEL_DIR, 'save.js'))
  : new URL('../src/save.ts', import.meta.url);
const { decodeSave, freshCheckpoint, saveKey, SaveStore } = await import(savePath);
const fallback = () => 42;
const legacy = { chapter: 0, task: 0, stats: [0, 0, 0, 0, 0, 0], mess: [] };
const decode = value => decodeSave(JSON.stringify(value), fallback);

function storage(raw = null) {
  const fixture = {
    raw, readsBlocked: false, writesBlocked: false, writes: 0,
    getItem(key) {
      assert.equal(key, saveKey);
      if (this.readsBlocked) throw Error('read denied');
      return this.raw;
    },
    setItem(key, value) {
      assert.equal(key, saveKey);
      if (this.writesBlocked) throw Error('write denied');
      this.writes++;
      this.raw = value;
    },
  };
  return [fixture, new SaveStore(() => fixture, fallback)];
}

test('legacy initial, intermediate and completed saves round-trip in the original shape', () => {
  for (const checkpoint of [
    freshCheckpoint(0),
    { ...freshCheckpoint(4294967295), chapter: 1, task: 2, stats: [4, 1, 8, 0, 2, 1],
      mess: ['desk', 'duvet', 'glass'], hunger: .16, energy: .7, boredom: 1, affection: 0, water: true, secure: true },
    { ...freshCheckpoint(123), chapter: 3, task: 3, done: true, mess: ['paper', 'scratch'] },
  ]) {
    const [disk, saves] = storage(JSON.stringify(checkpoint));
    const valid = saves.read();
    assert.deepEqual(valid, { kind: 'valid', checkpoint, repaired: false });
    assert.equal(saves.write(valid.checkpoint), 'saved');
    assert.deepEqual(JSON.parse(disk.raw), checkpoint);
  }
  assert.deepEqual(decode(legacy), { kind: 'valid', checkpoint: freshCheckpoint(42), repaired: false });
  assert.equal(decode({ ...legacy, chapter: 3, task: 3, done: false, version: 1 }).checkpoint.done, false);
});

test('missing, malformed and unsupported records have distinct outcomes', () => {
  assert.equal(decodeSave(null, fallback).kind, 'missing');
  assert.equal(decodeSave('{truncated', fallback).kind, 'malformed');
  for (const value of [null, [], 3, '', {}, { ...legacy, chapter: 4 }, { ...legacy, task: -1 },
    { ...legacy, chapter: 1, task: 3 }, { ...legacy, task: 1.2 }, { ...legacy, task: '0' },
    { ...legacy, stats: [0, 0, 0] }, { ...legacy, mess: {} }]) {
    assert.equal(decode(value).kind, 'malformed');
  }
  for (const version of [0, 99, '1', null, {}]) {
    assert.equal(decode({ ...legacy, version }).kind, 'unsupported');
  }
});

test('repairs malformed nested marks, flags, needs, counters and seeds without hydrating movement', () => {
  const raw = JSON.stringify({
    ...legacy, chapter: 1, task: 1, hunger: '0.6', energy: -9, boredom: 5, affection: {},
    stats: [0, Number.MAX_VALUE, -3, 0.25, 4, '2'], seed: -1, done: true, secure: [], water: 1,
    mess: [{ toString: null, valueOf: null }, 'crumbs', 'constructor', null, 'bird', 'glass', 'crumbs', '__proto__'],
    actor: { x: -100, y: 1e9, path: [999], moving: true }, time: 500, destination: 999,
  });
  assert.deepEqual(decodeSave(raw, fallback), {
    kind: 'valid', repaired: true, checkpoint: {
      ...freshCheckpoint(42), chapter: 1, task: 1, energy: 0, boredom: 1,
      stats: [0, 0, 0, 0, 4, 0], mess: ['crumbs', 'glass'],
    },
  });
  for (const seed of [-1, 2 ** 32, 1.25, null, '7', {}]) {
    assert.equal(decode({ ...legacy, seed }).checkpoint.seed, 42);
  }
  const overflow = decodeSave('{"chapter":3,"task":3,"stats":[1e309,0,0,null,0,0],"mess":[],"seed":1e309,"hunger":1e309,"done":"true"}', fallback);
  assert.deepEqual(overflow.checkpoint, { ...freshCheckpoint(42), chapter: 3, task: 3 });
});

test('read failures preserve the last verified checkpoint and block blind writes', () => {
  const original = JSON.stringify({ ...freshCheckpoint(7), chapter: 2, task: 1 });
  const [disk, saves] = storage(original);
  const known = saves.read();
  disk.readsBlocked = true;
  assert.deepEqual(saves.read(), { kind: 'unavailable', cached: known });
  assert.equal(saves.write(freshCheckpoint(42)), 'unavailable');
  assert.equal(disk.raw, original);
  disk.readsBlocked = false;
  assert.equal(saves.write({ ...known.checkpoint, task: 2 }), 'saved');
  assert.equal(JSON.parse(disk.raw).task, 2);
});

test('the storage getter can fail before getItem exists', () => {
  const saves = new SaveStore(() => { throw Error('no local storage'); }, fallback);
  assert.deepEqual(saves.read(), { kind: 'unavailable', cached: undefined });
  assert.equal(saves.write(freshCheckpoint(42)), 'unavailable');
});

test('write failure keeps the prior snapshot, and a newer externally written day takes precedence', () => {
  const [disk, saves] = storage(JSON.stringify(freshCheckpoint(19)));
  saves.read();
  disk.writesBlocked = true;
  assert.equal(saves.write(freshCheckpoint(44)), 'unavailable');
  assert.equal(saves.read().checkpoint.seed, 19);
  disk.writesBlocked = false;
  disk.raw = JSON.stringify({ ...freshCheckpoint(72), chapter: 3, task: 2 });
  assert.equal(saves.write(freshCheckpoint(44)), 'changed');
  assert.equal(saves.read().checkpoint.seed, 72);
  assert.equal(disk.writes, 0);
});

test('unknown or damaged formats require replacement consent and stay untouched if the record changes', () => {
  for (const raw of ['{broken', JSON.stringify({ ...legacy, version: 2 })]) {
    const [disk, saves] = storage(raw);
    saves.read();
    assert.equal(saves.write(freshCheckpoint(42)), 'protected');
    assert.equal(disk.raw, raw);
    const review = saves.reviewReplacement();
    assert.equal(saves.replaceReviewed(freshCheckpoint(42), review, false), 'protected');
    const consent = saves.reviewReplacement();
    disk.raw = JSON.stringify(freshCheckpoint(75));
    assert.equal(saves.replaceReviewed(freshCheckpoint(42), consent, true), 'changed');
    disk.raw = raw;
    assert.equal(saves.replaceReviewed(freshCheckpoint(42), consent, true), 'changed');
    const updatedReview = saves.reviewReplacement();
    assert.equal(updatedReview.belongsToSession, false);
    assert.equal(saves.replaceReviewed(freshCheckpoint(42), updatedReview, true), 'saved');
    assert.deepEqual(JSON.parse(disk.raw), freshCheckpoint(42));
  }
});

test('legacy fallback randomness is stable across read retries in the same page', () => {
  const [disk] = storage(JSON.stringify(legacy));
  let seed = 4;
  const saves = new SaveStore(() => disk, () => seed++);
  assert.equal(saves.read().checkpoint.seed, 4);
  assert.equal(saves.read().checkpoint.seed, 4);
  assert.equal(seed, 5);
});

test('explicit retry of an unreadable new day requires empty storage and remembers conflicts', () => {
  const [available,first]=storage();
  available.readsBlocked=true;
  assert.equal(first.read().kind,'unavailable');
  assert.equal(first.write(freshCheckpoint(44)),'unavailable');
  available.readsBlocked=false;
  available.writesBlocked=true;
  assert.equal(first.writeIfMissing(freshCheckpoint(44)),'unavailable');
  available.writesBlocked=false;
  assert.equal(first.writeIfMissing(freshCheckpoint(45)),'saved');
  assert.equal(JSON.parse(available.raw).seed,45);

  const [protectedIO,pending]=storage(JSON.stringify(legacy));
  protectedIO.readsBlocked=true;
  assert.equal(pending.read().kind,'unavailable');
  protectedIO.readsBlocked=false;
  assert.equal(pending.writeIfMissing(freshCheckpoint(1)),'changed');
  assert.deepEqual(JSON.parse(protectedIO.raw),legacy);
  protectedIO.raw=null;
  assert.equal(pending.writeIfMissing(freshCheckpoint(1)),'changed');
  assert.equal(protectedIO.raw,null);
});

test('a stale completed day cannot acquire authority by inspecting a newer day', () => {
  const older = JSON.stringify({...freshCheckpoint(42),chapter:3,task:3,done:true});
  const newer = JSON.stringify({...freshCheckpoint(43),secure:true,boredom:.13});
  const [disk, saves] = storage(older);
  saves.read();
  disk.raw = newer;
  const found = saves.reviewReplacement();
  assert.equal(found.belongsToSession, false);
  assert.equal(saves.replaceReviewed(freshCheckpoint(44), found, false), 'changed');
  assert.equal(saves.write(freshCheckpoint(44)), 'changed');
  disk.raw = older;
  assert.equal(saves.write(freshCheckpoint(44)), 'changed');
  assert.equal(disk.writes, 0);
});

test('restart consent is single-use and compares the reviewed bytes after confirmation', () => {
  const original = JSON.stringify(freshCheckpoint(42));
  const [disk, saves] = storage(original);
  saves.read();
  const first = saves.reviewReplacement();
  assert.equal(first.belongsToSession, true);
  disk.raw = JSON.stringify({...freshCheckpoint(42),secure:true});
  const newer = disk.raw;
  assert.equal(saves.replaceReviewed(freshCheckpoint(44), first, true), 'changed');
  assert.equal(disk.raw, newer);
  const cancelled = saves.reviewReplacement();
  saves.cancelReplacement();
  assert.equal(saves.replaceReviewed(freshCheckpoint(44), cancelled, true), 'changed');
  const current = saves.reviewReplacement();
  assert.equal(saves.replaceReviewed(freshCheckpoint(44), current, true), 'saved');
  assert.equal(JSON.parse(disk.raw).seed, 44);
  disk.raw = newer;
  assert.equal(saves.replaceReviewed(freshCheckpoint(45), current, true), 'changed');
  assert.equal(disk.raw, newer);
  assert.equal(disk.writes, 1);
});

test('deletion and failed recovery reads grant no old-session write authority', () => {
  const [disk, saves] = storage(JSON.stringify(freshCheckpoint(42)));
  saves.read();
  disk.readsBlocked = true;
  assert.equal(saves.reviewReplacement(), null);
  assert.equal(saves.read(true).kind, 'unavailable');
  disk.readsBlocked = false;
  disk.raw = null;
  assert.equal(saves.read(true).kind, 'missing');
  assert.equal(saves.write(freshCheckpoint(42)), 'changed');
  const review = saves.reviewReplacement();
  assert.equal(review.belongsToSession, false);
  assert.equal(saves.replaceReviewed(freshCheckpoint(43), review, false), 'changed');
  assert.equal(disk.raw, null);
  disk.raw = JSON.stringify({...freshCheckpoint(44), chapter: 1});
  assert.equal(saves.read(true).checkpoint.seed, 44);
  assert.equal(saves.write({...freshCheckpoint(44), chapter: 2}), 'saved');
});

test('a replacement write failure requires a new review and leaves the previous day intact', () => {
  const raw = JSON.stringify(freshCheckpoint(42));
  const [disk, saves] = storage(raw);
  saves.read();
  const first = saves.reviewReplacement();
  disk.writesBlocked = true;
  assert.equal(saves.replaceReviewed(freshCheckpoint(43), first, true), 'unavailable');
  assert.equal(disk.raw, raw);
  disk.writesBlocked = false;
  assert.equal(saves.replaceReviewed(freshCheckpoint(43), first, true), 'changed');
  assert.equal(saves.replaceReviewed(freshCheckpoint(43), saves.reviewReplacement(), true), 'saved');
});

test('playing after an unreadable start cannot claim a previously observed checkpoint', () => {
  const raw = JSON.stringify(freshCheckpoint(42));
  const [disk, saves] = storage(raw);
  saves.read();
  disk.readsBlocked = true;
  assert.equal(saves.reviewReplacement(), null);
  saves.startUnsaved();
  disk.readsBlocked = false;
  disk.raw = null;
  assert.equal(saves.reviewReplacement().belongsToSession, false);
  assert.equal(saves.writeIfMissing(freshCheckpoint(43)), 'changed');
  assert.equal(saves.write(freshCheckpoint(43)), 'changed');
  assert.equal(disk.writes, 0);
});

test('an intervening storage notification invalidates confirmation even if the old bytes return', () => {
  const raw = JSON.stringify(freshCheckpoint(42));
  const [disk, saves] = storage(raw);
  saves.read();
  const review = saves.reviewReplacement();
  saves.noteExternalChange(raw);
  assert.equal(saves.replaceReviewed(freshCheckpoint(43), review, true), 'saved');
  const current = saves.reviewReplacement();
  saves.noteExternalChange(null);
  assert.equal(saves.replaceReviewed(freshCheckpoint(44), current, true), 'changed');
  assert.equal(JSON.parse(disk.raw).seed, 43);
});
