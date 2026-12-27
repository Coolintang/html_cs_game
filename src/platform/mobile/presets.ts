import type { RefObject } from 'react';
import type {
  IframeMobileBridgeMessage,
  MobileControlProfile,
  MobilePresetKind,
} from './types';

export function postMobileBridgeMessage(
  iframeRef: RefObject<HTMLIFrameElement | null>,
  msg: Omit<IframeMobileBridgeMessage, 'source' | 'version'>,
): void {
  const win = iframeRef.current?.contentWindow;
  if (!win) return;
  const payload: IframeMobileBridgeMessage = {
    source: 'saltline-mobile-pad',
    version: 1,
    ...msg,
  };
  win.postMessage(payload, '*');
}

/**
 * Generates a ready-to-use MobileControlProfile for any future iframe game
 * (or quick prototype) based on its declared `mobilePreset` in `registry.ts`.
 */
export function createIframePresetProfile(
  gameId: string,
  title: string,
  preset: Exclude<MobilePresetKind, 'none'>,
  iframeRef: RefObject<HTMLIFrameElement | null>,
): MobileControlProfile {
  const send = (msg: Omit<IframeMobileBridgeMessage, 'source' | 'version' | 'gameId'>) =>
    postMobileBridgeMessage(iframeRef, { gameId, ...msg });

  if (preset === 'arcade') {
    return {
      gameId,
      title,
      preferLandscape: false,
      showLookSurface: false,
      joysticks: [
        {
          id: 'move',
          label: '方向',
          defaultLandscape: { xPct: 14, yPct: 74, scale: 1 },
          defaultPortrait: { xPct: 22, yPct: 82, scale: 1 },
          onChange: (x, y, sprint) => send({ type: 'joystick', id: 'move', x, y, sprint }),
        },
      ],
      actions: [
        {
          id: 'action_a',
          label: 'A',
          subLabel: '确认',
          kind: 'hold',
          variant: 'danger',
          size: 'hero',
          defaultLandscape: { xPct: 88, yPct: 74, scale: 1 },
          defaultPortrait: { xPct: 82, yPct: 82, scale: 1 },
          onPress: () => send({ type: 'action', id: 'action_a', pressed: true }),
          onRelease: () => send({ type: 'action', id: 'action_a', pressed: false }),
        },
        {
          id: 'action_b',
          label: 'B',
          subLabel: '技能',
          kind: 'hold',
          variant: 'primary',
          size: 'lg',
          defaultLandscape: { xPct: 76, yPct: 80, scale: 1 },
          defaultPortrait: { xPct: 64, yPct: 85, scale: 0.95 },
          onPress: () => send({ type: 'action', id: 'action_b', pressed: true }),
          onRelease: () => send({ type: 'action', id: 'action_b', pressed: false }),
        },
      ],
      onReleaseAll: () => send({ type: 'release_all' }),
    };
  }

  if (preset === 'flight') {
    return {
      gameId,
      title,
      preferLandscape: true,
      showLookSurface: true,
      onLook: (dx, dy) => send({ type: 'look', dx, dy }),
      joysticks: [
        {
          id: 'move',
          label: '飞行',
          sprintUpThreshold: true,
          sprintLabel: '加力',
          defaultLandscape: { xPct: 14, yPct: 72, scale: 1 },
          defaultPortrait: { xPct: 21, yPct: 81, scale: 0.95 },
          onChange: (x, y, sprint) => send({ type: 'joystick', id: 'move', x, y, sprint }),
        },
      ],
      actions: [
        {
          id: 'fire',
          label: '开火',
          kind: 'hold',
          variant: 'danger',
          size: 'hero',
          dragToAim: true,
          defaultLandscape: { xPct: 87, yPct: 70, scale: 1 },
          defaultPortrait: { xPct: 82, yPct: 80, scale: 0.95 },
          onPress: () => send({ type: 'action', id: 'fire', pressed: true }),
          onRelease: () => send({ type: 'action', id: 'fire', pressed: false }),
        },
        {
          id: 'ascend',
          label: '升空',
          kind: 'hold',
          variant: 'primary',
          size: 'md',
          defaultLandscape: { xPct: 76, yPct: 58, scale: 0.95 },
          defaultPortrait: { xPct: 85, yPct: 65, scale: 0.9 },
          onPress: () => send({ type: 'action', id: 'ascend', pressed: true }),
          onRelease: () => send({ type: 'action', id: 'ascend', pressed: false }),
        },
        {
          id: 'descend',
          label: '下沉',
          kind: 'hold',
          variant: 'neutral',
          size: 'md',
          defaultLandscape: { xPct: 76, yPct: 76, scale: 0.95 },
          defaultPortrait: { xPct: 68, yPct: 70, scale: 0.9 },
          onPress: () => send({ type: 'action', id: 'descend', pressed: true }),
          onRelease: () => send({ type: 'action', id: 'descend', pressed: false }),
        },
        {
          id: 'skill',
          label: '技能',
          kind: 'tap',
          variant: 'accent',
          size: 'md',
          defaultLandscape: { xPct: 88, yPct: 48, scale: 0.95 },
          defaultPortrait: { xPct: 64, yPct: 83, scale: 0.9 },
          onTap: () => send({ type: 'action', id: 'skill', pressed: true }),
        },
      ],
      onReleaseAll: () => send({ type: 'release_all' }),
    };
  }

  // Default for 'fps' | 'vehicle' | 'aim'
  return {
    gameId,
    title,
    preferLandscape: true,
    showLookSurface: true,
    onLook: (dx, dy) => send({ type: 'look', dx, dy }),
    joysticks:
      preset === 'aim'
        ? []
        : [
            {
              id: 'move',
              label: preset === 'vehicle' ? '驾驶' : '移动',
              sprintUpThreshold: preset === 'fps',
              sprintLabel: '冲刺',
              defaultLandscape: { xPct: 14, yPct: 73, scale: 1 },
              defaultPortrait: { xPct: 21, yPct: 82, scale: 0.95 },
              onChange: (x, y, sprint) => send({ type: 'joystick', id: 'move', x, y, sprint }),
            },
          ],
    actions: [
      {
        id: 'fire',
        label: '射击',
        kind: 'hold',
        variant: 'danger',
        size: 'hero',
        dragToAim: true,
        defaultLandscape: { xPct: 87, yPct: 70, scale: 1 },
        defaultPortrait: { xPct: 82, yPct: 81, scale: 0.95 },
        onPress: () => send({ type: 'action', id: 'fire', pressed: true }),
        onRelease: () => send({ type: 'action', id: 'fire', pressed: false }),
      },
      {
        id: 'secondary',
        label: preset === 'vehicle' ? '视角' : '瞄准',
        kind: 'tap',
        variant: 'primary',
        size: 'md',
        defaultLandscape: { xPct: 75, yPct: 62, scale: 0.95 },
        defaultPortrait: { xPct: 65, yPct: 78, scale: 0.9 },
        onTap: () => send({ type: 'action', id: 'secondary', pressed: true }),
      },
      {
        id: 'reload',
        label: '装弹',
        kind: 'tap',
        variant: 'amber',
        size: 'sm',
        defaultLandscape: { xPct: 75, yPct: 80, scale: 0.95 },
        defaultPortrait: { xPct: 84, yPct: 66, scale: 0.9 },
        onTap: () => send({ type: 'action', id: 'reload', pressed: true }),
      },
    ],
    onReleaseAll: () => send({ type: 'release_all' }),
  };
}
