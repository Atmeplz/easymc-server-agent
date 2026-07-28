import { useCallback, useEffect, useState } from 'react';
import { Loader2, Megaphone, Plus, RefreshCw, Save, Timer, Trash2 } from 'lucide-react';
import PageShell from '../ui/PageShell.jsx';
import ToggleSwitch from '../setup/ToggleSwitch.jsx';

const TYPE_META = {
  restart: { label: '定时重启', icon: RefreshCw },
  backup: { label: '定时备份', icon: Save },
  broadcast: { label: '定时广播', icon: Megaphone },
};

function scheduleText(schedule) {
  if (schedule?.kind === 'interval') return `每 ${schedule.everyMinutes} 分钟`;
  if (schedule?.kind === 'daily') return `每天 ${schedule.time}`;
  return '—';
}

function formatDateTime(iso) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso));
}

const EMPTY_FORM = { type: 'backup', scheduleKind: 'interval', everyMinutes: '60', time: '04:00', message: '' };

export default function SchedulerPage() {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(EMPTY_FORM);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    try {
      const data = await fetch('/api/scheduler/tasks').then(res => res.json());
      setTasks(data.tasks || []);
    } catch (err) {
      setNotice(`加载任务失败: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const createTask = async () => {
    setCreating(true);
    setNotice('');
    try {
      const payload = {
        type: form.type,
        schedule: form.scheduleKind === 'interval'
          ? { kind: 'interval', everyMinutes: Number(form.everyMinutes) }
          : { kind: 'daily', time: form.time },
        payload: form.type === 'broadcast' ? { message: form.message } : {},
      };
      const result = await fetch('/api/scheduler/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).then(res => res.json());
      if (!result.success) throw new Error(result.error || '创建失败');
      setForm(EMPTY_FORM);
      setNotice(`已创建任务: ${result.task.name}`);
      await refresh();
    } catch (err) {
      setNotice(err.message);
    } finally {
      setCreating(false);
    }
  };

  const toggleTask = async (task, enabled) => {
    setBusyId(task.id);
    try {
      await fetch(`/api/scheduler/tasks/${encodeURIComponent(task.id)}/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      }).then(res => res.json());
      await refresh();
    } finally {
      setBusyId(null);
    }
  };

  const deleteTask = async (task) => {
    setBusyId(task.id);
    try {
      await fetch(`/api/scheduler/tasks/${encodeURIComponent(task.id)}`, { method: 'DELETE' }).then(res => res.json());
      await refresh();
    } finally {
      setBusyId(null);
    }
  };

  const inputCls = 'px-3 py-2 text-sm bg-md-bg rounded-xl border border-md-surfaceVariant outline-none focus:border-md-primary transition';

  return (
    <PageShell title="Scheduled Tasks">
      <div className="flex-1 overflow-y-auto space-y-4 pr-1">
        {/* Create form */}
        <section className="rounded-[24px] bg-md-surfaceContainer border border-md-surfaceVariant p-5 shadow-sm space-y-3">
          <p className="text-sm font-bold">新建定时任务</p>
          <div className="flex flex-wrap items-center gap-2">
            <select value={form.type} onChange={e => setForm(prev => ({ ...prev, type: e.target.value }))} className={inputCls}>
              <option value="backup">定时备份</option>
              <option value="restart">定时重启</option>
              <option value="broadcast">定时广播</option>
            </select>
            <select value={form.scheduleKind} onChange={e => setForm(prev => ({ ...prev, scheduleKind: e.target.value }))} className={inputCls}>
              <option value="interval">按间隔</option>
              <option value="daily">每天定时</option>
            </select>
            {form.scheduleKind === 'interval' ? (
              <span className="flex items-center gap-2 text-sm">
                每
                <input
                  type="number" min="1" max="10080"
                  value={form.everyMinutes}
                  onChange={e => setForm(prev => ({ ...prev, everyMinutes: e.target.value }))}
                  className={`${inputCls} w-24`}
                />
                分钟
              </span>
            ) : (
              <input
                type="time"
                value={form.time}
                onChange={e => setForm(prev => ({ ...prev, time: e.target.value }))}
                className={inputCls}
              />
            )}
            {form.type === 'broadcast' && (
              <input
                type="text"
                placeholder="广播消息内容"
                value={form.message}
                onChange={e => setForm(prev => ({ ...prev, message: e.target.value }))}
                className={`${inputCls} flex-1 min-w-40`}
              />
            )}
            <button
              onClick={createTask}
              disabled={creating}
              className="rounded-full bg-md-primary px-4 py-2 text-sm font-bold text-md-onPrimary shadow-sm disabled:opacity-50 flex items-center gap-1.5"
            >
              {creating ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} 创建
            </button>
          </div>
        </section>

        {notice && (
          <div className="rounded-[20px] bg-md-primaryContainer/55 px-4 py-3 text-sm text-md-onPrimaryContainer">
            {notice}
          </div>
        )}

        {/* Task list */}
        {loading ? (
          <div className="text-sm text-md-outline px-2 py-6 text-center">加载中…</div>
        ) : tasks.length === 0 ? (
          <div className="rounded-[24px] bg-md-surfaceContainer border border-md-surfaceVariant p-6 text-center text-sm text-md-outline">
            还没有定时任务。用上方表单创建第一个吧。
          </div>
        ) : (
          tasks.map(task => {
            const meta = TYPE_META[task.type] || { label: task.type, icon: Timer };
            const Icon = meta.icon;
            return (
              <div
                key={task.id}
                className="rounded-[24px] bg-md-surfaceContainer border border-md-surfaceVariant p-4 flex items-center gap-4 shadow-sm"
              >
                <div className="w-12 h-12 rounded-2xl bg-md-primaryContainer flex items-center justify-center text-md-onPrimaryContainer shrink-0">
                  <Icon size={22} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm truncate">
                    {task.name}
                    <span className="ml-2 text-xs font-medium text-md-outline">{meta.label} · {scheduleText(task.schedule)}</span>
                  </p>
                  <p className="text-xs text-md-outline mt-1 truncate">
                    {task.type === 'broadcast' ? `「${task.payload?.message}」 · ` : ''}
                    下次执行 {formatDateTime(task.nextRunAt)}
                    {task.lastRunAt ? ` · 上次 ${formatDateTime(task.lastRunAt)}(${task.lastResult || '—'})` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <ToggleSwitch
                    checked={Boolean(task.enabled)}
                    onChange={checked => toggleTask(task, checked)}
                  />
                  <button
                    onClick={() => deleteTask(task)}
                    disabled={busyId === task.id}
                    className="w-9 h-9 rounded-full text-md-outline hover:bg-md-error/15 hover:text-md-error transition flex items-center justify-center disabled:opacity-40"
                    title="删除任务"
                  >
                    {busyId === task.id ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </PageShell>
  );
}
