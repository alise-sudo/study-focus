export const categories = [
  { id: 'theory', label: 'Теория', color: '#6845c0' },
  { id: 'practice', label: 'Практика', color: '#267b61' },
  { id: 'reading', label: 'Чтение', color: '#a44c27' },
  { id: 'review', label: 'Повторение', color: '#335caf' },
];

export function dateKey(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0')).join('-');
}

export function fromDateKey(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

export function addDays(date, count) {
  const next = new Date(date);
  next.setDate(next.getDate() + count);
  return next;
}

export function weekStarting(date) {
  return addDays(date, -((date.getDay() + 6) % 7));
}

export function weekSummary(entries, start) {
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(start, index);
    return { date, key: dateKey(date), minutes: 0, count: 0 };
  });
  const byKey = new Map(days.map(day => [day.key, day]));
  for (const entry of entries) {
    const day = byKey.get(entry.date);
    if (day) {
      day.minutes += entry.minutes;
      day.count += 1;
    }
  }
  return {
    days,
    minutes: days.reduce((sum, day) => sum + day.minutes, 0),
    count: days.reduce((sum, day) => sum + day.count, 0),
    activeDays: days.filter(day => day.count > 0).length,
  };
}

export function formatDuration(minutes) {
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return [hours && `${hours} ч`, (remaining || !hours) && `${remaining} мин`].filter(Boolean).join(' ');
}

export function validateEntry(input) {
  const title = typeof input?.title === 'string' ? input.title.trim() : '';
  const note = typeof input?.note === 'string' ? input.note.trim() : '';
  const { minutes, category, date } = input ?? {};
  const errors = {};
  if (!title || title.length > 80) errors.title = 'Введите тему от 1 до 80 символов.';
  if (!categories.some(item => item.id === category)) errors.category = 'Выберите категорию.';
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 720) {
    errors.minutes = 'Введите целое число от 1 до 720.';
  }
  if (typeof date !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(date) || dateKey(fromDateKey(date)) !== date) {
    errors.date = 'Укажите существующую дату с 2000 по 2099 год.';
  }
  if (note.length > 140) errors.note = 'Сократите заметку до 140 символов.';
  return { errors, entry: { title, category, minutes, date, note } };
}
