import { MaximizeIcon, SlidersHorizontalIcon, XIcon } from './Icons';

interface IosFullscreenModalProps {
  isStandalone: boolean;
  compactHud: boolean;
  onToggleCompactHud: () => void;
  onOpenLayoutEditor: () => void;
  onClose: () => void;
}

export function IosFullscreenModal({
  isStandalone,
  compactHud,
  onToggleCompactHud,
  onOpenLayoutEditor,
  onClose,
}: IosFullscreenModalProps) {
  return (
    <div
      className="fixed inset-0 z-55 flex items-center justify-center bg-[#061822]/82 p-3 sm:p-5 safe-top safe-bottom safe-inset-x"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="ios-scroll w-full max-w-[460px] max-h-[88dvh] overflow-y-auto rounded-[14px] border border-[#ffcf6b]/55 bg-gradient-to-b from-[#133544] to-[#09212d] p-4 sm:p-5 shadow-2xl text-[#fff7dd]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#fff6d7]/18 pb-3">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-[#ffcf6b]">
              <MaximizeIcon className="h-3.5 w-3.5" />
              <span>iOS SAFARI 全屏与视野优化</span>
            </div>
            <h2 className="mt-0.5 font-serif-display text-lg font-black text-[#fff7dd]">
              {isStandalone ? '已处于主屏幕全屏模式' : 'iPhone Safari 真全屏指引'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭全屏指引"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#fff6d7]/30 bg-[#0d2a38] text-[#fff7dd] active:scale-95 shrink-0"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 space-y-2.5 text-xs leading-relaxed text-[#dcebe2]">
          {!isStandalone ? (
            <>
              <p className="text-[#b9d4cb]">
                iOS 系统限制 iPhone 版 Safari 网页直接调用全屏接口。按以下任意一种方式即可获得完整无遮挡视野：
              </p>

              <div className="rounded-[10px] border border-[#83ebc1]/45 bg-[#0c3139]/90 p-3">
                <div className="font-bold text-[#83ebc1]">
                  方法 1：添加到主屏幕（推荐 · 真无边框全屏）
                </div>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[#e2f5ee]">
                  <li>点击 Safari 底部工具栏中间的「分享」图标（方框带向上箭头）。</li>
                  <li>向上滑动菜单，点击「添加到主屏幕」并确认添加。</li>
                  <li>从手机桌面打开「风之哨站 4K」，即可彻底隐藏地址栏并原生横屏全屏。</li>
                </ol>
              </div>

              <div className="rounded-[10px] border border-[#ffdfa9]/35 bg-[#0d2a38]/90 p-3">
                <div className="font-bold text-[#ffcf6b]">
                  方法 2：在当前 Safari 中隐藏工具栏
                </div>
                <p className="mt-1 text-[#d8e6dc]">
                  点击 Safari 地址栏左侧「页面设置 / 大小」按钮 → 选择「隐藏工具栏」，再横置手机即可大幅扩展视野。
                </p>
              </div>
            </>
          ) : (
            <div className="rounded-[10px] border border-[#83ebc1]/45 bg-[#0c3139]/90 p-3 text-[#e2f5ee]">
              你正在使用独立主屏幕全屏模式运行，已自动适配刘海/灵动岛安全区、防缩放手势和动态视口高度。
            </div>
          )}

          {/* In-app iOS Ergonomic Quick Actions */}
          <div className="rounded-[10px] border border-[#fff6d7]/20 bg-[#08202c]/90 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-bold text-[#fff7dd]">精简 HUD 沉浸模式</div>
                <div className="text-[11px] text-[#9ebdb6]">
                  缩小左上角雷达与顶部条占用，适合 iPhone 紧凑横屏
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleCompactHud}
                className={`min-h-[36px] rounded-[8px] px-3 text-xs font-bold transition-colors shrink-0 ${
                  compactHud
                    ? 'bg-[#83ebc1] text-[#0d2a34]'
                    : 'border border-[#ffdfa9]/35 bg-[#123342] text-[#fff7dd]'
                }`}
              >
                {compactHud ? '已开启' : '开启'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLayoutEditor();
              }}
              className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-[8px] border border-[#ffcf6b]/55 bg-[#ffcf6b]/18 px-3 text-xs font-bold text-[#ffe093] active:scale-[0.99]"
            >
              <SlidersHorizontalIcon className="h-3.5 w-3.5" />
              自定义触控按键位置与大小
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 flex min-h-[44px] w-full items-center justify-center rounded-[10px] bg-[#ffcf6b] text-sm font-extrabold text-[#173036] active:scale-[0.99]"
        >
          我知道了
        </button>
      </div>
    </div>
  );
}
