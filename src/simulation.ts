import { copyCheckpoint, isDurableMark, type Checkpoint, type CheckpointView } from './save.ts';
import { incidents, nodes, route, tasks } from './world.ts';

type Actor = {
  x: number;
  y: number;
  node: number;
  edgeTo: number | null;
  path: number[];
  facing: number;
  target: number;
  moving: boolean;
  speed: number;
};

export function isNode(node: number): boolean {
  return Number.isInteger(node) && node >= 0 && node < nodes.length;
}

export function spawnActor(node: number, speed: number): Actor {
  const [x, y] = nodes[node]!;
  return { x, y, node, edgeTo: null, path: [], facing: 1, target: node, moving: false, speed };
}

export function routeActor(actor: Actor, target: number): void {
  if (!isNode(target)) return;
  const next = actor.edgeTo;
  actor.path = next === null ? route(actor.node, target) : [next, ...route(next, target)];
  actor.target = target;
}

export function moveActor(actor: Actor, dt: number): number {
  if (!Number.isFinite(dt) || dt < 0 || !Number.isFinite(actor.speed) || actor.speed <= 0) return 0;
  let remaining = actor.speed * dt;
  let arrivals = 0;
  for (const next of actor.path) {
    const [x, y] = nodes[next]!;
    const dx = x - actor.x, dy = y - actor.y;
    const distance = Math.hypot(dx, dy);
    if (distance > remaining) {
      if (remaining > 0) {
        if (Math.abs(dx) > 2) actor.facing = Math.sign(dx);
        actor.x += dx * remaining / distance;
        actor.y += dy * remaining / distance;
        actor.edgeTo = next;
      }
      break;
    }
    if (Math.abs(dx) > 2) actor.facing = Math.sign(dx);
    actor.x = x;
    actor.y = y;
    actor.node = next;
    actor.edgeTo = null;
    remaining -= distance;
    arrivals++;
  }
  if (arrivals) actor.path.splice(0, arrivals);
  actor.moving = actor.path.length > 0;
  return actor.moving ? 0 : remaining / actor.speed;
}

type Care =
  | { kind: 'pet' | 'pick' | 'cuddle' }
  | { kind: 'feed' | 'water' | 'clean' };
type JobKind = 'task' | Care['kind'];
type Job = { kind: JobKind; left: number };
type Attempt = { id: number; at: number };

export type Command =
  | { kind: 'task' | 'cancel' | 'end-cuddle' | 'put' | 'play' | 'post' | 'secure' }
  | { kind: 'map'; at: number }
  | Care;

export type Effect =
  | { kind: 'checkpoint'; checkpoint: CheckpointView }
  | { kind: 'note'; hz: number }
  | { kind: 'preload-evening' | 'finish-day' };

type ActorView = Readonly<Omit<Actor, 'path'>> & { readonly path: readonly number[] };
type SessionState = {
  save: Checkpoint;
  person: Actor;
  olaf: Actor;
  time: number;
  job: Job | null;
  attempt: Attempt | null;
  held: boolean;
  finishAt: number;
  cling: number;
  pickedAt: number;
  cuddleAt: number;
  awakeAt: number;
  sofaAt: number;
  activity: string;
  caption: string;
};

type StateView = Readonly<Omit<SessionState, 'save' | 'person' | 'olaf' | 'job' | 'attempt'>> & {
  readonly save: CheckpointView;
  readonly person: ActorView;
  readonly olaf: ActorView;
  readonly job: Readonly<Job> | null;
  readonly attempt: Readonly<Attempt> | null;
};

export class Simulation {
  private readonly model: SessionState;
  private readonly emit: (effect: Effect) => void;
  private recent: number[] = [];
  private chapterTime = 0;
  private lastDecision = -8;
  private stepBeat = 0;

  constructor(checkpoint: CheckpointView, emit: (effect: Effect) => void = () => {}) {
    this.emit = emit;
    this.model = {
      save: copyCheckpoint(checkpoint), person: spawnActor(checkpoint.done ? 11 : 16, 190),
      olaf: spawnActor(11, 154), time: 0, job: null, attempt: null, held: false, finishAt: 0,
      cling: 0, pickedAt: -1, cuddleAt: -1, awakeAt: -1, sofaAt: -1, activity: '', caption: '',
    };
  }

  get state(): StateView {
    return this.model;
  }

  get objective() {
    const { chapter, task } = this.model.save;
    return tasks[chapter]![task]!;
  }

  get acceptingInput(): boolean {
    return !this.model.save.done && this.model.finishAt === 0;
  }

  command(command: Command): void {
    if (!this.acceptingInput) return;
    const m = this.model, s = m.save;
    switch (command.kind) {
      case 'map':
        if (!isNode(command.at)) return;
        if (command.at === this.objective[1]) this.startTask();
        else {
          m.job = null;
          m.activity = '';
          routeActor(m.person, command.at);
        }
        break;
      case 'task':
        this.startTask();
        break;
      case 'cancel':
        m.job = null;
        routeActor(m.person, m.person.edgeTo ?? m.person.node);
        m.activity = '';
        break;
      case 'end-cuddle':
        m.cuddleAt = -1;
        break;
      case 'put':
        if (m.held) {
          this.release();
          m.caption = 'Olaf steps down onto the parquet.';
        }
        break;
      case 'play':
      case 'post':
      case 'secure':
        this.calm();
        s.boredom = .13;
        if (command.kind === 'secure') s.secure = true;
        else routeActor(m.olaf, command.kind === 'post' ? 11 : 0);
        this.checkpoint();
        break;
      case 'pet':
      case 'pick':
      case 'cuddle': {
        if (m.held && command.kind !== 'cuddle') return;
        const at = m.held ? m.person.node : m.olaf.edgeTo ?? m.olaf.path[0] ?? m.olaf.node;
        this.calm();
        if (!m.held) routeActor(m.olaf, at);
        this.queue(command.kind, at, 2.1, {
          pet: 'Pet Olaf', pick: 'Pick up Olaf', cuddle: 'Settle together',
        }[command.kind]);
        break;
      }
      case 'feed':
      case 'water':
      case 'clean':
        this.queue(command.kind, command.kind === 'clean' ? 15 : 12, 3, {
          feed: 'Fill Olaf’s bowl', water: 'Refill water', clean: 'Clean up',
        }[command.kind]);
        break;
    }
  }

  private checkpoint() {
    this.emit({ kind: 'checkpoint', checkpoint: copyCheckpoint(this.model.save) });
  }

  private queue(kind: JobKind, at: number, left: number, activity: string) {
    this.model.job = { kind, left };
    routeActor(this.model.person, at);
    this.model.activity = activity;
  }

  private startTask() {
    if (this.model.job?.kind === 'task') return;
    const [label, at] = this.objective;
    this.queue('task', at, this.model.save.chapter === 1 ? 10 : 7, label);
  }

  private release() {
    const m = this.model;
    if (!m.held) return;
    m.held = false;
    const { x, y, node, edgeTo } = m.person;
    // Keep Olaf on the current edge, with no scheduled walk until the next intent.
    Object.assign(m.olaf, { x, y, node, edgeTo, target: node, path: [], moving: false });
  }

  private calm() {
    const m = this.model;
    m.attempt = null;
    this.lastDecision = m.time;
    m.caption = 'Olaf looks up, as though this was his plan all along.';
    m.save.affection = Math.min(1, m.save.affection + .11);
  }

  private count(index: number) {
    const stats = this.model.save.stats;
    stats[index] = Math.min(Number.MAX_SAFE_INTEGER, stats[index]! + 1);
  }

  private finishTask() {
    const m = this.model, s = m.save;
    // Keep effect identity independent of the labels displayed to the player.
    if (s.chapter === 0 && s.task === 1) {
      s.hunger = .1;
      if (m.attempt?.id === 0) this.calm();
    }
    if ((s.chapter === 2 && s.task === 0) || (s.chapter === 3 && s.task === 1)) s.mess = [];
    if (s.chapter === 3 && s.task === 2) {
      s.mess = s.mess.filter(mark => mark !== 'remote');
      this.calm();
    }
    if (s.task + 1 < tasks[s.chapter]!.length) {
      s.task++;
    } else if (s.chapter < tasks.length - 1) {
      s.chapter++;
      s.task = 0;
      s.secure = false;
      this.chapterTime = m.time;
      this.lastDecision = m.time - 6;
      m.caption = '';
      if (s.chapter === 3) this.emit({ kind: 'preload-evening' });
    } else {
      m.finishAt = m.time + 7;
      m.sofaAt = -1;
      this.release();
      m.attempt = null;
      routeActor(m.olaf, 11);
      m.activity = 'The TV comes on. Olaf is on his way.';
      m.caption = 'White mittens, then a long, slow blink.';
    }
    this.emit({ kind: 'note', hz: 380 });
  }

  private finishJob(kind: JobKind) {
    const m = this.model, s = m.save;
    switch (kind) {
      case 'task':
        this.finishTask();
        break;
      case 'pick':
      case 'cuddle':
        m.held = true;
        m.pickedAt = m.time;
        m.cuddleAt = m.time;
        m.cling = m.time + (kind === 'pick' ? 16 : 13);
        m.caption = kind === 'pick' ? 'Olaf wiggles, then rests in both arms.' :
          'A brief wiggle. His eyes soften. Then a low purr.';
        if (kind === 'cuddle') {
          this.count(5);
          s.affection = Math.min(1, s.affection + .34);
        }
        break;
      case 'pet':
        m.cling = m.time + 5;
        s.affection = Math.min(1, s.affection + .19);
        m.caption = 'Olaf leans into your hand and blinks.';
        break;
      case 'clean':
        s.mess = [];
        break;
      case 'feed':
        s.hunger = .08;
        this.calm();
        routeActor(m.olaf, 12);
        break;
      case 'water':
        s.water = true;
        s.affection = Math.min(1, s.affection + .06);
        m.caption = 'Fresh water in the ceramic bowl.';
        break;
    }
    this.checkpoint();
  }

  private roll() {
    const s = this.model.save;
    s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0;
    return s.seed / 4294967296;
  }

  private startIncident(id: number) {
    const incident = incidents[id]!;
    this.model.attempt = { id, at: 0 };
    routeActor(this.model.olaf, incident.at);
    this.model.caption = incident.hint;
  }

  private decide() {
    const m = this.model, s = m.save;
    const selections = [[0, 1, 7, 8], [2, 3, 7, 9], [4, 5, 9, 7], [6, 7, 8]][s.chapter]!;
    const eligible = selections.filter(i => !this.recent.includes(i) && !(s.secure && [5, 9].includes(i)));
    if (!eligible.length) {
      this.recent = [];
      this.lastDecision = m.time;
      return;
    }
    if (s.energy < .22) {
      routeActor(m.olaf, 0);
      s.energy += .38;
      this.lastDecision = m.time;
      m.caption = 'Olaf finds the warmth below the window.';
      return;
    }
    if (s.affection > .67 && this.roll() < .54) {
      routeActor(m.olaf, m.person.target);
      s.affection -= .12;
      this.lastDecision = m.time;
      m.caption = 'Olaf follows the familiar footsteps.';
      return;
    }
    const choices = eligible.map(id => {
      const [x, y] = nodes[incidents[id]!.at]!;
      const score = this.roll() * .76 + s.boredom * .32 +
        (id === 0 ? s.hunger * .85 : id === 8 ? .35 : .22) - Math.hypot(x - m.olaf.x, y - m.olaf.y) / 2800;
      return { id, score };
    });
    choices.sort((a, b) => b.score - a.score);
    this.startIncident(choices[0]!.id);
  }

  private settleIncident(id: number) {
    const m = this.model, s = m.save, event = incidents[id]!;
    if (event.kind >= 0) this.count(event.kind);
    if (isDurableMark(event.mark) && !s.mess.includes(event.mark)) s.mess.push(event.mark);
    if (id === 0) {
      s.hunger = Math.max(.1, s.hunger - .2);
      m.caption = 'A missing morsel. An extraordinarily innocent face.';
    } else if (id === 2) {
      m.caption = 'The meeting has a new participant.';
    } else if (id === 5 || id === 9) {
      m.caption = 'Olaf backs away. The opening is safely closed.';
      s.secure = true;
      routeActor(m.olaf, 4);
    } else {
      m.caption = id === 8 ? 'The bird flies away. Olaf stays inside.' :
        `Olaf investigates the ${event.name.toLowerCase()} and strolls away.`;
    }
    this.recent = [id, ...this.recent].slice(0, 2);
    m.attempt = null;
    this.lastDecision = m.time;
    s.boredom = Math.max(.22, s.boredom - .16);
    this.checkpoint();
    this.emit({ kind: 'note', hz: 195 });
  }

  advance(elapsed: number): void {
    const m = this.model, s = m.save;
    if (s.done || !Number.isFinite(elapsed) || elapsed < 0) return;
    const dt = Math.min(.06, elapsed);
    m.time += dt;
    const timeAtDestination = moveActor(m.person, dt);
    if (!m.held) moveActor(m.olaf, dt);
    if (m.person.moving && m.time - this.stepBeat > .31) {
      this.stepBeat = m.time;
      this.emit({ kind: 'note', hz: 107 });
    }
    if (m.job && m.person.path.length === 0) {
      m.job.left -= timeAtDestination;
      if (m.job.left <= 0) {
        const { kind } = m.job;
        m.job = null;
        m.activity = '';
        this.finishJob(kind);
      }
    }
    if (m.finishAt) {
      if (m.olaf.path.length === 0 && m.sofaAt < 0) m.sofaAt = m.time;
      if (m.time >= m.finishAt && m.sofaAt >= 0 && m.time - m.sofaAt >= 2.8) {
        m.finishAt = 0;
        s.done = true;
        m.activity = '';
        this.checkpoint();
        this.emit({ kind: 'finish-day' });
      }
      return;
    }

    if (m.olaf.moving || m.attempt || m.held || m.awakeAt < 0) m.awakeAt = m.time;
    s.hunger = Math.min(1, s.hunger + dt * .002);
    s.boredom = Math.min(1, s.boredom + dt * .003);
    s.energy = Math.max(.12, s.energy - dt * .0016);
    if (m.held && m.time > m.cling) {
      this.release();
      m.caption = 'Olaf wriggles down to stretch.';
    }
    if (m.attempt) {
      if (m.olaf.path.length === 0 && !m.attempt.at) m.attempt.at = m.time;
      if (m.attempt.at && m.time - m.attempt.at >= 7.5) this.settleIncident(m.attempt.id);
    } else if (!m.held && m.time > m.cling && m.time - this.lastDecision > 12) {
      if (s.chapter === 0 && m.time - this.chapterTime < 30 && s.hunger > .48 && !this.recent.includes(0)) {
        this.startIncident(0);
      } else {
        this.decide();
      }
    }
  }
}
