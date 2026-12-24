export type KeyAction =
  | 'moveForward'
  | 'moveBack'
  | 'moveLeft'
  | 'moveRight'
  | 'jump'
  | 'walk'
  | 'crouch'
  | 'sprint'
  | 'roll'
  | 'reload'
  | 'interact'
  | 'buyMenu'
  | 'inspect'
  | 'quickSwitch'
  | 'scopeToggle'
  | 'fullMap'
  | 'slotPrimary'
  | 'slotSecondary'
  | 'slotKnife'
  | 'slotGrenade'
  | 'grenadeSmoke'
  | 'grenadeFlash'
  | 'grenadeMolotov'
  | 'grenadeFrag';

export type KeyBindings = Record<KeyAction, string>;

export const DEFAULT_KEYBINDINGS: KeyBindings = {
  moveForward: 'KeyW',
  moveBack: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  jump: 'Space',
  walk: 'ShiftLeft',
  crouch: 'KeyC',
  sprint: 'KeyX',
  roll: 'KeyZ',
  reload: 'KeyR',
  interact: 'KeyE',
  buyMenu: 'KeyB',
  inspect: 'KeyF',
  quickSwitch: 'KeyQ',
  scopeToggle: 'KeyV',
  fullMap: 'KeyM',
  slotPrimary: 'Digit1',
  slotSecondary: 'Digit2',
  slotKnife: 'Digit3',
  slotGrenade: 'Digit4',
  grenadeSmoke: 'Digit5',
  grenadeFlash: 'Digit6',
  grenadeMolotov: 'Digit7',
  grenadeFrag: 'Digit8',
};

export interface KeyActionMeta {
  action: KeyAction;
  label: string;
  group: 'move' | 'combat' | 'weapons';
}

export const KEY_ACTION_LIST: KeyActionMeta[] = [
  { action: 'moveForward', label: '前进', group: 'move' },
  { action: 'moveBack', label: '后退', group: 'move' },
  { action: 'moveLeft', label: '左移', group: 'move' },
  { action: 'moveRight', label: '右移', group: 'move' },
  { action: 'jump', label: '跳跃', group: 'move' },
  { action: 'crouch', label: '蹲伏 / 钻管道', group: 'move' },
  { action: 'walk', label: '静步', group: 'move' },
  { action: 'sprint', label: '战术冲刺', group: 'move' },
  { action: 'roll', label: '四向战术翻滚', group: 'move' },
  { action: 'reload', label: '换弹', group: 'combat' },
  { action: 'interact', label: '开箱 / 抢夺空投', group: 'combat' },
  { action: 'buyMenu', label: '军械商店', group: 'combat' },
  { action: 'scopeToggle', label: '瞄准 / 开镜备用键', group: 'combat' },
  { action: 'quickSwitch', label: '快速切枪', group: 'combat' },
  { action: 'inspect', label: '检视武器', group: 'combat' },
  { action: 'fullMap', label: '战术全图', group: 'combat' },
  { action: 'slotPrimary', label: '主武器', group: 'weapons' },
  { action: 'slotSecondary', label: '副武器', group: 'weapons' },
  { action: 'slotKnife', label: '战术军刀', group: 'weapons' },
  { action: 'slotGrenade', label: '投掷物循环', group: 'weapons' },
  { action: 'grenadeSmoke', label: '烟雾弹', group: 'weapons' },
  { action: 'grenadeFlash', label: '闪光弹', group: 'weapons' },
  { action: 'grenadeMolotov', label: '燃烧弹', group: 'weapons' },
  { action: 'grenadeFrag', label: '破片手雷', group: 'weapons' },
];

const STORAGE_KEY = 'csweb_keybindings_v1';

export function formatKeyCode(code: string): string {
  if (!code) return '?';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num${code.slice(6)}`;
  switch (code) {
    case 'Space':
      return 'Space';
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'Shift';
    case 'ControlLeft':
    case 'ControlRight':
      return 'Ctrl';
    case 'AltLeft':
    case 'AltRight':
      return 'Alt';
    case 'Tab':
      return 'Tab';
    case 'CapsLock':
      return 'Caps';
    case 'Backquote':
      return '`';
    case 'Minus':
      return '-';
    case 'Equal':
      return '=';
    case 'BracketLeft':
      return '[';
    case 'BracketRight':
      return ']';
    case 'Semicolon':
      return ';';
    case 'Quote':
      return "'";
    case 'Comma':
      return ',';
    case 'Period':
      return '.';
    case 'Slash':
      return '/';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    default:
      return code;
  }
}

export function loadKeyBindings(): KeyBindings {
  const result: KeyBindings = { ...DEFAULT_KEYBINDINGS };
  try {
    if (typeof window === 'undefined' || !window.localStorage) return result;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return result;
    const parsed = JSON.parse(raw) as Partial<Record<KeyAction, unknown>>;
    for (const key of Object.keys(DEFAULT_KEYBINDINGS) as KeyAction[]) {
      const val = parsed[key];
      if (typeof val === 'string' && val.length > 0 && val.length <= 24) {
        result[key] = val;
      }
    }
  } catch {
    // Fallback to defaults if storage unavailable
  }
  return result;
}

export function saveKeyBindings(bindings: KeyBindings): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings));
    }
  } catch {
    // Ignore storage quota errors
  }
}

/** Rebind a single action; if another action already uses that key, swap them cleanly. */
export function rebindKey(
  bindings: KeyBindings,
  action: KeyAction,
  newCode: string
): KeyBindings {
  if (!newCode || newCode === 'Escape') return bindings;
  const next: KeyBindings = { ...bindings };
  const prevCode = next[action];
  if (prevCode === newCode) return next;
  for (const key of Object.keys(next) as KeyAction[]) {
    if (key !== action && next[key] === newCode) {
      next[key] = prevCode;
    }
  }
  next[action] = newCode;
  return next;
}
