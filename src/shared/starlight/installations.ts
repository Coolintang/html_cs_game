// Static scenery shared by the 3D arena and the convoy clearance check.
export const INSTALLATIONS = [
  // Neutral Supply Pods (respawn every 40s after destruction!)
  { kind: 'supply_buoy', team: 'neutral', name: '中立能源补给仓', x: -185, y: 26, z: 128 },
  { kind: 'supply_buoy', team: 'neutral', name: '中立能源补给仓', x: 185, y: -22, z: -128 },
  { kind: 'supply_buoy', team: 'neutral', name: '中立能源补给仓', x: -195, y: 32, z: -135 },
  { kind: 'supply_buoy', team: 'neutral', name: '中立能源补给仓', x: 195, y: -28, z: 135 },
  { kind: 'supply_buoy', team: 'neutral', name: '中立能源补给仓', x: 0, y: 38, z: 210 },
  { kind: 'supply_buoy', team: 'neutral', name: '中立能源补给仓', x: 0, y: -36, z: -210 },
  // Red Forward Sentry Turrets
  { kind: 'sentry_turret', team: 'red', name: '红方浮空哨戒塔', x: -96, y: 28, z: -225 },
  { kind: 'sentry_turret', team: 'red', name: '红方浮空哨戒塔', x: 108, y: -18, z: -220 },
  { kind: 'sentry_turret', team: 'red', name: '红方浮空哨戒塔', x: -305, y: 68, z: -162 },
  // Blue Forward Sentry Turrets
  { kind: 'sentry_turret', team: 'blue', name: '蓝方浮空哨戒塔', x: 96, y: 26, z: 225 },
  { kind: 'sentry_turret', team: 'blue', name: '蓝方浮空哨戒塔', x: -108, y: -18, z: 220 },
  { kind: 'sentry_turret', team: 'blue', name: '蓝方浮空哨戒塔', x: 305, y: -58, z: 162 },
  // Neutral Orbital Relay Pods on outer A/C flanks
  { kind: 'relay_pod', team: 'neutral', name: '浮空轨道中继舱', x: -275, y: 46, z: 92 },
  { kind: 'relay_pod', team: 'neutral', name: '浮空轨道中继舱', x: 275, y: -40, z: -92 },
  { kind: 'relay_pod', team: 'neutral', name: '浮空轨道中继舱', x: -455, y: 42, z: -85 },
  { kind: 'relay_pod', team: 'neutral', name: '浮空轨道中继舱', x: 455, y: -36, z: 85 },
] as const;
