import { readProject, type Project } from './music.ts';

export const sessionKey = 'december-2000-v1';

type Missing = { kind: 'missing'; raw: null };
type Valid = { kind: 'valid'; raw: string; project: Project };
type Unusable = { kind: 'damaged' | 'unsupported'; raw: string };
type Saved = Missing | Valid | Unusable;
type Issue = 'unavailable' | 'write-failed' | 'changed' | Unusable['kind'];

function decode(raw: string | null): Saved {
  if (raw === null) return { kind: 'missing', raw };
  try {
    const value: unknown = JSON.parse(raw);
    const project = readProject(value);
    if (project) return { kind: 'valid', raw, project };
    if (value && typeof value === 'object' && 'version' in value &&
      Number.isInteger(value.version) && value.version !== 1) {
      return { kind: 'unsupported', raw };
    }
  } catch { /* The original bytes remain available for recovery. */ }
  return { kind: 'damaged', raw };
}

export class SessionStorage {
  private expected: string | null | undefined;
  private reviewed: Saved | undefined;
  private problem: Issue | undefined;
  private read: () => string | null;
  private write: (raw: string) => void;

  constructor(read: () => string | null, write: (raw: string) => void) {
    this.read = read;
    this.write = write;
  }

  get issue() { return this.problem; }
  get record() { return this.reviewed; }
  get canRetry() { return this.problem === 'write-failed' && this.expected !== undefined; }

  private readRaw() {
    try { return this.read(); }
    catch {
      this.expected = undefined;
      this.reviewed = undefined;
      this.problem = 'unavailable';
    }
  }

  private observe() {
    const raw = this.readRaw();
    if (raw !== undefined) return decode(raw);
  }

  private adopt(raw: string | null) {
    this.expected = raw;
    this.reviewed = undefined;
    this.problem = undefined;
  }

  restore() {
    const record = this.observe();
    if (!record) return;
    if (record.kind === 'valid' || record.kind === 'missing') {
      this.adopt(record.raw);
      return record.kind === 'valid' ? record.project : undefined;
    }
    this.problem = record.kind;
    this.reviewed = record;
  }

  changed() {
    this.expected = undefined;
    this.reviewed = undefined;
    this.problem = 'changed';
  }

  review() {
    this.expected = undefined;
    this.reviewed = this.observe();
    if (!this.reviewed) return;
    this.problem = this.reviewed.kind === 'damaged' || this.reviewed.kind === 'unsupported'
      ? this.reviewed.kind : 'changed';
  }

  private matches(expected: string | null) {
    const current = this.readRaw();
    if (current === undefined) return false;
    if (current === expected) return true;
    this.changed();
    return false;
  }

  private commit(project: Project) {
    try {
      const raw = JSON.stringify(project);
      this.write(raw);
      this.adopt(raw);
      return true;
    } catch {
      this.problem = 'write-failed';
      return false;
    }
  }

  save(project: Project) {
    // localStorage cannot make this comparison and the write one atomic operation.
    return this.expected !== undefined && this.matches(this.expected) && this.commit(project);
  }

  loadReviewed(record: Saved) {
    if (record.kind !== 'valid' || this.reviewed !== record || !this.matches(record.raw)) return;
    this.adopt(record.raw);
    return record.project;
  }

  replaceReviewed(record: Saved, project: Project) {
    if (this.reviewed !== record || !this.matches(record.raw)) return false;
    this.reviewed = undefined;
    this.expected = undefined;
    return this.commit(project);
  }
}
