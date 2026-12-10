import assert from 'node:assert/strict';
import test from 'node:test';
import { dateKey, formatDuration, fromDateKey, validateEntry, weekStarting, weekSummary } from '../shared/domain.js';

const entry = { title: ' Повторить конспект ', category: 'review', minutes: 45, date: '2026-12-10', note: ' Тема 4 ' };

test('принимает корректную запись и убирает пробелы по краям', () => {
  const result = validateEntry(entry);
  assert.deepEqual(result.errors, {});
  assert.equal(result.entry.title, 'Повторить конспект');
  assert.equal(result.entry.note, 'Тема 4');
});

test('проверяет обе границы длительности и отклоняет дроби и строки', () => {
  for (const minutes of [1, 720]) assert.deepEqual(validateEntry({ ...entry, minutes }).errors, {});
  for (const minutes of [0, -1, 721, 1.5, '50', NaN]) assert.ok(validateEntry({ ...entry, minutes }).errors.minutes);
});

test('отклоняет отсутствующую дату и неверные календарные значения', () => {
  for (const date of ['2026-02-29', '2026-04-31', '2026-00-15', undefined]) {
    assert.ok(validateEntry({ ...entry, date }).errors.date);
  }
  assert.deepEqual(validateEntry({ ...entry, date: '2028-02-29' }).errors, {});
});

test('агрегирует только записи недели от понедельника до воскресенья', () => {
  const start = weekStarting(fromDateKey('2027-01-03'));
  assert.equal(dateKey(start), '2026-12-28');
  const summary = weekSummary([
    { date: '2026-12-27', minutes: 600 }, { date: '2026-12-28', minutes: 21 },
    { date: '2026-12-28', minutes: 35 }, { date: '2027-01-03', minutes: 28 },
    { date: '2027-01-04', minutes: 600 },
  ], start);
  assert.equal(summary.count, 3);
  assert.equal(summary.activeDays, 2);
  assert.equal(summary.minutes, 84);
  assert.equal(formatDuration(summary.minutes), '1 ч 24 мин');
});
