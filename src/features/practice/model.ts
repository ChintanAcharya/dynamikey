import type { buildMaps } from './maps';

/** Exact position in quarter notes. Use value only at numeric boundaries. */
export type Quarter = {
  numerator: number;
  denominator: number;
  value: number;
};

export type Visit = {
  /** Zero-based ordinal in the written score, independent of printed labels. */
  measureIndex: number;
  start: Quarter;
  duration: Quarter;
};

export type PracticePart = {
  id: string;
  name: string;
  staffCount: number;
};

export type PracticeNote = {
  /** Unique per performance, including repeat visits. */
  id: string;
  /** One written ID per notehead in this sustain, shared across repeats. */
  sourceIds: string[];
  partId: string;
  staff: number;
  voice: number;
  measureIndex: number;
  writtenMidi: number;
  midiNote: number;
  duration: Quarter;
  velocityTarget: number;
};

export type Attack = {
  start: Quarter;
  notes: PracticeNote[];
};

export type TimelineIssue = {
  message: string;
  partId?: string;
  staff?: number;
  blocking: boolean;
};

export type PracticeOrder = 'performed' | 'written';

export type PracticeTimeline = {
  order: PracticeOrder;
  parts: PracticePart[];
  visits: Visit[];
  duration: Quarter;
  attacks: Attack[];
  maps: ReturnType<typeof buildMaps>;
  issues: TimelineIssue[];
  warnings: string[];
  canGrade: boolean;
};
