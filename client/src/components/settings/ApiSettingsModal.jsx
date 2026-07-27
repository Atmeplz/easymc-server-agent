import { useEffect, useState } from 'react';
import { Dices, KeyRound, Loader2, Save, X } from 'lucide-react';
import { AVATAR_EMOJIS, randomAvatarEmoji } from '../../constants/avatars.js';

function FieldRow({ label, hint, value, onChange, type = 'text', placeholder }) {
  return (
    <label className="block rounded-[20px] bg-md-surface border border-md-surfaceVariant px-5 py-3.5">
      <span className="block text-sm font-bold">{label}</span>
      {hint && <span className="block text-xs text-md-outline mt-0.5">{hint}</span>}
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={event => onChange(event.target.value)}
        className="mt-2 w-full px-3 py-2 text-sm bg-md-bg rounded-xl border border-md-surfaceVariant outline-none focus:border-md-primary transition"
      />
    </label>
  );
}

export default function ApiSettingsModal({ open, onClose, baseUrl, model, avatarEmoji, saving, notice, onSave }) {
  const [draft, setDraft] = useState({ baseUrl: '', model: '', apiKey: '', avatarEmoji: '' });

  // Sync drafts from props each time the modal opens.
  useEffect(() => {
    if (open) {
      setDraft({
        baseUrl,
        model,
        apiKey: '',
        avatarEmoji: avatarEmoji || randomAvatarEmoji(),
      });
    }
  }, [open, baseUrl, model, avatarEmoji]);

  if (!open) return null;

  return (
    <div
      className="dialog-backdrop fixed inset-0 z-50 flex items-center justify-center bg-md-scrim/50 backdrop-blur-md p-4"
      onClick={onClose}
    >
      <div
        className="dialog-content rounded-[28px] bg-md-surfaceContainer border border-md-surfaceVariant shadow-lg max-w-lg w-full p-6 max-h-[85vh] flex flex-col gap-5"
        onClick={event => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-md-primaryContainer flex items-center justify-center text-md-onPrimaryContainer shrink-0">
              <KeyRound size={20} />
            </div>
            <div>
              <h3 className="text-lg font-bold">API 设置中心</h3>
              <p className="text-xs text-md-outline mt-0.5">AI 接口与个人头像</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full text-md-outline hover:bg-md-surfaceVariant/70 transition flex items-center justify-center shrink-0"
            title="关闭"
            aria-label="关闭"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {/* Avatar picker */}
          <section className="rounded-[20px] bg-md-surface border border-md-surfaceVariant px-5 py-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold">头像</p>
                <p className="text-xs text-md-outline mt-0.5">显示在侧栏按钮和聊天消息旁</p>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-md-primaryContainer flex items-center justify-center text-2xl shadow-sm">
                  {draft.avatarEmoji}
                </div>
                <button
                  onClick={() => setDraft(prev => ({ ...prev, avatarEmoji: randomAvatarEmoji(prev.avatarEmoji) }))}
                  className="w-9 h-9 rounded-full bg-md-surfaceVariant text-md-outline hover:bg-md-surfaceVariant/80 transition flex items-center justify-center"
                  title="随机换一个"
                  aria-label="随机换一个头像"
                >
                  <Dices size={17} />
                </button>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-10 gap-1.5">
              {AVATAR_EMOJIS.map(emoji => {
                const selected = draft.avatarEmoji === emoji;
                return (
                  <button
                    key={emoji}
                    onClick={() => setDraft(prev => ({ ...prev, avatarEmoji: emoji }))}
                    className={`aspect-square rounded-xl text-xl flex items-center justify-center transition ${
                      selected
                        ? 'bg-md-primaryContainer ring-2 ring-md-primary scale-105'
                        : 'hover:bg-md-surfaceVariant/70'
                    }`}
                    aria-label={`选择头像 ${emoji}`}
                    aria-pressed={selected}
                  >
                    {emoji}
                  </button>
                );
              })}
            </div>
          </section>

          {/* AI API fields */}
          <FieldRow
            label="AI Base URL"
            hint="OpenAI-compatible API 地址"
            value={draft.baseUrl}
            onChange={value => setDraft(prev => ({ ...prev, baseUrl: value }))}
          />
          <FieldRow
            label="AI Model"
            hint="Agent 使用的模型名称"
            value={draft.model}
            onChange={value => setDraft(prev => ({ ...prev, model: value }))}
          />
          <FieldRow
            label="API Key"
            hint="留空则不修改已保存的 Key"
            value={draft.apiKey}
            type="password"
            placeholder="••••••••"
            onChange={value => setDraft(prev => ({ ...prev, apiKey: value }))}
          />

          {notice && (
            <div className="rounded-[20px] bg-md-primaryContainer/55 px-4 py-3 text-sm text-md-onPrimaryContainer">
              {notice}
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button
            onClick={() => onSave(draft)}
            disabled={saving}
            className="rounded-full bg-md-primary px-6 py-2.5 text-sm font-bold text-md-onPrimary shadow-sm hover:opacity-90 transition disabled:opacity-50 flex items-center gap-2"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} 保存
          </button>
        </div>
      </div>
    </div>
  );
}
