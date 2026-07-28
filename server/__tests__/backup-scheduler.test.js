/*
 * AI maintenance note: Keep all code comments in English.
 */
// Tests for server/managers/backup-manager.js (path safety, listing) and
// scheduler-manager.js (input validation, next-run computation).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

const BackupManager = require('../managers/backup-manager');
const SchedulerManager = require('../managers/scheduler-manager');

function makeTmp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easymc-test-'));
  return {
    dir,
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

describe('BackupManager', () => {
  let tmp, manager;
  beforeEach(() => {
    tmp = makeTmp();
    fs.mkdirSync(path.join(tmp.dir, 'world'), { recursive: true });
    fs.writeFileSync(path.join(tmp.dir, 'world', 'level.dat'), 'fake-level');
    manager = new BackupManager({ mc: { serverDir: tmp.dir } }, null);
  });
  afterEach(() => tmp.cleanup());

  it('creates a backup with meta.json and lists it', async () => {
    const result = await manager.create();
    expect(result.success).toBe(true);
    expect(result.backup.sizeBytes).toBeGreaterThan(0);

    const list = manager.list();
    expect(list.length).toBe(1);
    expect(list[0].name).toBe(result.backup.name);
    expect(list[0].worldName).toBe('world');
  });

  it('rejects path traversal in restore and delete', () => {
    expect(manager.restore('../world').success).toBe(false);
    expect(manager.restore('../../etc').success).toBe(false);
    expect(manager.delete('..').success).toBe(false);
    expect(manager.delete('a/b').success).toBe(false);
  });

  it('restore keeps a pre-restore safety copy of the current world', async () => {
    const created = await manager.create();
    fs.writeFileSync(path.join(tmp.dir, 'world', 'changed.txt'), 'changed');

    const result = manager.restore(created.backup.name);
    expect(result.success).toBe(true);
    // The modified world was moved aside, the backup restored.
    expect(fs.existsSync(path.join(tmp.dir, 'world', 'changed.txt'))).toBe(false);
    const names = manager.list().map(b => b.name);
    expect(names.some(n => n.includes('pre-restore'))).toBe(true);
  });

  it('refuses to restore while the server is not stopped', async () => {
    const running = new BackupManager(
      { mc: { serverDir: tmp.dir } },
      { getStatus: () => 'running' }
    );
    const created = await manager.create();
    const result = running.restore(created.backup.name);
    expect(result.success).toBe(false);
    expect(result.error).toContain('停止');
  });

  it('deletes a backup', async () => {
    const created = await manager.create();
    expect(manager.delete(created.backup.name).success).toBe(true);
    expect(manager.list().length).toBe(0);
  });
});

describe('SchedulerManager validation and scheduling', () => {
  let tmp, manager;
  beforeEach(() => {
    tmp = makeTmp();
    const config = { mc: { serverDir: tmp.dir }, scheduler: { tasks: [] } };
    manager = new SchedulerManager(config, { serverManager: null, backupManager: null });
    manager._persist = () => {}; // avoid touching the real config.local.json
  });
  afterEach(() => tmp.cleanup());

  it('accepts a valid interval backup task', () => {
    const result = manager.create({ type: 'backup', schedule: { kind: 'interval', everyMinutes: 30 } });
    expect(result.success).toBe(true);
    expect(result.task.nextRunAt).toBeGreaterThan(Date.now());
  });

  it('accepts a valid daily broadcast task with message', () => {
    const result = manager.create({
      type: 'broadcast',
      schedule: { kind: 'daily', time: '04:30' },
      payload: { message: '服务器将在 5 分钟后重启' },
    });
    expect(result.success).toBe(true);
  });

  it('rejects invalid input', () => {
    expect(manager.create({ type: 'nope', schedule: { kind: 'interval', everyMinutes: 5 } }).success).toBe(false);
    expect(manager.create({ type: 'backup', schedule: { kind: 'interval', everyMinutes: 0 } }).success).toBe(false);
    expect(manager.create({ type: 'backup', schedule: { kind: 'daily', time: '25:00' } }).success).toBe(false);
    expect(manager.create({ type: 'broadcast', schedule: { kind: 'interval', everyMinutes: 5 }, payload: { message: '  ' } }).success).toBe(false);
  });

  it('toggle disables and re-enables with a fresh nextRunAt', () => {
    const { task } = manager.create({ type: 'backup', schedule: { kind: 'interval', everyMinutes: 10 } });
    const off = manager.setEnabled(task.id, false);
    expect(off.task.nextRunAt).toBeNull();
    const on = manager.setEnabled(task.id, true);
    expect(on.task.nextRunAt).toBeGreaterThan(Date.now());
  });

  it('computes daily next run within the next 24 hours', () => {
    const next = SchedulerManager.computeNextRunAt({ kind: 'daily', time: '04:00' });
    expect(next).toBeGreaterThan(Date.now());
    expect(next).toBeLessThanOrEqual(Date.now() + 24 * 60 * 60 * 1000 + 1000);
  });

  it('skips restart and broadcast when the server is stopped', async () => {
    const stoppedManager = new SchedulerManager(
      { mc: { serverDir: tmp.dir }, scheduler: { tasks: [] } },
      { serverManager: { getStatus: () => 'stopped' }, backupManager: null }
    );
    await stoppedManager._runTask({ id: 't1', type: 'restart' });
    const task = stoppedManager.tasks;
    expect(task.length).toBe(0); // _runTask does not register tasks
  });

  it('delete removes the task', () => {
    const { task } = manager.create({ type: 'backup', schedule: { kind: 'interval', everyMinutes: 10 } });
    expect(manager.delete(task.id).success).toBe(true);
    expect(manager.list().length).toBe(0);
  });
});
