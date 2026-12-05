import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveWorkspaceLocale, workspaceMessages, workspaceText } from '../lib/workspace-locale.ts';
import { workspaceCopy, vietnameseWorkspaceCopy } from '../lib/workspace-copy.ts';

test('UI2-AT-06: explicit locale wins; unsupported and missing choices use browser language', () => {
  assert.equal(resolveWorkspaceLocale('en', ['vi-VN']), 'en');
  assert.equal(resolveWorkspaceLocale('vi', ['en-US']), 'vi');
  assert.equal(resolveWorkspaceLocale(null, ['vi-VN']), 'vi');
  assert.equal(resolveWorkspaceLocale('invalid', ['fr-FR']), 'en');
  assert.equal(resolveWorkspaceLocale(null, []), 'en');
});

test('UI2-AT-06: every typed message has nonempty English and Vietnamese copy', () => {
  for (const key of Object.keys(workspaceMessages)) {
    assert.ok(workspaceText('en', key).length > 0, key);
    assert.ok(workspaceText('vi', key).length > 0, key);
  }
});

test('UI2-AT-06: translating interface copy preserves interpolation spacing and film content', () => {
  assert.equal(workspaceCopy('vi', ' Save new revision '), ' Lưu phiên bản mới ');
  assert.equal(workspaceCopy('en', ' Save new revision '), ' Save new revision ');
  assert.equal(workspaceCopy('vi', 'My original film title'), 'My original film title');
  assert.equal(workspaceCopy('vi', 'SUCCEEDED'), 'SUCCEEDED');
});


test('UI2-AT-06: dynamic interface templates preserve values and technical states', () => {
  assert.equal(workspaceCopy('vi', 'All (20)'), 'Tất cả (20)');
  assert.equal(workspaceCopy('vi', 'Generate Video'), 'Tạo Video');
  assert.equal(workspaceCopy('vi', 'locations 2 name (cafe)'), 'Tên địa điểm 2 (cafe)');
  assert.equal(workspaceCopy('vi', 'History · APPROVED'), 'Lịch sử · APPROVED');
});


test('UI2-AT-06: English source keys and Vietnamese copy are complete, and interpolated names remain literal', () => {
  for (const [english, vietnamese] of Object.entries(vietnameseWorkspaceCopy)) {
    assert.ok(english.trim().length > 0);
    assert.ok(vietnamese.trim().length > 0, english);
    assert.equal(workspaceCopy('en', english), english);
  }
  assert.equal(workspaceCopy('vi', 'Select reference for $&'), 'Chọn reference cho $&');
});
