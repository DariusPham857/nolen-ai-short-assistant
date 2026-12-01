import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ASSET_REVIEW_MAX_REASON_LENGTH,
  MAX_REASON_LENGTH,
  WAIVER_MAX_REASON_LENGTH,
  validateReasonInput,
} from '../lib/reason-dialog.ts';

test('validateReasonInput rejects empty and whitespace-only input when requireReason is true (UI-AT-04)', () => {
  const empty = validateReasonInput(true, '');
  assert.equal(empty.valid, false);
  assert.equal(empty.trimmed, '');
  assert.match(empty.error ?? '', /required/i);

  const whitespace = validateReasonInput(true, '   \n\t  ');
  assert.equal(whitespace.valid, false);
  assert.equal(whitespace.trimmed, '');
  assert.match(whitespace.error ?? '', /required/i);
});

test('validateReasonInput accepts and trims valid reason when requireReason is true (UI-AT-04)', () => {
  const result = validateReasonInput(true, '  Intentional wardrobe change for night scene  ');
  assert.equal(result.valid, true);
  assert.equal(result.trimmed, 'Intentional wardrobe change for night scene');
  assert.equal(result.error, null);
});

test('validateReasonInput permits empty input when requireReason is false', () => {
  const result = validateReasonInput(false, '   ');
  assert.equal(result.valid, true);
  assert.equal(result.trimmed, '');
  assert.equal(result.error, null);
});

test('validateReasonInput enforces per-contract maxLength (1000 asset review vs 2000 waiver)', () => {
  assert.equal(ASSET_REVIEW_MAX_REASON_LENGTH, 1000);
  assert.equal(WAIVER_MAX_REASON_LENGTH, 2000);

  const assetTooLong = validateReasonInput(true, 'a'.repeat(MAX_REASON_LENGTH + 1), ASSET_REVIEW_MAX_REASON_LENGTH);
  assert.equal(assetTooLong.valid, false);
  assert.match(assetTooLong.error ?? '', /1000/);

  const waiver1500 = validateReasonInput(true, 'a'.repeat(1500), WAIVER_MAX_REASON_LENGTH);
  assert.equal(waiver1500.valid, true);
  assert.equal(waiver1500.error, null);

  const waiverTooLong = validateReasonInput(true, 'a'.repeat(WAIVER_MAX_REASON_LENGTH + 1), WAIVER_MAX_REASON_LENGTH);
  assert.equal(waiverTooLong.valid, false);
  assert.match(waiverTooLong.error ?? '', /2000/);
});
