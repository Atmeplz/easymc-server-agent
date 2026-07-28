/*
 * AI maintenance note: Keep all code comments in English.
 */
/**
 * Scheduler Manager - recurring server tasks (restart / backup / broadcast).
 *
 * Tasks are persisted in config.scheduler.tasks via persistConfig.
 * A single 30s tick checks each enabled task's nextRunAt and fires due
 * actions. Missed runs are never caught up after a restart — tasks are
 * simply rescheduled forward, so booting the app never triggers a
 * surprise server restart.
 */
const { persistConfig } = require('../utils/config-store');

const TASK_TYPES = new Set(['restart', 'backup', 'broadcast']);
const TICK_MS = 30 * 1000;

function computeNextRunAt(schedule, fromMs = Date.now()) {
  if (schedule?.kind === 'interval') {
    const every = Number(schedule.everyMinutes);
    if (!Number.isFinite(every) || every < 1) return null;
    return fromMs + every * 60 * 1000;
  }
  if (schedule?.kind === 'daily') {
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(schedule.time || ''));
    if (!match) return null;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour > 23 || minute > 59) return null;
    const next = new Date(fromMs);
    next.setHours(hour, minute, 0, 0);
    if (next.getTime() <= fromMs) {
      next.setDate(next.getDate() + 1);
    }
    return next.getTime();
  }
  return null;
}

function validateTaskInput(body) {
  const type = body?.type;
  if (!TASK_TYPES.has(type)) {
    return { error: `未知任务类型: ${type}` };
  }
  const schedule = body?.schedule || {};
  if (schedule.kind === 'interval') {
    const every = Number(schedule.everyMinutes);
    if (!Number.isFinite(every) || every < 1 || every > 10080) {
      return { error: '间隔分钟数需在 1-10080 之间' };
    }
  } else if (schedule.kind === 'daily') {
    if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(String(schedule.time || ''))) {
      return { error: '每日时间格式应为 HH:mm' };
    }
  } else {
    return { error: '未知计划类型' };
  }
  if (type === 'broadcast') {
    const message = String(body?.payload?.message || '').trim();
    if (!message) return { error: '广播任务需要消息内容' };
    if (message.length > 200) return { error: '广播消息过长(最多 200 字)' };
  }
  return { error: null };
}

class SchedulerManager {
  constructor(config, { serverManager, backupManager }) {
    this.config = config;
    this.serverManager = serverManager;
    this.backupManager = backupManager;
    if (!Array.isArray(this.config.scheduler?.tasks)) {
      this.config.scheduler = { ...(this.config.scheduler || {}), tasks: [] };
    }
    this._timer = null;
    this._running = new Set();
  }

  get tasks() {
    return this.config.scheduler.tasks;
  }

  start() {
    // Reschedule everything forward at boot — never fire on startup.
    const now = Date.now();
    for (const task of this.tasks) {
      if (task.enabled) {
        task.nextRunAt = computeNextRunAt(task.schedule, now);
      }
    }
    this._timer = setInterval(() => this._tick(), TICK_MS);
    this._timer.unref();
  }

  destroy() {
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
  }

  _persist() {
    try {
      persistConfig(this.config);
    } catch (err) {
      console.error('[Scheduler] Failed to persist tasks:', err.message);
    }
  }

  list() {
    return this.tasks;
  }

  create(body) {
    const { error } = validateTaskInput(body);
    if (error) return { success: false, error };

    const task = {
      id: `task_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      name: String(body.name || '').trim() || this._defaultName(body.type),
      type: body.type,
      enabled: body.enabled !== false,
      schedule: {
        kind: body.schedule.kind,
        ...(body.schedule.kind === 'interval'
          ? { everyMinutes: Number(body.schedule.everyMinutes) }
          : { time: String(body.schedule.time) }),
      },
      payload: body.type === 'broadcast'
        ? { message: String(body.payload.message).trim() }
        : {},
      createdAt: new Date().toISOString(),
      lastRunAt: null,
      lastResult: null,
      nextRunAt: null,
    };
    if (task.enabled) {
      task.nextRunAt = computeNextRunAt(task.schedule);
    }
    this.tasks.push(task);
    this._persist();
    return { success: true, task };
  }

  _defaultName(type) {
    return { restart: '定时重启', backup: '定时备份', broadcast: '定时广播' }[type] || type;
  }

  setEnabled(id, enabled) {
    const task = this.tasks.find(t => t.id === id);
    if (!task) return { success: false, error: '任务不存在' };
    task.enabled = Boolean(enabled);
    task.nextRunAt = task.enabled ? computeNextRunAt(task.schedule) : null;
    this._persist();
    return { success: true, task };
  }

  delete(id) {
    const index = this.tasks.findIndex(t => t.id === id);
    if (index === -1) return { success: false, error: '任务不存在' };
    this.tasks.splice(index, 1);
    this._persist();
    return { success: true };
  }

  async _tick() {
    const now = Date.now();
    for (const task of this.tasks) {
      if (!task.enabled || !task.nextRunAt || now < task.nextRunAt) continue;
      if (this._running.has(task.id)) continue;
      this._running.add(task.id);
      // Reschedule first so a long-running action cannot double-fire.
      task.nextRunAt = computeNextRunAt(task.schedule, now);
      this._runTask(task)
        .catch(err => {
          task.lastResult = `error: ${err.message}`;
        })
        .finally(() => {
          task.lastRunAt = new Date().toISOString();
          this._running.delete(task.id);
          this._persist();
        });
    }
  }

  async _runTask(task) {
    const status = this.serverManager?.getStatus?.() || 'stopped';
    if (task.type === 'restart') {
      if (status !== 'running') {
        task.lastResult = 'skipped: 服务器未运行';
        return;
      }
      await this.serverManager.restart();
      task.lastResult = 'ok';
      return;
    }
    if (task.type === 'backup') {
      const result = await this.backupManager.create();
      task.lastResult = result.success ? `ok: ${result.backup.name}` : `error: ${result.error}`;
      return;
    }
    if (task.type === 'broadcast') {
      if (status !== 'running') {
        task.lastResult = 'skipped: 服务器未运行';
        return;
      }
      this.serverManager.sendCommand(`say ${task.payload.message}`);
      task.lastResult = 'ok';
    }
  }
}

module.exports = SchedulerManager;
module.exports.computeNextRunAt = computeNextRunAt;
module.exports.validateTaskInput = validateTaskInput;
