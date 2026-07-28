import { useCallback, useEffect, useState } from 'react';
import { ArchiveRestore, DatabaseBackup, Loader2, Trash2 } from 'lucide-react';
import PageShell from '../ui/PageShell.jsx';
import { shortSize } from '../../utils/format.js';

function formatDateTime(iso) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso));
}

export default function BackupPage({ serverStatus }) {
  const [backups, setBackups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [busyName, setBusyName] = useState(null);
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState(null); // { kind: 'restore'|'delete', name }

  const refresh = useCallback(async () => {
    try {
      const data = await fetch('/api/backups').then(res => res.json());
      setBackups(data.backups || []);
    } catch (err) {
      setNotice(`加载备份列表失败: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const createBackup = async () => {
    setCreating(true);
    setNotice('');
    try {
      const result = await fetch('/api/backups', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
        .then(res => res.json());
      if (!result.success) throw new Error(result.error || '备份失败');
      setNotice(`已创建备份: ${result.backup.name}`);
      await refresh();
    } catch (err) {
      setNotice(err.message);
    } finally {
      setCreating(false);
    }
  };

  const runConfirmed = async () => {
    const { kind, name } = confirm;
    setConfirm(null);
    setBusyName(name);
    setNotice('');
    try {
      const url = kind === 'restore'
        ? `/api/backups/${encodeURIComponent(name)}/restore`
        : `/api/backups/${encodeURIComponent(name)}`;
      const result = await fetch(url, { method: kind === 'restore' ? 'POST' : 'DELETE' }).then(res => res.json());
      if (!result.success) throw new Error(result.error || '操作失败');
      setNotice(kind === 'restore' ? `已恢复到世界目录 ${result.restoredTo}` : `已删除备份 ${name}`);
      await refresh();
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusyName(null);
    }
  };

  const serverStopped = serverStatus === 'stopped';

  return (
    <PageShell
      title="Backups"
      action={
        <button
          onClick={createBackup}
          disabled={creating}
          className="rounded-full bg-md-primary px-5 py-2 text-sm font-bold text-md-onPrimary shadow-sm disabled:opacity-50 flex items-center gap-2"
        >
          {creating ? <Loader2 size={16} className="animate-spin" /> : <DatabaseBackup size={16} />} 立即备份
        </button>
      }
    >
      <div className="flex-1 overflow-y-auto space-y-3 pr-1">
        {notice && (
          <div className="rounded-[20px] bg-md-primaryContainer/55 px-4 py-3 text-sm text-md-onPrimaryContainer">
            {notice}
          </div>
        )}

        {loading ? (
          <div className="text-sm text-md-outline px-2 py-6 text-center">加载中…</div>
        ) : backups.length === 0 ? (
          <div className="rounded-[24px] bg-md-surfaceContainer border border-md-surfaceVariant p-6 text-center text-sm text-md-outline">
            还没有备份。点击右上角「立即备份」创建第一个世界存档备份。
          </div>
        ) : (
          backups.map(backup => (
            <div
              key={backup.name}
              className="rounded-[24px] bg-md-surfaceContainer border border-md-surfaceVariant p-4 flex items-center gap-4 shadow-sm"
            >
              <div className="w-12 h-12 rounded-2xl bg-md-primaryContainer flex items-center justify-center text-md-onPrimaryContainer shrink-0">
                <DatabaseBackup size={22} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-bold text-sm truncate">{backup.name}</p>
                <p className="text-xs text-md-outline mt-1">
                  {formatDateTime(backup.createdAt)} · {shortSize(backup.sizeBytes)}
                  {backup.worldName ? ` · 世界 ${backup.worldName}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => setConfirm({ kind: 'restore', name: backup.name })}
                  disabled={busyName === backup.name || !serverStopped}
                  title={serverStopped ? '恢复此备份' : '恢复前需要先停止服务器'}
                  className="rounded-full px-4 py-2 text-xs font-bold bg-md-secondaryContainer text-md-onSecondaryContainer hover:bg-md-secondaryContainer/80 transition disabled:opacity-40 flex items-center gap-1.5"
                >
                  {busyName === backup.name ? <Loader2 size={14} className="animate-spin" /> : <ArchiveRestore size={14} />}
                  恢复
                </button>
                <button
                  onClick={() => setConfirm({ kind: 'delete', name: backup.name })}
                  disabled={busyName === backup.name}
                  className="rounded-full px-4 py-2 text-xs font-bold bg-md-errorContainer text-md-error hover:bg-md-errorContainer/80 transition disabled:opacity-40 flex items-center gap-1.5"
                >
                  <Trash2 size={14} /> 删除
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {confirm && (
        <div className="dialog-backdrop fixed inset-0 z-50 flex items-center justify-center bg-md-scrim/50 backdrop-blur-sm p-4">
          <div className="dialog-content rounded-[28px] bg-md-surfaceContainer border border-md-surfaceVariant shadow-lg max-w-sm w-full p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold">
                {confirm.kind === 'restore' ? '恢复此备份?' : '删除此备份?'}
              </h3>
              <p className="text-sm text-md-outline mt-1">
                {confirm.kind === 'restore'
                  ? `当前世界会被移入 backups 作为安全副本,然后用「${confirm.name}」覆盖世界目录。`
                  : `「${confirm.name}」将被永久删除,不可恢复。`}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirm(null)}
                className="rounded-full px-4 py-2 text-sm font-bold bg-md-surfaceVariant text-md-outline hover:bg-md-surfaceVariant/80 transition"
              >
                取消
              </button>
              <button
                onClick={runConfirmed}
                className={`rounded-full px-4 py-2 text-sm font-bold transition hover:opacity-90 ${
                  confirm.kind === 'restore' ? 'bg-md-primary text-md-onPrimary' : 'bg-md-error text-md-onPrimary'
                }`}
              >
                确认
              </button>
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}
