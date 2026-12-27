import type { Express } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { field } from '../game/SkyportMaps.mjs';
import { COMBAT_PROTOCOL_VERSION, resolveArmorDamage } from '../shared/combat.ts';
import {
  EXTRACTION_RAID_SEC,
  ITEM_COSTS,
  MAX_WS_BUFFERED_BYTES,
  TDM_WIN_TARGET,
  VALID_HELD_ITEMS,
  WEAPON_MAX_DMG,
  assignExtractionSquad,
  clampNum,
  countRoomSquads,
  countRoomTeams,
  createRandomNukeDrop,
  createReplenishCrates,
  createSafeExtractionZones,
  getRoomStormRadius,
  normalizeGameMode,
  normalizeMapId,
  normalizeSquadChoice,
  pickSpawn,
  sanitizeText,
  type GameMode,
  type MapId,
  type RoomState,
  type ServerPlayer,
  type SpawnPoint,
  type SquadId,
  type TeamId,
} from './saltlineExtraction.ts';

export function attachSaltlineServer(app: Express) {
  const rooms = new Map<string, RoomState>();
  const connectedPlayers = new Map<string, ServerPlayer>();
  let nextPlayerSeq = 1;

  function cleanupEmptyRoom(roomId: string): boolean {
    const room = rooms.get(roomId);
    if (!room) return false;
    room.players.forEach((p, pid) => {
      if (p.ws.readyState !== WebSocket.OPEN) {
        room.players.delete(pid);
        if (p.roomId === roomId) p.roomId = null;
      }
    });
    if (room.players.size > 0) return false;
    if (room.tdmResetTimer) {
      clearTimeout(room.tdmResetTimer);
      room.tdmResetTimer = undefined;
    }
    room.openedCrates.clear();
    room.dynamicCrates = [];
    room.destroyedObstacles.clear();
    room.processedShots.clear();
    room.activeNukeDrop = null;
    rooms.delete(roomId);
    return true;
  }

  function getLobbyStats() {
    let total = 0;
    const list: Array<{
      roomId: string;
      mapId: MapId;
      gameMode: GameMode;
      botCount: number;
      ctCount: number;
      tCount: number;
      squadCounts: [number, number, number, number];
      count: number;
      max: number;
    }> = [];
    rooms.forEach((room, roomId) => {
      if (room.players.size > 0) {
        total += room.players.size;
        const { ctCount, tCount } = countRoomTeams(room);
        const squadCounts = countRoomSquads(room);
        list.push({
          roomId,
          mapId: room.mapId,
          gameMode: room.gameMode,
          botCount: room.botCount,
          ctCount,
          tCount,
          squadCounts,
          count: room.players.size,
          max: 16,
        });
      }
    });
    if (!list.some((r) => r.roomId === 'dust2-public')) {
      list.unshift({
        roomId: 'dust2-public',
        mapId: 'dust2',
        gameMode: 'tdm',
        botCount: 3,
        ctCount: 0,
        tCount: 0,
        squadCounts: [0, 0, 0, 0],
        count: 0,
        max: 16,
      });
    }
    return { total, list };
  }

  function broadcastLobbyStats() {
    const payload = JSON.stringify({
      type: 'lobbyStats',
      stats: getLobbyStats(),
    });
    connectedPlayers.forEach((p) => {
      if (p.roomId === null && p.ws.readyState === WebSocket.OPEN) {
        p.ws.send(payload);
      }
    });
  }

  function getOrCreateRoom(
    roomId: string,
    preferredMap: MapId,
    preferredMode: GameMode,
    preferredBotCount?: number
  ): RoomState {
    let room = rooms.get(roomId);
    if (!room) {
      const defaultBots = preferredMode === 'extraction' ? 4 : 3;
      const initialBots =
        typeof preferredBotCount === 'number' && Number.isFinite(preferredBotCount)
          ? Math.max(0, Math.min(12, Math.round(preferredBotCount)))
          : defaultBots;
      room = {
        mapId: preferredMap,
        gameMode: preferredMode,
        botCount: initialBots,
        roomEpoch: 1,
        tick: 0,
        ctScore: 0,
        tScore: 0,
        teamWinner: null,
        openedCrates: new Set<string>(),
        dynamicCrates: [],
        nextCrateRespawnAt: Date.now() + 15000,
        extractionZones: createSafeExtractionZones(
          preferredMap,
          Number(field(preferredMap).storm) || 56,
          2
        ),
        nextExtractRefreshAt: Date.now() + 55000,
        destroyedObstacles: new Set<string>(),
        activeNukeDrop: null,
        nextNukeDropAt: Date.now() + 18000 + Math.floor(Math.random() * 14000),
        processedShots: new Map<string, number>(),
        raidStartedAt: Date.now(),
        raidEndedUntil: 0,
        players: new Map<string, ServerPlayer>(),
      };
      rooms.set(roomId, room);
    }
    return room;
  }

  function broadcastRoom(roomId: string, msg: object, excludeId?: string) {
    const room = rooms.get(roomId);
    if (!room) return;
    const raw = JSON.stringify(msg);
    room.players.forEach((p) => {
      if (p.id !== excludeId && p.ws.readyState === WebSocket.OPEN) {
        p.ws.send(raw);
      }
    });
  }

  function checkTdmRoundWin(roomId: string, room: RoomState) {
    if (room.gameMode !== 'tdm' || room.teamWinner) return;
    if (room.ctScore >= TDM_WIN_TARGET) {
      room.teamWinner = 'CT';
    } else if (room.tScore >= TDM_WIN_TARGET) {
      room.teamWinner = 'T';
    }
    if (room.teamWinner) {
      broadcastRoom(roomId, {
        type: 'teamWin',
        winner: room.teamWinner,
        ctScore: room.ctScore,
        tScore: room.tScore,
      });
      if (room.tdmResetTimer) {
        clearTimeout(room.tdmResetTimer);
      }
      room.tdmResetTimer = setTimeout(() => {
        const r = rooms.get(roomId);
        if (!r) return;
        r.tdmResetTimer = undefined;
        r.ctScore = 0;
        r.tScore = 0;
        r.teamWinner = null;
      }, 5000);
    }
  }

  app.get('/api/rooms', (_req, res) => {
    res.json(getLobbyStats());
  });

  const wss = new WebSocketServer({ noServer: true });

  wss.on('connection', (ws) => {
    const id = `p-${nextPlayerSeq++}`;
    const sp = pickSpawn();

    const player: ServerPlayer = {
      id,
      ws,
      isAlive: true,
      lastSeenAt: Date.now(),
      lastDeathAt: 0,
      roomId: null,
      name: `Operator_${id.split('-')[1]}`,
      team: nextPlayerSeq % 2 === 0 ? 'CT' : 'T',
      squadId: 1,
      lifeId: 1,
      x: sp.x,
      y: sp.y,
      z: sp.z,
      yaw: sp.yaw,
      pitch: 0,
      crouching: false,
      airborne: false,
      hp: 100,
      armor: 0,
      hasHelmet: false,
      score: 0,
      pendingScore: 0,
      lastExtractAlertAt: 0,
      alive: true,
      kills: 0,
      deaths: 0,
      headshots: 0,
      weaponKey: 'usps',
    };
    connectedPlayers.set(id, player);

    ws.on('pong', () => {
      player.isAlive = true;
      player.lastSeenAt = Date.now();
    });

    ws.send(
      JSON.stringify({
        type: 'welcome',
        id,
        team: player.team,
        spawn: sp,
        stats: getLobbyStats(),
      })
    );

    const leaveCurrentRoom = () => {
      const prevRoomId = player.roomId;
      if (!prevRoomId) return;
      player.roomId = null;
      const room = rooms.get(prevRoomId);
      if (room) {
        room.players.delete(player.id);
        cleanupEmptyRoom(prevRoomId);
      }
      broadcastLobbyStats();
    };

    ws.on('message', (raw) => {
      player.isAlive = true;
      player.lastSeenAt = Date.now();
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'leave') {
        leaveCurrentRoom();
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'left',
              stats: getLobbyStats(),
            })
          );
        }
        return;
      }

      if (msg.type === 'ping') {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'pong',
              t: typeof msg.t === 'number' ? msg.t : Date.now(),
              serverTime: Date.now(),
              stats: getLobbyStats(),
            })
          );
        }
        return;
      }

      if (msg.type === 'join') {
        const targetRoom = sanitizeText(msg.roomId, 'dust2-public', 24).toLowerCase();
        const cleanName = sanitizeText(msg.name, player.name, 16);
        const requestedMap = normalizeMapId(msg.mapId);
        const requestedMode = normalizeGameMode(msg.gameMode);
        const preferredTeam = msg.team === 'CT' || msg.team === 'T' ? (msg.team as TeamId) : 'auto';
        const preferredSquad = normalizeSquadChoice(msg.squadId);
        const hasRequestedBotCount = typeof msg.botCount === 'number' && Number.isFinite(msg.botCount);
        const requestedBotCount = hasRequestedBotCount
          ? Math.max(0, Math.min(12, Math.round(msg.botCount as number)))
          : undefined;
        player.name = cleanName;

        const room = getOrCreateRoom(targetRoom, requestedMap, requestedMode, requestedBotCount);
        if (player.roomId !== targetRoom && room.players.size >= 16) {
          ws.send(
            JSON.stringify({
              type: 'error',
              message: '房间已满 (16/16)，请更换房间号。',
            })
          );
          return;
        }

        const changedMap08 =
          room.mapId !== requestedMap && room.players.size === 1 && room.players.has(player.id);
        if (room.players.size === 0 || (room.players.size === 1 && room.players.has(player.id))) {
          if (room.mapId !== requestedMap || room.gameMode !== requestedMode) {
            room.openedCrates.clear();
            room.dynamicCrates = [];
            room.destroyedObstacles.clear();
            room.activeNukeDrop = null;
            room.nextCrateRespawnAt = Date.now() + 15000;
            room.extractionZones = createSafeExtractionZones(
              requestedMap,
              Number(field(requestedMap).storm) || 56,
              2
            );
            room.nextExtractRefreshAt = Date.now() + 55000;
            room.raidStartedAt = Date.now();
            room.raidEndedUntil = 0;
            room.roomEpoch += 1;
          }
          room.mapId = requestedMap;
          room.gameMode = requestedMode;
          if (requestedBotCount !== undefined) {
            room.botCount = requestedBotCount;
          }
        }

        const { ctCount, tCount } = countRoomTeams(room, player.id);
        let chosenTeam: TeamId;
        if (preferredTeam === 'CT' || preferredTeam === 'T') {
          chosenTeam = preferredTeam;
        } else {
          chosenTeam = ctCount <= tCount ? 'CT' : 'T';
        }
        const chosenSquad: SquadId = assignExtractionSquad(room, preferredSquad, player.id);

        const switchingRoom = player.roomId !== targetRoom;
        const switchingTeam = player.team !== chosenTeam;
        const switchingSquad = room.gameMode === 'extraction' && player.squadId !== chosenSquad;

        if (switchingRoom) {
          leaveCurrentRoom();
          player.roomId = targetRoom;
          room.players.set(player.id, player);
        }

        player.team = chosenTeam;
        player.squadId = chosenSquad;

        if (switchingRoom || switchingTeam || switchingSquad || changedMap08) {
          const respawnPt = pickSpawn(room, player.team, player.squadId);
          player.x = respawnPt.x;
          player.y = respawnPt.y;
          player.z = respawnPt.z;
          player.yaw = respawnPt.yaw;
          player.tactical = 0;
          player.hp = 100;
          player.pendingScore = 0;
          player.lastExtractAlertAt = 0;
          player.alive = true;
          player.lifeId += 1;
        }

        const raidElapsed = Math.floor((Date.now() - room.raidStartedAt) / 1000);
        const raidTimeLeft = Math.max(0, EXTRACTION_RAID_SEC - raidElapsed);

        ws.send(
          JSON.stringify({
            type: 'joined',
            protocolVersion: COMBAT_PROTOCOL_VERSION,
            roomEpoch: room.roomEpoch,
            lifeId: player.lifeId,
            roomId: targetRoom,
            mapId: room.mapId,
            gameMode: room.gameMode,
            botCount: room.botCount,
            team: player.team,
            squadId: player.squadId,
            score: player.score,
            pendingScore: player.pendingScore,
            ctScore: room.ctScore,
            tScore: room.tScore,
            teamWinner: room.teamWinner,
            openedCrates: Array.from(room.openedCrates),
            dynamicCrates: room.dynamicCrates,
            extractionZones: room.extractionZones,
            destroyedObstacles: Array.from(room.destroyedObstacles),
            activeNukeDrop: room.activeNukeDrop,
            raidTimeLeft,
            spawn: { x: player.x, y: player.y, z: player.z, yaw: player.yaw },
            stats: getLobbyStats(),
          })
        );
        broadcastLobbyStats();
        return;
      }

      if (!player.roomId) return;

      const bounds08 = field(rooms.get(player.roomId)?.mapId ?? 'dust2');
      if (msg.type === 'state') {
        if (!player.alive) return;
        player.x = clampNum(msg.x, -bounds08.limitX, bounds08.limitX, player.x);
        player.y = clampNum(msg.y, 0, 18, player.y);
        player.z = clampNum(msg.z, -bounds08.limitZ, bounds08.limitZ, player.z);
        player.yaw = clampNum(msg.yaw, -100, 100, player.yaw);
        player.pitch = clampNum(msg.pitch, -1.6, 1.6, 0);
        player.crouching = Boolean(msg.crouching);
        player.airborne = Boolean(msg.airborne);
        player.tactical = Math.round(clampNum(msg.m, 0, 600, 0));
        if (typeof msg.weaponKey === 'string' && VALID_HELD_ITEMS.has(msg.weaponKey)) {
          player.weaponKey = msg.weaponKey;
        }
      } else if (msg.type === 'buy') {
        const itemId = typeof msg.itemId === 'string' ? msg.itemId : '';
        const cost = ITEM_COSTS[itemId];
        if (!cost || !player.alive) return;
        if (player.score <= 0 || player.score < cost) {
          ws.send(
            JSON.stringify({
              type: 'buyResult',
              ok: false,
              itemId,
              score: player.score,
              reason: player.score <= 0 ? '无得分或负得分，无法购买装备' : '积分不足',
            })
          );
          return;
        }
        player.score -= cost;
        if (itemId === 'armor') {
          player.armor = 100;
          player.hasHelmet = true;
        }
        ws.send(
          JSON.stringify({
            type: 'buyResult',
            ok: true,
            itemId,
            score: player.score,
            armor: player.armor,
            hasHelmet: player.hasHelmet,
          })
        );
      } else if (msg.type === 'setBots') {
        const room = rooms.get(player.roomId);
        if (!room) return;
        const nextCount = Math.max(0, Math.min(12, Math.round(clampNum(msg.count, 0, 12, room.botCount))));
        room.botCount = nextCount;
        broadcastRoom(player.roomId, {
          type: 'roomBots',
          botCount: room.botCount,
        });
      } else if (msg.type === 'botScore') {
        const room = rooms.get(player.roomId);
        if (room && room.botCount <= 0) return;
        const delta = clampNum(msg.delta, -200, 400, 0);
        if (room && room.gameMode === 'extraction') {
          if (delta > 0) {
            player.pendingScore = clampNum(player.pendingScore + delta, 0, 99999, player.pendingScore);
            player.kills += 1;
            if (msg.isHead) player.headshots += 1;
          } else if (delta < 0) {
            player.pendingScore = 0;
            player.deaths += 1;
            player.armor = 0;
            player.hasHelmet = false;
          }
        } else {
          player.score = clampNum(player.score + delta, -5000, 99999, player.score);
          if (delta > 0) {
            player.kills += 1;
            if (msg.isHead) player.headshots += 1;
            if (room && room.gameMode === 'tdm' && !room.teamWinner) {
              if (player.team === 'CT') room.ctScore += 1;
              else room.tScore += 1;
              checkTdmRoundWin(player.roomId, room);
            }
          } else if (delta < 0) {
            player.deaths += 1;
            player.armor = 0;
            player.hasHelmet = false;
            if (room && room.gameMode === 'tdm' && !room.teamWinner) {
              if (player.team === 'CT') room.tScore += 1;
              else room.ctScore += 1;
              checkTdmRoundWin(player.roomId, room);
            }
          }
        }
      } else if (msg.type === 'lootCrate') {
        const room = rooms.get(player.roomId);
        if (!room || room.gameMode !== 'extraction' || !player.alive) return;
        const crateId = sanitizeText(msg.crateId, '', 48);
        if (!crateId || room.openedCrates.has(crateId)) return;
        room.openedCrates.add(crateId);
        room.dynamicCrates = room.dynamicCrates.filter((c) => c.id !== crateId);
        const bonusScore = clampNum(msg.scoreBonus, 0, 1500, 0);
        if (bonusScore > 0) {
          player.pendingScore = clampNum(
            player.pendingScore + Math.round(bonusScore),
            0,
            999999,
            player.pendingScore
          );
        }
        broadcastRoom(player.roomId, {
          type: 'crateOpened',
          crateId,
          openerId: player.id,
          openerName: player.name,
        });
      } else if (msg.type === 'claimNuke') {
        const room = rooms.get(player.roomId);
        if (!room || room.gameMode !== 'extraction' || !player.alive) return;
        const dropId = sanitizeText(msg.dropId, '', 48);
        if (!room.activeNukeDrop || room.activeNukeDrop.claimedBy || room.activeNukeDrop.dropId !== dropId) {
          return;
        }
        room.activeNukeDrop.claimedBy = player.id;
        room.activeNukeDrop.claimedByName = player.name;
        room.nextNukeDropAt = Date.now() + 75000 + Math.floor(Math.random() * 25000);
        broadcastRoom(player.roomId, {
          type: 'nukeClaimed',
          dropId,
          claimerId: player.id,
          claimerName: player.name,
          zoneName: room.activeNukeDrop.zoneName,
        });
      } else if (msg.type === 'laserBeam') {
        const room = rooms.get(player.roomId);
        if (!room || (!player.alive && Date.now() - player.lastDeathAt > 500)) return;
        if (!Array.isArray(msg.from) || !Array.isArray(msg.to)) return;
        const rawIds: unknown[] = Array.isArray(msg.destroyedIds) ? msg.destroyedIds : [];
        const destroyedIds: string[] = [];
        for (const item of rawIds) {
          if (typeof item === 'string' && /^(obs-\d{1,4}|glass-\d{1,3})$/.test(item) && destroyedIds.length < 64) {
            room.destroyedObstacles.add(item);
            destroyedIds.push(item);
          }
        }
        broadcastRoom(
          player.roomId,
          {
            type: 'laserBeam',
            shooterId: player.id,
            from: [
              clampNum(msg.from[0], -bounds08.limitX - 2, bounds08.limitX + 2),
              clampNum(msg.from[1], -5, 28),
              clampNum(msg.from[2], -bounds08.limitZ - 2, bounds08.limitZ + 2),
            ],
            to: [
              clampNum(msg.to[0], -280, 280),
              clampNum(msg.to[1], -20, 90),
              clampNum(msg.to[2], -280, 280),
            ],
            destroyedIds,
            allDestroyedObstacles: Array.from(room.destroyedObstacles),
          },
          player.id
        );
      } else if (msg.type === 'shatterGlass') {
        const room = rooms.get(player.roomId);
        if (!room || (!player.alive && Date.now() - player.lastDeathAt > 500)) return;
        const glassId = typeof msg.glassId === 'string' ? msg.glassId : '';
        if (!/^glass-\d{1,3}$/.test(glassId)) return;
        if (room.destroyedObstacles.has(glassId) || room.destroyedObstacles.size >= 256) return;
        room.destroyedObstacles.add(glassId);
        broadcastRoom(
          player.roomId,
          {
            type: 'glassShattered',
            glassId,
            shooterId: player.id,
          },
          player.id
        );
      } else if (msg.type === 'extractAlert') {
        const room = rooms.get(player.roomId);
        if (!room || room.gameMode !== 'extraction' || !player.alive || room.raidEndedUntil > 0) return;
        const nowMs = Date.now();
        if (msg.state === 'start' && nowMs - player.lastExtractAlertAt >= 7000) {
          player.lastExtractAlertAt = nowMs;
          const zoneName = sanitizeText(msg.zoneName, '撤离点', 28);
          broadcastRoom(
            player.roomId,
            {
              type: 'playerExtracting',
              playerId: player.id,
              playerName: player.name,
              zoneName,
              x: clampNum(msg.x, -bounds08.limitX, bounds08.limitX, player.x),
              z: clampNum(msg.z, -bounds08.limitZ, bounds08.limitZ, player.z),
              state: 'start',
            },
            player.id
          );
        }
      } else if (msg.type === 'extractSuccess') {
        const room = rooms.get(player.roomId);
        if (!room || room.gameMode !== 'extraction' || !player.alive || room.raidEndedUntil > 0) return;
        const dropBagBonus = clampNum(msg.dropBagBonus, 0, 4000, 0);
        const clientPayout = clampNum(msg.payout, 0, 12000, 0);
        const payout = Math.round(
          player.pendingScore > 0 ? player.pendingScore + dropBagBonus : clientPayout
        );
        if (payout <= 0) return;
        player.score = clampNum(player.score + payout, -5000, 999999, player.score);
        player.pendingScore = 0;
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'extracted',
              score: player.score,
              pendingScore: 0,
              payout,
            })
          );
        }
        broadcastRoom(
          player.roomId,
          {
            type: 'playerExtracting',
            playerId: player.id,
            playerName: player.name,
            zoneName: sanitizeText(msg.zoneName, '撤离点', 28),
            state: 'complete',
          },
          player.id
        );
      } else if (msg.type === 'resetRaid') {
        const room = rooms.get(player.roomId);
        if (!room || room.gameMode !== 'extraction') return;
        const elapsed = Math.floor((Date.now() - room.raidStartedAt) / 1000);
        if (room.players.size <= 1 || elapsed >= EXTRACTION_RAID_SEC - 5) {
          room.openedCrates.clear();
          room.dynamicCrates = [];
          room.nextCrateRespawnAt = Date.now() + 15000;
          room.extractionZones = createSafeExtractionZones(
            room.mapId,
            Number(field(room.mapId).storm) || 56,
            2
          );
          room.nextExtractRefreshAt = Date.now() + 55000;
          room.destroyedObstacles.clear();
          room.activeNukeDrop = null;
          room.raidStartedAt = Date.now();
          room.raidEndedUntil = 0;
          room.nextNukeDropAt = Date.now() + 18000 + Math.floor(Math.random() * 14000);
          room.players.forEach((rp) => {
            rp.score = 0;
            rp.pendingScore = 0;
            rp.kills = 0;
            rp.deaths = 0;
            rp.headshots = 0;
          });
          broadcastRoom(player.roomId, {
            type: 'raidReset',
            raidTimeLeft: EXTRACTION_RAID_SEC,
            extractionZones: room.extractionZones,
          });
        }
      } else if (msg.type === 'shoot') {
        if (!player.alive) return;
        if (!Array.isArray(msg.from) || !Array.isArray(msg.to)) return;
        broadcastRoom(
          player.roomId,
          {
            type: 'shoot',
            shooterId: player.id,
            shotId: typeof msg.shotId === 'string' ? msg.shotId.slice(0, 32) : undefined,
            seed: typeof msg.seed === 'number' ? msg.seed >>> 0 : undefined,
            from: [
              clampNum(msg.from[0], -bounds08.limitX - 2, bounds08.limitX + 2),
              clampNum(msg.from[1], -5, 28),
              clampNum(msg.from[2], -bounds08.limitZ - 2, bounds08.limitZ + 2),
            ],
            to: [
              clampNum(msg.to[0], -220, 220),
              clampNum(msg.to[1], -20, 90),
              clampNum(msg.to[2], -220, 220),
            ],
            weaponKey: typeof msg.weaponKey === 'string' ? msg.weaponKey : 'usps',
          },
          player.id
        );
      } else if (msg.type === 'grenade') {
        if (!player.alive) return;
        const gType =
          msg.grenadeType === 'smoke' ||
          msg.grenadeType === 'flash' ||
          msg.grenadeType === 'molotov' ||
          msg.grenadeType === 'frag'
            ? msg.grenadeType
            : 'smoke';
        if (!Array.isArray(msg.origin) || !Array.isArray(msg.vel)) return;
        broadcastRoom(
          player.roomId,
          {
            type: 'grenade',
            throwerId: player.id,
            throwerName: player.name,
            grenadeType: gType,
            origin: [
              clampNum(msg.origin[0], -bounds08.limitX - 2, bounds08.limitX + 2),
              clampNum(msg.origin[1], 0, 20),
              clampNum(msg.origin[2], -bounds08.limitZ - 2, bounds08.limitZ + 2),
            ],
            vel: [
              clampNum(msg.vel[0], -45, 45),
              clampNum(msg.vel[1], -30, 35),
              clampNum(msg.vel[2], -45, 45),
            ],
          },
          player.id
        );
      } else if (msg.type === 'hit') {
        const room = rooms.get(player.roomId);
        if (!room || !player.alive || room.raidEndedUntil > 0) return;
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const shotId = typeof msg.shotId === 'string' ? msg.shotId.slice(0, 40) : '';
        const target = room.players.get(targetId);

        const rejectReceipt = (reason: string) => {
          if (shotId && ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'fireResult',
                shotId,
                accepted: false,
                reason,
                targetId,
              })
            );
          }
        };

        if (!target || !target.alive) {
          rejectReceipt('target_dead');
          return;
        }
        if (target.id === player.id && msg.weaponKey !== 'molotov' && msg.weaponKey !== 'frag') {
          rejectReceipt('self_hit');
          return;
        }
        if (typeof msg.targetLifeId === 'number' && msg.targetLifeId !== target.lifeId) {
          rejectReceipt('stale_life');
          return;
        }
        if (
          (room.gameMode === 'tdm' && target.id !== player.id && target.team === player.team) ||
          (room.gameMode === 'extraction' && target.id !== player.id && target.squadId === player.squadId)
        ) {
          rejectReceipt('friendly_fire');
          return;
        }

        if (shotId) {
          const dedupKey = `${player.id}:${shotId}:${target.id}`;
          const nowMs = Date.now();
          if (room.processedShots.has(dedupKey)) {
            rejectReceipt('duplicate');
            return;
          }
          room.processedShots.set(dedupKey, nowMs);
          if (room.processedShots.size > 400) {
            for (const [k, ts] of room.processedShots) {
              if (nowMs - ts > 10000) room.processedShots.delete(k);
            }
          }
        }

        const wKey =
          typeof msg.weaponKey === 'string' && msg.weaponKey in WEAPON_MAX_DMG
            ? msg.weaponKey
            : 'usps';
        const spec = WEAPON_MAX_DMG[wKey];

        let bodyDmg = 0;
        let headDmg = 0;
        const noHead = wKey === 'molotov' || wKey === 'frag';
        if (typeof msg.bodyDmg === 'number' || typeof msg.headDmg === 'number') {
          bodyDmg = clampNum(msg.bodyDmg ?? 0, 0, spec.body, 0);
          headDmg = noHead ? 0 : clampNum(msg.headDmg ?? 0, 0, spec.head, 0);
          if (bodyDmg + headDmg > spec.head) {
            const scale = spec.head / Math.max(1, bodyDmg + headDmg);
            bodyDmg = Math.round(bodyDmg * scale);
            headDmg = Math.round(headDmg * scale);
          }
        } else {
          const isHeadLegacy = Boolean(msg.isHead) && !noHead;
          const rawLegacy = clampNum(msg.dmg, 1, isHeadLegacy ? spec.head : spec.body, 25);
          if (isHeadLegacy) headDmg = rawLegacy;
          else bodyDmg = rawLegacy;
        }

        if (bodyDmg + headDmg <= 0) {
          rejectReceipt('zero_dmg');
          return;
        }

        const isHead = headDmg > 0;
        const settled = resolveArmorDamage({
          weaponKey: wKey,
          bodyDmg,
          headDmg,
          armor: target.armor,
          hasHelmet: target.hasHelmet,
        });

        target.armor = settled.armorAfter;
        target.hasHelmet = settled.hasHelmetAfter;
        const hpBefore = target.hp;
        target.hp = Math.max(0, target.hp - settled.appliedHp);
        const killed = target.hp <= 0;

        if (target.ws.readyState === WebSocket.OPEN) {
          target.ws.send(
            JSON.stringify({
              type: 'damage',
              shotId: shotId || undefined,
              hp: target.hp,
              armor: target.armor,
              appliedHp: settled.appliedHp,
              armorAbsorbed: settled.armorAbsorbed,
              attackerId: player.id,
              attackerName: player.name,
              isHead,
              burning: wKey === 'molotov',
            })
          );
        }

        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'fireResult',
              shotId: shotId || undefined,
              accepted: true,
              targetId: target.id,
              targetLifeId: target.lifeId,
              appliedHp: settled.appliedHp,
              actualHpLost: hpBefore - target.hp,
              armorAbsorbed: settled.armorAbsorbed,
              isHead,
              killed,
              remainingHp: target.hp,
              serverTick: room.tick,
            })
          );
        }

        if (killed) {
          target.alive = false;
          target.lastDeathAt = Date.now();
          target.deaths += 1;
          target.armor = 0;
          target.hasHelmet = false;
          if (room.gameMode === 'extraction') {
            target.pendingScore = 0;
          } else {
            target.score = clampNum(target.score - 200, -5000, 99999, target.score);
          }

          if (target.id !== player.id) {
            player.kills += 1;
            if (isHead) player.headshots += 1;
            const reward = 300 + (isHead ? 100 : 0);
            if (room.gameMode === 'extraction') {
              player.pendingScore = clampNum(player.pendingScore + reward, 0, 99999, player.pendingScore);
            } else {
              player.score = clampNum(player.score + reward, -5000, 99999, player.score);
            }

            if (room.gameMode === 'tdm' && !room.teamWinner) {
              if (player.team === 'CT') room.ctScore += 1;
              else room.tScore += 1;
              checkTdmRoundWin(player.roomId, room);
            }
          }

          broadcastRoom(player.roomId, {
            type: 'kill',
            shotId: shotId || undefined,
            killerId: player.id,
            killerName: player.name,
            killerTeam: player.team,
            killerSquad: player.squadId,
            killerScore: player.score,
            killerPendingScore: player.pendingScore,
            victimId: target.id,
            victimName: target.name,
            victimTeam: target.team,
            victimSquad: target.squadId,
            victimScore: target.score,
            victimPendingScore: target.pendingScore,
            weapon: spec.label,
            isHead,
          });

          const currentRoomId = player.roomId;
          setTimeout(() => {
            const activeRoom = rooms.get(currentRoomId);
            if (!activeRoom || !activeRoom.players.has(target.id)) return;
            const pt = pickSpawn(activeRoom, target.team, target.squadId);
            target.x = pt.x;
            target.y = pt.y;
            target.z = pt.z;
            target.yaw = pt.yaw;
            target.tactical = 0;
            target.hp = 100;
            target.armor = 0;
            target.hasHelmet = false;
            target.alive = true;
            target.lifeId += 1;
            if (target.ws.readyState === WebSocket.OPEN) {
              target.ws.send(
                JSON.stringify({
                  type: 'respawn',
                  lifeId: target.lifeId,
                  spawn: pt,
                  score: target.score,
                  pendingScore: target.pendingScore,
                })
              );
            }
          }, 3000);
        }
      }
    });

    ws.on('error', () => {
      connectedPlayers.delete(player.id);
      leaveCurrentRoom();
      try {
        ws.terminate();
      } catch {
        // ignore
      }
    });

    ws.on('close', () => {
      connectedPlayers.delete(player.id);
      leaveCurrentRoom();
    });
  });

  // 10s WebSocket heartbeat & stale-socket sweeper
  const heartbeatInterval = setInterval(() => {
    const now = Date.now();
    let changed = false;
    connectedPlayers.forEach((p, pid) => {
      if (p.ws.readyState !== WebSocket.OPEN || !p.isAlive || now - p.lastSeenAt > 25000) {
        connectedPlayers.delete(pid);
        const rid = p.roomId;
        p.roomId = null;
        if (rid) {
          const room = rooms.get(rid);
          if (room) {
            room.players.delete(pid);
            cleanupEmptyRoom(rid);
            changed = true;
          }
        }
        try {
          p.ws.terminate();
        } catch {
          // ignore
        }
        return;
      }
      p.isAlive = false;
      try {
        p.ws.ping();
      } catch {
        // ignore
      }
    });
    rooms.forEach((_room, rid) => {
      if (cleanupEmptyRoom(rid)) changed = true;
    });
    if (changed) broadcastLobbyStats();
  }, 10000);

  // 25Hz lightweight authoritative room snapshot with WS backpressure guard
  const snapshotInterval = setInterval(() => {
    const serverTime = Date.now();
    let lobbyDirty = false;
    rooms.forEach((room, roomId) => {
      if (cleanupEmptyRoom(roomId)) {
        lobbyDirty = true;
        return;
      }
      room.tick += 1;
      const players: Array<Record<string, unknown>> = [];
      room.players.forEach((p) => {
        players.push({
          id: p.id,
          name: p.name,
          team: p.team,
          squadId: p.squadId,
          lifeId: p.lifeId,
          x: Math.round(p.x * 100) / 100,
          y: Math.round(p.y * 100) / 100,
          z: Math.round(p.z * 100) / 100,
          yaw: Math.round(p.yaw * 1000) / 1000,
          pitch: Math.round(p.pitch * 1000) / 1000,
          crouching: p.crouching,
          ...(p.alive && p.airborne ? { airborne: true } : {}),
          ...(p.alive && p.tactical ? { m: p.tactical } : {}),
          hp: p.hp,
          armor: p.armor,
          hasHelmet: p.hasHelmet,
          score: p.score,
          pendingScore: p.pendingScore,
          alive: p.alive,
          kills: p.kills,
          deaths: p.deaths,
          headshots: p.headshots,
          weaponKey: p.weaponKey,
        });
      });

      if (room.gameMode === 'extraction') {
        const elapsed = Math.floor((serverTime - room.raidStartedAt) / 1000);
        if (room.raidEndedUntil > 0) {
          if (serverTime >= room.raidEndedUntil) {
            room.raidEndedUntil = 0;
            room.openedCrates.clear();
            room.dynamicCrates = [];
            room.nextCrateRespawnAt = serverTime + 15000;
            room.extractionZones = createSafeExtractionZones(
              room.mapId,
              Number(field(room.mapId).storm) || 56,
              2
            );
            room.nextExtractRefreshAt = serverTime + 55000;
            room.destroyedObstacles.clear();
            room.activeNukeDrop = null;
            room.raidStartedAt = serverTime;
            room.nextNukeDropAt = serverTime + 18000 + Math.floor(Math.random() * 14000);
            const spawns: Record<string, SpawnPoint> = {};
            room.players.forEach((rp) => {
              const pt = pickSpawn(room, rp.team, rp.squadId);
              rp.x = pt.x;
              rp.y = pt.y;
              rp.z = pt.z;
              rp.yaw = pt.yaw;
              rp.hp = 100;
              rp.armor = 0;
              rp.hasHelmet = false;
              rp.score = 0;
              rp.pendingScore = 0;
              rp.kills = 0;
              rp.deaths = 0;
              rp.headshots = 0;
              rp.tactical = 0;
              rp.alive = true;
              rp.lifeId += 1;
              rp.lastExtractAlertAt = 0;
              spawns[rp.id] = pt;
            });
            const resetPayload = JSON.stringify({
              type: 'raidReset',
              raidTimeLeft: EXTRACTION_RAID_SEC,
              extractionZones: room.extractionZones,
              spawns,
            });
            room.players.forEach((p) => {
              if (p.ws.readyState === WebSocket.OPEN) p.ws.send(resetPayload);
            });
          }
        } else if (elapsed >= EXTRACTION_RAID_SEC) {
          room.raidEndedUntil = serverTime + 3000;
          const standings = Array.from(room.players.values())
            .map((rp) => ({
              id: rp.id,
              name: rp.name,
              team: rp.team,
              squadId: rp.squadId,
              score: rp.score,
              pendingScore: rp.pendingScore,
              kills: rp.kills,
              deaths: rp.deaths,
              headshots: rp.headshots,
              alive: rp.alive,
            }))
            .sort((a, b) => b.score - a.score || b.kills - a.kills || a.deaths - b.deaths);
          const endPayload = JSON.stringify({
            type: 'raidEnded',
            countdownSec: 3,
            standings,
          });
          room.players.forEach((p) => {
            if (p.ws.readyState === WebSocket.OPEN) p.ws.send(endPayload);
          });
        } else {
          if (
            serverTime >= room.nextNukeDropAt &&
            (!room.activeNukeDrop || room.activeNukeDrop.claimedBy) &&
            EXTRACTION_RAID_SEC - elapsed > 20
          ) {
            room.activeNukeDrop = createRandomNukeDrop(room.mapId);
            room.nextNukeDropAt = serverTime + 95000;
            const dropPayload = JSON.stringify({
              type: 'nukeDrop',
              drop: room.activeNukeDrop,
            });
            room.players.forEach((p) => {
              if (p.ws.readyState === WebSocket.OPEN) p.ws.send(dropPayload);
            });
          }

          const curSafeR = Math.max(7, getRoomStormRadius(room, serverTime) - 3.5);
          const anyOutOfSafe =
            room.extractionZones.length === 0 ||
            room.extractionZones.some((ez) => Math.hypot(ez.x, ez.z) > curSafeR);
          if (
            (anyOutOfSafe || serverTime >= room.nextExtractRefreshAt) &&
            EXTRACTION_RAID_SEC - elapsed > 8
          ) {
            const count = curSafeR >= 24 ? 2 : 1;
            room.extractionZones = createSafeExtractionZones(room.mapId, curSafeR, count);
            room.nextExtractRefreshAt = serverTime + 55000;
            const ezPayload = JSON.stringify({
              type: 'extractZonesUpdated',
              zones: room.extractionZones,
              reason: anyOutOfSafe ? 'storm' : 'rotate',
            });
            room.players.forEach((p) => {
              if (p.ws.readyState === WebSocket.OPEN) p.ws.send(ezPayload);
            });
          }

          if (serverTime >= room.nextCrateRespawnAt && EXTRACTION_RAID_SEC - elapsed > 12) {
            room.nextCrateRespawnAt = serverTime + 15000;
            const safeR = Math.max(8, getRoomStormRadius(room, serverTime) - 4.5);
            const bpCrates: Array<{ id: string; x: number; z: number }> =
              field(room.mapId).extraction?.crates ?? [];
            let safeUnopened = 0;
            for (const c of bpCrates) {
              if (!room.openedCrates.has(c.id) && Math.hypot(c.x, c.z) <= safeR) safeUnopened++;
            }
            for (const c of room.dynamicCrates) {
              if (Math.hypot(c.x, c.z) <= safeR) safeUnopened++;
            }
            if (safeUnopened < 6 && room.dynamicCrates.length < 14) {
              const need = Math.min(2, 6 - safeUnopened);
              const fresh = createReplenishCrates(room, safeR, need);
              if (fresh.length > 0) {
                room.dynamicCrates.push(...fresh);
                const cratePayload = JSON.stringify({
                  type: 'cratesSpawned',
                  crates: fresh,
                });
                room.players.forEach((p) => {
                  if (p.ws.readyState === WebSocket.OPEN) p.ws.send(cratePayload);
                });
              }
            }
          }
        }
      }

      const raidTimeLeft =
        room.gameMode === 'extraction'
          ? room.raidEndedUntil > 0
            ? 0
            : Math.max(0, EXTRACTION_RAID_SEC - Math.floor((serverTime - room.raidStartedAt) / 1000))
          : 0;
      const raidEndedCountdown =
        room.gameMode === 'extraction' && room.raidEndedUntil > serverTime
          ? Math.max(1, Math.ceil((room.raidEndedUntil - serverTime) / 1000))
          : 0;
      const payload = JSON.stringify({
        type: 'snapshot',
        tick: room.tick,
        serverTime,
        mapId: room.mapId,
        gameMode: room.gameMode,
        botCount: room.botCount,
        ctScore: room.ctScore,
        tScore: room.tScore,
        teamWinner: room.teamWinner,
        raidTimeLeft,
        raidEndedCountdown,
        openedCrates: room.gameMode === 'extraction' ? Array.from(room.openedCrates) : undefined,
        extractionZones: room.gameMode === 'extraction' ? room.extractionZones : undefined,
        destroyedObstacles:
          room.gameMode === 'extraction' || room.destroyedObstacles.size > 0
            ? Array.from(room.destroyedObstacles)
            : undefined,
        activeNukeDrop: room.gameMode === 'extraction' ? room.activeNukeDrop : undefined,
        players,
      });
      room.players.forEach((p) => {
        if (p.ws.readyState === WebSocket.OPEN && p.ws.bufferedAmount < MAX_WS_BUFFERED_BYTES) {
          p.ws.send(payload);
        }
      });
    });
    if (lobbyDirty) broadcastLobbyStats();
  }, 40);

  return {
    wss,
    stop() {
      clearInterval(heartbeatInterval);
      clearInterval(snapshotInterval);
      wss.close();
    },
  };
}
