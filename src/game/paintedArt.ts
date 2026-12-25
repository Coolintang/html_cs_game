export type PaintId =
  | 'plaster'
  | 'plasterWarm'
  | 'stone'
  | 'crate'
  | 'roof'
  | 'meadow'
  | 'leaf'
  | 'bark'
  | 'metal'
  | 'walnut'
  | 'skySalt'
  | 'skyHarbor'
  | 'skyDusk';

const URLS: Record<PaintId, string> = {
  plaster: '/art/plaster.jpg',
  plasterWarm: '/art/plaster-warm.jpg',
  stone: '/art/stone.jpg',
  crate: '/art/crate.jpg',
  roof: '/art/roof.jpg',
  meadow: '/art/meadow.jpg',
  leaf: '/art/leaf.jpg',
  bark: '/art/bark.jpg',
  metal: '/art/metal.jpg',
  walnut: '/art/walnut.jpg',
  skySalt: '/art/sky-salt.jpg',
  skyHarbor: '/art/sky-harbor.jpg',
  skyDusk: '/art/sky-dusk.jpg',
};

const cache = new Map<PaintId, HTMLImageElement>();

export function getPaint(id: PaintId): HTMLImageElement | null {
  return cache.get(id) ?? null;
}

export function preloadPaints(): Promise<void> {
  const entries = Object.entries(URLS) as [PaintId, string][];
  return Promise.all(
    entries.map(
      ([id, url]) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.decoding = 'async';
          img.onload = () => {
            cache.set(id, img);
            resolve();
          };
          img.onerror = () => resolve();
          img.src = url;
        }),
    ),
  ).then(() => undefined);
}
