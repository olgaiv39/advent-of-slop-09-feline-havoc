import assert from 'node:assert/strict';
import test from 'node:test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const modules = process.env.OLAF_MODEL_DIR
  ? name => pathToFileURL(join(process.env.OLAF_MODEL_DIR, name + '.js'))
  : name => new URL('../src/' + name + '.ts', import.meta.url);
const { Simulation, moveActor, routeActor, spawnActor } = await import(modules('simulation'));
const { durableMarks, freshCheckpoint } = await import(modules('save'));
const { edges, incidents, nodes, route, tasks } = await import(modules('world'));
const frame = .03125;

function advanceUntil(session, condition, maxSeconds = 30) {
  for (let i = 0; i <= maxSeconds / frame; i++) {
    if (condition()) return;
    session.advance(frame);
  }
  assert.fail('Timed out at logical time ' + session.state.time);
}

function close(actual, expected) {
  assert(Math.abs(actual - expected) < 1e-8, actual + ' differs from ' + expected);
}

function onGraph(actor) {
  const [x0, y0] = nodes[actor.node];
  if (actor.edgeTo === null) {
    close(actor.x, x0);
    close(actor.y, y0);
    return;
  }
  assert(edges.some(([a, b]) => (a === actor.node && b === actor.edgeTo) || (b === actor.node && a === actor.edgeTo)));
  const [x1, y1] = nodes[actor.edgeTo];
  const dx = x1 - x0, dy = y1 - y0;
  close((actor.x - x0) * dy - (actor.y - y0) * dx, 0);
  const fraction = ((actor.x - x0) * dx + (actor.y - y0) * dy) / (dx * dx + dy * dy);
  assert(fraction >= 0 && fraction <= 1);
}

test('all 400 actor routes reach the exact target using only authored edges', () => {
  assert.equal(nodes.length, 20);
  assert.equal(edges.length, 19);
  assert(nodes.every(([x, y]) => x >= 0 && x <= 1200 && y >= 0 && y <= 800));
  assert.deepEqual(incidents.filter((_, id) => ![5, 8, 9].includes(id)).map(incident => incident.mark), [...durableMarks]);
  assert([...tasks.flat().map(([, node]) => node), ...incidents.map(incident => incident.at)].every(node => nodes[node]));
  let verified = 0;
  for (const [from] of nodes.entries()) {
    for (const [target] of nodes.entries()) {
      const actor = spawnActor(from, 154);
      routeActor(actor, target);
      assert.deepEqual(actor.path, route(from, target));
      for (let i = 0; i < 250 && actor.path.length; i++) {
        moveActor(actor, .06);
        onGraph(actor);
      }
      assert.equal(actor.node, target);
      assert.deepEqual(actor.path, []);
      assert.equal(actor.moving, false);
      verified++;
    }
  }
  assert.equal(verified, 400);
});

test('one frame preserves travel distance across a corner and clears moving at exact arrival', () => {
  const actor = spawnActor(18, 154);
  routeActor(actor, 10);
  const [x0, y0] = nodes[18], [x1, y1] = nodes[2], [x2, y2] = nodes[10];
  const first = Math.hypot(x1 - x0, y1 - y0);
  moveActor(actor, (first - 2) / actor.speed);
  const split = { ...actor, path: [...actor.path] };
  moveActor(actor, .06);
  moveActor(split, 2 / split.speed);
  moveActor(split, .06 - 2 / split.speed);
  close(actor.x, split.x);
  close(actor.y, split.y);
  close(Math.hypot(actor.x - x1, actor.y - y1), 154 * .06 - 2);
  onGraph(actor);

  const distance = Math.hypot(x2 - actor.x, y2 - actor.y);
  moveActor(actor, distance / actor.speed);
  assert.equal(actor.node, 10);
  assert.equal(actor.moving, false);
  assert.equal(actor.edgeTo, null);
  const zeroLength = spawnActor(10, 154);
  zeroLength.path = [10, 2];
  moveActor(zeroLength, 0);
  assert.deepEqual(zeroLength.path, [2]);
  assert.deepEqual([zeroLength.x, zeroLength.y], nodes[10]);
});

test('redirecting through the departure node preserves the active edge and ignores invalid destinations', () => {
  const actor = spawnActor(2, 154);
  routeActor(actor, 10);
  moveActor(actor, .05);
  routeActor(actor, 18);
  assert.deepEqual(actor.path, [10, 2, 18]);
  routeActor(actor, 2.5);
  routeActor(actor, Infinity);
  routeActor(actor, 999);
  assert.deepEqual(actor.path, [10, 2, 18]);
  moveActor(actor, .05);
  assert.equal(actor.edgeTo, 10);
  assert.deepEqual(actor.path, [10, 2, 18]);
  onGraph(actor);
});

test('manual and timed release leave Olaf on the carrier edge and subsequent redirects stay on graph', () => {
  for (const manual of [true, false]) {
    const session = new Simulation(freshCheckpoint(42));
    session.command({ kind: 'pick' });
    advanceUntil(session, () => session.state.held);
    if (!manual) advanceUntil(session, () => session.state.cling - session.state.time <= .21);
    session.command({ kind: 'map', at: 16 });
    advanceUntil(session, () => session.state.person.edgeTo !== null);
    if (manual) session.command({ kind: 'put' });
    else advanceUntil(session, () => !session.state.held);
    const { person, olaf } = session.state;
    assert.equal(session.state.held, false);
    assert.notEqual(person.edgeTo, null);
    assert.equal(olaf.edgeTo, person.edgeTo);
    assert.deepEqual([olaf.x, olaf.y], [person.x, person.y]);
    if (manual) assert.deepEqual(olaf.path, []);
    // A natural release can select an incident in that same frame.
    if (olaf.path.length) assert.equal(olaf.path[0], person.edgeTo);
    session.command({ kind: 'post' });
    assert.equal(olaf.path[0], person.edgeTo);
    advanceUntil(session, () => { onGraph(olaf); return olaf.path.length === 0; });
  }
});

test('task and hotspot share eligibility, with cancellation and a single immutable finale deadline', () => {
  const effects = [];
  const session = new Simulation({ ...freshCheckpoint(42), chapter: 3, task: 3 }, e => effects.push(e));
  session.command({ kind: 'map', at: 11 });
  session.advance(frame);
  const queued = session.state.job;
  session.command({ kind: 'task' });
  assert.equal(session.state.job, queued);
  session.command({ kind: 'cancel' });
  assert.equal(session.state.job, null);
  assert.equal(session.state.person.path.length, 1);
  session.command({ kind: 'task' });
  advanceUntil(session, () => !session.acceptingInput);
  const deadline = session.state.finishAt;
  while (!session.state.save.done && session.state.time <= deadline + 7) {
    session.command({ kind: 'task' });
    session.command({ kind: 'map', at: 12 });
    session.command({ kind: 'cuddle' });
    assert.equal(session.state.finishAt, deadline);
    assert.equal(session.state.job, null);
    session.advance(frame);
  }
  assert.equal(session.state.time, deadline);
  assert.equal(effects.filter(e => e.kind === 'finish-day').length, 1);
  assert.equal(effects.filter(e => e.kind === 'checkpoint' && e.checkpoint.done).length, 1);
  session.advance(frame);
  assert.equal(session.state.time, deadline);
  const resume = new Simulation(session.state.save);
  assert.equal(resume.state.person.node, 11);
  assert.equal(resume.state.save.done, true);
  assert.equal(resume.acceptingInput, false);
});

test('a late restart clears footstep and cinematic timing and detaches checkpoint effects', () => {
  const old = new Simulation(freshCheckpoint(42));
  while (old.state.time < 240) old.advance(.05);
  old.command({ kind: 'task' });
  old.advance(.05);
  const sounds = [], snapshots = [];
  const session = new Simulation(freshCheckpoint(44), event => {
    if (event.kind === 'note') sounds.push(event.hz);
    if (event.kind === 'checkpoint') snapshots.push(event.checkpoint);
  });
  assert.equal(session.state.time, 0);
  assert.equal(session.state.cuddleAt, -1);
  assert.equal(session.state.attempt, null);
  session.command({ kind: 'task' });
  advanceUntil(session, () => sounds.includes(107), 1);
  session.command({ kind: 'secure' });
  const first = snapshots[0];
  const hunger = first.hunger;
  session.advance(.06);
  assert.notEqual(session.state.save.hunger, hunger);
  assert.equal(first.hunger, hunger);
  assert.notEqual(first.stats, session.state.save.stats);
});

test('opening food and a seeded chapter two incident retain the pinned outcomes', () => {
  const opening = new Simulation(freshCheckpoint(42));
  opening.command({ kind: 'task' });
  for (let i = 0; i < 128; i++) opening.advance(frame);
  assert.equal(opening.state.attempt, null);
  opening.advance(frame);
  assert.equal(opening.state.attempt.id, 0);
  assert.equal(opening.state.save.seed, 42);
  advanceUntil(opening, () => opening.state.save.stats[1] === 1);
  assert.equal(opening.state.save.task, 1);
  assert.deepEqual(opening.state.save.mess, ['crumbs']);
  assert.equal(opening.state.save.seed, 42);

  for (const repeat of [1, 2]) {
    const session = new Simulation({ ...freshCheckpoint(123), chapter: 1, secure: true });
    advanceUntil(session, () => session.state.attempt !== null);
    assert.equal(session.state.attempt.id, 3, 'run ' + repeat);
    assert.equal(session.state.save.seed, 166005888);
    advanceUntil(session, () => session.state.attempt === null);
    assert.deepEqual(session.state.save.stats, [0, 0, 1, 0, 0, 0]);
    assert.deepEqual(session.state.save.mess, ['glass']);
  }
});

test('low energy rests without a random draw and counters saturate at the safe integer limit', () => {
  const rest = new Simulation({ ...freshCheckpoint(123), chapter: 1, energy: .12 });
  advanceUntil(rest, () => rest.state.olaf.target === 0);
  assert.equal(rest.state.save.seed, 123);
  assert.equal(rest.state.save.energy, .5);
  assert.equal(rest.state.attempt, null);

  const stats = [0, Number.MAX_SAFE_INTEGER, 0, 0, 0, Number.MAX_SAFE_INTEGER];
  const session = new Simulation({ ...freshCheckpoint(42), stats });
  advanceUntil(session, () => session.state.save.mess.includes('crumbs'));
  assert.equal(session.state.save.stats[1], Number.MAX_SAFE_INTEGER);
  session.command({ kind: 'cuddle' });
  advanceUntil(session, () => session.state.held);
  assert.equal(session.state.save.stats[5], Number.MAX_SAFE_INTEGER);
});

test('company, care and authored tasks complete a day with expected chapter effects', () => {
  const session = new Simulation({ ...freshCheckpoint(42), mess: ['remote', 'duvet'] });
  session.command({ kind: 'water' });
  advanceUntil(session, () => session.state.save.water);
  session.command({ kind: 'cuddle' });
  advanceUntil(session, () => session.state.held);
  assert.equal(session.state.save.stats[5], 1);
  session.command({ kind: 'end-cuddle' });
  assert.equal(session.state.cuddleAt, -1);
  session.command({ kind: 'put' });
  assert.equal(session.state.held, false);
  for (const [chapter, objectives] of tasks.entries()) {
    for (const [task] of objectives.entries()) {
      assert.deepEqual([session.state.save.chapter, session.state.save.task], [chapter, task]);
      session.command({ kind: 'task' });
      advanceUntil(session, () => session.state.job === null);
      if (chapter === 0 && task === 1) assert(session.state.save.hunger < .12);
      if (chapter === 2 && task === 0) assert.equal(session.state.save.mess.length, 0);
    }
  }
  advanceUntil(session, () => session.state.save.done);
  assert.equal(session.state.olaf.node, 11);
});

test('the logical frame clock caps long gaps and ignores invalid elapsed values', () => {
  const session = new Simulation(freshCheckpoint(42));
  session.advance(6);
  assert.equal(session.state.time, .06);
  for (const elapsed of [-.04, Infinity, NaN]) session.advance(elapsed);
  assert.equal(session.state.time, .06);
});

test('redirecting or canceling before motion does not commit an obsolete first edge', () => {
  const actor = spawnActor(2, 154);
  routeActor(actor, 10);
  routeActor(actor, 18);
  assert.deepEqual(actor.path, [18]);
  const session = new Simulation(freshCheckpoint(42));
  session.command({kind:'task'});
  session.command({kind:'cancel'});
  session.advance(.03125);
  assert.deepEqual([session.state.person.x,session.state.person.y],nodes[16]);
  assert.equal(session.state.job,null);
});

test('a job starts only with the portion of a frame spent at its destination', () => {
  const session = new Simulation(freshCheckpoint(42));
  session.command({kind:'task'});
  const length = traceLength(16, 12);
  for(let remaining=length/190-.02; remaining>0;){
    const step=Math.min(remaining,.05);
    session.advance(step);
    remaining-=step;
  }
  close(session.state.job.left,7);
  session.advance(.05);
  close(session.state.job.left,6.97);
});
function traceLength(from,to) {
  let total=0;
  for(const next of route(from,to)){
    total+=Math.hypot(nodes[next][0]-nodes[from][0],nodes[next][1]-nodes[from][1]);
    from=next;
  }
  return total;
}
