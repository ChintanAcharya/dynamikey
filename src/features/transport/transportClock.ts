export type TransportPhase =
  | 'idle'
  | 'count-in'
  | 'playing'
  | 'paused'
  | 'ended';

type TempoChange = { beat: number; bpm: number };
type TempoSegment = TempoChange & { elapsedMs: number };

export type TransportConfig = {
  tempoBpm: number;
  countInBeats: number;
  totalBeats: number;
  /** Sorted tempo changes in the same beat units as the transport. */
  tempoChanges?: TempoChange[];
  /** Keep a short final note eligible for its full input window. */
  lastAttack?: { beat: number; windowMs: number };
};

export type TransportSnapshot = {
  phase: TransportPhase;
  currentBeat: number;
  elapsedMs: number;
  beatsElapsed: number;
  timestampMs: number;
};

/**
 * Map score positions to elapsed playing time, excluding pauses. Each change
 * in tempo or playback speed starts a linear segment. Both directions use
 * the same boundaries so grading and rendering share a clock.
 */
export class TransportClock {
  private readonly config: TransportConfig;
  private readonly changes: TempoChange[];
  private segments: TempoSegment[] = [];
  private speed = 1;
  private phase: TransportPhase = 'idle';
  private startTimeMs: number | null = null;
  private accumulatedMs = 0;
  private endMs = 0;

  constructor(config: TransportConfig) {
    this.config = config;
    this.changes = [
      {
        beat: -config.countInBeats,
        bpm: config.tempoBpm > 0 ? config.tempoBpm : 60,
      },
      ...(config.tempoChanges ?? []).filter(
        (change) => change.beat > 0 && change.bpm > 0,
      ),
    ];
    this.schedule(0, -config.countInBeats);
  }

  private segmentAt(key: 'beat' | 'elapsedMs', value: number) {
    let low = 0;
    let high = this.segments.length;
    while (low + 1 < high) {
      const mid = Math.floor((low + high) / 2);
      if (this.segments[mid][key] <= value) low = mid;
      else high = mid;
    }
    return this.segments[low];
  }

  elapsedAtBeat(beat: number) {
    const segment = this.segmentAt('beat', beat);
    return segment.elapsedMs + ((beat - segment.beat) * 60000) / segment.bpm;
  }

  beatAtElapsed(elapsedMs: number) {
    const segment = this.segmentAt('elapsedMs', elapsedMs);
    return (
      segment.beat + ((elapsedMs - segment.elapsedMs) * segment.bpm) / 60000
    );
  }

  bpmAtBeat(beat: number) {
    return this.segmentAt('beat', beat).bpm;
  }

  private schedule(elapsedMs: number, beat: number) {
    // Preserve earlier segments so a recent note's deadline does not move
    // when the user changes speed inside its timing window.
    this.segments = this.segments.filter((segment) => segment.beat < beat);
    let index = 0;
    while (this.changes[index + 1]?.beat <= beat) index++;
    this.segments.push({
      beat,
      elapsedMs,
      bpm: this.changes[index].bpm * this.speed,
    });
    for (const change of this.changes.slice(index + 1)) {
      this.segments.push({
        beat: change.beat,
        bpm: change.bpm * this.speed,
        elapsedMs: this.elapsedAtBeat(change.beat),
      });
    }
    const { totalBeats, lastAttack } = this.config;
    this.endMs = Math.max(
      this.elapsedAtBeat(totalBeats),
      lastAttack
        ? this.elapsedAtBeat(lastAttack.beat) + lastAttack.windowMs
        : 0,
    );
  }

  setSpeed(speed: number, nowMs: number) {
    if (!Number.isFinite(speed) || speed <= 0 || speed === this.speed) return;
    const { elapsedMs } = this.update(nowMs);
    this.speed = speed;
    this.schedule(elapsedMs, this.beatAtElapsed(elapsedMs));
  }

  start(nowMs: number) {
    if (this.startTimeMs !== null) return;
    if (this.phase === 'ended') this.reset();
    this.startTimeMs = nowMs;
    this.phase =
      this.accumulatedMs < this.elapsedAtBeat(0) ? 'count-in' : 'playing';
  }

  pause(nowMs: number) {
    if (this.startTimeMs === null) return;
    const snapshot = this.update(nowMs);
    if (snapshot.phase === 'ended') return;
    this.accumulatedMs = snapshot.elapsedMs;
    this.startTimeMs = null;
    this.phase = 'paused';
  }

  reset() {
    this.accumulatedMs = 0;
    this.startTimeMs = null;
    this.phase = 'idle';
    this.schedule(0, -this.config.countInBeats);
  }

  /** Read input timestamps without moving the animation clock. */
  snapshotAt(nowMs: number): TransportSnapshot {
    if (this.phase === 'idle') {
      return {
        phase: 'idle',
        currentBeat: 0,
        elapsedMs: 0,
        beatsElapsed: 0,
        timestampMs: nowMs,
      };
    }
    const elapsedMs = Math.min(
      this.endMs,
      this.accumulatedMs +
        (this.startTimeMs === null ? 0 : Math.max(0, nowMs - this.startTimeMs)),
    );
    const currentBeat = Math.min(
      this.config.totalBeats,
      this.beatAtElapsed(elapsedMs),
    );
    const phase =
      this.phase === 'paused'
        ? 'paused'
        : elapsedMs >= this.endMs
          ? 'ended'
          : elapsedMs < this.elapsedAtBeat(0)
            ? 'count-in'
            : 'playing';
    return {
      phase,
      currentBeat,
      elapsedMs,
      beatsElapsed: currentBeat + this.config.countInBeats,
      timestampMs: nowMs,
    };
  }

  update(nowMs: number): TransportSnapshot {
    const snapshot = this.snapshotAt(nowMs);
    this.phase = snapshot.phase;
    if (this.phase === 'ended') {
      this.accumulatedMs = snapshot.elapsedMs;
      this.startTimeMs = null;
    }
    return snapshot;
  }

  getPhase() {
    return this.phase;
  }
}
