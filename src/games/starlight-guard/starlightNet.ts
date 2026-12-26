import type {
  FactionUpgradeId,
  StarlightClientMessage,
  StarlightForm,
  StarlightServerMessage,
  StarlightSimSnapshot,
  StarlightTeam,
  StarlightUnitId,
  TacticalPingKind,
  Vec3Net,
} from '../../shared/starlightProtocol';
import { StarlightWarSim } from '../../shared/starlightSim';

export type NetConnectionStatus = 'connecting' | 'online' | 'reconnecting' | 'local_fallback';

export interface StarlightNetCallbacks {
  onSnapshot: (snap: StarlightSimSnapshot) => void;
  onStatusChange?: (status: NetConnectionStatus, reconnected?: boolean) => void;
  onActionResult?: (ok: boolean, action: string, reason?: string) => void;
}

const TOKEN_STORAGE_KEY = 'starlight_guard_session_token_v1';

function getOrCreateSessionToken(): string {
  try {
    const existing = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const created = `sl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(TOKEN_STORAGE_KEY, created);
    return created;
  } catch {
    return `sl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export class StarlightNetClient {
  private ws: WebSocket | null = null;
  private status: NetConnectionStatus = 'connecting';
  private localSim: StarlightWarSim | null = null;
  private localTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private disposed = false;

  readonly sessionToken: string;
  playerId = '';
  roomId = 'starlight-alpha';
  latencyMs = 0;

  private joinConfig: {
    roomId: string;
    name: string;
    team: StarlightTeam;
    unitId: StarlightUnitId;
  } = {
    roomId: 'starlight-alpha',
    name: '星际卫士',
    team: 'blue',
    unitId: 'aegis-mk1',
  };

  constructor(private callbacks: StarlightNetCallbacks) {
    this.sessionToken = getOrCreateSessionToken();
  }

  getStatus(): NetConnectionStatus {
    return this.status;
  }

  connect(opts: { roomId: string; name: string; team: StarlightTeam; unitId: StarlightUnitId }): void {
    this.disposed = false;
    this.roomId = opts.roomId.trim() || 'starlight-alpha';
    this.joinConfig = { ...opts, roomId: this.roomId };
    this.stopLocalFallback();
    this.openSocket();
  }

  private setStatus(next: NetConnectionStatus, reconnected = false): void {
    this.status = next;
    this.callbacks.onStatusChange?.(next, reconnected);
  }

  private openSocket(): void {
    if (this.disposed) return;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws-starlight`;
    this.setStatus(this.playerId ? 'reconnecting' : 'connecting');

    let opened = false;
    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      const connectTimeout = window.setTimeout(() => {
        if (!opened && !this.disposed) {
          try {
            ws.close();
          } catch {
            // ignore
          }
          this.startLocalFallback();
        }
      }, 3500);

      ws.onopen = () => {
        opened = true;
        window.clearTimeout(connectTimeout);
        this.stopLocalFallback();
        this.send({
          type: 'join',
          roomId: this.joinConfig.roomId,
          sessionToken: this.sessionToken,
          name: this.joinConfig.name,
          team: this.joinConfig.team,
          unitId: this.joinConfig.unitId,
        });
        if (this.heartbeatTimer) window.clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = window.setInterval(() => {
          this.send({ type: 'heartbeat', ts: Date.now() });
        }, 5000);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as StarlightServerMessage;
          if (msg.type === 'welcome') {
            this.playerId = msg.playerId;
            this.roomId = msg.roomId;
            this.setStatus('online', msg.reconnected);
            this.callbacks.onSnapshot(msg.snapshot);
          } else if (msg.type === 'snapshot') {
            this.callbacks.onSnapshot(msg.snapshot);
          } else if (msg.type === 'action_result') {
            this.callbacks.onActionResult?.(msg.ok, msg.action, msg.reason);
          } else if (msg.type === 'pong') {
            this.latencyMs = Math.max(1, Math.round((Date.now() - msg.ts) * 0.5));
          }
        } catch {
          // ignore malformed packet
        }
      };

      ws.onclose = () => {
        window.clearTimeout(connectTimeout);
        if (this.heartbeatTimer) {
          window.clearInterval(this.heartbeatTimer);
          this.heartbeatTimer = null;
        }
        if (this.disposed) return;
        if (!opened) {
          this.startLocalFallback();
        } else {
          this.setStatus('reconnecting');
          this.scheduleReconnect();
        }
      };

      ws.onerror = () => {
        // handled by close/timeout
      };
    } catch {
      this.startLocalFallback();
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.disposed) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, 2000);
  }

  private startLocalFallback(): void {
    if (this.localSim || this.disposed) return;
    const sim = new StarlightWarSim({ roomId: this.joinConfig.roomId });
    const joined = sim.joinOrReconnect({
      sessionToken: this.sessionToken,
      name: this.joinConfig.name,
      team: this.joinConfig.team,
      unitId: this.joinConfig.unitId,
    });
    this.playerId = joined.player.id;
    this.localSim = sim;
    this.setStatus('local_fallback');
    this.callbacks.onSnapshot(sim.getSnapshot());
    this.localTimer = window.setInterval(() => {
      if (!this.localSim) return;
      this.localSim.step(0.1);
      this.callbacks.onSnapshot(this.localSim.getSnapshot());
    }, 100);
  }

  private stopLocalFallback(): void {
    if (this.localTimer) {
      window.clearInterval(this.localTimer);
      this.localTimer = null;
    }
    this.localSim = null;
  }

  send(msg: StarlightClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
      return;
    }
    // Route directly to local authoritative sim when in offline fallback
    const sim = this.localSim;
    if (!sim || !this.playerId) return;
    switch (msg.type) {
      case 'state':
        sim.updatePlayerState(this.playerId, msg);
        break;
      case 'select_unit':
        sim.selectUnit(this.playerId, msg.unitId);
        break;
      case 'transform': {
        const res = sim.requestTransform(this.playerId, msg.targetForm);
        if (!res.ok) this.callbacks.onActionResult?.(false, 'transform', res.reason);
        break;
      }
      case 'damage_entity':
        sim.applyDamage(this.playerId, msg.targetKind, msg.targetId, msg.amount);
        break;
      case 'repair_entity':
        sim.applyRepair(this.playerId, msg.targetKind, msg.targetId, msg.amount);
        break;
      case 'use_skill':
        sim.activatePlayerSkill(this.playerId, msg.position);
        break;
      case 'faction_upgrade': {
        const res = sim.activateFactionUpgrade(this.playerId, msg.upgradeId);
        this.callbacks.onActionResult?.(res.ok, 'faction_upgrade', res.reason);
        break;
      }
      case 'ping': {
        const res = sim.sendPing(this.playerId, msg.kind, msg.position);
        this.callbacks.onActionResult?.(res.ok, 'ping', res.reason);
        break;
      }
      case 'bot_presence':
        sim.reportBotStationPresence(msg.stations);
        break;
      case 'report_kill':
        sim.reportKill(this.playerId, msg.victimKind, msg.creditReward, msg.damageDealt ?? 0);
        break;
      case 'request_reset':
        sim.resetMatch();
        this.callbacks.onSnapshot(sim.getSnapshot());
        break;
      default:
        break;
    }
  }

  sendState(payload: Omit<Extract<StarlightClientMessage, { type: 'state' }>, 'type'>): void {
    this.send({ type: 'state', ...payload });
  }

  sendTransform(targetForm: StarlightForm): void {
    this.send({ type: 'transform', targetForm });
  }

  sendUnitSelect(unitId: StarlightUnitId): void {
    this.joinConfig.unitId = unitId;
    this.send({ type: 'select_unit', unitId });
  }

  sendDamage(
    targetKind: 'station' | 'shuttle' | 'player' | 'relay' | 'event_node',
    targetId: string,
    amount: number,
  ): void {
    this.send({ type: 'damage_entity', targetKind, targetId, amount });
  }

  sendRepair(targetKind: 'station' | 'shuttle', targetId: string, amount: number): void {
    this.send({ type: 'repair_entity', targetKind, targetId, amount });
  }

  sendUseSkill(position: Vec3Net): void {
    this.send({ type: 'use_skill', position });
  }

  sendFactionUpgrade(upgradeId: FactionUpgradeId): void {
    this.send({ type: 'faction_upgrade', upgradeId });
  }

  sendPing(kind: TacticalPingKind, position: Vec3Net): void {
    this.send({ type: 'ping', kind, position });
  }

  sendBotPresence(stations: Record<'A' | 'B' | 'C', { blue: number; red: number }>): void {
    this.send({ type: 'bot_presence', stations });
  }

  sendKill(victimKind: 'bot' | 'player', creditReward: number, damageDealt = 0): void {
    this.send({ type: 'report_kill', victimKind, creditReward, damageDealt });
  }

  sendReset(): void {
    this.send({ type: 'request_reset' });
  }

  dispose(): void {
    this.disposed = true;
    this.stopLocalFallback();
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
