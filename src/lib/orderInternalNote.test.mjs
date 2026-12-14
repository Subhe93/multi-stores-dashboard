// Unit tests of the internal staff note helpers (M187).
// Run: node --experimental-strip-types --test src/lib/orderInternalNote.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  INTERNAL_NOTE_MAX,
  internalNoteChanged,
  internalNoteErrorKey,
  internalNotePayload,
  normalizeInternalNote,
  readInternalNote,
  rowHasInternalNote,
} from './orderInternalNote.ts';

test('max mirrors the API column', () => {
  assert.equal(INTERNAL_NOTE_MAX, 2000);
});

test('normalise trims and turns empty into null', () => {
  assert.equal(normalizeInternalNote('  Weight 5 kg, 150 g \n'), 'Weight 5 kg, 150 g');
  assert.equal(normalizeInternalNote('   '), null);
  assert.equal(normalizeInternalNote(''), null);
  assert.equal(normalizeInternalNote(null), null);
  assert.equal(normalizeInternalNote(undefined), null);
  assert.equal(normalizeInternalNote('a\n\nb'), 'a\n\nb');
});

test('read: older API without the fields reads as no note', () => {
  assert.deepEqual(readInternalNote({ id: 'o1' }), {
    internal_note: null,
    internal_note_updated_at: null,
    internal_note_updated_by: null,
  });
  assert.deepEqual(readInternalNote(null).internal_note, null);
  assert.equal(readInternalNote({ internal_note: 42 }).internal_note, null);
  assert.equal(readInternalNote({ internal_note: '  ' }).internal_note, null);
});

test('read keeps the stored fields', () => {
  const s = readInternalNote({
    internal_note: ' 5 kg ',
    internal_note_updated_at: '2026-12-14T10:00:00.000Z',
    internal_note_updated_by: 'Anna',
  });
  assert.deepEqual(s, {
    internal_note: '5 kg',
    internal_note_updated_at: '2026-12-14T10:00:00.000Z',
    internal_note_updated_by: 'Anna',
  });
});

test('changed compares normalised values', () => {
  assert.equal(internalNoteChanged(' 5 kg ', '5 kg'), false);
  assert.equal(internalNoteChanged('', null), false);
  assert.equal(internalNoteChanged('6 kg', '5 kg'), true);
  assert.equal(internalNoteChanged('', '5 kg'), true);
  assert.equal(internalNoteChanged('5 kg', null), true);
});

test('payload sends the loaded timestamp (null when none)', () => {
  assert.deepEqual(internalNotePayload(' x ', '2026-12-14T10:00:00.000Z'), {
    internal_note: 'x',
    expected_updated_at: '2026-12-14T10:00:00.000Z',
  });
  assert.deepEqual(internalNotePayload('  ', undefined), { internal_note: null, expected_updated_at: null });
});

test('error codes map to friendly keys', () => {
  assert.equal(internalNoteErrorKey({ code: 'ORDER_NOTE_CHANGED' }), 'errorChanged');
  assert.equal(internalNoteErrorKey({ code: 'ORDER_NOTE_TOO_LONG' }), 'errorTooLong');
  assert.equal(internalNoteErrorKey({ code: 'ORDER_NOT_FOUND' }), 'errorNotFound');
  assert.equal(internalNoteErrorKey({ code: 'ORDER_DELETED' }), null);
  assert.equal(internalNoteErrorKey(null), null);
});

test('list rows: flag or text', () => {
  assert.equal(rowHasInternalNote({ has_internal_note: true }), true);
  assert.equal(rowHasInternalNote({ has_internal_note: false }), false);
  assert.equal(rowHasInternalNote({ internal_note: ' x ' }), true);
  assert.equal(rowHasInternalNote({}), false);
  assert.equal(rowHasInternalNote(null), false);
});
