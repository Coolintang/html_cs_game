import type {
  AiDifficulty,
  FactionUpgradeId,
  HitConfirmNet,
  MechaModuleId,
  StarlightClientMessage,
  StarlightForm,
  StarlightServerMessage,
  StarlightSimSnapshot,
  StarlightTeam,
  StarlightUnitId,
  TacticalPingKind,
  Vec3Net,
} from '../../shared/starlightProtocol';
import { unpackSnapshot } from '../../shared/starlight/snapshotWire';
import { StarlightWarSim } from '../../shared/starlightSim';

export type NetConnectionStatus = 'connecting' | 'online' | 'reconnecting' | 'local_fallback';

export interface StarlightNetCallbacks {
  onSnapshot: (snap: StarlightSimSnapshot) => void;
  onHitConfirm?: (receipt: HitConfirmNet) => void;
  onStatusChange?: (status: NetConnectionStatus, reconnected?: boolean) => void;
  onActionResult?: (ok: boolean, action: string, reason?: string) => void;
}

const TOKEN_STORAGE_KEY = 'starlight_guard_session_token_v2';

function getOrCreateSessionToken(): string {
  try {
    const existing = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (existing && existing.length >= 12) return existing;
    const created = `sl2-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    sessionStorage.setItem(TOKEN_STORAGE_KEY, created);
    return created;
  } catch {
    return `sl2-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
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
  isHost = false;
  latencyMs = 0;
  snapshotHz = 0;
  private joinedOnline = false;
  private lastFrameAt = 0;
  private sampleSince = 0;
  private frameCount = 0;

  get snapshotAgeMs(): number {
    return Math.max(0, Math.round(performance.now() - this.lastFrameAt));
  }

  private receiveFrame(snap: StarlightSimSnapshot): void {
    const now = performance.now();
    this.lastFrameAt = now;
    this.frameCount++;
    const elapsed = now - this.sampleSince;
    if (elapsed >= 1000) {
      this.snapshotHz = Math.round(this.frameCount * 1000 / elapsed);
      this.frameCount = 0;
      this.sampleSince = now;
    }
    this.callbacks.onSnapshot(snap);
  }

  private joinConfig: {
    roomId: string;
    name: string;
    team: StarlightTeam;
    unitId: StarlightUnitId;
    moduleId: MechaModuleId;
    aiDifficulty: AiDifficulty;
  } = {
    roomId: 'starlight-alpha',
    name: '星际卫士',
    team: 'blue',
    unitId: 'aegis-mk1',
    moduleId: 'thermal_sink',
    aiDifficulty: 'normal',
  };

  constructor(private callbacks: StarlightNetCallbacks) {
    this.sessionToken = getOrCreateSessionToken();
  }

  getStatus(): NetConnectionStatus {
    return this.status;
  }

  connect(opts: {
    roomId: string;
    name: string;
    team: StarlightTeam;
    unitId: StarlightUnitId;
    moduleId?: MechaModuleId;
    aiDifficulty?: AiDifficulty;
  }): void {
    this.disposed = false;
    this.joinedOnline = false;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.roomId = opts.roomId.trim() || 'starlight-alpha';
    this.joinConfig = {
      roomId: this.roomId,
      name: opts.name,
      team: opts.team,
      unitId: opts.unitId,
      moduleId: opts.moduleId ?? this.joinConfig.moduleId,
      aiDifficulty: opts.aiDifficulty ?? this.joinConfig.aiDifficulty,
    };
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

    if (this.heartbeatTimer) window.clearInterval(this.heartbeatTimer);
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws-starlight`;
    this.setStatus(this.playerId ? 'reconnecting' : 'connecting');

    let opened = false;
    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      const connectTimeout = window.setTimeout(() => {
        if (!opened && !this.disposed && ws === this.ws) {
          try {
            ws.close();
          } catch {
            // ignore
          }
          this.ws = null;
          this.startLocalFallback();
        }
      }, 3500);

      ws.onopen = () => {
        if (ws !== this.ws) return;
        opened = true;
        window.clearTimeout(connectTimeout);
        this.stopLocalFallback();
        this.send({
          type: 'join',
          compactV1: true,
          roomId: this.joinConfig.roomId,
          sessionToken: this.sessionToken,
          name: this.joinConfig.name,
          team: this.joinConfig.team,
          unitId: this.joinConfig.unitId,
          moduleId: this.joinConfig.moduleId,
          aiDifficulty: this.joinConfig.aiDifficulty,
        });
        this.latencyMs = this.snapshotHz = this.frameCount = 0;
        this.lastFrameAt = this.sampleSince = performance.now();
        const heartbeat = () => {
          if (this.ws !== ws || this.disposed) return;
          if (this.snapshotAgeMs > 5000 && !document.hidden) {
            this.ws = null;
            ws.close();
            if (this.heartbeatTimer) window.clearInterval(this.heartbeatTimer);
            this.setStatus('reconnecting');
            this.scheduleReconnect();
            return;
          }
          this.send({ type: 'heartbeat', ts: performance.now() });
        };
        heartbeat();
        this.heartbeatTimer = window.setInterval(heartbeat, 1000);
      };

      ws.onmessage = (ev) => {
        if (ws !== this.ws) return;
        let msg: StarlightServerMessage;
        try {
          msg = JSON.parse(String(ev.data)) as StarlightServerMessage;
          if (!msg || typeof msg !== 'object') return;
        } catch {
          return;
        }
        if (msg.type === 'welcome') {
          this.joinedOnline = true;
          this.playerId = msg.playerId;
          this.roomId = msg.roomId;
          this.isHost = msg.isHost;
          this.setStatus('online', msg.reconnected);
          this.receiveFrame(msg.snapshot);
        } else if (msg.type === 'frame_v1') {
          let frame: StarlightSimSnapshot;
          try {
            frame = unpackSnapshot(msg.snapshot);
          } catch {
            return;
          }
          this.receiveFrame(frame);
        } else if (msg.type === 'snapshot') {
          this.receiveFrame(msg.snapshot);
        } else if (msg.type === 'hit_confirm') {
          this.callbacks.onHitConfirm?.(msg.receipt);
        } else if (msg.type === 'action_result') {
          this.callbacks.onActionResult?.(msg.ok, msg.action, msg.reason);
        } else if (msg.type === 'pong') {
          this.latencyMs = Math.max(1, Math.round(performance.now() - msg.ts));
        }
      };

      ws.onclose = () => {
        window.clearTimeout(connectTimeout);
        if (ws !== this.ws) return;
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

  private emitLocalSnapshot(sim: StarlightWarSim): void {
    const team = sim.players.get(this.playerId)?.team;
    if (team) this.callbacks.onSnapshot(sim.getSnapshotForPlayer(this.playerId));
  }

  private startLocalFallback(): void {
    if (this.localSim || this.disposed) return;
    // Never silently replace a live multiplayer session with an independent world.
    if (this.joinedOnline) {
      this.setStatus('reconnecting');
      this.scheduleReconnect();
      return;
    }
    const sim = new StarlightWarSim({
      roomId: this.joinConfig.roomId,
      aiDifficulty: this.joinConfig.aiDifficulty,
    });
    const joined = sim.joinOrReconnect({
      sessionToken: this.sessionToken,
      name: this.joinConfig.name,
      team: this.joinConfig.team,
      unitId: this.joinConfig.unitId,
      moduleId: this.joinConfig.moduleId,
    });
    this.playerId = joined.player.id;
    this.isHost = true;
    this.localSim = sim;
    this.setStatus('local_fallback');
    this.emitLocalSnapshot(sim);
    this.localTimer = window.setInterval(() => {
      if (!this.localSim) return;
      this.localSim.step(1 / 30);
      this.emitLocalSnapshot(this.localSim);
    }, 33);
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
      case 'input':
        sim.applyPlayerInput(this.playerId, msg);
        break;
      case 'fire_shot': {
        const receipt = sim.processFireShot(this.playerId, msg);
        this.callbacks.onHitConfirm?.(receipt);
        break;
      }
      case 'select_unit': {
        const res = sim.selectUnit(this.playerId, msg.unitId, msg.moduleId);
        if (!res.ok) this.callbacks.onActionResult?.(false, 'select_unit', res.reason);
        break;
      }
      case 'select_module': {
        const res = sim.selectModule(this.playerId, msg.moduleId);
        this.callbacks.onActionResult?.(res.ok, 'select_module', res.reason);
        break;
      }
      case 'transform': {
        const res = sim.requestTransform(this.playerId, msg.targetForm);
        if (!res.ok) this.callbacks.onActionResult?.(false, 'transform', res.reason);
        break;
      }
      case 'reload': {
        sim.requestReload(this.playerId);
        break;
      }
      case 'repair_entity': {
        const res = sim.applyRepair(this.playerId, msg.targetKind, msg.targetId);
        this.callbacks.onActionResult?.(res.ok, 'repair_entity', res.reason);
        break;
      }
      case 'gate':
      case 'recall': {
        const res = sim.travel(this.playerId, msg.type);
        this.callbacks.onActionResult?.(res.ok, msg.type, res.reason);
        this.emitLocalSnapshot(sim);
        break;
      }
      case 'use_skill': {
        const res = sim.activatePlayerSkill(this.playerId);
        if (!res.ok) this.callbacks.onActionResult?.(false, 'use_skill', res.reason);
        break;
      }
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
      case 'request_reset':
        sim.resetMatch();
        this.emitLocalSnapshot(sim);
        break;
      default:
        break;
    }
  }

  sendInput(payload: Omit<Extract<StarlightClientMessage, { type: 'input' }>, 'type'>): void {
    this.send({ type: 'input', ...payload });
  }

  sendFireShot(payload: Omit<Extract<StarlightClientMessage, { type: 'fire_shot' }>, 'type'>): void {
    this.send({ type: 'fire_shot', ...payload });
  }

  sendTransform(targetForm: StarlightForm): void {
    this.send({ type: 'transform', targetForm });
  }

  sendReload(): void {
    this.send({ type: 'reload' });
  }

  sendUnitSelect(unitId: StarlightUnitId, moduleId?: MechaModuleId): void {
    // Keep the free opening choice independent of pending or rejected purchases.
    this.send({ type: 'select_unit', unitId, moduleId });
  }

  sendModuleSelect(moduleId: MechaModuleId): void {
    this.joinConfig.moduleId = moduleId;
    this.send({ type: 'select_module', moduleId });
  }

  sendRepair(targetKind: 'station' | 'shuttle', targetId: string): void {
    this.send({ type: 'repair_entity', targetKind, targetId });
  }

  sendUseSkill(): void {
    this.send({ type: 'use_skill' });
  }

  sendFactionUpgrade(upgradeId: FactionUpgradeId): void {
    this.send({ type: 'faction_upgrade', upgradeId });
  }

  sendPing(kind: TacticalPingKind, position: Vec3Net): void {
    this.send({ type: 'ping', kind, position });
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
