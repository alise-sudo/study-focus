import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Activity, ArrowDown, BarChart3, BookOpen, Calendar, ChevronLeft, ChevronRight, CircleHelp,
  Clock3, Copy, LayoutGrid, List, LogOut, Plus, Target, Trash2, UserRound, X,
} from 'lucide-react';
import '@fontsource-variable/manrope';
import { addDays, categories, dateKey, formatDuration, fromDateKey, validateEntry, weekStarting, weekSummary } from '../shared/domain.js';
import { apiPath } from '../shared/api.js';
import './styles.css';

const today = new Date();
const thisWeek = weekStarting(today);
const dateLabel = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long' });
const shortDate = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short' });
const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const demo = [
  [6, 'Подготовка к семинару', 'review', 35, ''],
  [5, 'Глава о когнитивных искажениях', 'reading', 60, ''],
  [4, 'Разбор задач по статистике', 'practice', 95, 'Решила 4 задачи на проверку гипотез.'],
  [3, 'Лекция по типографике', 'theory', 50, ''],
  [1, 'Практика по интерфейсам', 'practice', 80, ''],
  [0, 'Конспект по психологии', 'theory', 65, ''],
].map(([day, title, category, minutes, note], index) => ({
  id: `demo-${index}`, date: dateKey(addDays(thisWeek, day)), title, category, minutes, note,
}));

async function api(path, method = 'GET', body) {
  const [action, id] = path.split('/');
  const response = await fetch(apiPath(action, id), {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) throw Object.assign(new Error(payload.message), { fields: payload.errors });
  return payload;
}

function Modal({ title, description, onClose, children }) {
  return (
    <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog">
          <Dialog.Title>{title}</Dialog.Title>
          <Dialog.Description>{description}</Dialog.Description>
          <Dialog.Close asChild><button type="button" className="icon dialog-close" aria-label="Закрыть"><X size={20} /></button></Dialog.Close>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function AccountForm({ mode, setMode, onSuccess }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const create = mode === 'create';
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError('');
    try {
      await onSuccess(await api(create ? 'profiles' : 'login', 'POST', Object.fromEntries(form)));
    } catch (problem) {
      setError(problem.message || 'Не удалось подключиться.');
      setPending(false);
    }
  }
  return (
    <form className="form" onSubmit={submit}>
      <label>{create ? 'Имя или псевдоним' : 'Код входа'}
        {create
          ? <input autoComplete="off" placeholder="Например, Саша" name="name" maxLength={40} required />
          : <input autoComplete="off" placeholder="Вставьте сохранённый код" name="key" type="password" maxLength={80} required />}
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button primary" disabled={pending}>{pending ? 'Подождите…' : create ? 'Создать профиль' : 'Войти'}</button>
      <button className="text-button" type="button" disabled={pending} onClick={() => setMode(create ? 'login' : 'create')}>
        {create ? 'У меня уже есть код' : 'Создать новый профиль'}
      </button>
    </form>
  );
}

function EntryForm({ onSave }) {
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  function field(name) {
    return { name, 'aria-invalid': Boolean(errors[name]), 'aria-describedby': errors[name] ? `error-${name}` : undefined };
  }
  const message = name => errors[name] && <span className="error" role="alert" id={`error-${name}`}>{errors[name]}</span>;
  async function submit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const result = validateEntry({ ...data, minutes: Number(data.minutes) });
    setErrors(result.errors);
    setError('');
    if (Object.keys(result.errors).length) {
      event.currentTarget.elements.namedItem(Object.keys(result.errors)[0])?.focus();
      return;
    }
    setPending(true);
    try {
      onSave((await api('entries', 'POST', result.entry)).entry);
    } catch (problem) {
      setErrors(problem.fields ?? {});
      setError(problem.message);
      setPending(false);
    }
  }
  return (
    <form className="form" onSubmit={submit} noValidate>
      <label>Тема занятия<input {...field('title')} maxLength={80} placeholder="Например, задачи по статистике" required />{message('title')}</label>
      <label>Категория<select {...field('category')} defaultValue="theory">{categories.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select>{message('category')}</label>
      <div className="form-columns">
        <label>Длительность, мин<input {...field('minutes')} type="number" min="1" max="720" step="1" inputMode="numeric" placeholder="45" required />{message('minutes')}</label>
        <label>Дата<input {...field('date')} type="date" defaultValue={dateKey(new Date())} required />{message('date')}</label>
      </div>
      <label>Заметка <span className="optional">по желанию</span><textarea {...field('note')} maxLength={140} rows={2} placeholder="Что успели или что повторить" />{message('note')}</label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button primary" disabled={pending}>{pending ? 'Сохраняем…' : 'Сохранить сессию'}</button>
    </form>
  );
}

function AccessCode({ value, onContinue }) {
  const [feedback, setFeedback] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback('Код скопирован');
    } catch {
      setFeedback('Выделите и скопируйте код вручную.');
    }
  }
  return (
    <div className="form">
      <div className="access-code"><code>{value}</code><button className="icon" aria-label="Скопировать код" onClick={copy}><Copy size={18} /></button></div>
      {feedback && <span role="status">{feedback}</span>}
      <button className="button primary" onClick={onContinue}>Продолжить</button>
    </div>
  );
}

function DeleteForm({ entry, onDelete, onClose }) {
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  async function remove() {
    setWorking(true);
    try {
      await api(`entries/${entry.id}`, 'DELETE');
      onDelete(entry.id);
    } catch (problem) {
      setError(problem.message);
      setWorking(false);
    }
  }
  return <div className="form">
    {error && <p className="error" role="alert">{error}</p>}
    <div className="confirm-actions"><button className="button secondary" onClick={onClose}>Отмена</button><button className="button danger" disabled={working} onClick={remove}>Удалить</button></div>
  </div>;
}

function WeekChart({ days }) {
  const max = Math.max(60, Math.ceil(Math.max(...days.map(day => day.minutes)) / 30) * 30);
  return (
    <div className="chart" role="img" aria-label={days.map((day, i) => `${weekdays[i]} ${day.minutes} минут`).join(', ')}>
      <div className="chart-body" aria-hidden="true">
        <div className="chart-grid">{[1, 0.75, 0.5, 0.25, 0].map(tick => <div key={tick}><span>{Math.round(tick * max)}</span></div>)}</div>
        <div className="bars">{days.map((day, i) => (
          <div className="bar" key={day.key} title={`${dateLabel.format(day.date)} · ${formatDuration(day.minutes)}`}>
            <div className={day.key === dateKey(today) ? 'bar-fill current' : 'bar-fill'} style={{ height: `max(3px, ${day.minutes / max * 100}%)` }} />
            <span>{weekdays[i]}</span>
          </div>
        ))}</div>
      </div>
    </div>
  );
}

function Stat({ icon: Icon, tone, value, label }) {
  return <div className="stat"><div className={`stat-icon ${tone}`}><Icon size={20} /></div><div><div className="stat-label">{label}</div><strong>{value}</strong></div></div>;
}

function App() {
  const [profile, setProfile] = useState(null);
  const [entries, setEntries] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [start, setStart] = useState(thisWeek);
  const [category, setCategory] = useState('all');
  const [dialog, setDialog] = useState(null);
  const [mode, setMode] = useState('create');
  const [addAfterAuth, setAddAfterAuth] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [notice, setNotice] = useState('');
  const [activeNav, setActiveNav] = useState('overview');
  const [toDelete, setToDelete] = useState(null);

  async function load() {
    setLoading(true);
    setLoadError('');
    try {
      const { profile: current } = await api('profile');
      setProfile(current);
      setEntries(current ? (await api('entries')).entries : []);
    } catch {
      setLoadError('Не удалось загрузить журнал.');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void load(); }, []);

  function openAccount(nextMode, add = false) {
    setMode(nextMode);
    setAddAfterAuth(add);
    setDialog('account');
  }
  function addEntry() {
    if (profile) setDialog('entry');
    else openAccount('create', true);
  }
  function afterCode() {
    setAccessCode('');
    setDialog(addAfterAuth ? 'entry' : null);
  }
  async function authenticated(result) {
    setProfile(result.profile);
    setEntries([]);
    setStart(thisWeek);
    setCategory('all');
    if (result.key) {
      setAccessCode(result.key);
      setDialog('code');
    } else {
      await load();
      setDialog(addAfterAuth ? 'entry' : null);
      setNotice('Вы вошли в профиль.');
    }
  }
  async function logout() {
    try {
      await api('logout', 'POST');
      setProfile(null);
      setEntries([]);
      setStart(thisWeek);
      setCategory('all');
      setNotice('Вы вышли из профиля.');
    } catch (error) {
      setNotice(error.message);
    }
  }
  function saved(entry) {
    setEntries(current => [entry, ...current]);
    setStart(weekStarting(fromDateKey(entry.date)));
    setCategory('all');
    setDialog(null);
    setNotice('Сессия сохранена.');
  }
  function deleted(id) {
    setEntries(list => list.filter(entry => entry.id !== id));
    setDialog(null);
    setNotice('Сессия удалена.');
  }

  const source = profile ? entries : demo;
  const summary = weekSummary(source, start);
  const end = addDays(start, 6);
  const visible = source.filter(entry => entry.date >= dateKey(start) && entry.date <= dateKey(end)
    && (category === 'all' || entry.category === category)).sort((a, b) => b.date.localeCompare(a.date));
  const close = () => setDialog(null);

  return (
    <div className="layout">
      <aside className="sidebar">
        <a href="#overview" className="brand" onClick={() => setActiveNav('overview')}><span className="brand-icon"><Target size={23} strokeWidth={2.25} /></span>Фокус</a>
        <nav className="nav" aria-label="Разделы">
          <a href="#overview" className={activeNav === 'overview' ? 'selected' : ''} onClick={() => setActiveNav('overview')}><LayoutGrid size={18} />Обзор</a>
          <a href="#journal" className={activeNav === 'journal' ? 'selected' : ''} onClick={() => setActiveNav('journal')}><BookOpen size={18} />Журнал</a>
          <button onClick={() => setDialog('help')}><CircleHelp size={18} />Справка</button>
        </nav>
        <div className="side-bottom">
          <div className="account"><span className="avatar">{profile ? profile.name.slice(0, 1).toUpperCase() : <UserRound size={17} />}</span><div><strong>{profile ? profile.name : 'Гость'}</strong><span>{profile ? 'Ваш профиль' : 'Демо-режим'}</span></div>
            {profile && <button className="icon log-out" aria-label="Выйти из профиля" onClick={logout}><LogOut size={18} /></button>}</div>
        </div>
      </aside>
      <main id="overview">
        <header className="top">
          <div><p className="today"><Calendar size={15} />{dateLabel.format(today)}</p><h1>Учебный фокус</h1></div>
          {!profile && <button className="button secondary" disabled={loading} onClick={() => openAccount('login')}>Войти</button>}
        </header>
        {loadError && <div className="load-error" role="alert">{loadError} <button className="text-button" onClick={load}>Повторить</button></div>}
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="hero-label"><Activity size={17} /> Личный журнал занятий</p>
            <h2 id="hero-title">Время на учёбу</h2>
            <p>{profile ? 'Запишите занятие, чтобы увидеть его в итогах недели.' : 'Посмотрите пример журнала и начните записывать свои занятия.'}</p>
            <button className="button hero-button" disabled={loading || Boolean(loadError)} onClick={addEntry}><Plus size={19} />Добавить сессию</button>
          </div>
          <div className="hero-art" aria-hidden="true"><div /><div /><div /><span /></div>
        </section>
        <section className="weekly" aria-label="Статистика за неделю" aria-busy={loading}>
          <div className="section-head"><h2>Итоги недели</h2>
            <div className="week-controls"><button className="icon" aria-label="Предыдущая неделя" onClick={() => setStart(addDays(start, -7))}><ChevronLeft size={17} /></button><span>{shortDate.format(start)} — {shortDate.format(end)}</span><button className="icon" aria-label="Следующая неделя" onClick={() => setStart(addDays(start, 7))}><ChevronRight size={17} /></button></div>
          </div>
          <div className="stats">
            <Stat icon={Clock3} tone="purple" value={formatDuration(summary.minutes)} label="Время занятий" />
            <Stat icon={List} tone="mint" value={summary.count} label="Учебные сессии" />
            <Stat icon={Calendar} tone="peach" value={`${summary.activeDays} из 7`} label="Дни с занятиями" />
          </div>
          <div className="detail-grid">
            <section className="panel" aria-labelledby="weekly-chart">
              <div className="panel-head"><div><h3 id="weekly-chart">Активность по дням</h3><p>Минуты за день</p></div><div className="panel-icon"><BarChart3 size={20} /></div></div>
              <WeekChart days={summary.days} />
              <a className="jump" href="#journal" onClick={() => setActiveNav('journal')}>К журналу <ArrowDown size={15} /></a>
            </section>
            <section className="panel journal" id="journal" aria-labelledby="journal-title">
              <div className="panel-head"><div><h3 id="journal-title">Журнал сессий</h3><p>{profile ? 'Записи за выбранную неделю' : 'Пример заполненного журнала'}</p></div>
                <select aria-label="Категория в журнале" value={category} onChange={event => setCategory(event.target.value)}><option value="all">Все категории</option>{categories.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
              </div>
              {visible.length ? <ul className="records">{visible.map(entry => {
                const item = categories.find(value => value.id === entry.category);
                return <li key={entry.id}><span className="record-icon" style={{ color: item.color }}><BookOpen size={17} /></span><div className="record-text"><strong>{entry.title}</strong><span>{item.label} · {shortDate.format(fromDateKey(entry.date))}</span>{entry.note && <p>{entry.note}</p>}</div><span className="record-time">{formatDuration(entry.minutes)}</span>{profile && <button className="icon record-delete" aria-label={`Удалить: ${entry.title}`} onClick={() => { setToDelete(entry); setDialog('delete'); }}><Trash2 size={16} /></button>}</li>;
              })}</ul> : <div className="empty"><BookOpen size={27} /><p>{category === 'all' ? 'За эту неделю пока нет занятий.' : 'В этой категории пока нет записей.'}</p>{profile && category === 'all' && <button className="text-button" onClick={addEntry}>Добавить сессию</button>}</div>}
            </section>
          </div>
        </section>
        <p className="notice" role="status">{notice}</p>
      </main>
      {dialog === 'account' && <Modal title={mode === 'create' ? 'Новый профиль' : 'Вход в профиль'} description={mode === 'create' ? 'После создания вы получите личный код входа.' : 'Введите код, полученный при создании профиля.'} onClose={close}><AccountForm key={mode} mode={mode} setMode={setMode} onSuccess={authenticated} /></Modal>}
      {dialog === 'code' && <Modal title="Ваш код входа" description="Сохраните его в надёжном месте. Он показывается один раз и даёт доступ к вашим записям." onClose={afterCode}><AccessCode value={accessCode} onContinue={afterCode} /></Modal>}
      {dialog === 'entry' && <Modal title="Добавить сессию" description="Запишите, чем занимались и сколько времени это заняло." onClose={close}><EntryForm onSave={saved} /></Modal>}
      {dialog === 'delete' && <Modal title="Удалить сессию?" description={`Запись «${toDelete.title}» будет удалена из журнала.`} onClose={close}><DeleteForm entry={toDelete} onDelete={deleted} onClose={close} /></Modal>}
      {dialog === 'help' && <Modal title="Как работает Фокус" description="Личный журнал учебных сессий." onClose={close}><ol className="instructions"><li>Создайте профиль и сохраните код входа.</li><li>Запишите тему, категорию, дату и длительность занятия.</li><li>Переключайте недели, чтобы посмотреть итоги.</li></ol><button className="button primary" onClick={close}>Понятно</button></Modal>}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
