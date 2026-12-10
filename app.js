/* ============================================================
   CA Compass — application logic (vanilla JS, no dependencies)
   ============================================================ */
(function () {
  'use strict';

  const { SYLLABUS, STATUS, REVISION_OFFSETS, defaultState } = window.CA_DATA;
  const STORE_KEY = 'ca-compass-v1';

  const $ = function (sel, root) { return (root || document).querySelector(sel); };
  const $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  const esc = function (v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  const icon = function (name, cls) {
    return '<svg class="icon ' + (cls || '') + '"><use href="#i-' + name + '"/></svg>';
  };
  const uid = function () {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  };
  const clamp = function (n, a, b) { return Math.max(a, Math.min(b, n)); };
  const sum = function (arr) { return arr.reduce(function (a, b) { return a + b; }, 0); };

  /* ---------- dates ---------- */
  function iso(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function parseISO(s) {
    const p = String(s || iso(new Date())).split('-').map(Number);
    return new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
  }
  function today() { return iso(new Date()); }
  function addDays(s, n) { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); }
  function dayDiff(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 86400000); }
  function fmtDate(s, opts) {
    if (!s) return '—';
    return parseISO(s).toLocaleDateString('en-IN', opts || { day: 'numeric', month: 'short' });
  }
  function startOfWeek(s) {
    const d = parseISO(s);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return iso(d);
  }
  function fmtMin(m) {
    m = Math.round(m || 0);
    if (m < 60) return m + 'm';
    const h = Math.floor(m / 60), r = m % 60;
    return h + 'h' + (r ? ' ' + r + 'm' : '');
  }
  function statMinutes(m) {
    m = Math.round(m || 0);
    return m < 60 ? [String(m), 'min'] : [fmtMin(m), ''];
  }
  function clock(totalSec) {
    const m = Math.floor(totalSec / 60), s = totalSec % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  /* ---------- state ---------- */
  let state;
  let ui = {
    view: 'dashboard',
    week: startOfWeek(today()),
    calView: 'week',
    calAnchor: today(),
    taskFilter: 'today',
    planFilter: 'all',
    syllabusSearch: '',
    syllabusStatus: 'all',
    syllabusPaper: '',
    syllabusGroup: 'all',
    mockPaper: 'all',
    ttDay: '',
    openPapers: {},
    dragId: null
  };
  let cloud = { enabled: false, user: null, role: 'user', profile: null, ready: false, syncing: false, unsub: null, authMode: 'login', bootstrapped: false };

  function normalizeState(raw) {
    const base = defaultState();
    const out = base;
    if (raw && typeof raw === 'object') {
      out.profile = Object.assign({}, base.profile, raw.profile || {});
      out.settings = Object.assign({}, base.settings, raw.settings || {});
      out.version = raw.version || 1;
      out.createdAt = raw.createdAt || base.createdAt;
      ['progress', 'plan', 'timetable', 'tasks', 'sessions', 'mocks', 'customTopics', 'hiddenTopics'].forEach(function (k) {
        if (raw[k] != null) out[k] = raw[k];
      });
      out.ttScope = raw.ttScope || '';
      out.ttDays = +raw.ttDays || 0;
      out.ttMeta = Object.assign({}, base.ttMeta, raw.ttMeta || {});
    }
    ['progress', 'plan', 'timetable'].forEach(function (k) {
      if (!out[k] || typeof out[k] !== 'object' || Array.isArray(out[k])) out[k] = {};
    });
    ['tasks', 'sessions', 'mocks', 'customTopics', 'hiddenTopics'].forEach(function (k) {
      if (!Array.isArray(out[k])) out[k] = [];
    });
    Object.keys(out.plan).forEach(function (id) {
      out.plan[id] = PLAN_KEYS.reduce(function (clean, k) {
        if (out.plan[id][k] !== undefined) clean[k] = out.plan[id][k];
        return clean;
      }, {});
    });
    if (!SYLLABUS[out.profile.level]) out.profile.level = 'intermediate';
    return out;
  }
  function load() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { raw = null; }
    state = normalizeState(raw);
  }
  function applyRemoteState(raw) {
    state = normalizeState(raw);
    renderAll();
    setSaveStatus('Synced from cloud');
  }
  function setSaveStatus(msg) {
    const el = document.getElementById('saveStatus');
    if (el) el.textContent = msg;
  }
  function save(opts) {
    opts = opts || {};
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
    catch (e) { toast('Could not save locally — storage may be full.', 'error'); }
    if (cloud.enabled && cloud.user && window.CA_CLOUD && !opts.localOnly) {
      setSaveStatus('Syncing to cloud...');
      Promise.resolve(window.CA_CLOUD.saveState(state, { delay: opts.immediate ? 0 : 900, immediate: !!opts.immediate })).then(function () {
        setSaveStatus('Saved to cloud');
      }).catch(function (e) {
        setSaveStatus('Cloud sync failed');
        console.warn(e);
      });
    } else {
      setSaveStatus(cloud.enabled ? 'Saved locally (sign in to sync)' : 'Saved on this device');
    }
  }

  /* ---------- data helpers ---------- */
  function levelInfo() { return SYLLABUS[state.profile.level]; }
  function getPapers() {
    const custom = state.customTopics || [];
    const hidden = state.hiddenTopics || [];
    return levelInfo().papers.map(function (p) {
      const topics = p.topics.concat(custom.filter(function (t) { return t.paperId === p.id; }))
        .filter(function (t) { return hidden.indexOf(t.id) === -1; });
      return Object.assign({}, p, { topics: topics });
    });
  }
  function allTopics() {
    return getPapers().reduce(function (a, p) { return a.concat(p.topics); }, []);
  }
  function topicById(id) {
    return allTopics().filter(function (t) { return t.id === id; })[0] || null;
  }
  function paperById(id) {
    return getPapers().filter(function (p) { return p.id === id; })[0] || null;
  }
  function topicLabel(id) {
    const t = topicById(id);
    return t ? t.name : '';
  }
  function paperLabel(id) {
    const p = paperById(id);
    return p ? p.short : 'General';
  }
  function getProgress(id) {
    return state.progress[id] || { status: 'not-started', confidence: 0, note: '', completedAt: '', updatedAt: '' };
  }
  const TASK_TYPES = {
    study: { label: 'Study block', color: '' }, portion: { label: 'Question workout', color: 'green' },
    notes: { label: 'Notes', color: 'accent' }, 'notes-review': { label: 'Study', color: 'amber' },
    class: { label: 'Class / reading', color: 'blue' }, revision: { label: 'Revision', color: 'amber' },
    mock: { label: 'Mock', color: 'accent' }, other: { label: 'Other', color: '' }
  };
  const CHECKS = [
    { key: 'classDone', label: 'Class / reading done', short: 'C', word: 'Class', minutes: 45 },
    { key: 'notesDone', label: 'Notes written', short: 'N', word: 'Notes', minutes: 30 },
    { key: 'notesReviewed', label: 'Studied', short: 'S', word: 'Study', minutes: 30 },
    { key: 'portionDone', label: 'Question workout done', short: 'Q', word: 'Questions', minutes: 0 }
  ];
  const STAGE_TYPES = ['class', 'notes', 'notes-review', 'portion'];
  const STAGE_KEYS = { class: 'classDone', notes: 'notesDone', 'notes-review': 'notesReviewed', portion: 'portionDone' };
  const STAGE_DATES = { classDone: 'classDate', notesDone: 'notesDate', notesReviewed: 'notesReviewedDate', portionDone: 'portionDate' };
  const STAGE_SHORT = { class: 'Class', notes: 'Notes', 'notes-review': 'Study', portion: 'Questions' };
  const PLAN_KEYS = ['estimateMin', 'classDone', 'classDate', 'notesDone', 'notesDate',
    'notesReviewed', 'notesReviewedDate', 'portionDone', 'portionDate', 'classNote'];
  function stageRank(type) {
    const i = STAGE_TYPES.indexOf(type);
    return i < 0 ? 99 : i;
  }
  function stagePrereqsMet(task) {
    const stage = task.stage || task.type, i = STAGE_TYPES.indexOf(stage);
    if (i <= 0 || !task.topicId) return true;
    const pl = getPlan(task.topicId);
    return STAGE_TYPES.slice(0, i).every(function (prev) { return !!pl[STAGE_KEYS[prev]]; });
  }
  function defaultPlan() {
    return { estimateMin: 60, classDone: false, classDate: '', notesDone: false, notesDate: '',
      notesReviewed: false, notesReviewedDate: '', portionDone: false, portionDate: '', classNote: '' };
  }
  function getPlan(id) { return Object.assign(defaultPlan(), state.plan[id] || {}); }
  function setPlan(id, patch) {
    const prev = getPlan(id);
    state.plan[id] = Object.assign({}, prev, patch);
    if (patch.portionDone !== undefined && !!patch.portionDone !== !!prev.portionDone) {
      state.progress[id] = Object.assign(getProgress(id), {
        status: patch.portionDone ? 'completed' : 'in-progress',
        completedAt: patch.portionDone ? (getProgress(id).completedAt || today()) : '',
        updatedAt: new Date().toISOString()
      });
    }
    save();
  }
  function setProgress(id, patch) {
    const before = getProgress(id);
    state.progress[id] = Object.assign({}, before, patch, { updatedAt: new Date().toISOString() });
    if (patch.status !== undefined && patch.status !== before.status) {
      const done = patch.status === 'completed';
      const pl = getPlan(id);
      pl.portionDone = done;
      pl.portionDate = done ? (pl.portionDate || today()) : '';
      state.plan[id] = pl;
    }
    save();
  }
  function topicWork(topic) {
    const pl = getPlan(topic.id);
    if (pl.portionDone) return 0;
    let minutes = Math.max(15, +pl.estimateMin || 60);
    CHECKS.forEach(function (c) { if (c.key !== 'portionDone' && !pl[c.key]) minutes += c.minutes; });
    return minutes;
  }
  function timelineStats() {
    const topics = allTopics();
    const done = topics.filter(function (t) { return getPlan(t.id).portionDone; }).length;
    const remaining = topics.filter(function (t) { return !getPlan(t.id).portionDone; });
    const work = sum(remaining.map(topicWork));
    const days = state.profile.examDate ? Math.max(0, dayDiff(today(), state.profile.examDate)) : 0;
    const goal = Math.max(15, +state.profile.dailyGoalMinutes || 180);
    const needed = days > 0 ? Math.ceil(work / days) : work;
    const projectedDays = Math.ceil(work / goal);
    const checks = {};
    CHECKS.forEach(function (c) { checks[c.key] = topics.filter(function (t) { return getPlan(t.id)[c.key]; }).length; });
    return { topics: topics, total: topics.length, done: done, remaining: remaining, work: work, days: days,
      goal: goal, needed: needed, projectedDays: projectedDays, buffer: days - projectedDays,
      checks: checks, finish: addDays(today(), projectedDays),
      pct: Math.round(done / Math.max(1, topics.length) * 100) };
  }
  function paperStats(id) {
    const p = paperById(id);
    if (!p) return { total: 0, done: 0, pct: 0, progress: 0 };
    const done = p.topics.filter(function (t) { return getProgress(t.id).status === 'completed'; }).length;
    const prog = p.topics.filter(function (t) { return getProgress(t.id).status === 'in-progress'; }).length;
    return { total: p.topics.length, done: done, pct: p.topics.length ? Math.round(done / p.topics.length * 100) : 0, progress: prog };
  }
  function sessionsOn(date) {
    return sum(state.sessions.filter(function (s) { return s.date === date; }).map(function (s) { return +s.minutes || 0; }));
  }
  function sessionsBetween(a, b) {
    return sum(state.sessions.filter(function (s) { return s.date >= a && s.date <= b; }).map(function (s) { return +s.minutes || 0; }));
  }
  function streak() {
    let d = today(), n = 0;
    if (sessionsOn(d) === 0) d = addDays(d, -1);
    while (sessionsOn(d) > 0 && n < 400) { n++; d = addDays(d, -1); }
    return n;
  }
  function revisionList() {
    const t = today(), out = [];
    allTopics().forEach(function (topic) {
      const pr = getProgress(topic.id);
      if (pr.status === 'revision' && !pr.completedAt) {
        out.push({ topic: topic, due: t, overdue: 0 });
        return;
      }
      if (pr.status !== 'completed' || !pr.completedAt) return;
      REVISION_OFFSETS.forEach(function (off) {
        const due = addDays(pr.completedAt.slice(0, 10), off);
        if (due > t) return;
        const already = state.tasks.some(function (task) {
          return task.topicId === topic.id && task.date >= due && task.date <= addDays(due, 2) && task.type === 'revision';
        });
        if (!already) out.push({ topic: topic, due: due, overdue: Math.max(0, dayDiff(due, t)) });
      });
    });
    return out.sort(function (a, b) { return a.due < b.due ? -1 : 1; });
  }
  function nextTasks(days, limit) {
    const t = today(), end = addDays(t, days);
    return state.tasks.filter(function (x) {
      return x.status !== 'done' && x.date >= t && x.date <= end;
    }).sort(function (a, b) {
      return (a.date + (a.time || '99:99')).localeCompare(b.date + (b.time || '99:99'));
    }).slice(0, limit || 20);
  }

  /* ---------- timetable helpers ---------- */
  function timeToMin(s, fallback) {
    const m = String(s || '').match(/^(\d{1,2}):(\d{2})$/);
    return m ? clamp(+m[1] * 60 + +m[2], 0, 1439) : (fallback || 0);
  }
  function minToTime(m) {
    m = ((Math.round(m) % 1440) + 1440) % 1440;
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  }
  function ttRoutine() {
    const s = state.settings;
    const wake = timeToMin(s.wakeTime, 6 * 60);
    let sleep = timeToMin(s.sleepTime, 23 * 60);
    if (sleep <= wake) sleep += 1440;
    const defs = [
      { kind: 'wake', label: 'Wake up', icon: 'sun', start: wake, min: 15 },
      { kind: 'meal', label: 'Breakfast', icon: 'spark', start: timeToMin(s.breakfastTime, 7 * 60), min: Math.max(5, +s.breakfastMin || 30) },
      { kind: 'meal', label: 'Lunch', icon: 'spark', start: timeToMin(s.lunchTime, 13 * 60), min: Math.max(5, +s.lunchMin || 60) },
      { kind: 'meal', label: 'Dinner', icon: 'spark', start: timeToMin(s.dinnerTime, 20 * 60), min: Math.max(5, +s.dinnerMin || 45) },
      { kind: 'leisure', label: 'Leisure', icon: 'spark', start: timeToMin(s.leisureTime, 21 * 60), min: Math.max(5, +s.leisureMin || 60) }
    ];
    let cursor = wake;
    const anchors = defs.sort(function (a, b) { return a.start - b.start; }).map(function (d) {
      const start = Math.max(cursor, Math.min(d.start, sleep - d.min));
      const end = Math.min(sleep, start + d.min);
      const slot = { kind: d.kind, label: d.label, icon: d.icon, start: start, end: end, min: end - start };
      cursor = end;
      return slot;
    }).filter(function (d) { return d.min > 0; });
    return {
      wake: wake, sleep: sleep, anchors: anchors,
      block: Math.max(15, +s.blockMin || 60),
      break: Math.max(5, +s.breakMin || 15),
      sleepMin: Math.max(15, 1440 + wake - sleep)
    };
  }
  function buildDaySlots(routine, quota, sizes) {
    const out = [];
    let left = typeof quota === 'number' ? Math.max(0, quota) : Infinity;
    const queue = Array.isArray(sizes) ? sizes.slice() : null;
    function push(kind, label, start, end, iconName) {
      if (end <= start) return;
      out.push({
        id: uid(), kind: kind, label: label, icon: iconName || '',
        startMin: start, endMin: end, start: minToTime(start), end: minToTime(end),
        minutes: Math.round(end - start),
        status: kind === 'study' ? 'planned' : 'routine', taskIds: []
      });
    }
    function fill(a, b) {
      if (b <= a) return;
      let cur = a;
      while (cur < b) {
        if (left <= 0) { push('free', 'Free / buffer', cur, b, 'spark'); return; }
        const room = b - cur;
        const want = queue && queue.length ? queue[0] : Math.min(routine.block, left);
        const take = Math.min(want, room);
        if (room < 5) { push('free', 'Free / buffer', cur, b, 'spark'); return; }
        if (queue && queue.length) {
          if (take >= want) queue.shift(); else queue[0] = want - take;
        }
        push('study', 'Study block', cur, cur + take, 'book');
        cur += take; left -= take;
        const more = queue ? queue.length > 0 : left > 0;
        if (more && b - cur >= routine.break) { push('break', 'Break', cur, cur + routine.break, 'clock'); cur += routine.break; }
      }
    }
    let cursor = routine.wake;
    routine.anchors.forEach(function (a) {
      fill(cursor, a.start);
      push(a.kind, a.label, a.start, a.end, a.icon);
      cursor = a.end;
    });
    fill(cursor, routine.sleep);
    push('sleep', 'Sleep', routine.sleep, routine.sleep + routine.sleepMin, 'moon');
    return out;
  }
  function ttCapacity(routine) {
    return sum(buildDaySlots(routine, Infinity).filter(function (s) { return s.kind === 'study'; }).map(function (s) { return s.minutes; }));
  }
  function ttScopeTopics(scope) {
    const topics = allTopics().filter(function (t) { return !getPlan(t.id).portionDone; });
    const s = scope || state.ttScope || 'all';
    if (s === 'all') return topics;
    return topics.filter(function (t) {
      const p = paperById(t.paperId);
      return !!p && p.group === s;
    });
  }
  function ttUnits(scope) {
    const units = [];
    ttScopeTopics(scope).forEach(function (topic) {
      const pl = getPlan(topic.id), name = topic.name;
      const block = Math.max(15, +state.settings.blockMin || 60);
      function add(title, minutes, type) {
        let left = minutes, part = 1;
        while (left > 0) {
          const take = Math.min(block, left);
          units.push({
            topicId: topic.id, paperId: topic.paperId, topic: topic, type: type,
            title: title + (left > take ? ' (Part ' + part + ')' : ''), minutes: take
          });
          left -= take; part++;
        }
      }
      if (!pl.classDone) add('Class / reading: ' + name, 45, 'class');
      if (!pl.notesDone) add('Write notes: ' + name, 30, 'notes');
      if (!pl.notesReviewed) add('Study: ' + name, 30, 'notes-review');
      add('Questions: ' + name, Math.max(15, +pl.estimateMin || 60), 'portion');
    });
    return units;
  }
  function distributeUnits(units, days, perDay, caps) {
    const byTopic = {};
    units.forEach(function (u) { (byTopic[u.topicId] = byTopic[u.topicId] || []).push(u); });
    const order = getPapers().map(function (p) { return p.id; });
    const topicIds = Object.keys(byTopic).sort(function (a, b) {
      const pa = paperById(byTopic[a][0].paperId), pb = paperById(byTopic[b][0].paperId);
      return order.indexOf(pa ? pa.id : '') - order.indexOf(pb ? pb.id : '');
    });
    const out = Array.from({ length: days }, function () { return []; });
    const used = Array(days).fill(0);
    const subjects = Array.from({ length: days }, function () { return {}; });
    const flat = topicIds.reduce(function (a, id) { return a.concat(byTopic[id]); }, []);
    flat.forEach(function (u) {
      let day = -1;
      for (let d = 0; d < days; d++) {
        const canSubject = !!subjects[d][u.topicId] || Object.keys(subjects[d]).length < perDay;
        if (canSubject && used[d] + u.minutes <= caps[d]) { day = d; break; }
      }
      if (day < 0) {
        for (let d = 0; d < days; d++) {
          if (used[d] + u.minutes <= caps[d]) { day = d; break; }
        }
      }
      if (day < 0) day = used.indexOf(Math.min.apply(null, used));
      out[day].push(u);
      used[day] += u.minutes;
      subjects[day][u.topicId] = true;
    });
    return out;
  }
  function ttScopeList() {
    const groups = [];
    getPapers().forEach(function (p) { if (groups.indexOf(p.group) === -1) groups.push(p.group); });
    return ['all'].concat(groups);
  }
  function ttStats() {
    const meta = state.ttMeta || {};
    const dates = Object.keys(state.timetable || {}).sort();
    const slots = dates.reduce(function (a, d) { return a.concat(state.timetable[d]); }, []);
    const study = slots.filter(function (s) { return s.kind === 'study'; });
    const tasks = state.tasks.filter(function (t) { return !!t.generated; });
    return {
      dates: dates, slots: slots, study: study, tasks: tasks,
      done: tasks.filter(function (t) { return t.status === 'done'; }).length,
      plannedMin: sum(study.map(function (s) { return s.minutes; })),
      loggedMin: sum(tasks.filter(function (t) { return t.status === 'done'; }).map(function (t) { return +t.minutes || 0; })),
      scope: state.ttScope || meta.scope || 'all',
      days: state.ttDays || dates.length || 0,
      meta: meta
    };
  }
  function generateTimetable(opts) {
    opts = opts || {};
    const scope = opts.scope || state.ttScope || 'all';
    const routine = ttRoutine();
    const capacity = ttCapacity(routine);
    const days = clamp(+opts.days || (state.profile.examDate ? Math.max(1, dayDiff(today(), state.profile.examDate)) : 30), 1, 365);
    const units = ttUnits(scope);
    const totalWork = sum(units.map(function (u) { return u.minutes; }));
    const needed = Math.ceil(totalWork / days);
    const target = totalWork === 0 ? 0 : clamp(Math.max(needed, Math.min(routine.block, capacity)), 15, capacity);
    const subjects = clamp(+state.profile.subjectsPerDay || 3, 1, 6);
    const caps = Array(days).fill(target);
    const perDay = distributeUnits(units, days, subjects, caps);
    const overflow = sum(perDay.map(function (list, d) {
      return Math.max(0, sum(list.map(function (u) { return u.minutes; })) - caps[d]);
    }));

    state.tasks = state.tasks.filter(function (t) {
      if (!t.auto) return true;
      if (t.status === 'done') {
        t.auto = false;
        t.generated = false;
        t.slotId = '';
        t.slotDate = '';
        t.note = 'Completed auto block';
        return true;
      }
      return false;
    });
    state.timetable = {};
    const t = today();
    let taskCount = 0;
    for (let d = 0; d < days; d++) {
      const date = addDays(t, d);
      const dayUnits = perDay[d];
      const sizes = dayUnits.map(function (u) { return u.minutes; });
      const slots = buildDaySlots(routine, sum(sizes), sizes);
      let idx = 0, used = 0;
      slots.forEach(function (slot) {
        if (slot.kind !== 'study') return;
        let need = slot.minutes;
        while (need > 0 && idx < dayUnits.length) {
          const u = dayUnits[idx];
          const take = Math.min(need, u.minutes - used);
          const task = {
            id: uid(), title: u.title + (used > 0 ? ' (cont.)' : ''),
            paperId: u.paperId, topicId: u.topicId, date: date, time: slot.start,
            minutes: take, type: u.type, stage: u.type, priority: 'medium', status: 'planned',
            note: 'Auto timetable · ' + (scope === 'all' ? 'All papers' : scope),
            completedAt: '', auto: true, generated: true, slotId: slot.id, slotDate: date
          };
          state.tasks.push(task); slot.taskIds.push(task.id); taskCount++;
          need -= take; used += take;
          if (used >= u.minutes) { idx++; used = 0; }
        }
      });
      state.timetable[date] = slots;
    }
    state.ttScope = scope;
    state.ttDays = days;
    state.ttMeta = {
      generatedAt: new Date().toISOString(), level: state.profile.level, scope: scope,
      days: days, studyPerDay: target, capacity: capacity, needed: needed,
      totalWork: totalWork, compressed: needed > capacity, overflow: overflow, taskCount: taskCount
    };
    if (!ui.ttDay || !state.timetable[ui.ttDay]) ui.ttDay = t;
    save(); renderAll();
    if (!opts.silent) {
      const label = scope === 'all' ? 'all papers' : scope;
      toast('Timetable built for ' + label + ': ' + days + ' days · ' + fmtMin(target) + '/day.' +
        (needed > capacity ? ' Some work needs extra time.' : ''));
    }
  }
  function resetAutoPlan(mode, id) {
    const month = String(id || today()).slice(0, 7);
    const inRange = function (d) {
      d = String(d || '');
      return mode === 'month' ? d.slice(0, 7) === month : d === id;
    };
    let removed = 0, kept = 0;
    state.tasks = state.tasks.filter(function (t) {
      if (!t.generated || !inRange(t.slotDate || t.date)) return true;
      if (t.status === 'done') {
        t.auto = false; t.generated = false; t.slotId = ''; t.slotDate = '';
        t.note = 'Completed auto block'; kept++;
        return true;
      }
      removed++;
      return false;
    });
    Object.keys(state.timetable).forEach(function (d) { if (inRange(d)) delete state.timetable[d]; });
    const dates = Object.keys(state.timetable).sort();
    if (!dates.length) {
      state.ttScope = ''; state.ttDays = 0; state.ttMeta = {};
    } else {
      const generated = state.tasks.filter(function (t) { return !!t.generated; });
      state.ttDays = dates.length;
      state.ttMeta = Object.assign({}, state.ttMeta, {
        days: dates.length, taskCount: generated.length,
        totalWork: sum(generated.map(function (t) { return +t.minutes || 0; })),
        generatedAt: new Date().toISOString()
      });
    }
    save(); renderAll();
    toast('Auto plan reset for ' + (mode === 'month' ? month : id) +
      (removed ? ' · ' + removed + ' tasks removed' : '') + (kept ? ' · ' + kept + ' completed kept' : '') + '.');
  }

  /* ---------- small UI components ---------- */
  function showLoading(msg) {
    const el = document.getElementById('appLoading');
    const t = document.getElementById('appLoadingText');
    if (t) t.textContent = msg || 'Loading...';
    if (el) { el.classList.add('show'); el.setAttribute('aria-hidden', 'false'); }
  }
  function hideLoading() {
    const el = document.getElementById('appLoading');
    if (el) { el.classList.remove('show'); el.setAttribute('aria-hidden', 'true'); }
  }

  function toast(msg, kind) {
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.innerHTML = icon(kind === 'error' ? 'x' : 'check') + '<span>' + esc(msg) + '</span>';
    $('#toastRoot').appendChild(el);
    setTimeout(function () { el.style.opacity = '0'; el.style.transform = 'translateY(8px)'; }, 3200);
    setTimeout(function () { el.remove(); }, 3550);
  }
  function statCard(label, value, unit, foot, iconName, color, opts) {
    opts = opts || {};
    const attrs = opts.view ? ' data-view="' + esc(opts.view) + '"' :
      opts.action ? ' data-action="' + esc(opts.action) + '" data-id="' + esc(opts.id || '') + '"' : '';
    return '<button type="button" class="card stat' + (attrs ? ' stat-click' : '') + '"' + attrs + '>' +
      '<div class="stat-top"><span class="stat-label">' + esc(label) + '</span><span class="stat-icon ' + (color || '') + '">' + icon(iconName) + '</span></div>' +
      '<div class="stat-value">' + value + (unit ? ' <small>' + unit + '</small>' : '') + '</div>' +
      '<div class="stat-foot">' + foot + '</div></button>';
  }
  function paperOptions(selected, includeAll, includeGeneral) {
    let html = includeAll ? '<option value="">All papers</option>' : '';
    getPapers().forEach(function (p) {
      html += '<option value="' + p.id + '"' + (p.id === selected ? ' selected' : '') + '>' + esc(p.no + ' · ' + p.name) + '</option>';
    });
    if (includeGeneral) html += '<option value="general"' + (selected === 'general' ? ' selected' : '') + '>General / Other</option>';
    return html;
  }
  function topicOptions(paperId, selected, includeAll) {
    const p = paperById(paperId);
    let html = includeAll ? '<option value="">No specific topic</option>' : '';
    if (p) p.topics.forEach(function (t) {
      html += '<option value="' + t.id + '"' + (t.id === selected ? ' selected' : '') + '>' + esc(t.name) + '</option>';
    });
    return html;
  }
  function taskRow(task, opts) {
    opts = opts || {};
    const done = task.status === 'done';
    const pr = task.priority || 'medium';
    let meta = '<span>' + icon('clock') + esc(fmtMin(task.minutes)) + '</span>';
    if (task.time) meta += '<span>' + icon('clock') + esc(task.time) + '</span>';
    if (opts.showDate) meta += '<span>' + icon('calendar') + esc(fmtDate(task.date)) + '</span>';
    if (task.paperId) meta += '<span class="chip">' + esc(paperLabel(task.paperId)) + '</span>';
    if (task.type && TASK_TYPES[task.type] && task.type !== 'study') {
      meta += '<span class="chip ' + TASK_TYPES[task.type].color + '">' + TASK_TYPES[task.type].label + '</span>';
    }
    return '<div class="task-row ' + (done ? 'done' : '') + '">' +
      '<span class="priority-bar ' + pr + '"></span>' +
      '<button class="task-check ' + (done ? 'done' : '') + '" data-action="toggle-task" data-id="' + task.id + '" aria-label="Mark complete">' + icon('check') + '</button>' +
      '<div class="task-main"><button class="task-title task-title-link" data-action="edit-task" data-id="' + task.id + '" title="Edit task">' + esc(task.title) + '</button><div class="task-meta">' + meta + '</div></div>' +
      '<div class="task-actions">' +
        '<button class="mini-btn" data-action="edit-task" data-id="' + task.id + '" title="Edit">' + icon('edit') + '</button>' +
        '<button class="mini-btn danger" data-action="delete-task" data-id="' + task.id + '" title="Delete">' + icon('trash') + '</button>' +
      '</div></div>';
  }
  function progressRing(pct, label, sub) {
    const c = 2 * Math.PI * 45;
    return '<div class="ring-wrap"><div class="ring"><svg viewBox="0 0 104 104">' +
      '<circle class="track" cx="52" cy="52" r="45"/>' +
      '<circle class="fill" cx="52" cy="52" r="45" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + (c * (1 - clamp(pct, 0, 100) / 100)).toFixed(1) + '"/>' +
      '</svg><div class="ring-label"><strong>' + label + '</strong><small>' + sub + '</small></div></div></div>';
  }
  function barChart(data, opts) {
    opts = opts || {};
    const w = opts.width || 720, h = opts.height || 200;
    const pad = { l: 40, r: 10, t: 12, b: 28 };
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    const max = Math.max(1, opts.target || 0, ...data.map(function (d) { return d.value; })) * 1.15;
    const step = iw / Math.max(1, data.length);
    const bw = Math.max(2, Math.min(22, step * 0.62));
    let s = '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" role="img" aria-label="Activity chart">';
    [0, 0.5, 1].forEach(function (f) {
      const y = pad.t + ih - ih * f;
      s += '<line class="gridline" x1="' + pad.l + '" y1="' + y + '" x2="' + (w - pad.r) + '" y2="' + y + '"/>';
      s += '<text class="axis-label" x="4" y="' + (y + 4) + '">' + Math.round(max * f) + '</text>';
    });
    if (opts.target) {
      const ty = pad.t + ih - (opts.target / max) * ih;
      s += '<line class="target" x1="' + pad.l + '" y1="' + ty + '" x2="' + (w - pad.r) + '" y2="' + ty + '"/>';
    }
    data.forEach(function (d, i) {
      const bh = Math.max(0, (d.value / max) * ih);
      const x = pad.l + i * step + (step - bw) / 2;
      s += '<rect class="bar ' + (d.cls || '') + '" x="' + x.toFixed(1) + '" y="' + (pad.t + ih - bh).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + bh.toFixed(1) + '"><title>' + esc(d.label + ': ' + d.value) + '</title></rect>';
      if (opts.labels && (i % opts.labelEvery === 0 || data.length <= 12)) {
        s += '<text class="axis-label" x="' + (x + bw / 2).toFixed(1) + '" y="' + (h - 8) + '" text-anchor="middle">' + esc(d.label) + '</text>';
      }
    });
    return s + '</svg>';
  }
  function lineChart(data, gid) {
    gid = gid || 'chartGradient';
    const w = 720, h = 210, pad = { l: 38, r: 14, t: 16, b: 28 };
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    if (data.length < 2) {
      return '<div class="empty">' + icon('chart') + '<strong>Not enough data yet</strong><p>Add at least two mock tests to see your score trend.</p></div>';
    }
    const max = 100, min = 0;
    const pts = data.map(function (d, i) {
      return { x: pad.l + (data.length === 1 ? 0 : i * iw / (data.length - 1)), y: pad.t + ih - ((d.value - min) / (max - min)) * ih, d: d };
    });
    let s = '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Mock score trend">';
    s += '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--primary)" stop-opacity=".28"/><stop offset="1" stop-color="var(--primary)" stop-opacity="0"/></linearGradient></defs>';
    [0, 40, 60, 100].forEach(function (f) {
      const y = pad.t + ih - (f / 100) * ih;
      s += '<line class="gridline" x1="' + pad.l + '" y1="' + y + '" x2="' + (w - pad.r) + '" y2="' + y + '"/>';
      s += '<text class="axis-label" x="6" y="' + (y + 4) + '">' + f + '%</text>';
    });
    const line = pts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
    s += '<polygon class="area" points="' + pad.l + ',' + (pad.t + ih) + ' ' + line + ' ' + pts[pts.length - 1].x.toFixed(1) + ',' + (pad.t + ih) + '"/>';
    s += '<polyline class="line" points="' + line + '"/>';
    pts.forEach(function (p, i) {
      s += '<circle class="dot" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="4"><title>' + esc(p.d.label + ' — ' + p.d.value + '%') + '</title></circle>';
      if (i % Math.ceil(pts.length / 8) === 0 || i === pts.length - 1) {
        s += '<text class="axis-label" x="' + p.x.toFixed(1) + '" y="' + (h - 8) + '" text-anchor="middle">' + esc(p.d.label) + '</text>';
      }
    });
    return s + '</svg>';
  }
  function donutChart(items, center, sub) {
    const total = sum(items.map(function (i) { return i.value; }));
    const r = 54, c = 2 * Math.PI * r;
    let offset = 0, s = '<div class="row" style="gap:22px;flex-wrap:wrap"><div style="width:150px;flex:0 0 150px"><svg viewBox="0 0 140 140" style="width:100%">';
    s += '<circle cx="70" cy="70" r="' + r + '" fill="none" stroke="var(--surface-3)" stroke-width="17"/>';
    if (total > 0) {
      items.forEach(function (it) {
        if (!it.value) return;
        const len = it.value / total * c;
        s += '<circle cx="70" cy="70" r="' + r + '" fill="none" stroke="' + it.color + '" stroke-width="17" stroke-dasharray="' + (len - 2).toFixed(2) + ' ' + (c - len + 2).toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 70 70)"><title>' + esc(it.label + ': ' + it.value) + '</title></circle>';
        offset += len;
      });
    }
    s += '</svg></div><div class="ring-label" style="position:static;display:block"><strong class="donut-center">' + center + '</strong><small>' + sub + '</small></div>';
    items.forEach(function (it) {
      s += '<div style="width:100%;display:flex;align-items:center;justify-content:space-between;font-size:12px"><span><i style="display:inline-block;width:9px;height:9px;border-radius:3px;background:' + it.color + ';margin-right:7px"></i>' + esc(it.label) + '</span><strong>' + it.value + '</strong></div>';
    });
    return s + '</div>';
  }
  function heatmapHTML(weeks) {
    const end = today(), start = addDays(startOfWeek(end), -(weeks - 1) * 7);
    let s = '<div class="heatmap">';
    for (let i = 0; i < weeks * 7; i++) {
      const d = addDays(start, i), m = sessionsOn(d);
      const l = m === 0 ? 0 : m < 60 ? 1 : m < 120 ? 2 : m < 240 ? 3 : 4;
      s += '<div class="heat-cell ' + (l ? 'l' + l : '') + '" title="' + fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' }) + ': ' + m + ' min"></div>';
    }
    return s + '</div><div class="heat-legend">Less <span class="heat-cell"></span><span class="heat-cell l1"></span><span class="heat-cell l2"></span><span class="heat-cell l3"></span><span class="heat-cell l4"></span> More</div>';
  }
  function emptyState(title, text, action) {
    return '<div class="empty">' + icon('spark') + '<strong>' + esc(title) + '</strong><p>' + esc(text) + '</p>' +
      (action || '') + '</div>';
  }

  /* ---------- views ---------- */
  function renderDashboard() {
    const t = today();
    const info = levelInfo();
    const examDays = state.profile.examDate ? dayDiff(t, state.profile.examDate) : null;
    const week = startOfWeek(t), weekEnd = addDays(week, 6);
    const wMin = sessionsBetween(week, weekEnd);
    const prevMin = sessionsBetween(addDays(week, -7), addDays(week, -1));
    const tasks = state.tasks.filter(function (x) { return x.date === t; }).sort(function (a, b) {
      return (a.time || '99:99').localeCompare(b.time || '99:99');
    });
    const done = tasks.filter(function (x) { return x.status === 'done'; }).length;
    const topics = allTopics(), doneTopics = topics.filter(function (x) { return getPlan(x.id).portionDone; }).length;
    const todayMin = sessionsOn(t), goal = +state.profile.dailyGoalMinutes || 180;
    const goalPct = Math.round(clamp(todayMin / goal * 100, 0, 100));
    const due = revisionList();
    const tl = timelineStats();
    const trend = prevMin > 0 ? Math.round((wMin - prevMin) / prevMin * 100) : (wMin > 0 ? 100 : 0);

    let html = '<div class="hero"><div style="position:relative;z-index:1;max-width:640px">' +
      '<span class="chip" style="background:rgba(255,255,255,.16);color:#fff;border:0">' + esc(info.label) + (state.profile.attempt ? ' · ' + esc(state.profile.attempt) : '') + '</span>' +
      '<h2 style="margin-top:12px">' + esc(state.profile.name ? 'Good to see you, ' + state.profile.name + ' 👋' : 'Your journey to CA starts here') + '</h2>' +
      '<p>Consistency beats intensity. Keep showing up — one topic, one session at a time.</p>' +
      '<div class="hero-actions"><button class="btn btn-sm" data-view="tasks">' + icon('check', 'sm') + ' Mark tasks done</button>' +
      '<button class="btn btn-sm" data-view="planner">' + icon('calendar', 'sm') + ' Open planner</button></div>' +
      '</div><div class="hero-days">' +
      (examDays === null ? '<strong>—</strong><span>Set exam date</span>' :
        examDays > 0 ? '<strong>' + examDays + '</strong><span>days to exam</span>' :
        examDays === 0 ? '<strong>Today</strong><span>exam day</span>' : '<strong>' + Math.abs(examDays) + '</strong><span>days since exam</span>') +
      '</div></div>';

    const subjectMinutes = {};
    tasks.forEach(function (x) { const k = x.paperId || 'general'; subjectMinutes[k] = (subjectMinutes[k] || 0) + (+x.minutes || 0); });
    const subjectKeys = Object.keys(subjectMinutes).sort(function (a, b) { return subjectMinutes[b] - subjectMinutes[a]; }).slice(0, +state.profile.subjectsPerDay || 3);
    const pacePct = tl.days > 0 ? clamp(Math.round(tl.projectedDays / tl.days * 100), 0, 100) : 100;
    const tlStatus = tl.work === 0 ? '<span class="chip green">All portions complete</span>' :
      tl.days === 0 ? '<span class="chip red">Set an exam date</span>' :
      tl.buffer >= 0 ? '<span class="chip green">On track · ' + tl.buffer + 'd buffer</span>' :
      '<span class="chip red">Needs +' + Math.max(1, tl.needed - tl.goal) + ' min/day</span>';

    html += '<div class="card card-pad timeline-card mt-16"><div class="card-head"><div><h2>Timeline tracker</h2><p>Portion coverage vs time available</p></div>' +
      '<button class="btn btn-primary btn-sm" data-action="divide-portions">' + icon('spark', 'sm') + ' Divide portions</button></div>' +
      '<div class="timeline-grid">' +
      '<div><small>Covered</small><strong>' + tl.done + '/' + tl.total + ' <span class="faint">(' + tl.pct + '%)</span></strong></div>' +
      '<div><small>Work left</small><strong>' + fmtMin(tl.work) + '</strong></div>' +
      '<div><small>Days left</small><strong>' + (tl.days || '—') + '</strong></div>' +
      '<div><small>Need / day</small><strong>' + fmtMin(tl.needed) + '</strong></div>' +
      '<div><small>Your goal</small><strong>' + fmtMin(tl.goal) + '</strong></div>' +
      '</div>' +
      '<div class="timeline-track"><div class="timeline-cover" style="width:' + tl.pct + '%"></div><div class="timeline-marker" style="left:' + pacePct + '%" title="Projected completion pace"></div></div>' +
      '<div class="between tiny muted" style="margin-top:7px"><span>Projected finish: <strong>' + fmtDate(tl.finish, { day: 'numeric', month: 'short' }) + '</strong> (' + tl.projectedDays + ' days at your goal)</span>' + tlStatus + '</div>' +
      '<div class="checkpoint-row">' + CHECKS.map(function (c) {
        return '<span class="chip ' + (c.key === 'portionDone' ? 'green' : c.key === 'notesReviewed' ? 'amber' : c.key === 'notesDone' ? 'accent' : 'blue') + '" title="' + esc(c.label) + '">' +
          c.word + ' ' + tl.checks[c.key] + '/' + tl.total + '</span>';
      }).join('') + '</div>' +
      '<div class="between tiny faint" style="margin-top:8px"><span>Subjects/day: <strong>' + (+state.profile.subjectsPerDay || 3) + '</strong></span>' +
      '<span class="row" style="gap:5px;flex-wrap:wrap">' + (subjectKeys.length ? subjectKeys.map(function (k) {
        return '<span class="chip">' + esc(paperLabel(k)) + ' · ' + fmtMin(subjectMinutes[k]) + '</span>';
      }).join('') : 'Today: nothing planned yet') + '</span></div></div>';

    html += '<div class="grid g-4 mt-16">' +
      statCard('Study this week', statMinutes(wMin)[0], statMinutes(wMin)[1],
        (trend >= 0 ? '↑ ' : '↓ ') + Math.abs(trend) + '% vs last week', 'clock', 'accent', { view: 'analytics' }) +
      statCard('Today’s tasks', done + '/' + tasks.length, 'done', tasks.length ? (tasks.length - done) + ' still planned' : 'Nothing scheduled', 'check', 'green',
        { action: 'task-filter', id: 'today' }) +
      statCard('Syllabus covered', doneTopics + '/' + topics.length, 'topics', topics.length ? Math.round(doneTopics / topics.length * 100) + '% of current level' : 'Add topics in settings', 'book', '',
        { view: 'syllabus' }) +
      statCard('Study streak', String(streak()), 'days', 'Keep the chain alive', 'fire', 'amber', { view: 'analytics' }) +
      '</div>';

    html += '<div class="grid g-21 mt-16">';
    html += '<div class="card card-pad"><div class="card-head"><div><h2>Today’s plan</h2><p>' + fmtDate(t, { weekday: 'long', day: 'numeric', month: 'long' }) + ' · ' + fmtMin(sum(tasks.map(function (x) { return +x.minutes || 0; }))) + ' planned</p></div>' +
      '<button class="btn btn-sm btn-soft" data-action="new-task">' + icon('plus', 'sm') + ' Add task</button></div>' +
      (tasks.length ? '<div class="task-list">' + tasks.map(function (x) { return taskRow(x); }).join('') + '</div>' :
        emptyState('No tasks for today', 'Plan your day so your exam goal stays on track.', '<button class="btn btn-primary btn-sm" data-action="new-task">' + icon('plus', 'sm') + ' Plan a task</button>')) +
      '</div>';
    html += '<div class="card card-pad"><div class="card-head"><div><h2>Daily focus goal</h2><p>' + fmtMin(todayMin) + ' of ' + fmtMin(goal) + ' completed</p></div></div>' +
      progressRing(goalPct, goalPct + '%', 'today') +
      '<div class="grid g-2 mt-16" style="gap:8px">' +
      '<button class="btn btn-soft btn-sm" data-action="new-session">' + icon('plus', 'sm') + ' Log session</button>' +
      '<button class="btn btn-soft btn-sm" data-action="new-mock">' + icon('flask', 'sm') + ' Log mock</button>' +
      '</div>' +
      '<div class="mt-16" style="border-top:1px solid var(--border);padding-top:14px;font-size:11.5px;color:var(--muted)">' +
      icon('spark', 'sm') + ' Tip: review your revision radar below before closing the day.' +
      '</div></div></div>';

    html += '<div class="grid g-2 mt-16">';
    html += '<div class="card card-pad"><div class="card-head"><div><h2>Paper progress</h2><p>' + esc(info.label) + ' · ' + esc(info.note) + '</p></div><button class="btn btn-ghost btn-sm" data-view="syllabus">View all ' + icon('arrow', 'sm') + '</button></div>' +
      getPapers().map(function (p) {
        const st = paperStats(p.id);
        return '<div style="margin-bottom:13px"><div class="between" style="font-size:12px;margin-bottom:5px"><span><span class="faint">' + esc(p.no) + '</span> · ' + esc(p.name) + '</span><strong>' + st.done + '/' + st.total + '</strong></div>' +
          '<div class="progress"><div class="progress-bar ' + (st.pct >= 75 ? 'green' : '') + '" style="width:' + st.pct + '%"></div></div></div>';
      }).join('') + '</div>';
    html += '<div class="card card-pad"><div class="card-head"><div><h2>Coming up</h2><p>Next 7 days</p></div><button class="btn btn-ghost btn-sm" data-view="planner">Planner ' + icon('arrow', 'sm') + '</button></div>' +
      (nextTasks(7, 6).length ? '<div class="task-list">' + nextTasks(7, 6).map(function (x) { return taskRow(x, { showDate: true }); }).join('') + '</div>' :
        emptyState('All clear', 'No pending tasks in the next 7 days.')) + '</div></div>';

    html += '<div class="grid g-2 mt-16">';
    html += '<div class="card card-pad"><div class="card-head"><div><h2>Study activity</h2><p>Last 13 weeks · minutes per day</p></div></div>' + heatmapHTML(13) + '</div>';
    html += '<div class="card card-pad"><div class="card-head"><div><h2>Revision radar</h2><p>' + due.length + ' topic' + (due.length === 1 ? '' : 's') + ' due for a quick revisit</p></div><button class="btn btn-soft btn-sm" data-action="auto-plan">Auto-plan</button></div>' +
      (due.length ? '<div class="task-list">' + due.slice(0, 6).map(function (r) {
        return '<div class="task-row"><span class="priority-bar ' + (r.overdue > 3 ? 'high' : 'medium') + '"></span><div class="task-main">' +
          '<div class="task-title">' + esc(r.topic.name) + '</div><div class="task-meta"><span>' + icon('book', 'sm') + esc(paperLabel(r.topic.paperId)) + '</span>' +
          '<span class="chip ' + (r.overdue > 3 ? 'red' : 'amber') + '">' + (r.overdue ? r.overdue + 'd overdue' : 'Due today') + '</span></div></div>' +
          '<button class="mini-btn" data-action="plan-topic" data-id="' + r.topic.id + '" title="Schedule revision">' + icon('calendar') + '</button></div>';
      }).join('') + '</div>' : emptyState('Nothing due right now', 'Complete a topic to schedule revisions at +3, +10 and +30 days.')) + '</div></div>';

    return html;
  }

  function plannerTasksOn(date) {
    let tasks = state.tasks.filter(function (x) { return x.date === date; });
    if (ui.planFilter === 'planned') tasks = tasks.filter(function (x) { return x.status !== 'done'; });
    if (ui.planFilter === 'done') tasks = tasks.filter(function (x) { return x.status === 'done'; });
    if (['revision', 'mock', 'portion'].indexOf(ui.planFilter) !== -1) tasks = tasks.filter(function (x) { return x.type === ui.planFilter; });
    if (ui.planFilter === 'flow') tasks = tasks.filter(function (x) { return STAGE_TYPES.indexOf(x.type) !== -1; });
    if (ui.planFilter === 'notes') tasks = tasks.filter(function (x) { return ['class', 'notes', 'notes-review'].indexOf(x.type) !== -1; });
    return tasks.sort(function (a, b) {
      return stageRank(a.type) - stageRank(b.type) ||
        (a.time || '99:99').localeCompare(b.time || '99:99') ||
        (a.title || '').localeCompare(b.title || '');
    });
  }
  function plannerFlow(tasks) {
    if (!tasks.length) return '';
    return '<div class="day-flow">' + STAGE_TYPES.map(function (stage, i) {
      const stageTasks = tasks.filter(function (x) { return x.type === stage; });
      const done = stageTasks.length > 0 && stageTasks.every(function (x) { return x.status === 'done'; });
      return (i ? '<span class="flow-arrow">→</span>' : '') +
        '<span class="flow-step ' + (done ? 'done' : (stageTasks.length ? 'active' : '')) + '">' + STAGE_SHORT[stage] + '</span>';
    }).join('') + '</div>';
  }
  function plannerCard(x, dense) {
    const locked = x.status !== 'done' && !stagePrereqsMet(x);
    return '<div class="plan-card ' + (x.status === 'done' ? 'done' : '') + ' ' + esc(x.type || 'study') + (dense ? ' dense' : '') + '" draggable="true" data-task-id="' + x.id + '">' +
      '<button class="plan-card-title plan-card-title-link" data-action="edit-task" data-id="' + x.id + '" title="Edit task">' + esc(x.title) + '</button>' +
      '<div class="plan-card-meta">' + icon('clock') + esc(fmtMin(x.minutes)) +
      (x.time ? ' · ' + esc(x.time) : '') +
      (TASK_TYPES[x.type] && x.type !== 'study' ? '<span class="chip ' + TASK_TYPES[x.type].color + '">' + TASK_TYPES[x.type].label + '</span>' : '') +
      '</div><div class="plan-card-actions">' +
      (x.status === 'done' ? '<button data-action="toggle-task" data-id="' + x.id + '">' + icon('reset', 'sm') + ' Undo</button>' :
        '<button class="' + (locked ? 'locked' : '') + '" data-action="toggle-task" data-id="' + x.id + '" title="' + (locked ? 'Finish earlier stages first' : 'Mark done') + '">' + icon('check', 'sm') + ' Done</button>') +
      '<button class="move-next" data-action="task-next-day" data-id="' + x.id + '" title="Move to next day">' + icon('right', 'sm') + '</button>' +
      '<button data-action="edit-task" data-id="' + x.id + '" title="Edit task">' + icon('edit', 'sm') + '</button>' +
      '<button data-action="delete-task" data-id="' + x.id + '" title="Delete task">' + icon('trash', 'sm') + '</button>' +
      '</div></div>';
  }
  function plannerAgenda(date) {
    const slots = state.timetable[date] || [];
    const tasks = plannerTasksOn(date);
    let html = '<div class="cal-agenda">';
    const seen = {};
    if (slots.length) {
      slots.forEach(function (s) {
        const linked = tasks.filter(function (x) {
          if (seen[x.id]) return false;
          const match = x.slotId === s.id || (x.generated && x.slotDate === date && x.time === s.start);
          if (match) seen[x.id] = true;
          return match;
        });
        html += '<div class="agenda-row ' + esc(s.kind || '') + '">' +
          '<button class="agenda-time" data-action="new-task" data-date="' + date + '" data-time="' + esc(s.start) + '" title="Add a task at ' + esc(s.start) + '">' + esc(s.start) + '</button>' +
          '<div class="agenda-body"><div class="agenda-label"><strong>' + esc(s.label || s.kind || 'Study block') + '</strong><span>' + esc(s.start) + '–' + esc(s.end) + '</span></div>' +
          (linked.length ? '<div class="day-tasks">' + linked.map(function (x) { return plannerCard(x); }).join('') + '</div>' :
            '<div class="tiny faint">' + (s.kind === 'study' ? 'Open study block' : 'Routine') + '</div>') +
          '</div></div>';
      });
    }
    const loose = tasks.filter(function (x) { return !seen[x.id]; });
    if (loose.length) {
      html += '<div class="agenda-row loose"><div class="agenda-time">' + icon('note', 'sm') + '</div>' +
        '<div class="agenda-body"><div class="agenda-label"><strong>Other tasks</strong><span>Not in a timetable slot</span></div>' +
        '<div class="day-tasks">' + loose.map(function (x) { return plannerCard(x); }).join('') + '</div></div></div>';
    }
    if (!slots.length && !loose.length) {
      html += emptyState('Nothing planned', 'Add a task or rebuild your timetable for this day.',
        '<button class="btn btn-primary btn-sm mt-16" data-action="new-task" data-date="' + date + '">' + icon('plus', 'sm') + ' Add task</button>');
    }
    return html + '</div>';
  }
  function renderPlanner() {
    const t = today();
    const anchor = ui.calAnchor || t;
    const dAnchor = parseISO(anchor);
    const view = ui.calView || 'week';
    let start, end, label, statStart, statEnd, rangeName, count;
    if (view === 'month') {
      const first = iso(new Date(dAnchor.getFullYear(), dAnchor.getMonth(), 1));
      const offset = (parseISO(first).getDay() + 6) % 7;
      start = addDays(first, -offset);
      end = addDays(start, 41);
      statStart = first;
      statEnd = iso(new Date(dAnchor.getFullYear(), dAnchor.getMonth() + 1, 0));
      label = dAnchor.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
      rangeName = 'this month';
      count = 42;
    } else if (view === 'day') {
      start = end = statStart = statEnd = anchor;
      label = fmtDate(anchor, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      rangeName = 'today';
      count = 1;
    } else {
      start = statStart = startOfWeek(anchor);
      end = statEnd = addDays(start, 6);
      label = fmtDate(start, { day: 'numeric', month: 'short' }) + ' – ' + fmtDate(end, { day: 'numeric', month: 'short', year: 'numeric' });
      rangeName = 'this week';
      count = 7;
    }
    const scopeLabel = !state.ttScope || state.ttScope === 'all' ? 'All papers' : state.ttScope;
    let html = '<div class="planner-toolbar">' +
      '<div class="cal-nav">' +
      '<button class="icon-btn" data-action="cal-shift" data-id="-1" aria-label="Previous">' + icon('left') + '</button>' +
      '<span class="cal-label">' + label + '</span>' +
      '<button class="icon-btn" data-action="cal-shift" data-id="1" aria-label="Next">' + icon('right') + '</button>' +
      '<button class="btn btn-sm" data-action="cal-today">Today</button></div>' +
      '<div class="segmented cal-modes">' + [['month', 'Month'], ['week', 'Week'], ['day', 'Day']].map(function (m) {
        return '<button class="' + (view === m[0] ? 'active' : '') + '" data-action="cal-view" data-id="' + m[0] + '">' + m[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="cal-actions">' +
      '<button class="scope-chip" data-view="settings" title="Change level and timetable scope in Settings">' + esc(scopeLabel) + '</button>' +
      '<select id="planFilter" data-change="plan-filter" aria-label="Task filter">' +
      ['all:All tasks', 'planned:Planned', 'done:Completed', 'flow:Daily flow', 'portion:Questions', 'notes:Class & notes', 'revision:Revisions', 'mock:Mocks'].map(function (o) {
        const v = o.split(':')[0]; return '<option value="' + v + '"' + (ui.planFilter === v ? ' selected' : '') + '>' + o.split(':')[1] + '</option>';
      }).join('') + '</select>' +
      '<button class="btn btn-sm" data-action="tt-reset-day" data-id="' + anchor + '" title="Reset auto plan for this day">Reset day</button>' +
      '<button class="btn btn-sm" data-action="tt-reset-month" data-id="' + anchor.slice(0, 7) + '" title="Reset auto plan for this month">Reset month</button>' +
      '<button class="btn btn-sm" data-action="tt-regenerate">Rebuild</button>' +
      '<details class="cal-more"><summary>More</summary><div class="cal-more-menu">' +
      '<button class="btn btn-sm btn-soft" data-action="divide-portions">' + icon('target', 'sm') + ' Divide portions</button>' +
      '<button class="btn btn-sm" data-action="auto-plan">' + icon('spark', 'sm') + ' Fill due revisions</button>' +
      '</div></details>' +
      '<button class="btn btn-primary btn-sm" data-action="new-task" data-date="' + anchor + '">' + icon('plus', 'sm') + ' New task</button>' +
      '</div></div>';

    if (view === 'month') {
      html += '<div class="cal-weekdays">' + ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(function (n) { return '<span>' + n + '</span>'; }).join('') + '</div>';
      html += '<div class="month-grid">';
      for (let i = 0; i < count; i++) {
        const d = addDays(start, i), tasks = plannerTasksOn(d), dt = parseISO(d);
        const outside = dt.getMonth() !== dAnchor.getMonth();
        html += '<div class="cal-cell day-col ' + (d === t ? 'today' : '') + (outside ? ' outside' : '') + '" data-date="' + d + '" data-action="cal-open-day" data-id="' + d + '" role="button" tabindex="0" title="Open ' + fmtDate(d, { weekday: 'long', day: 'numeric', month: 'short' }) + '">' +
          '<div class="cal-cell-head"><span>' + dt.getDate() + '</span>' + (tasks.length ? '<small>' + tasks.length + '</small>' : '') + '</div>' +
          '<div class="cal-cell-tasks">' + tasks.slice(0, 3).map(function (x) {
            return '<div class="cal-mini ' + esc(x.type || 'study') + (x.status === 'done' ? ' done' : '') + '">' + esc(x.title.replace(/^(Class \/ reading|Write notes|Study|Questions|Portion):\s*/i, '')) + '</div>';
          }).join('') + (tasks.length > 3 ? '<div class="cal-more-count">+' + (tasks.length - 3) + ' more</div>' : '') + '</div></div>';
      }
      html += '</div>';
    } else if (view === 'week') {
      html += '<div class="week-grid cal-week">';
      for (let i = 0; i < 7; i++) {
        const d = addDays(start, i), tasks = plannerTasksOn(d), dt = parseISO(d);
        html += '<div class="day-col ' + (d === t ? 'today' : '') + '" data-date="' + d + '">' +
          '<div class="day-head day-link" data-action="cal-open-day" data-id="' + d + '" role="button" tabindex="0" title="Open day view"><div><div class="day-name">' + dt.toLocaleDateString('en-IN', { weekday: 'short' }) + '</div><div class="day-date">' + dt.getDate() + '</div></div>' + icon('arrow', 'sm') + '</div>' +
          plannerFlow(tasks) +
          '<div class="day-tasks">' + tasks.map(function (x) { return plannerCard(x, true); }).join('') + '</div>' +
          '<div class="day-foot"><span>' + tasks.length + ' task' + (tasks.length === 1 ? '' : 's') + '</span><span>' + fmtMin(sum(tasks.map(function (x) { return +x.minutes || 0; }))) + '</span></div></div>';
      }
      html += '</div>';
    } else {
      html += plannerAgenda(anchor);
    }

    const rangeTasks = state.tasks.filter(function (x) { return x.date >= statStart && x.date <= statEnd; });
    const planned = sum(rangeTasks.map(function (x) { return +x.minutes || 0; }));
    const completed = rangeTasks.filter(function (x) { return x.status === 'done'; }).length;
    const logged = sessionsBetween(statStart, statEnd);
    const days = dayDiff(statStart, statEnd) + 1;
    html += '<div class="grid g-4 mt-16">' +
      statCard('Planned ' + rangeName, statMinutes(planned)[0], statMinutes(planned)[1], rangeTasks.length + ' tasks in plan', 'calendar', '',
        { action: 'planner-filter', id: 'all' }) +
      statCard('Completed', String(completed), 'tasks', rangeTasks.length ? Math.round(completed / rangeTasks.length * 100) + '% of plan' : '—', 'check', 'green',
        { action: 'planner-filter', id: 'done' }) +
      statCard('Logged ' + rangeName, statMinutes(logged)[0], statMinutes(logged)[1], 'Actual study time', 'clock', 'accent',
        { view: 'analytics' }) +
      statCard('Daily target', String(state.profile.dailyGoalMinutes), 'min/day', '× ' + days + (days === 1 ? ' day = ' : ' days = ') + fmtMin((+state.profile.dailyGoalMinutes || 0) * days), 'target', 'amber',
        { view: 'settings' }) +
      '</div>';
    html += '<p class="tiny faint mt-16">Tick in order: <strong>Class → Notes → Study → Questions</strong>. Use <strong>Reset day</strong> or <strong>Reset month</strong> to clear the auto planner; completed tasks stay as history.</p>';
    return html;
  }

  function renderSyllabus() {
    const t = today();
    const papers = getPapers().filter(function (p) {
      const groupOk = ui.syllabusGroup === 'all' || !ui.syllabusGroup || p.group === ui.syllabusGroup;
      const paperOk = !ui.syllabusPaper || p.id === ui.syllabusPaper;
      return groupOk && paperOk;
    });
    const statuses = Object.keys(STATUS);

    let html = '<div class="filter-bar">' +
      '<div class="search-box">' + icon('target') + '<input id="syllabusSearch" type="search" placeholder="Search topics" value="' + esc(ui.syllabusSearch) + '" aria-label="Search topics"></div>' +
      '<select data-change="syllabus-status" aria-label="Status filter">' + [['all', 'All statuses']].concat(statuses.map(function (k) { return [k, STATUS[k].label]; })).map(function (o) {
        return '<option value="' + o[0] + '"' + (ui.syllabusStatus === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select>' +
      '<select data-change="syllabus-paper" aria-label="Paper filter"><option value="">All papers</option>' + getPapers().map(function (p) {
        return '<option value="' + p.id + '"' + (ui.syllabusPaper === p.id ? ' selected' : '') + '>' + esc(p.no + ' · ' + p.short) + '</option>';
      }).join('') + '</select>' +
      '<select data-change="syllabus-group" aria-label="Group filter">' + ttScopeList().map(function (g) {
        return '<option value="' + esc(g) + '"' + ((ui.syllabusGroup || 'all') === g ? ' selected' : '') + '>' + (g === 'all' ? 'All groups' : esc(g)) + '</option>';
      }).join('') + '</select>' +
      '<button class="btn btn-primary btn-sm" data-action="new-topic">' + icon('plus', 'sm') + ' Add topic</button></div>';

    if (!papers.length) {
      html += emptyState('No topics here', 'Change the filters or add a custom topic.',
        '<button class="btn btn-primary btn-sm mt-16" data-action="new-topic">' + icon('plus', 'sm') + ' Add topic</button>');
      return html;
    }

    papers.forEach(function (p) {
      const st = paperStats(p.id);
      const open = ui.openPapers[p.id] !== false;
      const sections = p.sections.map(function (s) {
        return { name: s.name, topics: p.topics.filter(function (x) { return x.section === s.name; }) };
      });
      p.topics.forEach(function (x) {
        if (!sections.some(function (s) { return s.name === x.section; })) sections.push({ name: x.section || 'Custom topics', topics: [x] });
      });
      html += '<section class="card paper-card" data-paper-card="' + p.id + '">' +
        '<div class="paper-head" data-action="toggle-paper" data-id="' + p.id + '" role="button" tabindex="0" title="Show or hide topics">' +
        '<div class="paper-icon">' + esc((p.no || '').replace(/^Paper\s*/i, '') || 'P') + '</div>' +
        '<div class="paper-info"><h3>' + esc(p.no + ' · ' + p.name) + '</h3><div class="tiny muted">' + esc(p.group) + ' · ' + st.done + '/' + st.total + ' topics complete</div></div>' +
        '<div class="paper-progress"><div class="between"><span>' + st.pct + '% covered</span><span>' + st.progress + ' in progress</span></div>' +
        '<div class="progress"><div class="progress-bar" style="width:' + st.pct + '%"></div></div></div>' +
        icon('arrow', 'chev' + (open ? ' open' : '')) + '</div>' +
        '<div class="paper-body' + (open ? '' : ' collapsed') + '">';

      sections.forEach(function (sec) {
        if (!sec.topics.length) return;
        html += '<div class="sub-head">' + esc(sec.name) + '</div>';
        sec.topics.forEach(function (x) {
          const pr = getProgress(x.id), pl = getPlan(x.id);
          const statusClass = STATUS[pr.status] ? pr.status : 'not-started';
          html += '<div class="topic-row" data-name="' + esc(x.name.toLowerCase()) + '" data-status="' + esc(statusClass) + '">' +
            '<button class="topic-status-btn ' + statusClass + '" data-action="cycle-status" data-id="' + x.id + '" title="' + esc(STATUS[statusClass].label) + ' · click to change">' + icon('check') + '</button>' +
            '<button class="topic-name" data-action="open-topic" data-id="' + x.id + '" title="Open topic details">' + esc(x.name) + '</button>' +
            '<span class="check-dots">' + CHECKS.map(function (c) {
              return '<button class="check-dot ' + (pl[c.key] ? 'done' : '') + '" data-action="toggle-checkpoint" data-id="' + x.id + '" data-key="' + c.key + '" title="' + esc(c.label) + (pl[c.key + 'Date'] ? ' · ' + fmtDate(pl[c.key + 'Date']) : '') + '">' + c.short + '</button>';
            }).join('') + '</span>' +
            '<span class="stars">' + [1, 2, 3, 4, 5].map(function (n) {
              return '<button class="star-btn ' + ((+pr.confidence || 0) >= n ? 'on' : '') + '" data-action="set-confidence" data-id="' + x.id + '" data-value="' + n + '" title="Confidence ' + n + '/5">' + icon('star') + '</button>';
            }).join('') + '</span>' +
            '<span class="topic-tools">' +
            '<button class="mini-btn" data-action="plan-topic" data-id="' + x.id + '" title="Plan class and notes">' + icon('calendar') + '</button>' +
            '<button class="mini-btn" data-action="plan-study" data-id="' + x.id + '" title="Plan study block">' + icon('target') + '</button>' +
            '<button class="mini-btn danger" data-action="delete-topic" data-id="' + x.id + '" title="Remove topic">' + icon('trash') + '</button>' +
            '</span></div>';
        });
      });
      html += '</div></section>';
    });

    html += '<p class="tiny faint mt-16">Tick <strong>C · N · S · Q</strong> in order. Click a topic name for notes and checkpoint dates, or use the calendar/target icons to add it to the Planner.</p>';
    return html;
  }

  function renderTaskDone() {
    const t = today();
    let tasks = state.tasks.slice();
    if (ui.taskFilter === 'today') tasks = tasks.filter(function (x) { return x.date === t; });
    if (ui.taskFilter === 'upcoming') tasks = tasks.filter(function (x) { return x.date >= t && x.status !== 'done'; });
    if (ui.taskFilter === 'done') tasks = tasks.filter(function (x) { return x.status === 'done'; });
    tasks.sort(function (a, b) {
      return (a.date || '').localeCompare(b.date || '') || stageRank(a.type) - stageRank(b.type) ||
        (a.time || '99:99').localeCompare(b.time || '99:99');
    });
    const doneToday = state.tasks.filter(function (x) { return x.date === t && x.status === 'done'; });
    const openToday = state.tasks.filter(function (x) { return x.date === t && x.status !== 'done'; });
    const logged = sessionsOn(t);
    const recent = state.sessions.slice().sort(function (a, b) { return (b.date + (b.id || '')).localeCompare(a.date + (a.id || '')); }).slice(0, 6);

    let html = '<div class="planner-toolbar">' +
      '<div class="segmented cal-modes">' + [['today', 'Today'], ['upcoming', 'Upcoming'], ['all', 'All'], ['done', 'Done']].map(function (f) {
        return '<button class="' + (ui.taskFilter === f[0] ? 'active' : '') + '" data-action="task-filter" data-id="' + f[0] + '">' + f[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="cal-actions">' +
      '<button class="btn btn-sm" data-view="planner">' + icon('calendar', 'sm') + ' Open calendar</button>' +
      '<button class="btn btn-primary btn-sm" data-action="new-task" data-date="' + t + '">' + icon('plus', 'sm') + ' New task</button>' +
      '</div></div>';

    html += '<div class="grid g-4">' +
      statCard('Open today', String(openToday.length), 'tasks', fmtMin(sum(openToday.map(function (x) { return +x.minutes || 0; }))) + ' planned', 'calendar', '',
        { action: 'task-filter', id: 'today' }) +
      statCard('Done today', String(doneToday.length), 'tasks', 'Keep the chain going', 'check', 'green',
        { action: 'task-filter', id: 'done' }) +
      statCard('Logged today', statMinutes(logged)[0], statMinutes(logged)[1], 'Manual study minutes', 'clock', 'accent',
        { view: 'analytics' }) +
      statCard('All tasks', String(state.tasks.length), 'total', 'Across your whole plan', 'note', 'amber',
        { action: 'task-filter', id: 'all' }) +
      '</div>';

    let groups = [];
    tasks.forEach(function (x) {
      const d = x.date || t;
      let g = groups.filter(function (y) { return y.date === d; })[0];
      if (!g) { g = { date: d, items: [] }; groups.push(g); }
      g.items.push(x);
    });
    html += '<div class="card card-pad mt-16"><div class="card-head"><div><h2>Tasks</h2><p>Tick in order: Class → Notes → Study → Questions</p></div>' +
      '<button class="btn btn-ghost btn-sm" data-action="task-filter" data-id="all">Show all ' + icon('arrow', 'sm') + '</button></div>';
    if (!groups.length) {
      html += emptyState('No tasks here', 'Switch filters or add a new task.',
        '<button class="btn btn-primary btn-sm mt-16" data-action="new-task" data-date="' + t + '">' + icon('plus', 'sm') + ' Add task</button>');
    } else {
      html += groups.map(function (g) {
        const dt = parseISO(g.date);
        return '<section class="done-group"><button class="done-group-head" data-action="cal-open-day" data-id="' + g.date + '">' +
          '<strong>' + (g.date === t ? 'Today · ' : '') + fmtDate(g.date, { weekday: 'short', day: 'numeric', month: 'short' }) + '</strong>' +
          '<span>' + g.items.length + ' task' + (g.items.length === 1 ? '' : 's') + '</span></button>' +
          '<div class="done-list">' + g.items.map(function (x) {
            const locked = x.status !== 'done' && !stagePrereqsMet(x);
            return '<div class="done-row ' + (x.status === 'done' ? 'done' : '') + '">' +
              '<button class="done-check ' + (x.status === 'done' ? 'done' : '') + (locked ? ' locked' : '') + '" data-action="toggle-task" data-id="' + x.id + '" title="' + (locked ? 'Finish earlier stages first' : 'Mark done') + '">' + icon('check', 'sm') + '</button>' +
              '<div class="done-main"><button class="done-title" data-action="edit-task" data-id="' + x.id + '">' + esc(x.title) + '</button>' +
              '<div class="tiny muted">' + (TASK_TYPES[x.type] ? TASK_TYPES[x.type].label : 'Task') + ' · ' + fmtMin(x.minutes) + (x.time ? ' · ' + esc(x.time) : '') + '</div></div>' +
              '<button class="move-next" data-action="task-next-day" data-id="' + x.id + '" title="Move to next day">' + icon('right', 'sm') + '</button>' +
              '</div>';
          }).join('') + '</div></section>';
      }).join('');
    }
    html += '</div>';

    html += '<div class="grid g-2 mt-16">' +
      '<div class="card card-pad"><div class="card-head"><div><h2>Log study minutes</h2><p>No timer needed — just record what you did.</p></div></div>' +
      '<form id="sessionForm" data-form="session"><div class="session-form">' +
      '<label class="field"><span>Date</span><input type="date" name="date" value="' + t + '" required></label>' +
      '<label class="field"><span>Minutes</span><input type="number" name="minutes" min="1" max="1440" value="60" required></label>' +
      '<label class="field full"><span>Paper</span><select name="paperId" id="sessionPaper" data-change="session-paper">' + paperOptions('', true, true) + '</select></label>' +
      '<label class="field full"><span>Topic</span><select name="topicId" id="sessionTopic"><option value="">No specific topic</option></select></label>' +
      '<label class="field full"><span>Note (optional)</span><input type="text" name="note" placeholder="What did you cover?"></label>' +
      '</div><button class="btn btn-primary" type="submit" style="width:100%">' + icon('plus') + ' Log minutes</button></form></div>' +
      '<div class="card card-pad"><div class="card-head"><div><h2>Recent sessions</h2><p>Today: ' + fmtMin(logged) + '</p></div>' +
      '<button class="btn btn-ghost btn-sm" data-view="analytics">Analytics ' + icon('arrow', 'sm') + '</button></div>' +
      (recent.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>Date</th><th>Paper / topic</th><th>Time</th><th></th></tr></thead><tbody>' +
        recent.map(function (s) {
          return '<tr><td>' + fmtDate(s.date) + '</td><td><strong>' + esc(paperLabel(s.paperId)) + '</strong><div class="tiny muted">' + esc(topicLabel(s.topicId) || s.note || '—') + '</div></td>' +
            '<td class="strong">' + fmtMin(s.minutes) + '</td><td><button class="mini-btn danger" data-action="delete-session" data-id="' + s.id + '">' + icon('trash') + '</button></td></tr>';
        }).join('') + '</tbody></table></div>' : emptyState('No sessions yet', 'Log study minutes whenever you finish a block.')) +
      '</div></div>';
    return html;
  }

  function mockPct(m) {
    return clamp(Math.round((+m.score || 0) / (+m.max || 100) * 100), 0, 100);
  }
  function renderMocks() {
    const all = state.mocks.slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
    let list = all;
    if (ui.mockPaper !== 'all') list = list.filter(function (m) { return m.paperId === ui.mockPaper; });
    const pcts = list.map(mockPct);
    const avg = pcts.length ? Math.round(sum(pcts) / pcts.length) : 0;
    const best = pcts.length ? Math.max.apply(null, pcts) : 0;
    const recent = pcts.slice(-3), older = pcts.slice(-6, -3);
    const improvement = recent.length && older.length ? Math.round(sum(recent) / recent.length - sum(older) / older.length) : 0;

    let html = '<div class="planner-toolbar"><div><h2 style="margin:0;font-size:17px">Mock test tracker</h2><p class="muted small" style="margin:3px 0 0">Track scores, spot weak papers and measure improvement.</p></div>' +
      '<div class="row wrap"><select id="mockPaper" data-change="mock-paper" style="width:auto;min-width:190px">' + paperOptions(ui.mockPaper, true, true) + '</select>' +
      '<button class="btn btn-primary btn-sm" data-action="new-mock">' + icon('plus', 'sm') + ' Add mock result</button></div></div>';

    html += '<div class="grid g-4">' +
      statCard('Tests taken', String(list.length), 'attempts', ui.mockPaper === 'all' ? 'All papers' : esc(paperLabel(ui.mockPaper)), 'flask', '',
        { action: 'scroll-to', id: 'mockAttempts' }) +
      statCard('Average score', String(avg), '%', 'Across selected tests', 'target', 'accent',
        { action: 'scroll-to', id: 'mockTrend' }) +
      statCard('Best score', String(best), '%', 'Your personal best here', 'star', 'amber',
        { action: 'scroll-to', id: 'mockPaperPerf' }) +
      statCard('Recent trend', (improvement > 0 ? '+' : '') + improvement, 'pts', 'Last 3 vs previous 3', 'chart', improvement >= 0 ? 'green' : 'amber',
        { action: 'scroll-to', id: 'mockTrend' }) +
      '</div>';

    html += '<div id="mockTrend" class="card card-pad mt-16"><div class="card-head"><div><h2>Score trend</h2><p>Percentage scored, chronological order</p></div></div>' +
      lineChart(list.map(function (m) { return { label: fmtDate(m.date) + ' · ' + paperLabel(m.paperId), value: mockPct(m) }; }), 'mockGradient') + '</div>';

    html += '<div class="grid g-2 mt-16"><div id="mockPaperPerf" class="card card-pad"><div class="card-head"><div><h2>Paper-wise performance</h2><p>Average across attempts</p></div></div>';
    const byPaper = getPapers().concat([{ id: 'general', short: 'General / Other' }]).map(function (p) {
      const arr = state.mocks.filter(function (m) { return m.paperId === p.id; });
      return { p: p, n: arr.length, avg: arr.length ? Math.round(sum(arr.map(mockPct)) / arr.length) : 0, last: arr.length ? mockPct(arr[arr.length - 1]) : 0 };
    }).filter(function (x) { return x.n > 0; }).sort(function (a, b) { return a.avg - b.avg; });
    html += byPaper.length ? byPaper.map(function (x) {
      return '<div style="margin-bottom:14px"><div class="between" style="font-size:12px;margin-bottom:5px"><span>' + esc(x.p.short) + ' <span class="faint">(' + x.n + ')</span></span><span class="score-pill ' + (x.avg >= 60 ? 'good' : x.avg >= 40 ? 'avg' : 'low') + '">' + x.avg + '% <span class="faint tiny" style="font-weight:500">last ' + x.last + '%</span></span></div>' +
        '<div class="progress"><div class="progress-bar ' + (x.avg >= 60 ? 'green' : x.avg >= 40 ? 'amber' : '') + '" style="width:' + x.avg + '%"></div></div></div>';
    }).join('') : emptyState('No mock data', 'Add your first mock result to see paper-level analysis.');
    html += '</div>';
    html += '<div class="card card-pad"><div class="card-head"><div><h2>Exam readiness checklist</h2><p>Based on your recorded attempts</p></div></div>' +
      [['Score 50%+ in every paper', byPaper.filter(function (x) { return x.avg >= 50; }).length + '/' + byPaper.length],
       ['At least 3 mocks per paper', byPaper.filter(function (x) { return x.n >= 3; }).length + '/' + byPaper.length],
       ['Improvement in last 3 attempts', (improvement > 0 ? 'Yes' : 'Not yet')]].map(function (item) {
        return '<div class="between" style="padding:11px 0;border-bottom:1px solid var(--border);font-size:12.5px"><span>' + item[0] + '</span><strong>' + item[1] + '</strong></div>';
      }).join('') +
      '<p class="tiny muted mt-16">ICAI passes require 40% in each paper and 50% aggregate (per group). Aim higher in mocks to build a safety margin.</p></div></div>';

    html += '<div id="mockAttempts" class="card card-pad mt-16"><div class="card-head"><div><h2>All attempts</h2><p>' + list.length + ' result(s)</p></div></div>' +
      (list.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>Date</th><th>Mock / paper</th><th>Score</th><th>Accuracy</th><th>Notes</th><th></th></tr></thead><tbody>' +
        list.slice().reverse().map(function (m) {
          const totalQ = (+m.correct || 0) + (+m.wrong || 0) + (+m.skipped || 0);
          const acc = totalQ ? Math.round(m.correct / totalQ * 100) + '%' : '—';
          const p = mockPct(m);
          return '<tr><td>' + fmtDate(m.date) + '</td><td><strong>' + esc(m.title || 'Mock test') + '</strong><div class="tiny muted">' + esc(paperLabel(m.paperId)) + '</div></td>' +
            '<td><span class="score-pill ' + (p >= 60 ? 'good' : p >= 40 ? 'avg' : 'low') + '">' + esc(m.score) + '/' + esc(m.max || 100) + ' (' + p + '%)</span></td><td>' + acc + '</td>' +
            '<td class="tiny muted">' + esc(m.note || '—') + '</td><td><button class="mini-btn" data-action="edit-mock" data-id="' + m.id + '">' + icon('edit') + '</button>' +
            '<button class="mini-btn danger" data-action="delete-mock" data-id="' + m.id + '">' + icon('trash') + '</button></td></tr>';
        }).join('') + '</tbody></table></div>' : emptyState('No attempts recorded', 'Log a mock test to start tracking your scores.')) + '</div>';
    return html;
  }

  function renderAnalytics() {
    const t = today(), start30 = addDays(t, -29);
    const last30 = state.sessions.filter(function (s) { return s.date >= start30 && s.date <= t; });
    const totalMin = sum(last30.map(function (s) { return +s.minutes || 0; }));
    const activeDays = Object.keys(last30.reduce(function (a, s) { a[s.date] = 1; return a; }, {})).length;
    const consistency = Math.round(activeDays / 30 * 100);
    const bars = [];
    for (let i = 29; i >= 0; i--) {
      const d = addDays(t, -i);
      bars.push({ label: parseISO(d).getDate() % 5 === 0 || i === 0 ? String(parseISO(d).getDate()) : '', value: sessionsOn(d), cls: '' });
    }
    const colors = ['var(--primary)', 'var(--accent)', 'var(--amber)', 'var(--blue)', 'var(--green)', 'var(--red)'];
    const dist = getPapers().map(function (p, i) {
      return { label: p.short, value: sum(last30.filter(function (s) { return s.paperId === p.id; }).map(function (s) { return +s.minutes || 0; })), color: colors[i % colors.length] };
    }).concat([{ label: 'General / Other', value: sum(last30.filter(function (s) { return !s.paperId || s.paperId === 'general'; }).map(function (s) { return +s.minutes || 0; })), color: colors[5] }]).filter(function (x) { return x.value > 0; });

    let html = '<div class="planner-toolbar"><div><h2 style="margin:0;font-size:17px">Analytics</h2><p class="muted small" style="margin:3px 0 0">Last 30 days of study activity · ' + fmtDate(start30) + ' – ' + fmtDate(t) + '</p></div>' +
      '<button class="btn btn-sm" data-action="export-csv">' + icon('download', 'sm') + ' Export CSV</button></div>';
    html += '<div class="grid g-4">' +
      statCard('Total study time', statMinutes(totalMin)[0], statMinutes(totalMin)[1], 'In the last 30 days', 'clock', 'accent',
        { action: 'scroll-to', id: 'studyChart' }) +
      statCard('Daily average', String(Math.round(totalMin / 30)), 'min/day', 'Across all 30 days', 'chart', '',
        { action: 'scroll-to', id: 'studyChart' }) +
      statCard('Consistency', String(consistency), '%', activeDays + ' active days', 'fire', 'amber',
        { action: 'scroll-to', id: 'consistencyPanel' }) +
      statCard('Longest streak', String(longestStreak(last30)), 'days', 'In this period', 'target', 'green',
        { action: 'scroll-to', id: 'consistencyPanel' }) +
      '</div>';
    html += '<div id="studyChart" class="card card-pad mt-16"><div class="card-head"><div><h2>Daily study minutes</h2><p>Dashed line = daily goal (' + state.profile.dailyGoalMinutes + ' min)</p></div></div>' +
      barChart(bars, { target: +state.profile.dailyGoalMinutes || 0, labels: true, labelEvery: 5 }) + '</div>';
    html += '<div class="grid g-2 mt-16">' +
      '<div class="card card-pad"><div class="card-head"><div><h2>Time by paper</h2><p>Where your effort went</p></div></div>' +
      (dist.length ? donutChart(dist, fmtMin(totalMin), 'total studied') : emptyState('No data yet', 'Log study sessions to see the split.')) + '</div>' +
      '<div id="consistencyPanel" class="card card-pad"><div class="card-head"><div><h2>Long-term consistency</h2><p>Last 26 weeks</p></div></div>' + heatmapHTML(26) + '</div></div>';
    html += '<div class="card card-pad mt-16"><div class="card-head"><div><h2>Syllabus vs effort</h2><p>Completion compared with time invested</p></div></div>' +
      '<div class="table-wrap"><table class="data"><thead><tr><th>Paper</th><th>Study time</th><th>Topics done</th><th>Coverage</th><th></th></tr></thead><tbody>' +
      getPapers().map(function (p) {
        const st = paperStats(p.id);
        const mins = sum(last30.filter(function (s) { return s.paperId === p.id; }).map(function (s) { return +s.minutes || 0; }));
        return '<tr><td><strong>' + esc(p.no + ' · ' + p.name) + '</strong><div class="tiny muted">' + esc(p.group) + '</div></td><td>' + fmtMin(mins) + '</td><td>' + st.done + ' / ' + st.total + '</td>' +
          '<td style="min-width:130px"><div class="progress"><div class="progress-bar" style="width:' + st.pct + '%"></div></div></td><td class="strong">' + st.pct + '%</td></tr>';
      }).join('') + '</tbody></table></div></div>';
    return html;
  }
  function longestStreak(sessions) {
    const days = Object.keys(sessions.reduce(function (a, s) { a[s.date] = 1; return a; }, {})).sort();
    let best = 0, cur = 0, prev = null;
    days.forEach(function (d) {
      cur = prev && dayDiff(prev, d) === 1 ? cur + 1 : 1;
      best = Math.max(best, cur); prev = d;
    });
    return best;
  }

  /* ---------- auth / cloud ---------- */
  function showAuthScreen(show) {
    const el = document.getElementById('authScreen');
    if (el) el.style.display = show ? 'flex' : 'none';
    if (show) document.documentElement.classList.add('auth-pending');
    else document.documentElement.classList.remove('auth-pending');
  }
  function setAuthMode(mode) {
    cloud.authMode = mode;
    const isSignup = mode === 'signup';
    $('#authTitle').textContent = isSignup ? 'Create account' : 'Sign in';
    $('#authSubtitle').textContent = isSignup ? 'Set up your account to sync your planner.' : 'Access your study planner';
    const submit = $('#authSubmit');
    const submitLabel = submit ? submit.querySelector('span') : null;
    if (submitLabel) submitLabel.textContent = isSignup ? 'Create account' : 'Sign in';
    else if (submit) submit.textContent = isSignup ? 'Create account' : 'Sign in';
    $('#authSwitchText').textContent = isSignup ? 'Already have an account?' : 'New to CA Compass?';
    $('#authSwitchBtn').textContent = isSignup ? 'Sign in' : 'Create account';
    $('#authNameWrap').style.display = isSignup ? '' : 'none';
    $('#authPassword').autocomplete = isSignup ? 'new-password' : 'current-password';
    $('#authError').style.display = 'none';
    $('#authError').textContent = '';
  }
  function showAuthError(msg) {
    const el = $('#authError');
    el.textContent = msg || 'Something went wrong.';
    el.style.display = msg ? '' : 'none';
  }
  async function handleAuthSubmit(e) {
    e.preventDefault();
    if (!window.CA_CLOUD || !window.CA_CLOUD.enabled()) return;
    const email = $('#authEmail').value.trim();
    const pass = $('#authPassword').value;
    const name = $('#authName').value.trim();
    const btn = $('#authSubmit');
    btn.disabled = true;
    showAuthError('');
    showLoading(cloud.authMode === 'signup' ? 'Creating your account...' : 'Signing you in...');
    try {
      if (cloud.authMode === 'signup') {
        await window.CA_CLOUD.signUp(email, pass, name);
        hideLoading();
        toast('Account created. You are signed in.');
      } else {
        await window.CA_CLOUD.signIn(email, pass);
        hideLoading();
        toast('Welcome back!');
      }
    } catch (err) {
      hideLoading();
      showAuthError(window.CA_CLOUD.errMsg(err));
    } finally {
      btn.disabled = false;
      hideLoading();
    }
  }
  async function handleLogout() {
    if (!window.CA_CLOUD) return;
    const ok = await confirmDialog({ title: 'Sign out?', message: 'You will be signed out of CA Compass on this device. Your cloud data will remain safe.', okText: 'Sign out', cancelText: 'Stay signed in', tone: 'danger' });
    if (!ok) return;
    showLoading('Signing you out...');
    try {
      await window.CA_CLOUD.signOut();
      hideLoading();
      toast('Signed out.');
    } catch (err) {
      hideLoading();
      toast(window.CA_CLOUD.errMsg(err), 'error');
    }
  }
  function syncAuthState() {
    if (!window.CA_CLOUD || !window.CA_CLOUD.enabled()) {
      cloud.enabled = false; cloud.user = null; cloud.role = 'user'; cloud.profile = null;
      showAuthScreen(false);
      setSaveStatus('Saved on this device');
      return;
    }
    cloud.enabled = true;
    cloud.user = window.CA_CLOUD.user();
    cloud.role = window.CA_CLOUD.role();
    cloud.profile = window.CA_CLOUD.profile();
    showAuthScreen(!cloud.user);
    if (cloud.user) {
      setSaveStatus('Signed in · cloud sync active');
    } else {
      setSaveStatus('Sign in to sync');
      // restore normal login copy if we showed a temporary loading message
      if ($('#authSubtitle') && $('#authSubtitle').textContent === 'Checking your sign-in...') {
        setAuthMode(cloud.authMode || 'login');
      }
    }
  }
  async function loadCloudStateAndRender() {
    if (!window.CA_CLOUD || !window.CA_CLOUD.enabled() || !window.CA_CLOUD.user()) return;
    try {
      const remote = await window.CA_CLOUD.loadState();
      if (remote) {
        state = normalizeState(remote);
        try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
        setSaveStatus('Loaded from cloud');
      } else {
        await window.CA_CLOUD.saveState(state, { immediate: true, force: true });
        setSaveStatus('Local data uploaded to cloud');
      }
      if (cloud.unsub) cloud.unsub();
      cloud.unsub = window.CA_CLOUD.subscribeState(function (remoteState) {
        state = normalizeState(remoteState);
        try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
        renderAll();
        setSaveStatus('Synced from cloud');
      });
    } catch (err) {
      console.warn('Cloud load failed', err);
      setSaveStatus('Cloud load failed — using local data');
      toast('Cloud load failed. Using local data.', 'error');
    }
    renderAll();
  }

  /* ---------- admin ---------- */
  async function renderAdminAsync() {
    const host = document.getElementById('adminUsersHost');
    if (!host) return;
    if (!window.CA_CLOUD || !window.CA_CLOUD.enabled() || !cloud.user) {
      host.innerHTML = '<div class="empty">' + icon('settings') + '<strong>Cloud not enabled</strong><p>Enable Firebase in firebase-config.js to manage users and roles.</p></div>';
      return;
    }
    host.innerHTML = '<div class="muted">Loading users...</div>';
    try {
      const users = await window.CA_CLOUD.listUsers();
      if (!users.length) { host.innerHTML = '<div class="empty"><strong>No users found</strong><p>Users appear here after they sign up.</p></div>'; return; }
      const isAdmin = cloud.role === 'admin';
      host.innerHTML = '<div style="overflow:auto"><table class="admin-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>UID</th>' + (isAdmin ? '<th>Change role</th>' : '') + '</tr></thead><tbody>' +
        users.map(function (u) {
          const role = u.role || 'user';
          const roleCell = isAdmin
            ? '<select class="role-select" data-action="set-role" data-id="' + esc(u.uid || '') + '">' +
              ['user','supervisor','admin'].map(function (r) { return '<option value="' + r + '"' + (role===r?' selected':'') + '>' + r + '</option>'; }).join('') +
              '</select>'
            : '<span class="pill-role ' + esc(role) + '">' + esc(role) + '</span>';
          return '<tr><td>' + esc(u.name || '—') + '</td><td>' + esc(u.email || '—') + '</td><td><span class="pill-role ' + esc(role) + '">' + esc(role) + '</span></td><td class="tiny muted">' + esc(u.uid || '') + '</td>' + (isAdmin ? '<td>' + roleCell + '</td>' : '') + '</tr>';
        }).join('') + '</tbody></table></div>' +
        '<p class="tiny muted" style="margin-top:10px">' + (isAdmin ? 'Admins can change roles. New users default to <strong>user</strong>.' : 'Supervisor view is read-only. Ask an admin to change roles.') + '</p>';
    } catch (err) {
      host.innerHTML = '<div class="auth-error">Could not load users: ' + esc(window.CA_CLOUD.errMsg(err)) + '</div>';
    }
  }
  function renderAdmin() {
    if (!cloud.enabled) {
      return '<div class="card card-pad"><div class="empty">' + icon('settings') + '<strong>Cloud mode is off</strong><p>Enable Firebase in <code>firebase-config.js</code>, then sign in as an admin to manage users.</p></div></div>';
    }
    if (!cloud.user) {
      return '<div class="card card-pad"><div class="empty">' + icon('settings') + '<strong>Sign in required</strong><p>Sign in to manage users and roles.</p></div></div>';
    }
    if (!(cloud.role === 'admin' || cloud.role === 'supervisor')) {
      return '<div class="card card-pad"><div class="empty">' + icon('settings') + '<strong>Access denied</strong><p>Only admin and supervisor can view this page.</p></div></div>';
    }
    setTimeout(renderAdminAsync, 0);
    return '<div class="card card-pad"><div class="card-head"><div><h2>Users & roles</h2><p>Admin, supervisor and user accounts for this app.</p></div><button class="btn btn-sm" data-action="refresh-admin">' + icon('reset','sm') + ' Refresh</button></div>' +
      '<div class="cloud-banner"><span><strong>Signed in as:</strong> ' + esc((cloud.profile && cloud.profile.name) || cloud.user.email || '') + ' (' + esc(cloud.role) + ')</span><span class="tiny">Data is stored in Firebase Firestore cloud.</span></div>' +
      '<div id="adminUsersHost"></div></div>' +
      '<div class="card card-pad" style="margin-top:16px"><div class="card-head"><div><h2>Role guide</h2><p>What each role is for.</p></div></div>' +
      '<table class="admin-table"><thead><tr><th>Role</th><th>Access</th></tr></thead><tbody>' +
      '<tr><td><span class="pill-role admin">admin</span></td><td>Full access. Can view users and change roles.</td></tr>' +
      '<tr><td><span class="pill-role supervisor">supervisor</span></td><td>Can sign in and view users list (read-only). Can use the planner.</td></tr>' +
      '<tr><td><span class="pill-role user">user</span></td><td>Can sign in and use their own planner data.</td></tr>' +
      '</tbody></table></div>';
  }

  function renderSettings() {
    const p = state.profile, s = state.settings;
    let html = '<div class="grid g-2">';
    html += '<div class="card setting-group"><h3>Profile & exam</h3><p>Used for your countdown and progress summaries.</p>' +
      '<form id="profileForm" data-form="profile">' +
      '<label class="field"><span>Your name</span><input type="text" name="name" value="' + esc(p.name) + '" placeholder="e.g. Afeef"></label>' +
      '<div class="form-row"><label class="field"><span>CA level</span><select name="level">' + Object.keys(SYLLABUS).map(function (k) {
        return '<option value="' + k + '"' + (p.level === k ? ' selected' : '') + '>' + SYLLABUS[k].label + '</option>';
      }).join('') + '</select></label>' +
      '<label class="field"><span>Exam attempt</span><input type="text" name="attempt" value="' + esc(p.attempt) + '" placeholder="e.g. May 2027"></label></div>' +
      '<div class="form-row"><label class="field"><span>Exam date</span><input type="date" name="examDate" value="' + esc(p.examDate) + '"></label>' +
      '<label class="field"><span>Daily study goal (minutes)</span><input type="number" name="dailyGoalMinutes" min="15" max="1440" step="15" value="' + esc(p.dailyGoalMinutes) + '"></label></div>' +
      '<label class="field"><span>Subjects per day</span><input type="number" name="subjectsPerDay" min="1" max="6" value="' + (+p.subjectsPerDay || 3) + '"></label>' +
      '<button class="btn btn-primary" type="submit">Save profile</button></form></div>';

    html += '<div class="card setting-group"><h3>Timetable setup</h3><p>Set your CA level in the profile above, then choose the papers to plan. Set it once — the sidebar stays clean.</p>' +
      '<div class="tiny muted">Current level: <strong>' + esc(SYLLABUS[p.level] ? SYLLABUS[p.level].label : 'Not set') + '</strong></div>' +
      '<div class="side-groups mt-16">' + ttScopeList().map(function (g) {
        return '<button class="side-group ' + ((state.ttScope || 'all') === g ? 'active' : '') + '" data-action="tt-group" data-id="' + esc(g) + '">' +
          (g === 'all' ? 'All papers' : esc(g)) + '</button>';
      }).join('') + '</div>' +
      '<div class="setting-actions mt-16">' +
      '<button class="btn btn-primary" data-action="tt-regenerate">Rebuild timetable</button>' +
      '<button class="btn" data-action="tt-reset-day" data-id="' + today() + '">Reset today</button>' +
      '<button class="btn" data-action="tt-reset-month" data-id="' + today().slice(0, 7) + '">Reset this month</button>' +
      '<button class="btn" data-view="planner">Open planner</button></div></div>';

    html += '<div class="card setting-group"><h3>Cloud account & sync</h3><p>Cloud mode uses Firebase Authentication (email login) and Firestore (cloud database) for realtime access from anywhere. Google Drive is not used as a database.</p>' +
      (cloud.enabled
        ? ('<div class="cloud-banner ' + (cloud.user ? '' : 'warn') + '"><span>' + (cloud.user ? ('<strong>Signed in:</strong> ' + esc((cloud.profile && cloud.profile.name) || cloud.user.email || '') + ' · <span class="pill-role ' + esc(cloud.role) + '">' + esc(cloud.role) + '</span>') : '<strong>Not signed in.</strong> Sign in to sync this device.') + '</span></div>' +
          '<div class="setting-actions">' + (cloud.user ? '<button class="btn" id="settingsLogoutBtn" data-action="logout-cloud">Logout</button><button class="btn" data-action="sync-now">Sync now</button>' : '<button class="btn btn-primary" data-action="open-login">Sign in</button>') + '</div>')
        : '<div class="cloud-banner warn"><span><strong>Cloud is not configured.</strong> Fill <code>firebase-config.js</code> and set <code>enabled: true</code>, then reload.</span></div>') +
      '<p class="tiny muted mt-16">After enabling cloud, host this folder on GitHub Pages for a real web app URL. Any code change pushed to GitHub can be deployed automatically by Pages.</p></div>';

    html += '<div class="card setting-group"><h3>Appearance</h3><p>Choose how CA Compass looks on this device.</p>' +
      '<form id="settingsForm" data-form="settings">' +
      '<label class="field"><span>Theme</span><select name="theme"><option value="light"' + (s.theme === 'light' ? ' selected' : '') + '>Light</option><option value="dark"' + (s.theme === 'dark' ? ' selected' : '') + '>Dark</option></select></label>' +
      '<button class="btn btn-primary mt-16" type="submit">Save appearance</button></form></div></div>';

    html += '<div class="card setting-group"><h3>Daily routine & timetable</h3><p>These times build the full-day timetable. Sleep time before wake-up means next morning.</p>' +
      '<form id="routineForm" data-form="routine">' +
      '<div class="form-row"><label class="field"><span>Wake-up time</span><input type="time" name="wakeTime" value="' + esc(s.wakeTime) + '"></label>' +
      '<label class="field"><span>Sleep time</span><input type="time" name="sleepTime" value="' + esc(s.sleepTime) + '"></label></div>' +
      '<div class="form-row"><label class="field"><span>Breakfast time</span><input type="time" name="breakfastTime" value="' + esc(s.breakfastTime) + '"></label>' +
      '<label class="field"><span>Breakfast (minutes)</span><input type="number" name="breakfastMin" min="5" max="180" value="' + esc(s.breakfastMin) + '"></label></div>' +
      '<div class="form-row"><label class="field"><span>Lunch time</span><input type="time" name="lunchTime" value="' + esc(s.lunchTime) + '"></label>' +
      '<label class="field"><span>Lunch (minutes)</span><input type="number" name="lunchMin" min="5" max="180" value="' + esc(s.lunchMin) + '"></label></div>' +
      '<div class="form-row"><label class="field"><span>Dinner time</span><input type="time" name="dinnerTime" value="' + esc(s.dinnerTime) + '"></label>' +
      '<label class="field"><span>Dinner (minutes)</span><input type="number" name="dinnerMin" min="5" max="180" value="' + esc(s.dinnerMin) + '"></label></div>' +
      '<div class="form-row"><label class="field"><span>Leisure time</span><input type="time" name="leisureTime" value="' + esc(s.leisureTime || '21:00') + '"></label>' +
      '<label class="field"><span>Leisure (minutes)</span><input type="number" name="leisureMin" min="0" max="360" value="' + esc(s.leisureMin) + '"></label></div>' +
      '<div class="form-row"><label class="field"><span>Study block (minutes)</span><input type="number" name="blockMin" min="15" max="240" step="5" value="' + esc(s.blockMin) + '"></label>' +
      '<label class="field"><span>Break between blocks (minutes)</span><input type="number" name="breakMin" min="5" max="90" value="' + esc(s.breakMin) + '"></label></div>' +
      '<button class="btn btn-primary" type="submit">Save routine</button>' +
      (Object.keys(state.timetable).length ? ' <button class="btn btn-sm" type="button" data-action="tt-regenerate">Rebuild timetable now</button>' : '') +
      '</form></div>';

    html += '<div class="grid g-2">';
    html += '<div class="card setting-group"><h3>Your data</h3><p>Everything is stored locally in this browser. Export regularly as a backup.</p>' +
      '<div class="setting-actions">' +
      '<button class="btn" data-action="export-json">' + icon('download') + ' Export backup (.json)</button>' +
      '<button class="btn" data-action="import-json">' + icon('upload') + ' Import backup</button>' +
      '<input type="file" id="importFile" accept="application/json,.json" hidden>' +
      '<button class="btn" data-action="load-demo">' + icon('spark') + ' Load demo data</button>' +
      '<button class="btn btn-danger" data-action="clear-data">' + icon('trash') + ' Clear all data</button>' +
      '</div><div class="tiny muted mt-16">' + state.tasks.length + ' tasks · ' + state.sessions.length + ' sessions · ' + state.mocks.length + ' mocks · ' + Object.keys(state.progress).length + ' topic updates</div></div>';

    html += '<div class="card setting-group"><h3>About the syllabus</h3><p>Paper structure follows ICAI’s current scheme of education and training.</p>' +
      '<ul class="small muted" style="padding-left:18px;margin:0">' +
      '<li>Foundation: 4 papers · Accounting, Business Laws, Quantitative Aptitude, Business Economics</li>' +
      '<li>Intermediate: 6 papers in two groups · includes Taxation (Income-tax + GST)</li>' +
      '<li>Final: 6 papers in two groups · includes Integrated Business Solutions (open book)</li>' +
      '</ul><p class="tiny faint mt-16">Chapter lists are a practical planning guide, not a substitute for the official ICAI syllabus and study material. Always check amendments and RTPs for your attempt.</p>' +
      '<a class="btn btn-sm mt-16" href="https://www.icai.org/post/new-scheme-of-education-and-training" target="_blank" rel="noopener">ICAI new scheme ' + icon('arrow', 'sm') + '</a></div></div>';
    return html;
  }

  /* ---------- render orchestration ---------- */
  const META = {
    dashboard: ['Dashboard', 'Your preparation at a glance'],
    planner: ['Planner', 'Calendar, timetable and task blocks in one place'],
    tasks: ['Task Done', 'Tick your study work, one stage at a time'],
    syllabus: ['Syllabus & Topics', 'Track every chapter to exam-ready'],
    mocks: ['Mock Tests', 'Practise, measure, improve'],
    analytics: ['Analytics', 'See where your hours really go'],
    admin: ['Users & Roles', 'Manage admin, supervisor and user access'],
    settings: ['Settings', 'Make the app yours']
  };
  function prettyNameFromEmail(email) {
    const local = String(email || '').split('@')[0] || '';
    let part = local.split(/[._+\-]/).filter(Boolean)[0] || local;
    part = part.replace(/\d+$/g, '').replace(/[^a-zA-Z]/g, '') || part.replace(/\d+$/g, '') || 'User';
    return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
  }
  function firstName() {
    const n = (cloud.profile && cloud.profile.name) || (cloud.user && (cloud.user.displayName || '')) || (state.profile && state.profile.name) || '';
    const clean = String(n).trim();
    if (clean) return clean.split(/\s+/)[0];
    const email = (cloud.user && cloud.user.email) || '';
    if (email) return prettyNameFromEmail(email);
    return 'there';
  }
  function greetingText() {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }

  function renderAll() {
    const meta = META[ui.view] || META.dashboard;
    if (ui.view === 'dashboard') {
      $('#pageTitle').textContent = greetingText() + ', ' + firstName();
      $('#pageSubtitle').textContent = "Here's your study overview for today.";
    } else {
      $('#pageTitle').textContent = meta[0];
      $('#pageSubtitle').textContent = meta[1];
    }
    $('#todayLabel').textContent = fmtDate(today(), { weekday: 'short', day: 'numeric', month: 'short' });
    $('#themeBtn').innerHTML = icon(state.settings.theme === 'dark' ? 'sun' : 'moon');
    document.documentElement.setAttribute('data-theme', state.settings.theme === 'dark' ? 'dark' : 'light');
    const gm = sessionsOn(today()), goal = +state.profile.dailyGoalMinutes || 180;
    $('#sideGoalPct').textContent = Math.round(clamp(gm / goal * 100, 0, 100)) + '%';
    $('#sideGoalBar').style.width = clamp(gm / goal * 100, 0, 100) + '%';
    $('#sideGoalText').textContent = fmtMin(gm) + ' of ' + fmtMin(goal) + ' today';
    if (ui.view === 'admin' && !(cloud.enabled && cloud.user && (cloud.role === 'admin' || cloud.role === 'supervisor'))) ui.view = 'dashboard';
    $$('.nav-item').forEach(function (b) { b.classList.toggle('active', b.dataset.view === ui.view); });
    const adminNav = document.getElementById('adminNav');
    if (adminNav) adminNav.style.display = (cloud.enabled && cloud.user && (cloud.role === 'admin' || cloud.role === 'supervisor')) ? '' : 'none';
    const userMenuWrap = document.getElementById('userMenuWrap');
    if (userMenuWrap) {
      const signedIn = !!(cloud.enabled && cloud.user);
      userMenuWrap.style.display = signedIn ? '' : 'none';
      const fullName = (cloud.profile && cloud.profile.name) || (cloud.user && (cloud.user.displayName || '')) || '';
      const niceName = fullName ? (fullName.trim().split(/\s+/)[0]) : ((cloud.user && cloud.user.email) ? prettyNameFromEmail(cloud.user.email) : 'User');
      const initial = String(niceName).trim().charAt(0).toUpperCase() || 'U';
      $('#userName').textContent = niceName;
      const roleEl = $('#userRole');
      if (roleEl) {
        const showRole = !!(cloud.role && cloud.role !== 'user');
        roleEl.textContent = showRole ? cloud.role : '';
        roleEl.style.display = showRole ? '' : 'none';
      }
      $('#userAvatar').textContent = initial;
      const lg = document.getElementById('userAvatarLg'); if (lg) lg.textContent = initial;
      const dn = document.getElementById('userDropName'); if (dn) dn.textContent = fullName.trim() || niceName;
      const de = document.getElementById('userDropEmail'); if (de) de.textContent = (cloud.user && cloud.user.email) || '';
      const dr = document.getElementById('userDropRole');
      if (dr) {
        dr.textContent = cloud.role || 'user';
        dr.style.display = (cloud.role && cloud.role !== 'user') ? '' : 'none';
      }
    }

    const view = $('#view');
    const renderer = ({
      dashboard: renderDashboard, planner: renderPlanner, tasks: renderTaskDone, syllabus: renderSyllabus,
      mocks: renderMocks, analytics: renderAnalytics, admin: renderAdmin, settings: renderSettings
    })[ui.view] || renderDashboard;
    view.innerHTML = renderer();
    if (ui.view === 'syllabus') applyTopicFilters();
    view.scrollTop = 0;
  }
  function navigate(view) {
    if (view === 'admin' && !(cloud.enabled && cloud.user && (cloud.role === 'admin' || cloud.role === 'supervisor'))) {
      view = 'dashboard';
    }
    const labels = { dashboard: 'Dashboard', planner: 'Planner', tasks: 'Task Done', syllabus: 'Syllabus & Topics', mocks: 'Mock Tests', analytics: 'Analytics', admin: 'Users & Roles', settings: 'Settings' };
    showLoading('Opening ' + (labels[view] || 'page') + '...');
    ui.view = view;
    document.body.classList.remove('side-open');
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(hideLoading, 220);
  }
  function applyTopicFilters() {
    const q = ui.syllabusSearch.trim().toLowerCase();
    $$('.topic-row').forEach(function (row) {
      const okSearch = !q || row.dataset.name.indexOf(q) !== -1;
      const okStatus = ui.syllabusStatus === 'all' || row.dataset.status === ui.syllabusStatus;
      row.style.display = okSearch && okStatus ? '' : 'none';
    });
    $$('[data-paper-card]').forEach(function (card) {
      const any = $$('.topic-row', card).some(function (r) { return r.style.display !== 'none'; });
      card.style.display = any ? '' : 'none';
    });
    $$('.sub-head').forEach(function (h) {
      let n = h.nextElementSibling;
      let visible = false;
      while (n && !n.classList.contains('sub-head') && !n.classList.contains('paper-body')) {
        if (n.classList.contains('topic-row') && n.style.display !== 'none') visible = true;
        n = n.nextElementSibling;
      }
      h.style.display = visible ? '' : 'none';
    });
  }

  /* ---------- modals ---------- */
  function openModal(html, wide) {
    $('#modalRoot').innerHTML = '<div class="modal-backdrop"><div class="modal ' + (wide ? 'wide' : '') + '" role="dialog" aria-modal="true">' + html + '</div></div>';
    const first = $('#modalRoot input:not([type="hidden"]), #modalRoot select, #modalRoot textarea');
    if (first) setTimeout(function () { first.focus(); }, 30);
  }
  function closeModal() { $('#modalRoot').innerHTML = ''; }

  function confirmDialog(opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      const title = opts.title || 'Are you sure?';
      const message = opts.message || 'Please confirm this action.';
      const okText = opts.okText || 'Confirm';
      const cancelText = opts.cancelText || 'Cancel';
      const tone = opts.tone === 'danger' ? 'btn-danger' : 'btn-primary';
      openModal(
        modalHead(title, '') +
        '<div class="confirm-body"><p>' + esc(message) + '</p></div>' +
        '<div class="modal-foot"><button class="btn" id="confirmCancelBtn">' + esc(cancelText) + '</button><button class="btn ' + tone + '" id="confirmOkBtn">' + esc(okText) + '</button></div>'
      );
      const done = function (val) { closeModal(); resolve(val); };
      setTimeout(function(){
        const ok = document.getElementById('confirmOkBtn');
        const cancel = document.getElementById('confirmCancelBtn');
        if (ok) ok.onclick = function(){ done(true); };
        if (cancel) cancel.onclick = function(){ done(false); };
        const root = document.getElementById('modalRoot');
        if (root) {
          root.onclick = function(e){ if (e.target === root || e.target.classList && e.target.classList.contains('modal-overlay')) done(false); };
        }
      }, 0);
    });
  }
  function modalHead(title, sub) {
    return '<div class="modal-head"><div><h2>' + esc(title) + '</h2><p>' + esc(sub) + '</p></div><button class="icon-btn" data-action="close-modal" aria-label="Close">' + icon('x') + '</button></div>';
  }
  function taskModal(id, presetDate, presetTime) {
    const task = id ? state.tasks.filter(function (x) { return x.id === id; })[0] : null;
    const date = task ? task.date : (presetDate || today());
    const time = task ? task.time : (presetTime || '');
    const body = '<form id="taskForm" data-form="task">' +
      '<input type="hidden" name="id" value="' + (task ? task.id : '') + '">' +
      '<label class="field"><span>Task title</span><input type="text" name="title" required value="' + esc(task ? task.title : '') + '" placeholder="e.g. Advanced Accounting — Chapter 3 problems"></label>' +
      '<div class="form-row"><label class="field"><span>Date</span><input type="date" name="date" value="' + date + '" required></label>' +
      '<label class="field"><span>Start time (optional)</span><input type="time" name="time" value="' + esc(time) + '"></label></div>' +
      '<div class="form-row"><label class="field"><span>Duration (minutes)</span><input type="number" name="minutes" min="5" max="1440" step="5" value="' + (task ? task.minutes : 60) + '" required></label>' +
      '<label class="field"><span>Type</span><select name="type">' +
      Object.keys(TASK_TYPES).map(function (k) { return [k, TASK_TYPES[k].label]; }).map(function (o) {
        return '<option value="' + o[0] + '"' + (task && task.type === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></label></div>' +
      '<div class="form-row"><label class="field"><span>Paper</span><select name="paperId" id="taskPaper" data-change="task-paper">' + paperOptions(task ? task.paperId : '', true, true) + '</select></label>' +
      '<label class="field"><span>Topic</span><select name="topicId" id="taskTopic"><option value="">No specific topic</option></select></label></div>' +
      '<div class="form-row"><label class="field"><span>Priority</span><select name="priority">' +
      ['high', 'medium', 'low'].map(function (v) { return '<option value="' + v + '"' + ((task ? task.priority : 'medium') === v ? ' selected' : '') + '>' + v[0].toUpperCase() + v.slice(1) + '</option>'; }).join('') +
      '</select></label><label class="field"><span>Status</span><select name="status"><option value="planned"' + (!task || task.status === 'planned' ? ' selected' : '') + '>Planned</option><option value="done"' + (task && task.status === 'done' ? ' selected' : '') + '>Done</option></select></label></div>' +
      '<label class="field"><span>Notes</span><textarea name="note" placeholder="Anything to remember…">' + esc(task ? task.note : '') + '</textarea></label>' +
      '<div class="modal-foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">' + (task ? 'Save changes' : 'Add task') + '</button></div></form>';
    openModal(modalHead(task ? 'Edit task' : 'New study task', task ? 'Update the details below' : 'Plan a focused block of work') + body);
    if (task) {
      $('#taskTopic').innerHTML = '<option value="">No specific topic</option>' + topicOptions(task.paperId === 'general' ? '' : task.paperId, task.topicId, false);
    }
  }
  function mockModal(id) {
    const m = id ? state.mocks.filter(function (x) { return x.id === id; })[0] : null;
    const body = '<form id="mockForm" data-form="mock"><input type="hidden" name="id" value="' + (m ? m.id : '') + '">' +
      '<div class="form-row"><label class="field"><span>Date</span><input type="date" name="date" value="' + (m ? m.date : today()) + '" required></label>' +
      '<label class="field"><span>Paper</span><select name="paperId">' + paperOptions(m ? m.paperId : '', true, true) + '</select></label></div>' +
      '<label class="field"><span>Mock name</span><input type="text" name="title" value="' + esc(m ? m.title : '') + '" placeholder="e.g. ICAI RTP Set 1 / Full syllabus" required></label>' +
      '<div class="form-row"><label class="field"><span>Score obtained</span><input type="number" name="score" min="0" max="1000" step="0.5" value="' + (m ? m.score : '') + '" required></label>' +
      '<label class="field"><span>Maximum marks</span><input type="number" name="max" min="1" max="1000" value="' + (m ? m.max : 100) + '" required></label></div>' +
      '<div class="form-row"><label class="field"><span>Correct answers</span><input type="number" name="correct" min="0" value="' + (m ? m.correct || 0 : 0) + '"></label>' +
      '<label class="field"><span>Wrong answers</span><input type="number" name="wrong" min="0" value="' + (m ? m.wrong || 0 : 0) + '"></label></div>' +
      '<div class="form-row"><label class="field"><span>Skipped</span><input type="number" name="skipped" min="0" value="' + (m ? m.skipped || 0 : 0) + '"></label>' +
      '<label class="field"><span>Time taken (min)</span><input type="number" name="duration" min="0" value="' + (m ? m.duration || 0 : 0) + '"></label></div>' +
      '<label class="field"><span>Reflection / notes</span><textarea name="note" placeholder="Weak areas, silly mistakes, takeaways…">' + esc(m ? m.note : '') + '</textarea></label>' +
      '<div class="modal-foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">' + (m ? 'Save changes' : 'Add result') + '</button></div></form>';
    openModal(modalHead(m ? 'Edit mock result' : 'Add mock test result', 'Keep an honest record — it is your best feedback') + body);
  }
  function topicModal(id) {
    const topic = topicById(id);
    if (!topic) return;
    const pr = getProgress(id), pl = getPlan(id);
    const revs = pr.completedAt ? REVISION_OFFSETS.map(function (o) { return addDays(pr.completedAt.slice(0, 10), o); }) : [];
    const body = '<div style="margin-bottom:14px"><span class="chip primary">' + esc(paperLabel(topic.paperId)) + '</span> <span class="chip">' + esc(topic.section) + '</span></div>' +
      '<div class="sub-head" style="margin-top:0">Tracking checkpoints</div>' +
      '<div class="checkpoint-grid">' + CHECKS.map(function (c) {
        const field = c.key + 'Date';
        return '<div class="checkpoint-tile ' + (pl[c.key] ? 'done' : '') + '">' +
          '<button class="checkpoint-toggle" data-action="toggle-checkpoint" data-id="' + id + '" data-key="' + c.key + '">' +
          icon(pl[c.key] ? 'check' : 'plus', 'sm') + ' ' + c.label + '</button>' +
          '<input type="date" class="check-date" data-check-date="' + c.key + '" data-id="' + id + '" value="' + esc(pl[field]) + '" aria-label="' + c.label + ' date"></div>';
      }).join('') + '</div>' +
      '<div class="form-row mt-16"><label class="field"><span>Status</span><select id="topicStatusSelect">' + Object.keys(STATUS).map(function (k) {
        return '<option value="' + k + '"' + (pr.status === k ? ' selected' : '') + '>' + STATUS[k].label + '</option>';
      }).join('') + '</select></label>' +
      '<label class="field"><span>Confidence (1–5)</span><select id="topicConfSelect">' + [0, 1, 2, 3, 4, 5].map(function (n) {
        return '<option value="' + n + '"' + ((pr.confidence || 0) === n ? ' selected' : '') + '>' + (n === 0 ? 'Not rated' : n + ' / 5') + '</option>';
      }).join('') + '</select></label></div>' +
      '<div class="form-row"><label class="field"><span>Study estimate (minutes)</span><input type="number" id="topicEstimate" min="15" max="6000" step="15" value="' + (+pl.estimateMin || 60) + '"></label>' +
      '<label class="field"><span>Class / source link</span><input type="text" id="topicClassNote" value="' + esc(pl.classNote) + '" placeholder="YouTube / batch link"></label></div>' +
      '<label class="field"><span>Notes & formulas</span><textarea id="topicNote" style="min-height:100px" placeholder="Key concepts, tricky entries, amendments…">' + esc(pr.note) + '</textarea></label>' +
      (revs.length ? '<div class="card card-pad" style="box-shadow:none;background:var(--surface-2)"><strong class="small">Revision schedule</strong><div class="row wrap mt-16">' + revs.map(function (d, i) {
        return '<span class="chip ' + (d <= today() ? 'amber' : '') + '">R' + (i + 1) + ' · ' + fmtDate(d) + '</span>';
      }).join('') + '</div></div>' : '') +
      '<div class="modal-foot"><button class="btn" data-action="close-modal">Close</button>' +
      '<button class="btn" data-action="plan-study" data-id="' + topic.id + '">' + icon('calendar') + ' Schedule study</button>' +
      '<button class="btn btn-primary" data-action="save-topic" data-id="' + topic.id + '">Save changes</button></div>';
    openModal(modalHead(topic.name, 'Track mastery of this topic') + body);
  }
  function notePrompt(topicId) {
    const topic = topicById(topicId);
    if (!topic) return;
    openModal(modalHead('Quick note', topic.name) +
      '<label class="field"><span>Note</span><textarea id="quickNote" style="min-height:160px">' + esc(getProgress(topicId).note) + '</textarea></label>' +
      '<div class="modal-foot"><button class="btn" data-action="close-modal">Cancel</button><button class="btn btn-primary" data-action="save-quick-note" data-id="' + topicId + '">Save note</button></div>');
  }
  function newTopicModal() {
    openModal(modalHead('Add a custom topic', 'Useful for class notes or recent amendments') +
      '<form id="topicForm" data-form="topic">' +
      '<label class="field"><span>Paper</span><select name="paperId">' + paperOptions('', false, false) + '</select></label>' +
      '<label class="field"><span>Section name</span><input type="text" name="section" value="Custom topics" required></label>' +
      '<label class="field"><span>Topic name</span><input type="text" name="name" required placeholder="e.g. June 2026 RTP updates"></label>' +
      '<div class="modal-foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Add topic</button></div></form>');
  }

  /* ---------- actions ---------- */
  function addSession(data) {
    state.sessions.push(Object.assign({ id: uid(), date: today(), minutes: 0, note: '', source: 'manual' }, data));
    save();
  }
  function tasksForSlot(slot) {
    return state.tasks.filter(function (x) { return x.slotId === slot.id; });
  }
  function setTaskDone(id, done) {
    const task = state.tasks.filter(function (x) { return x.id === id; })[0];
    if (!task) return;
    if (done && !stagePrereqsMet(task)) {
      const stage = task.stage || task.type, i = STAGE_TYPES.indexOf(stage);
      const need = STAGE_TYPES.slice(0, i).filter(function (prev) {
        return !getPlan(task.topicId)[STAGE_KEYS[prev]];
      }).map(function (prev) { return TASK_TYPES[prev].label; }).join(', ');
      toast('Finish ' + need + ' first.');
      return;
    }
    task.status = done ? 'done' : 'planned';
    task.completedAt = done ? new Date().toISOString() : '';
    const stageKey = STAGE_KEYS[task.stage || task.type];
    if (done && stageKey && task.topicId && !getPlan(task.topicId)[stageKey]) {
      const patch = {};
      patch[stageKey] = true;
      patch[STAGE_DATES[stageKey]] = today();
      setPlan(task.topicId, patch);
    }
    if (task.slotId && state.timetable[task.slotDate]) {
      const slot = state.timetable[task.slotDate].filter(function (s) { return s.id === task.slotId; })[0];
      if (slot) {
        const linked = tasksForSlot(slot);
        slot.status = linked.length && linked.every(function (x) { return x.status === 'done'; }) ? 'done' : 'planned';
      }
    }
    save();
  }
  function moveTaskToDate(id, date) {
    const task = state.tasks.filter(function (x) { return x.id === id; })[0];
    if (!task || !date) return false;
    if (task.slotId && state.timetable[task.slotDate]) {
      const slot = state.timetable[task.slotDate].filter(function (s) { return s.id === task.slotId; })[0];
      if (slot) {
        slot.taskIds = slot.taskIds.filter(function (tid) { return tid !== id; });
        const linked = tasksForSlot(slot);
        slot.status = linked.length && linked.every(function (x) { return x.status === 'done'; }) ? 'done' : 'planned';
      }
    }
    task.date = date;
    task.slotId = '';
    task.slotDate = '';
    save();
    return true;
  }
  function scheduleTopic(id, revision) {
    const topic = topicById(id);
    if (!topic) return;
    taskModal(null, today());
    setTimeout(function () {
      const form = $('#taskForm');
      if (!form) return;
      form.elements.title.value = (revision ? 'Revise: ' : 'Study: ') + topic.name;
      form.elements.minutes.value = revision ? 45 : 60;
      form.elements.type.value = revision ? 'revision' : 'study';
      form.elements.paperId.value = topic.paperId;
      $('#taskTopic').innerHTML = '<option value="' + topic.id + '" selected>' + esc(topic.name) + '</option>';
    }, 40);
  }
  function autoPlan() {
    const due = revisionList();
    if (!due.length) { toast('No revisions are due right now.'); return; }
    let n = 0;
    due.forEach(function (r, i) {
      if (i >= 15) return;
      const date = r.due < today() ? today() : r.due;
      const exists = state.tasks.some(function (x) { return x.topicId === r.topic.id && x.date === date && x.type === 'revision'; });
      if (exists) return;
      state.tasks.push({ id: uid(), title: 'Revise: ' + r.topic.name, paperId: r.topic.paperId, topicId: r.topic.id,
        date: date, time: '', minutes: 45, type: 'revision', priority: r.overdue > 3 ? 'high' : 'medium', status: 'planned', note: 'Spaced revision', completedAt: '' });
      n++;
    });
    save(); renderAll();
    toast(n ? 'Scheduled ' + n + ' revision task' + (n === 1 ? '' : 's') + '.' : 'Due revisions are already planned.');
  }

  function divideModal() {
    const tl = timelineStats();
    const groups = [];
    getPapers().forEach(function (p) { if (groups.indexOf(p.group) === -1) groups.push(p.group); });
    const body = '<form id="divideForm" data-form="divide">' +
      '<p class="small muted" style="margin:0 0 16px">Split the remaining syllabus across the days before your exam. Each day gets up to <strong>' +
      (+state.profile.subjectsPerDay || 3) + ' subjects</strong> by default.</p>' +
      '<div class="form-row"><label class="field"><span>Days available</span><input type="number" name="days" min="1" max="365" value="' + (tl.days || 30) + '" required></label>' +
      '<label class="field"><span>Minutes available / day</span><input type="number" name="capacity" min="15" max="1440" step="15" value="' + tl.goal + '" required></label></div>' +
      '<div class="form-row"><label class="field"><span>Subjects per day</span><input type="number" name="subjects" min="1" max="6" value="' + (+state.profile.subjectsPerDay || 3) + '" required></label>' +
      '<label class="field"><span>Scope</span><select name="scope"><option value="all">All pending topics</option>' +
      groups.map(function (g) { return '<option value="group:' + esc(g) + '">' + esc(g) + '</option>'; }).join('') +
      '<option value="paper:single">One paper…</option></select></label></div>' +
      '<label class="field"><span>Paper (only for "One paper" scope)</span><select name="paperId">' + paperOptions('', true, false) + '</select></label>' +
      '<label class="checkbox-line" style="margin-bottom:9px"><input type="checkbox" name="checkpoints" checked> Also schedule class/reading, notes and study tasks</label>' +
      '<label class="checkbox-line" style="margin-bottom:16px"><input type="checkbox" name="replace" checked> Remove unfinished auto-generated portion tasks first</label>' +
      '<div class="card card-pad" style="box-shadow:none;background:var(--surface-2);font-size:12px">' +
      '<strong>Preview (all pending topics)</strong><div class="tiny muted" style="margin-top:6px">' + tl.remaining.length + ' topics · ' + fmtMin(tl.work) + ' of work · ' +
      (tl.days ? Math.ceil(tl.work / tl.days) + ' min/day needed vs ' + tl.goal + ' min/day goal' : 'set an exam date') + '</div></div>' +
      '<div class="modal-foot"><button type="button" class="btn" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Create daily portions</button></div></form>';
    openModal(modalHead('Divide remaining portions', 'Class/reading → notes → study → question workout, spread across your days') + body);
  }

  function generatePortionPlan(cfg) {
    const t = today();
    const days = clamp(+cfg.days || 1, 1, 365);
    const cap = Math.max(15, +cfg.capacity || 180);
    const slots = clamp(+cfg.subjects || 3, 1, 6);
    let topics = timelineStats().remaining.slice();
    if (cfg.scope.indexOf('group:') === 0) {
      topics = topics.filter(function (x) { const p = paperById(x.paperId); return p && p.group === cfg.scope.slice(6); });
    } else if (cfg.scope === 'paper:single') {
      topics = topics.filter(function (x) { return x.paperId === cfg.paperId; });
    }
    if (!topics.length) { toast('No pending topics in that scope.', 'error'); return; }
    if (cfg.replace) state.tasks = state.tasks.filter(function (x) { return !(x.auto && x.status !== 'done'); });

    const dayUsed = Array(days).fill(0);
    const dayTopics = Array.from({ length: days }, function () { return {}; });
    function canAdd(d, topic, minutes) {
      if (dayUsed[d] + minutes > cap) return false;
      const used = dayTopics[d];
      return !!used[topic.id] || Object.keys(used).length < slots;
    }
    function findDay(preferred, topic, minutes) {
      for (let k = 0; k < days; k++) {
        const d = (preferred + k) % days;
        if (canAdd(d, topic, minutes)) return d;
      }
      return -1;
    }
    function add(d, topic, title, minutes, type) {
      state.tasks.push({ id: uid(), title: title, paperId: topic.paperId, topicId: topic.id,
        date: addDays(t, d), time: '', minutes: minutes, type: type, stage: type, priority: 'medium',
        status: 'planned', note: 'From portion divider', completedAt: '', auto: true });
      dayUsed[d] += minutes;
      dayTopics[d][topic.id] = true;
    }

    let checkpointCount = 0;
    if (cfg.checkpoints) {
      topics.forEach(function (topic, i) {
        const pl = getPlan(topic.id);
        const first = i % Math.min(days, 3);
        if (!pl.classDone) {
          const d = findDay(first, topic, 45);
          if (d >= 0) { add(d, topic, 'Class / reading: ' + topic.name, 45, 'class'); checkpointCount++; }
        }
        if (!pl.notesDone) {
          const d = findDay(Math.min(first + 1, days - 1), topic, 30);
          if (d >= 0) { add(d, topic, 'Write notes: ' + topic.name, 30, 'notes'); checkpointCount++; }
        }
        if (!pl.notesReviewed) {
          const d = findDay(Math.min(first + 2, days - 1), topic, 30);
          if (d >= 0) { add(d, topic, 'Study: ' + topic.name, 30, 'notes-review'); checkpointCount++; }
        }
      });
    }

    const order = getPapers().map(function (p) { return p.id; });
    const queue = topics.map(function (topic) {
      return { topic: topic, left: Math.max(15, +getPlan(topic.id).estimateMin || 60), parts: 0 };
    }).sort(function (a, b) { return order.indexOf(a.topic.paperId) - order.indexOf(b.topic.paperId); });

    for (let d = 0; d < days; d++) {
      const remainingDays = days - d;
      const leftNow = sum(queue.map(function (q) { return q.left; }));
      if (!leftNow) break;
      const fair = Math.max(15, Math.ceil(leftNow / remainingDays));
      let pass = 0;
      while (pass < queue.length * 4 && sum(queue.map(function (q) { return q.left; })) > 0 && dayUsed[d] < cap) {
        let added = false;
        for (let i = 0; i < queue.length; i++) {
          const q = queue[(i + d + pass) % queue.length];
          if (q.left <= 0 || dayUsed[d] >= cap) continue;
          const chunk = Math.min(q.left, cap - dayUsed[d], fair);
          if (chunk <= 0 || !canAdd(d, q.topic, chunk)) continue;
          q.parts++;
          add(d, q.topic, 'Questions: ' + q.topic.name + (q.left > chunk ? ' (Part ' + q.parts + ')' : ''), chunk, 'portion');
          q.left -= chunk;
          added = true;
          if (Object.keys(dayTopics[d]).length >= slots && !dayTopics[d][q.topic.id]) break;
        }
        if (!added) break;
        pass++;
      }
    }

    const unfinished = sum(queue.map(function (q) { return q.left; }));
    save(); renderAll();
    if (unfinished > 0) {
      toast('Plan created, but ' + fmtMin(unfinished) + ' will not fit before the exam. Increase days or daily minutes.');
    } else {
      toast('Daily portions created: ' + topics.length + ' topics · ' + checkpointCount + ' checkpoint tasks.');
    }
  }
  function exportFile(name, text, type) {
    const blob = new Blob([text], { type: type || 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function loadDemo() {
    const t = today();
    state.tasks = [];
    state.sessions = [];
    state.mocks = [];
    state.progress = {};
    state.plan = {};
    getPapers().forEach(function (p, pi) {
      p.topics.slice(0, pi === 0 ? 6 : 3).forEach(function (topic, ti) {
        state.progress[topic.id] = { status: ti === 0 ? 'completed' : ti === 1 ? 'in-progress' : 'not-started',
          confidence: ti === 0 ? 4 : 2, note: ti === 0 ? 'Revised once — revise again next week.' : '',
          completedAt: ti === 0 ? addDays(t, -12) : '', updatedAt: new Date().toISOString() };
        state.plan[topic.id] = Object.assign(defaultPlan(), {
          estimateMin: 60, classDone: ti <= 1, classDate: ti <= 1 ? addDays(t, -ti - 2) : '',
          notesDone: ti === 0, notesDate: ti === 0 ? addDays(t, -15) : '',
          notesReviewed: ti === 0, notesReviewedDate: ti === 0 ? addDays(t, -12) : '',
          portionDone: ti === 0, portionDate: ti === 0 ? addDays(t, -12) : '', classNote: ''
        });
      });
    });
    const titles = ['Advanced Accounting — consolidated statements', 'Corporate Laws — compile answers', 'Taxation — GST numericals',
      'Cost Accounting — variance problems', 'Auditing — assertion mapping', 'Revise: Accounting Standards'];
    titles.forEach(function (title, i) {
      state.tasks.push({ id: uid(), title: title, paperId: getPapers()[i % getPapers().length].id, topicId: '',
        date: addDays(t, i < 3 ? 0 : i - 2), time: ['08:00', '11:00', '16:00', '19:00'][i % 4], minutes: [90, 60, 45, 120][i % 4],
        type: i === 5 ? 'revision' : 'study', priority: i % 3 === 0 ? 'high' : 'medium', status: i === 2 ? 'done' : 'planned', note: '', completedAt: '' });
    });
    for (let i = 29; i >= 0; i--) {
      if (i % 7 === 3 || i % 11 === 0) continue;
      const minutes = [45, 90, 60, 120, 75, 30][i % 6];
      state.sessions.push({ id: uid(), date: addDays(t, -i), minutes: minutes,
        paperId: getPapers()[i % getPapers().length].id, topicId: '', note: '', source: 'demo' });
    }
    [['i1', 64, 'ICAI RTP — Set 1'], ['i2', 48, 'Weekly test']].forEach(function (m, i) {
      state.mocks.push({ id: uid(), date: addDays(t, -20 + i * 10), paperId: m[0], title: m[2], score: m[1], max: 100,
        correct: 32, wrong: 10, skipped: 8, duration: 180, note: i ? 'Need more case law practice.' : 'Good start.' });
    });
    const demoScope = state.profile.level === 'foundation' ? 'all' : 'Group II';
    generateTimetable({ scope: demoScope, silent: true });
    save(); renderAll();
    toast('Demo data loaded — explore the timetable and views!');
  }

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    if (e.target.classList && e.target.classList.contains('modal-backdrop')) { closeModal(); return; }
    const nav = e.target.closest('[data-view]');
    if (nav) { navigate(nav.dataset.view); return; }
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const a = btn.dataset.action, id = btn.dataset.id;

    switch (a) {
      case 'close-modal': closeModal(); break;
      case 'new-task': taskModal(null, btn.dataset.date, btn.dataset.time); break;
      case 'edit-task': taskModal(id); break;
      case 'delete-task':
        if (confirm('Delete this task?')) { state.tasks = state.tasks.filter(function (x) { return x.id !== id; }); save(); renderAll(); toast('Task deleted.'); }
        break;
      case 'toggle-task': {
        const task = state.tasks.filter(function (x) { return x.id === id; })[0];
        if (task) {
          setTaskDone(task.id, task.status !== 'done');
          renderAll();
        }
        break;
      }
      case 'task-next-day': {
        const task = state.tasks.filter(function (x) { return x.id === id; })[0];
        if (!task) break;
        const next = addDays(task.date || today(), 1);
        if (moveTaskToDate(task.id, next)) { renderAll(); toast('Task moved to ' + fmtDate(next) + '.'); }
        break;
      }
      case 'cal-view': ui.calView = id || 'week'; renderAll(); break;
      case 'cal-shift': {
        const step = +(btn.dataset.id || 1), anchor = ui.calAnchor || today();
        ui.calAnchor = ui.calView === 'month'
          ? iso(new Date(parseISO(anchor).getFullYear(), parseISO(anchor).getMonth() + step, 1))
          : addDays(anchor, step * (ui.calView === 'week' ? 7 : 1));
        renderAll(); break;
      }
      case 'cal-today': ui.calAnchor = today(); ui.calView = 'day'; renderAll(); break;
      case 'cal-open-day': ui.calAnchor = id || today(); ui.calView = 'day'; navigate('planner'); break;
      case 'planner-filter': ui.planFilter = id || 'all'; navigate('planner'); break;
      case 'task-filter': ui.taskFilter = id || 'today'; navigate('tasks'); break;
      case 'scroll-to': {
        const target = document.getElementById(id);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        break;
      }
      case 'refresh-admin': renderAdminAsync(); break;
      case 'logout-cloud': handleLogout(); break;
      case 'open-login': showAuthScreen(true); break;
      case 'sync-now':
        if (window.CA_CLOUD && cloud.user) {
          save({ immediate: true });
          window.CA_CLOUD.saveState(state, { immediate: true, force: true }).then(function () { toast('Synced to cloud.'); setSaveStatus('Saved to cloud'); }).catch(function (err) { toast(window.CA_CLOUD.errMsg(err), 'error'); });
        } else {
          toast('Sign in to cloud first.', 'error');
        }
        break;
      case 'auto-plan': autoPlan(); break;
      case 'divide-portions': divideModal(); break;
      case 'tt-group': {
        const scope = btn.dataset.id || 'all';
        generateTimetable({ scope: scope });
        toast('Timetable set for ' + (scope === 'all' ? 'all papers' : scope) + '.');
        break;
      }
      case 'tt-regenerate': generateTimetable({ scope: state.ttScope || 'all' }); break;
      case 'tt-reset-day': resetAutoPlan('day', id || today()); break;
      case 'tt-reset-month': resetAutoPlan('month', id || today().slice(0, 7)); break;
      case 'slot-done': {
        const task = state.tasks.filter(function (x) { return x.id === id; })[0];
        if (task) { setTaskDone(task.id, task.status !== 'done'); renderAll(); }
        break;
      }
      case 'toggle-checkpoint': {
        const pl = getPlan(id), key = btn.dataset.key;
        const dateKey = key + 'Date';
        setPlan(id, Object.fromEntries([[key, !pl[key]], [dateKey, pl[key] ? '' : today()]]));
        renderAll();
        if ($('#modalRoot').innerHTML && topicById(id)) topicModal(id);
        break;
      }
      case 'toggle-paper': ui.openPapers[id] = ui.openPapers[id] === false; renderAll(); break;
      case 'cycle-status': {
        const keys = Object.keys(STATUS);
        const cur = getProgress(id).status || 'not-started';
        let next = keys[(keys.indexOf(cur) + 1) % keys.length];
        const patch = { status: next };
        if (next === 'completed' && !getProgress(id).completedAt) patch.completedAt = today();
        if (next !== 'completed') patch.completedAt = '';
        setProgress(id, patch); renderAll();
        if (next === 'completed') toast('Topic completed — revisions scheduled at +3, +10 and +30 days.');
        break;
      }
      case 'set-confidence': setProgress(id, { confidence: +btn.dataset.value }); renderAll(); break;
      case 'open-topic': topicModal(id); break;
      case 'save-topic': {
        const status = $('#topicStatusSelect').value, conf = +$('#topicConfSelect').value;
        const patch = { status: status, confidence: conf, note: $('#topicNote').value };
        if (status === 'completed' && !getProgress(id).completedAt) patch.completedAt = today();
        if (status !== 'completed') patch.completedAt = '';
        setProgress(id, patch);
        setPlan(id, { estimateMin: Math.max(15, +$('#topicEstimate').value || 60), classNote: $('#topicClassNote').value });
        closeModal(); renderAll(); toast('Topic updated.');
        break;
      }
      case 'save-quick-note': setProgress(id, { note: $('#quickNote').value }); closeModal(); renderAll(); toast('Note saved.'); break;
      case 'plan-topic': closeModal(); scheduleTopic(id, true); break;
      case 'plan-study': closeModal(); scheduleTopic(id, false); break;
      case 'delete-topic':
        if (confirm('Remove this topic from your syllabus plan? Your notes for it will be kept in storage.')) {
          state.customTopics = state.customTopics.filter(function (t) { return t.id !== id; });
          if (!state.customTopics.some(function (t) { return t.id === id; })) {
            state.hiddenTopics = state.hiddenTopics || [];
            state.hiddenTopics.push(id);
          }
          save(); renderAll();
        }
        break;
      case 'new-topic': newTopicModal(); break;
      case 'new-session':
        navigate('tasks');
        setTimeout(function () { const el = $('#sessionForm'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 80);
        break;
      case 'new-mock': mockModal(null); break;
      case 'edit-mock': mockModal(id); break;
      case 'delete-mock':
        if (confirm('Delete this mock result?')) { state.mocks = state.mocks.filter(function (x) { return x.id !== id; }); save(); renderAll(); }
        break;
      case 'delete-session':
        if (confirm('Delete this study session?')) { state.sessions = state.sessions.filter(function (x) { return x.id !== id; }); save(); renderAll(); }
        break;
      case 'export-json': exportFile('ca-compass-backup-' + today() + '.json', JSON.stringify(state, null, 2)); toast('Backup downloaded.'); break;
      case 'export-csv': {
        const rows = [['Date', 'Minutes', 'Paper', 'Topic', 'Note', 'Source']].concat(state.sessions.map(function (s) {
          return [s.date, s.minutes, paperLabel(s.paperId), topicLabel(s.topicId), s.note || '', s.source || ''];
        }));
        exportFile('ca-compass-sessions-' + today() + '.csv', rows.map(function (r) {
          return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(',');
        }).join('\n'), 'text/csv');
        toast('Sessions CSV downloaded.');
        break;
      }
      case 'import-json': $('#importFile').click(); break;
      case 'load-demo':
        if (confirm('Load demo data? This replaces your current tasks, sessions, mocks and topic progress.')) loadDemo();
        break;
      case 'clear-data':
        if (confirm('Clear ALL data on this device? This cannot be undone. Export a backup first if unsure.')) {
          localStorage.removeItem(STORE_KEY); state = defaultState(); ui.calAnchor = today(); ui.calView = 'week'; ui.taskFilter = 'today'; renderAll(); toast('All data cleared.');
        }
        break;
    }
  });

  document.addEventListener('submit', async function (e) {
    const form = e.target.closest('[data-form]');
    if (!form) return;
    e.preventDefault();
    const f = form.elements, kind = form.dataset.form;
    if (kind === 'task') {
      const task = {
        id: f.id.value || uid(), title: f.title.value.trim(), date: f.date.value, time: f.time.value,
        minutes: +f.minutes.value, type: f.type.value, paperId: f.paperId.value, topicId: f.topicId.value,
        priority: f.priority.value, status: f.status.value, note: f.note.value,
        completedAt: f.status.value === 'done' ? new Date().toISOString() : ''
      };
      if (!task.title || !task.date) return;
      const idx = state.tasks.findIndex(function (x) { return x.id === task.id; });
      if (idx >= 0) state.tasks[idx] = task; else state.tasks.push(task);
      save(); closeModal(); renderAll(); toast(idx >= 0 ? 'Task updated.' : 'Task added to your plan.');
    } else if (kind === 'session') {
      if (+f.minutes.value <= 0) return;
      addSession({ date: f.date.value, minutes: +f.minutes.value, paperId: f.paperId.value, topicId: f.topicId.value, note: f.note.value, source: 'manual' });
      form.reset(); f.date.value = today(); f.minutes.value = 60;
      renderAll(); toast('Study session logged.');
    } else if (kind === 'mock') {
      const m = {
        id: f.id.value || uid(), date: f.date.value, paperId: f.paperId.value, title: f.title.value.trim(),
        score: +f.score.value, max: +f.max.value || 100, correct: +f.correct.value || 0, wrong: +f.wrong.value || 0,
        skipped: +f.skipped.value || 0, duration: +f.duration.value || 0, note: f.note.value
      };
      const idx = state.mocks.findIndex(function (x) { return x.id === m.id; });
      if (idx >= 0) state.mocks[idx] = m; else state.mocks.push(m);
      save(); closeModal(); renderAll(); toast('Mock result saved.');
    } else if (kind === 'profile') {
      const ok = await confirmDialog({ title: 'Save profile changes?', message: 'Your profile and study settings will be updated.', okText: 'Save changes', cancelText: 'Cancel' });
      if (!ok) return;
      showLoading('Saving profile...');
      state.profile = Object.assign(state.profile, {
        name: f.name.value.trim(), level: f.level.value, attempt: f.attempt.value.trim(),
        examDate: f.examDate.value, dailyGoalMinutes: +f.dailyGoalMinutes.value || 180,
        subjectsPerDay: clamp(+f.subjectsPerDay.value || 3, 1, 6)
      });
      ui.syllabusPaper = ''; ui.syllabusGroup = 'all'; ui.calAnchor = today();
      save(); renderAll(); hideLoading(); toast('Profile saved.');
    } else if (kind === 'settings') {
      state.settings.theme = f.theme.value;
      save(); renderAll(); toast('Appearance saved.');
    } else if (kind === 'routine') {
      state.settings = Object.assign(state.settings, {
        wakeTime: f.wakeTime.value, sleepTime: f.sleepTime.value,
        breakfastTime: f.breakfastTime.value, breakfastMin: Math.max(5, +f.breakfastMin.value || 30),
        lunchTime: f.lunchTime.value, lunchMin: Math.max(5, +f.lunchMin.value || 60),
        dinnerTime: f.dinnerTime.value, dinnerMin: Math.max(5, +f.dinnerMin.value || 45),
        leisureTime: f.leisureTime.value || '21:00', leisureMin: clamp(+f.leisureMin.value || 0, 0, 360),
        blockMin: clamp(+f.blockMin.value || 60, 15, 240), breakMin: clamp(+f.breakMin.value || 15, 5, 90)
      });
      const hadTimetable = Object.keys(state.timetable).length > 0;
      if (hadTimetable) {
        generateTimetable({ scope: state.ttScope || 'all', silent: true });
        toast('Routine saved — timetable rebuilt.');
      } else {
        save(); renderAll(); toast('Routine saved.');
      }
    } else if (kind === 'divide') {
      const scope = f.scope.value || 'all';
      generatePortionPlan({
        days: +f.days.value, capacity: +f.capacity.value, subjects: +f.subjects.value,
        scope: scope, paperId: f.paperId.value, checkpoints: f.checkpoints.checked, replace: f.replace.checked
      });
      closeModal();
    } else if (kind === 'topic') {
      const topic = { id: 'custom-' + uid(), paperId: f.paperId.value, name: f.name.value.trim(), section: f.section.value.trim() || 'Custom topics', level: state.profile.level };
      if (!topic.name) return;
      state.customTopics.push(topic);
      save(); closeModal(); renderAll(); toast('Topic added.');
    }
  });

  document.addEventListener('change', function (e) {
    const el = e.target;
    if (el && el.dataset && el.dataset.action === 'set-role') {
      if (!window.CA_CLOUD || !window.CA_CLOUD.isAdmin()) { toast('Only admin can change roles.', 'error'); renderAdminAsync(); return; }
      const uid = el.dataset.id;
      const role = el.value;
      window.CA_CLOUD.setUserRole(uid, role).then(function () {
        toast('Role updated.');
        if (cloud.user && cloud.user.uid === uid) { cloud.role = role; renderAll(); }
        else { renderAdminAsync(); }
      }).catch(function (err) { toast(window.CA_CLOUD.errMsg(err), 'error'); renderAdminAsync(); });
      return;
    }
    if (el.name === 'level' && el.form && el.form.dataset.form === 'profile') return;
    if (el.dataset && el.dataset.checkDate && el.dataset.id) {
      const key = el.dataset.checkDate, patch = {};
      patch[key + 'Date'] = el.value;
      if (!el.value) patch[key] = false;
      setPlan(el.dataset.id, patch);
      renderAll();
      if ($('#modalRoot').innerHTML && topicById(el.dataset.id)) topicModal(el.dataset.id);
      return;
    }
    if (el.id === 'importFile') {
      const file = el.files && el.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        try {
          const data = JSON.parse(reader.result);
          if (!data || !Array.isArray(data.tasks) || !Array.isArray(data.sessions)) throw new Error('Invalid backup');
          state = Object.assign(defaultState(), data);
          state.profile = Object.assign(defaultState().profile, data.profile || {});
          state.settings = Object.assign(defaultState().settings, data.settings || {});
          state.ttScope = data.ttScope || '';
          state.ttDays = +data.ttDays || 0;
          state.ttMeta = Object.assign(defaultState().ttMeta, data.ttMeta || {});
          if (!state.progress || Array.isArray(state.progress)) state.progress = {};
          if (!state.plan || Array.isArray(state.plan)) state.plan = {};
          if (!state.timetable || Array.isArray(state.timetable)) state.timetable = {};
          if (!Array.isArray(state.customTopics)) state.customTopics = [];
          if (!Array.isArray(state.hiddenTopics)) state.hiddenTopics = [];
          save(); renderAll(); toast('Backup imported successfully.');
        } catch (err) { toast('Import failed — not a valid CA Compass backup.', 'error'); }
        el.value = '';
      };
      reader.readAsText(file);
      return;
    }
    const map = {
      'plan-filter': function (v) { ui.planFilter = v; },
      'syllabus-status': function (v) { ui.syllabusStatus = v; },
      'syllabus-paper': function (v) { ui.syllabusPaper = v; },
      'syllabus-group': function (v) { ui.syllabusGroup = v; },
      'mock-paper': function (v) { ui.mockPaper = v; },
      'task-paper': function (v) { $('#taskTopic').innerHTML = '<option value="">No specific topic</option>' + topicOptions(v === 'general' ? '' : v, '', false); },
      'session-paper': function (v) { $('#sessionTopic').innerHTML = '<option value="">No specific topic</option>' + topicOptions(v === 'general' ? '' : v, '', false); }
    };
    if (el.dataset && map[el.dataset.change]) {
      map[el.dataset.change](el.value);
      if (el.dataset.change !== 'task-paper' && el.dataset.change !== 'session-paper') renderAll();
    }
  });

  document.addEventListener('input', function (e) {
    if (e.target.id === 'syllabusSearch') { ui.syllabusSearch = e.target.value; applyTopicFilters(); }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeModal(); document.body.classList.remove('side-open'); }
    const typing = /input|select|textarea/i.test(e.target.tagName);
    const roleBtn = e.target.closest('[role="button"][data-action], [role="button"][data-view]');
    if (!typing && roleBtn && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault(); roleBtn.click(); return;
    }
    if (!typing && e.key.toLowerCase() === 'n' && !$('#modalRoot').innerHTML) { e.preventDefault(); taskModal(null); }
  });

  document.addEventListener('dragstart', function (e) {
    const card = e.target.closest('[data-task-id]');
    if (!card) return;
    ui.dragId = card.dataset.taskId;
    e.dataTransfer.setData('text/plain', ui.dragId);
    e.dataTransfer.effectAllowed = 'move';
  });
  document.addEventListener('dragover', function (e) {
    const col = e.target.closest('.day-col');
    if (!col || !ui.dragId) return;
    e.preventDefault();
    $$('.day-col').forEach(function (c) { c.classList.remove('drag-over'); });
    col.classList.add('drag-over');
  });
  document.addEventListener('drop', function (e) {
    const col = e.target.closest('.day-col');
    if (!col || !ui.dragId) return;
    e.preventDefault();
    const id = ui.dragId, date = col.dataset.date;
    if (moveTaskToDate(id, date)) { renderAll(); toast('Task moved to ' + fmtDate(date) + '.'); }
    ui.dragId = null;
  });
  document.addEventListener('dragend', function () {
    ui.dragId = null;
    $$('.day-col').forEach(function (c) { c.classList.remove('drag-over'); });
  });

  $('#menuBtn').addEventListener('click', function () {
    if (window.innerWidth <= 860) {
      document.body.classList.toggle('side-open');
    } else {
      document.body.classList.toggle('side-collapsed');
      document.body.classList.remove('side-open');
    }
  });
  const brandHome = document.getElementById('brandHome');
  if (brandHome) brandHome.addEventListener('click', function () { navigate('dashboard'); });
  $('#sidebarOverlay').addEventListener('click', function () { document.body.classList.remove('side-open'); });
  $('#themeBtn').addEventListener('click', function () {
    state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
    save(); renderAll();
  });
  const authForm = document.getElementById('authForm');
  if (authForm) authForm.addEventListener('submit', handleAuthSubmit);
  const authSwitchBtn = document.getElementById('authSwitchBtn');
  if (authSwitchBtn) authSwitchBtn.addEventListener('click', function () { setAuthMode(cloud.authMode === 'signup' ? 'login' : 'signup'); });
  const logoutBtn = document.getElementById('logoutBtn');
  if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);
  const userTrigger = document.getElementById('userTrigger');
  const userDropdown = document.getElementById('userDropdown');
  if (userTrigger && userDropdown) {
    userTrigger.addEventListener('click', function (e) {
      e.stopPropagation();
      const open = userDropdown.classList.toggle('open');
      userTrigger.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    document.addEventListener('click', function (e) {
      if (!userDropdown.classList.contains('open')) return;
      if (e.target.closest('#userMenuWrap')) return;
      userDropdown.classList.remove('open');
      userTrigger.setAttribute('aria-expanded', 'false');
    });
  }
  const profileSettingsBtn = document.getElementById('profileSettingsBtn');
  if (profileSettingsBtn) profileSettingsBtn.addEventListener('click', function () {
    const dd = document.getElementById('userDropdown');
    const ut = document.getElementById('userTrigger');
    if (dd) dd.classList.remove('open');
    if (ut) ut.setAttribute('aria-expanded', 'false');
    navigate('settings');
  });

  document.addEventListener('ca-auth-changed', async function () {
    syncAuthState();
    cloud.bootstrapped = true;
    if (cloud.enabled && cloud.user) {
      await loadCloudStateAndRender();
    } else {
      if (cloud.unsub) { cloud.unsub(); cloud.unsub = null; }
      load();
      renderAll();
    }
  });

  /* ---------- boot ---------- */
  load();
  renderAll();
  setAuthMode('login');
  const cloudConfigured = !!(window.CA_FIREBASE_CONFIG && window.CA_FIREBASE_CONFIG.enabled);
  if (cloudConfigured) {
    // Show login gate immediately to avoid dashboard flash before auth resolves.
    showAuthScreen(true);
    setSaveStatus('Checking sign-in...');
  }
  if (window.CA_CLOUD && typeof window.CA_CLOUD.init === 'function') {
    window.CA_CLOUD.init().then(function () {
      // When cloud is enabled, onAuthStateChanged will dispatch ca-auth-changed.
      // Handle only the disabled/no-event case here.
      if (!window.CA_CLOUD.enabled()) {
        syncAuthState();
        showAuthScreen(false);
        setSaveStatus('Saved on this device');
      } else {
        // Auth listener will decide; keep gate visible until first auth state arrives.
        syncAuthState();
      }
    }).catch(function (e) {
      console.warn('Cloud init failed', e);
      showAuthScreen(false);
      setSaveStatus('Saved on this device');
    });
  } else {
    showAuthScreen(false);
    setSaveStatus('Saved on this device');
  }
  window.addEventListener('beforeunload', function () { save({ immediate: false }); });
})();
