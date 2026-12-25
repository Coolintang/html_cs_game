import { useEffect, useState } from 'react';
import { SlidersHorizontalIcon, XIcon } from './Icons';
import {
  formatKeyCode,
  KEY_ACTION_LIST,
  rebindKey,
  type KeyAction,
  type KeyBindings,
} from '../game/keybindings';

interface KeybindModalProps {
  bindings: KeyBindings;
  onChange: (next: KeyBindings) => void;
  onReset: () => void;
  onClose: () => void;
}

const GROUPS: Array<{ id: 'move' | 'combat' | 'weapons'; title: string; subtitle: string }> = [
  { id: 'move', title: '移动与身法', subtitle: '支持四向战术翻滚（按方向键 + 翻滚键）' },
  { id: 'combat', title: '战斗与交互', subtitle: '搜箱/抢空投、商店、换弹与全图雷达' },
  { id: 'weapons', title: '武器与投掷物', subtitle: '含破片手雷快捷切换键' },
];

export function KeybindModal({ bindings, onChange, onReset, onClose }: KeybindModalProps) {
  const [capturing, setCapturing] = useState<KeyAction | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (capturing) {
        e.preventDefault();
        e.stopPropagation();
        if (e.code === 'Escape') {
          setCapturing(null);
          return;
        }
        // Ignore pure OS meta key
        if (e.code === 'MetaLeft' || e.code === 'MetaRight') return;
        const prevOwner = KEY_ACTION_LIST.find(
          (item) => item.action !== capturing && bindings[item.action] === e.code
        );
        const next = rebindKey(bindings, capturing, e.code);
        onChange(next);
        setCapturing(null);
        if (prevOwner) {
          setNotice(
            `已绑定 ${formatKeyCode(e.code)}，并与「${prevOwner.label}」自动互换键位避免冲突`
          );
        } else {
          setNotice(null);
        }
      } else if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [bindings, capturing, onChange, onClose]);

  return (
    <div
      className="fixed top-0 left-0 right-0 z-50 flex items-center justify-center bg-[#061822]/82 p-3 sm:p-4 safe-top safe-bottom"
      style={{ height: 'var(--app-h, 100dvh)' }}
    >
      <div
        className="ios-scroll w-full max-w-[760px] overflow-y-auto overscroll-contain rounded-[14px] border border-[#ffdfa9]/55 bg-gradient-to-b from-[#163844] to-[#0d2430] p-4 sm:p-5 shadow-2xl"
        style={{ maxHeight: 'calc(var(--app-h, 100dvh) - 1.5rem)' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-[#fff6d7]/18 pb-3.5">
          <div className="flex items-center gap-3">
            <SlidersHorizontalIcon className="h-5 w-5 text-[#ffcf6b]" />
            <div>
              <h2 className="font-serif-display text-xl font-black tracking-wide text-[#fff7dd]">
                自定义按键设置
              </h2>
              <p className="mt-0.5 text-xs text-[#b9d4cb]">
                点击任意键位按钮后按下新按键即可改键（自动本地保存，冲突键位自动互换）
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭按键设置"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#ffdfa9]/40 bg-[#112e3d] text-[#fff7dd] hover:border-[#ffcf6b] hover:bg-[#194256] transition-colors cursor-pointer"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        {notice && (
          <div className="mt-3 rounded-[8px] border border-[#ffcf6b]/45 bg-[#3d3115]/70 px-3.5 py-2 text-xs text-[#ffe8a3]">
            {notice}
          </div>
        )}

        {/* Categorized Keybinding Grid */}
        <div className="mt-4 space-y-5">
          {GROUPS.map((grp) => {
            const items = KEY_ACTION_LIST.filter((i) => i.group === grp.id);
            return (
              <div key={grp.id}>
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <span className="text-xs font-bold tracking-wide text-[#ffcf6b]">
                    {grp.title}
                  </span>
                  <span className="text-[11px] text-[#98bcb4]">{grp.subtitle}</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {items.map((item) => {
                    const isListening = capturing === item.action;
                    return (
                      <div
                        key={item.action}
                        className={`flex items-center justify-between gap-3 rounded-[9px] border px-3 py-2 transition-colors ${
                          isListening
                            ? 'border-[#ffcf6b] bg-[#2a4536]/85'
                            : 'border-[#ffdfa9]/22 bg-[#0b2330]/90'
                        }`}
                      >
                        <span className="text-xs font-medium text-[#e4f0e8]">{item.label}</span>
                        <button
                          type="button"
                          onClick={() => setCapturing(isListening ? null : item.action)}
                          className={`min-w-[92px] rounded-[7px] border px-3 py-1 font-mono-num text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                            isListening
                              ? 'border-[#ffcf6b] bg-[#ffcf6b] text-[#173036]'
                              : 'border-[#ffdfa9]/40 bg-[#143747] text-[#fff7dd] hover:border-[#ffcf6b] hover:bg-[#1d4b60]'
                          }`}
                        >
                          {isListening ? '请按键...' : formatKeyCode(bindings[item.action])}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#fff6d7]/18 pt-3.5">
          <button
            type="button"
            onClick={() => {
              onReset();
              setCapturing(null);
              setNotice('已恢复全部默认按键配置');
            }}
            className="rounded-[8px] border border-[#ff6846]/45 bg-[#3b1c1c]/80 px-4 py-2 text-xs font-semibold text-[#ffd8ce] hover:border-[#ff8566] hover:bg-[#4e2424] transition-colors cursor-pointer"
          >
            恢复默认按键
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[9px] border-b-[3px] border-[#b87d36] px-6 py-2 text-xs font-extrabold text-[#1b3438] transition-transform active:translate-y-[1px] cursor-pointer"
            style={{
              background: 'linear-gradient(180deg, #ffe093 0%, #ffc255 100%)',
            }}
          >
            保存并关闭
          </button>
        </div>
      </div>
    </div>
  );
}
