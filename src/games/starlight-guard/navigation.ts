import type { StarlightSimSnapshot, Vec3Net } from '../../shared/starlightProtocol';
import { FRONTIER, deliveryZone, homeOf } from '../../shared/starlight/frontier';

export function flightGuide(snapshot: StarlightSimSnapshot | null, id: string | null, position: Vec3Net, yaw: number) {
  const pilot = snapshot?.players.find((p) => p.id === id);
  if (!snapshot || !pilot?.alive) return;
  const { players, matchTime: now } = snapshot;
  const zone = deliveryZone({ team: pilot.team, position }, snapshot.stations);
  const gate = players.find((p) => p.team === pilot.team && p.gate && p.gate.expires > now)?.gate;
  const remaining = (until = 0) => Math.max(0, Math.ceil(until - now));
  const bearing = (p: Vec3Net) => {
    const x = p.x - position.x,
      y = p.y - position.y,
      z = p.z - position.z;
    const heading = Math.atan2(x, -z) + yaw;
    const angle = Math.round((Math.atan2(Math.sin(heading), Math.cos(heading)) * 180) / Math.PI);
    return (
      (Math.abs(angle) <= 4 ? '↑' : (angle > 0 ? '右' : '左') + Math.abs(angle) + '°') +
      ' ' +
      Math.round(Math.hypot(x, y, z)) +
      'm' +
      (Math.abs(y) > 15 ? (y > 0 ? ' ↗' : ' ↘') + Math.round(Math.abs(y)) : '')
    );
  };
  const hostile = players
    .filter((p) => p.cargo && p.team !== pilot.team)
    .sort(
      (a, b) =>
        Math.hypot(a.position.x - position.x, a.position.z - position.z) -
        Math.hypot(b.position.x - position.x, b.position.z - position.z),
    )[0];
  const ally = players.find((p) => p.cargo && p.team === pilot.team && p !== pilot);
  const tower = snapshot.batteries.find((b) => b.lockId === pilot.id);
  const target = hostile ?? ally;
  const cargo = pilot.cargo;
  const recall = remaining(pilot.recallUntil);
  const jump = remaining(pilot.jumpUntil);
  const deploy = remaining(pilot.deployUntil);
  const sector =
    gate &&
    snapshot.stations.reduce((a, b) => {
      const distance = (p: Vec3Net) => Math.hypot(p.x - gate.position.x, p.z - gate.position.z);
      return distance(a.position) <= distance(b.position) ? a : b;
    });
  const home = homeOf(pilot.team);
  const homeDistance = Math.hypot(home.x - position.x, home.y - position.y, home.z - position.z);
  return {
    home: cargo
      ? zone.inside
        ? '交付中 ' + Math.floor(cargo.progress * 100) + '%'
        : '运 ' + cargo.energyValue + ' → ' + zone.label + ' ' + bearing(zone.position)
      : (recall ? '返航 ' + recall + 's' : '返航') +
        (homeDistance > FRONTIER.berth ? ' · ' + bearing(home) : ' · 已入港'),
    gate: cargo
      ? '跃迁锁定'
      : gate
        ? (zone.inside
            ? jump
              ? '冷却 ' + jump + 's'
              : '增援 ' + sector?.id + ' 区'
            : '回站增援 ' + sector?.id + ' 区') +
          ' · ' +
          remaining(gate.expires) +
          's'
        : pilot.role === 'recon'
          ? deploy
            ? '部署 ' + deploy + 's'
            : '部署虫洞'
          : '等待虫洞',
    warning: tower
      ? '炮台锁定 · ' + Math.max(0, tower.fireAt - now).toFixed(1) + 's'
      : cargo
        ? '坐标公开 · 在交付区停留 2 秒'
        : target
          ? (hostile ? '围剿 ' : '护送 ') + target.name.slice(0, 8) + ' · ' + bearing(target.position)
          : '',
    danger: !!tower || !!hostile || !!cargo,
  };
}
