import assert from 'node:assert/strict';
import test from 'node:test';
import { blank } from '../src/music.ts';
import { SessionStorage } from '../src/session-storage.ts';

const project = title => ({ ...blank(), title });
const bytes = title => JSON.stringify(project(title));

function fixture(raw = null) {
  let current = raw, readError = false, writeError = false, writes = 0;
  const store = new SessionStorage(
    () => {
      if (readError) throw Error('Read failed');
      return current;
    },
    value => {
      writes++;
      if (writeError) throw Error('Write failed');
      current = value;
    },
  );
  return { store, external: value => { current = value; }, raw: () => current, writes: () => writes,
    readError: state => { readError = state; }, writeError: state => { writeError = state; } };
}

test('verified empty and supported V1 records permit ordinary saves', () => {
  const empty = fixture();
  assert.equal(empty.store.restore(), undefined);
  assert(empty.store.save(project('new')));
  const legacy = fixture(bytes('legacy'));
  assert.equal(legacy.store.restore().title, 'legacy');
  assert(legacy.store.save(project('updated')));
  assert.equal(legacy.raw(), bytes('updated'));
});

test('a failed startup read never authorizes a write or a blind retry', () => {
  const f = fixture(bytes('owner'));
  f.readError(true);
  assert.equal(f.store.restore(), undefined);
  assert.equal(f.store.issue, 'unavailable');
  f.readError(false);
  assert.equal(f.store.save(project('draft')), false);
  assert.equal(f.writes(), 0);
  assert.equal(f.raw(), bytes('owner'));
  f.store.review();
  const reviewed = f.store.record;
  assert.equal(reviewed.project.title, 'owner');
  assert.equal(f.store.save(project('draft')), false);
  assert(f.store.replaceReviewed(reviewed, project('draft')));
});

test('damaged and future-version records retain original bytes and require review', () => {
  const raw = '{ damaged';
  const damaged = fixture(raw);
  assert.equal(damaged.store.restore(), undefined);
  assert.equal(damaged.store.record.kind, 'damaged');
  assert.equal(damaged.store.record.raw, raw);
  assert.equal(damaged.store.save(project('unsafe')), false);
  assert.equal(damaged.raw(), raw);
  const unsupported = fixture(JSON.stringify({...project('future'),version:2}));
  assert.equal(unsupported.store.restore(), undefined);
  assert.equal(unsupported.store.issue, 'unsupported');
  assert.equal(unsupported.store.loadReviewed(unsupported.store.record), undefined);
  assert.equal(unsupported.writes(), 0);
});

test('failed write retains draft and checks stored content on retry', () => {
  const f = fixture(bytes('owner'));
  f.store.restore();
  f.writeError(true);
  const work = project('latest');
  assert.equal(f.store.save(work), false);
  assert.equal(f.store.issue, 'write-failed');
  assert(f.store.canRetry);
  assert.equal(work.title, 'latest');
  assert.equal(f.raw(), bytes('owner'));
  f.writeError(false);
  assert(f.store.save(work));
  assert.equal(f.raw(), bytes('latest'));
});

test('external replacement and deletion cannot be overwritten by stale automatic work', () => {
  for (const raw of [null, bytes('other tab')]) {
    const f = fixture(bytes('owner'));
    f.store.restore();
    f.external(raw);
    assert.equal(f.store.save(project('stale')), false);
    assert.equal(f.store.issue, 'changed');
    assert.equal(f.raw(), raw);
    f.store.review();
    const reviewed = f.store.record;
    assert(f.store.replaceReviewed(reviewed, project('explicit replacement')));
    assert.equal(f.raw(), bytes('explicit replacement'));
  }
});

test('consent expires after change, re-review, failed read or failed replacement', () => {
  const f = fixture(bytes('initial'));
  f.store.restore(); f.store.changed(); f.store.review();
  const first = f.store.record;
  f.external(bytes('unseen edit'));
  assert.equal(f.store.replaceReviewed(first, project('obsolete')), false);
  assert.equal(f.raw(), bytes('unseen edit'));
  f.store.review();
  const second = f.store.record;
  f.store.changed(); f.store.review();
  assert.equal(f.store.replaceReviewed(second, project('obsolete')), false);
  const third = f.store.record;
  f.readError(true);
  assert.equal(f.store.replaceReviewed(third, project('obsolete')), false);
  f.readError(false);
  assert.equal(f.store.replaceReviewed(third, project('obsolete')), false);
  f.store.review();
  const fourth = f.store.record;
  f.writeError(true);
  assert.equal(f.store.replaceReviewed(fourth, project('obsolete')), false);
  assert.equal(f.store.canRetry, false);
  f.writeError(false);
  assert.equal(f.store.replaceReviewed(fourth, project('obsolete')), false);
  assert.equal(f.raw(), bytes('unseen edit'));
});

test('loading a reviewed supported record rechecks exact bytes and adopts ownership', () => {
  const f = fixture(bytes('owner'));
  f.store.restore(); f.store.changed(); f.store.review();
  const first = f.store.record;
  f.external(bytes('newest'));
  assert.equal(f.store.loadReviewed(first), undefined);
  f.store.review();
  const restored = f.store.loadReviewed(f.store.record);
  assert.equal(restored.title, 'newest');
  assert.equal(f.writes(), 0);
  restored.title = 'later local edit';
  assert(f.store.save(restored));
});

test('retry after a failed automatic write refuses an unobserved newer record', () => {
  const f = fixture(bytes('owner'));
  f.store.restore();
  f.writeError(true);
  assert.equal(f.store.save(project('pending')), false);
  f.external(bytes('newer'));
  f.writeError(false);
  assert.equal(f.store.save(project('pending')), false);
  assert.equal(f.raw(), bytes('newer'));
  assert.equal(f.store.issue, 'changed');
});
