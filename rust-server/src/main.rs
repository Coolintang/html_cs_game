mod combat;
mod maps;

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        State,
    },
    http::{header, StatusCode, Uri},
    response::{IntoResponse, Response},
    routing::get,
    Json, Router,
};
use combat::{
    is_valid_held_item, item_cost, resolve_armor_damage, weapon_max_dmg, COMBAT_PROTOCOL_VERSION,
};
use futures_util::{SinkExt, StreamExt};
use maps::{callout, field, MapId, SpawnPoint, TeamId};
use rand::{seq::SliceRandom, Rng};
use serde::Serialize;
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    net::SocketAddr,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};
use tokio::{
    sync::mpsc,
    time::{interval, Duration, MissedTickBehavior},
};

const EXTRACTION_SQUAD_SIZE: usize = 4;
const MAX_PLAYERS_PER_ROOM: usize = 16;
const MAX_ROOMS: usize = 64;
const MAX_CONNECTED_PLAYERS: usize = 512;
const WS_CHANNEL_CAPACITY: usize = 64;
const WS_MAX_MESSAGE_BYTES: usize = 16 * 1024;
const TDM_WIN_TARGET: i32 = 30;
const EXTRACTION_RAID_SEC: i64 = 240;
const EXTRACTION_STORM_DELAY_SEC: f64 = 45.0;
const EXTRACTION_STORM_MIN_RADIUS: f64 = 15.0;

const NUKE_ZONE_NAMES: [&str; 6] = [
    "中央交火区",
    "A区补给枢纽",
    "B区高地要塞",
    "西翼风道口",
    "东翼广场",
    "核心抢夺点",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum GameMode {
    Tdm,
    Ffa,
    Extraction,
}

impl GameMode {
    fn from_str_or_default(raw: Option<&str>) -> Self {
        match raw {
            Some("extraction") => Self::Extraction,
            Some("ffa") => Self::Ffa,
            _ => Self::Tdm,
        }
    }
}

#[derive(Clone)]
enum WsOut {
    Text(Arc<str>),
    Ping,
    Close,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct NukeDropState {
    drop_id: String,
    x: f64,
    y: f64,
    z: f64,
    zone_name: String,
    claimed_by: Option<String>,
    claimed_by_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DynamicCrateState {
    id: String,
    x: f64,
    y: f64,
    z: f64,
    tier: u8,
    label: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ExtractionZoneState {
    id: String,
    name: String,
    x: f64,
    y: f64,
    z: f64,
    radius: f64,
}

struct Player {
    id: String,
    tx: mpsc::Sender<WsOut>,
    is_alive: bool,
    last_seen_at: u64,
    last_death_at: u64,
    respawn_at: u64,
    room_id: Option<String>,
    name: String,
    team: TeamId,
    squad_id: u8,
    life_id: u32,
    x: f64,
    y: f64,
    z: f64,
    yaw: f64,
    pitch: f64,
    crouching: bool,
    airborne: bool,
    tactical: i32,
    hp: i32,
    armor: i32,
    has_helmet: bool,
    score: i32,
    pending_score: i32,
    last_extract_alert_at: u64,
    alive: bool,
    kills: i32,
    deaths: i32,
    headshots: i32,
    weapon_key: String,
}

struct RoomState {
    map_id: MapId,
    game_mode: GameMode,
    bot_count: i32,
    room_epoch: u32,
    tick: u64,
    ct_score: i32,
    t_score: i32,
    team_winner: Option<TeamId>,
    tdm_reset_at: u64,
    opened_crates: HashSet<String>,
    dynamic_crates: Vec<DynamicCrateState>,
    next_crate_respawn_at: u64,
    extraction_zones: Vec<ExtractionZoneState>,
    next_extract_refresh_at: u64,
    destroyed_obstacles: HashSet<String>,
    active_nuke_drop: Option<NukeDropState>,
    next_nuke_drop_at: u64,
    processed_shots: HashMap<String, u64>,
    raid_started_at: u64,
    raid_ended_until: u64,
    player_ids: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RoomSummary {
    room_id: String,
    map_id: MapId,
    game_mode: GameMode,
    bot_count: i32,
    ct_count: usize,
    t_count: usize,
    squad_counts: [usize; 4],
    count: usize,
    max: usize,
}

#[derive(Serialize)]
struct LobbyStats {
    total: usize,
    list: Vec<RoomSummary>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SnapshotPlayer<'a> {
    id: &'a str,
    name: &'a str,
    team: TeamId,
    squad_id: u8,
    life_id: u32,
    x: f64,
    y: f64,
    z: f64,
    yaw: f64,
    pitch: f64,
    crouching: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    airborne: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    m: Option<i32>,
    hp: i32,
    armor: i32,
    has_helmet: bool,
    score: i32,
    pending_score: i32,
    alive: bool,
    kills: i32,
    deaths: i32,
    headshots: i32,
    weapon_key: &'a str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SnapshotPayload<'a> {
    #[serde(rename = "type")]
    msg_type: &'static str,
    tick: u64,
    server_time: u64,
    map_id: MapId,
    game_mode: GameMode,
    bot_count: i32,
    ct_score: i32,
    t_score: i32,
    team_winner: Option<TeamId>,
    raid_time_left: i64,
    raid_ended_countdown: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    opened_crates: Option<Vec<&'a str>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    extraction_zones: Option<&'a [ExtractionZoneState]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    destroyed_obstacles: Option<Vec<&'a str>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    active_nuke_drop: Option<Option<&'a NukeDropState>>,
    players: Vec<SnapshotPlayer<'a>>,
}

struct GameServer {
    rooms: HashMap<String, RoomState>,
    players: HashMap<String, Player>,
    next_player_seq: u64,
    nuke_drop_seq: u64,
    dynamic_crate_seq: u64,
    extract_zone_seq: u64,
}

#[derive(Clone)]
struct AppState {
    game: Arc<Mutex<GameServer>>,
    dist_dir: Option<Arc<PathBuf>>,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn clamp_num(val: Option<&Value>, min: f64, max: f64, fallback: f64) -> f64 {
    let parsed = match val {
        Some(Value::Number(n)) => n.as_f64(),
        Some(Value::String(s)) => s.parse::<f64>().ok(),
        _ => None,
    };
    match parsed {
        Some(n) if n.is_finite() => n.clamp(min, max),
        _ => fallback,
    }
}

fn sanitize_text(val: Option<&Value>, fallback: &str, max_len: usize) -> String {
    let Some(raw) = val.and_then(|v| v.as_str()) else {
        return fallback.to_string();
    };
    let cleaned: String = raw
        .chars()
        .filter(|c| !matches!(c, '<' | '>' | '&' | '"' | '\'' | '`'))
        .collect();
    let trimmed: String = cleaned.trim().chars().take(max_len).collect();
    if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed
    }
}

fn is_valid_obs_id(s: &str) -> bool {
    match s.strip_prefix("obs-") {
        Some(rest) => (1..=4).contains(&rest.len()) && rest.bytes().all(|b| b.is_ascii_digit()),
        None => false,
    }
}

fn is_valid_glass_id(s: &str) -> bool {
    match s.strip_prefix("glass-") {
        Some(rest) => (1..=3).contains(&rest.len()) && rest.bytes().all(|b| b.is_ascii_digit()),
        None => false,
    }
}

fn send_json(tx: &mpsc::Sender<WsOut>, val: &Value) {
    if let Ok(s) = serde_json::to_string(val) {
        let _ = tx.try_send(WsOut::Text(Arc::<str>::from(s)));
    }
}

fn get_room_storm_radius(room: &RoomState, now: u64) -> f64 {
    let max_r = {
        let s = field(room.map_id).storm;
        if s > 0.0 { s } else { 56.0 }
    };
    let elapsed = (now.saturating_sub(room.raid_started_at) as f64) / 1000.0;
    if elapsed <= EXTRACTION_STORM_DELAY_SEC {
        return max_r;
    }
    let span = ((EXTRACTION_RAID_SEC as f64) - EXTRACTION_STORM_DELAY_SEC).max(1.0);
    let frac = ((elapsed - EXTRACTION_STORM_DELAY_SEC) / span).clamp(0.0, 1.0);
    max_r + (EXTRACTION_STORM_MIN_RADIUS - max_r) * frac
}

fn create_safe_extraction_zones(
    map_id: MapId,
    safe_radius: f64,
    count: usize,
    seq: &mut u64,
) -> Vec<ExtractionZoneState> {
    let m = field(map_id);
    let max_r = (safe_radius - 4.2).max(6.0);
    let is_clear = |x: f64, z: f64| -> bool {
        if x.abs() > m.limit_x - 3.2 || z.abs() > m.limit_z - 3.2 {
            return false;
        }
        for b in &m.blocks {
            if (x - b[0]).abs() < b[2] * 0.5 + 2.1 && (z - b[1]).abs() < b[3] * 0.5 + 2.1 {
                return false;
            }
        }
        true
    };

    let mut rng = rand::thread_rng();
    let mut candidates: Vec<(f64, f64)> = Vec::new();
    for pt in m.sites.iter().chain(m.goals.iter()).chain(m.exits.iter()) {
        if pt[0].hypot(pt[1]) <= max_r && is_clear(pt[0], pt[1]) {
            candidates.push((pt[0], pt[1]));
        }
    }
    for _ in 0..36 {
        let ang = rng.gen::<f64>() * std::f64::consts::TAU;
        let min_rad = (max_r * 0.35).min(5.0);
        let rad = min_rad + rng.gen::<f64>() * (max_r - min_rad).max(1.5);
        let rx = (ang.cos() * rad * 10.0).round() / 10.0;
        let rz = (ang.sin() * rad * 10.0).round() / 10.0;
        if is_clear(rx, rz) {
            candidates.push((rx, rz));
        }
    }
    candidates.shuffle(&mut rng);

    let mut chosen: Vec<(f64, f64)> = Vec::new();
    let target_count = count.max(1);
    let min_sep = if max_r >= 22.0 { 14.0 } else { 7.5 };
    for (cx, cz) in candidates {
        if chosen.len() >= target_count {
            break;
        }
        if chosen
            .iter()
            .all(|(px, pz)| (px - cx).hypot(pz - cz) >= min_sep)
        {
            chosen.push((cx, cz));
        }
    }
    if chosen.is_empty() {
        let mut fx = 0.0;
        let mut fz = 0.0;
        let max_step = max_r.min(12.0) as i32;
        let mut r = 0;
        'outer: while r <= max_step {
            for a in 0..8 {
                let ang = (a as f64 / 8.0) * std::f64::consts::TAU;
                let tx = (ang.cos() * (r as f64) * 10.0).round() / 10.0;
                let tz = (ang.sin() * (r as f64) * 10.0).round() / 10.0;
                if is_clear(tx, tz) {
                    fx = tx;
                    fz = tz;
                    break 'outer;
                }
            }
            r += 2;
        }
        chosen.push((fx, fz));
    }

    let ts = now_ms();
    let mut name_counts: HashMap<String, usize> = HashMap::new();
    chosen
        .into_iter()
        .map(|(x, z)| {
            let base = format!("{}撤离点", callout(map_id, x, z));
            let seen = name_counts.entry(base.clone()).or_insert(0);
            *seen += 1;
            let name = if *seen > 1 {
                format!("{}#{}", base, *seen)
            } else {
                base
            };
            let id_num = *seq;
            *seq += 1;
            ExtractionZoneState {
                id: format!("ex-{}-{}-{}", map_id.as_str(), ts, id_num),
                name,
                x,
                y: 0.0,
                z,
                radius: 3.4,
            }
        })
        .collect()
}

fn create_replenish_crates(
    room: &RoomState,
    safe_radius: f64,
    count: usize,
    seq: &mut u64,
) -> Vec<DynamicCrateState> {
    let m = field(room.map_id);
    let mut occupied: Vec<(f64, f64)> = Vec::new();
    for c in &m.crates {
        if !room.opened_crates.contains(&c.id) {
            occupied.push((c.x, c.z));
        }
    }
    for c in &room.dynamic_crates {
        occupied.push((c.x, c.z));
    }

    struct Cand {
        x: f64,
        y: f64,
        z: f64,
        tier: Option<u8>,
        label: Option<String>,
    }

    let mut rng = rand::thread_rng();
    let mut candidates: Vec<Cand> = Vec::new();
    for c in &m.crates {
        if room.opened_crates.contains(&c.id) && c.x.hypot(c.z) <= safe_radius {
            candidates.push(Cand {
                x: c.x,
                y: c.y,
                z: c.z,
                tier: Some(c.tier),
                label: Some(c.label.clone()),
            });
        }
    }
    for pt in m.sites.iter().chain(m.goals.iter()) {
        if pt[0].hypot(pt[1]) <= safe_radius {
            candidates.push(Cand {
                x: pt[0],
                y: 0.0,
                z: pt[1],
                tier: None,
                label: None,
            });
        }
    }
    for _ in 0..10 {
        let ang = rng.gen::<f64>() * std::f64::consts::TAU;
        let rad = (safe_radius * 0.82).min(3.5 + rng.gen::<f64>() * (safe_radius * 0.75).max(2.0));
        candidates.push(Cand {
            x: (ang.cos() * rad * 10.0).round() / 10.0,
            y: 0.0,
            z: (ang.sin() * rad * 10.0).round() / 10.0,
            tier: None,
            label: None,
        });
    }
    candidates.shuffle(&mut rng);

    let ts = now_ms();
    let mut out: Vec<DynamicCrateState> = Vec::new();
    for cand in candidates {
        if out.len() >= count {
            break;
        }
        let free = occupied
            .iter()
            .all(|(ox, oz)| (ox - cand.x).hypot(oz - cand.z) >= 4.2);
        if !free {
            continue;
        }
        let roll: f64 = rng.gen();
        let tier = cand.tier.unwrap_or_else(|| {
            if roll < 0.22 {
                3
            } else if roll < 0.6 {
                2
            } else {
                1
            }
        });
        let label = cand.label.unwrap_or_else(|| {
            if tier == 3 {
                "空投黄金军备箱".to_string()
            } else if tier == 2 {
                "安全区战术补给箱".to_string()
            } else {
                "空降战地物资箱".to_string()
            }
        });
        let id_num = *seq;
        *seq += 1;
        let cx = cand.x.clamp(-m.limit_x + 2.0, m.limit_x - 2.0);
        let cz = cand.z.clamp(-m.limit_z + 2.0, m.limit_z - 2.0);
        occupied.push((cx, cz));
        out.push(DynamicCrateState {
            id: format!("refill-{}-{}", ts, id_num),
            x: cx,
            y: cand.y.max(0.0),
            z: cz,
            tier,
            label,
        });
    }
    out
}

fn create_random_nuke_drop(map_id: MapId, seq: &mut u64) -> NukeDropState {
    let m = field(map_id);
    let candidates: Vec<[f64; 2]> = m
        .sites
        .iter()
        .copied()
        .chain(m.goals.iter().copied())
        .collect();
    let mut rng = rand::thread_rng();
    let idx = if candidates.is_empty() {
        0
    } else {
        rng.gen_range(0..candidates.len())
    };
    let pt = candidates.get(idx).copied().unwrap_or([0.0, 0.0]);
    let zone_name = NUKE_ZONE_NAMES[idx % NUKE_ZONE_NAMES.len()].to_string();
    let id_num = *seq;
    *seq += 1;
    NukeDropState {
        drop_id: format!("nuke-{}-{}", now_ms(), id_num),
        x: pt[0],
        y: 0.0,
        z: pt[1],
        zone_name,
        claimed_by: None,
        claimed_by_name: None,
    }
}

fn pick_spawn(
    room: Option<&RoomState>,
    players: &HashMap<String, Player>,
    team: Option<TeamId>,
    squad_id: Option<u8>,
) -> SpawnPoint {
    let map_id = room.map(|r| r.map_id).unwrap_or(MapId::Dust2);
    let m = field(map_id);
    let mut pool: Vec<SpawnPoint> = match (room, team) {
        (Some(r), Some(t)) if r.game_mode == GameMode::Tdm => m
            .spawns
            .iter()
            .filter(|sp| sp.team == Some(t))
            .cloned()
            .collect(),
        _ => m.spawns.clone(),
    };
    if pool.is_empty() {
        pool = m.spawns.clone();
    }

    let mut rng = rand::thread_rng();
    if let Some(r) = room {
        if r.game_mode == GameMode::Extraction {
            let safe_r = (get_room_storm_radius(r, now_ms()) - 4.5).max(5.5);
            let inside: Vec<SpawnPoint> = pool
                .iter()
                .filter(|sp| sp.x.hypot(sp.z) <= safe_r)
                .cloned()
                .collect();
            if !inside.is_empty() {
                pool = inside;
            } else {
                let mut safe_pts: Vec<SpawnPoint> = Vec::new();
                for pt in m.sites.iter().chain(m.goals.iter()) {
                    if pt[0].hypot(pt[1]) <= safe_r {
                        safe_pts.push(SpawnPoint {
                            x: pt[0],
                            y: 0.0,
                            z: pt[1],
                            yaw: (-pt[0]).atan2(-pt[1]),
                            team: Some(team.unwrap_or(TeamId::CT)),
                        });
                    }
                }
                for i in 0..8 {
                    let ang = (i as f64 / 8.0) * std::f64::consts::TAU + rng.gen::<f64>() * 0.4;
                    let rad = safe_r * (0.25 + ((i % 3) as f64) * 0.22);
                    let sx = ang.cos() * rad;
                    let sz = ang.sin() * rad;
                    safe_pts.push(SpawnPoint {
                        x: sx,
                        y: 0.0,
                        z: sz,
                        yaw: (-sx).atan2(-sz),
                        team: Some(team.unwrap_or(TeamId::CT)),
                    });
                }
                pool = safe_pts;
            }

            if let Some(sq) = squad_id {
                let quad_pool: Vec<SpawnPoint> = pool
                    .iter()
                    .filter(|sp| match sq {
                        1 => sp.x <= 4.0 && sp.z <= 4.0,
                        2 => sp.x >= -4.0 && sp.z <= 4.0,
                        3 => sp.x <= 4.0 && sp.z >= -4.0,
                        _ => sp.x >= -4.0 && sp.z >= -4.0,
                    })
                    .cloned()
                    .collect();
                if !quad_pool.is_empty() {
                    pool = quad_pool;
                }
            }
        }
    }

    let Some(r) = room else {
        return pool[rng.gen_range(0..pool.len())].clone();
    };
    if r.player_ids.is_empty() {
        return pool[rng.gen_range(0..pool.len())].clone();
    }

    let mut best = pool[0].clone();
    let mut best_score = f64::NEG_INFINITY;
    for sp in &pool {
        let mut min_enemy_dist = f64::INFINITY;
        for pid in &r.player_ids {
            if let Some(p) = players.get(pid) {
                if !p.alive {
                    continue;
                }
                if r.game_mode == GameMode::Extraction {
                    if let Some(sq) = squad_id {
                        if p.squad_id == sq {
                            continue;
                        }
                    }
                }
                let dx = p.x - sp.x;
                let dz = p.z - sp.z;
                let d = dx * dx + dz * dz;
                if d < min_enemy_dist {
                    min_enemy_dist = d;
                }
            }
        }
        let base_dist = if min_enemy_dist.is_finite() {
            min_enemy_dist
        } else {
            400.0
        };
        let jitter = rng.gen::<f64>() * 40.0;
        if base_dist + jitter > best_score {
            best_score = base_dist + jitter;
            best = sp.clone();
        }
    }
    best
}

fn count_room_teams(
    room: &RoomState,
    players: &HashMap<String, Player>,
    exclude_id: Option<&str>,
) -> (usize, usize) {
    let mut ct = 0;
    let mut t = 0;
    for pid in &room.player_ids {
        if exclude_id == Some(pid.as_str()) {
            continue;
        }
        if let Some(p) = players.get(pid) {
            match p.team {
                TeamId::CT => ct += 1,
                TeamId::T => t += 1,
            }
        }
    }
    (ct, t)
}

fn count_room_squads(
    room: &RoomState,
    players: &HashMap<String, Player>,
    exclude_id: Option<&str>,
) -> [usize; 4] {
    let mut counts = [0usize; 4];
    for pid in &room.player_ids {
        if exclude_id == Some(pid.as_str()) {
            continue;
        }
        if let Some(p) = players.get(pid) {
            let idx = (p.squad_id.saturating_sub(1) as usize).min(3);
            counts[idx] += 1;
        }
    }
    counts
}

fn assign_extraction_squad(
    room: &RoomState,
    players: &HashMap<String, Player>,
    preferred: Option<u8>,
    exclude_id: Option<&str>,
) -> u8 {
    let counts = count_room_squads(room, players, exclude_id);
    if let Some(pref) = preferred {
        if (1..=4).contains(&pref) && counts[(pref - 1) as usize] < EXTRACTION_SQUAD_SIZE {
            return pref;
        }
    }
    let mut best_squad = 1u8;
    let mut best_count = usize::MAX;
    for s in 1u8..=4 {
        let c = counts[(s - 1) as usize];
        if c < EXTRACTION_SQUAD_SIZE && c < best_count {
            best_count = c;
            best_squad = s;
        }
    }
    best_squad
}

impl GameServer {
    fn new() -> Self {
        Self {
            rooms: HashMap::new(),
            players: HashMap::new(),
            next_player_seq: 1,
            nuke_drop_seq: 1,
            dynamic_crate_seq: 1,
            extract_zone_seq: 1,
        }
    }

    fn get_lobby_stats(&self) -> LobbyStats {
        let mut total = 0usize;
        let mut list: Vec<RoomSummary> = Vec::new();
        for (room_id, room) in &self.rooms {
            if !room.player_ids.is_empty() {
                total += room.player_ids.len();
                let (ct_count, t_count) = count_room_teams(room, &self.players, None);
                let squad_counts = count_room_squads(room, &self.players, None);
                list.push(RoomSummary {
                    room_id: room_id.clone(),
                    map_id: room.map_id,
                    game_mode: room.game_mode,
                    bot_count: room.bot_count,
                    ct_count,
                    t_count,
                    squad_counts,
                    count: room.player_ids.len(),
                    max: MAX_PLAYERS_PER_ROOM,
                });
            }
        }
        list.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.room_id.cmp(&b.room_id)));
        if !list.iter().any(|r| r.room_id == "dust2-public") {
            list.insert(
                0,
                RoomSummary {
                    room_id: "dust2-public".to_string(),
                    map_id: MapId::Dust2,
                    game_mode: GameMode::Tdm,
                    bot_count: 3,
                    ct_count: 0,
                    t_count: 0,
                    squad_counts: [0, 0, 0, 0],
                    count: 0,
                    max: MAX_PLAYERS_PER_ROOM,
                },
            );
        }
        LobbyStats { total, list }
    }

    fn broadcast_lobby_stats(&self) {
        let stats = self.get_lobby_stats();
        let Ok(raw) = serde_json::to_string(&json!({
            "type": "lobbyStats",
            "stats": stats,
        })) else {
            return;
        };
        let payload = Arc::<str>::from(raw);
        for p in self.players.values() {
            if p.room_id.is_none() {
                let _ = p.tx.try_send(WsOut::Text(payload.clone()));
            }
        }
    }

    fn broadcast_room(&self, room_id: &str, msg: &Value, exclude_id: Option<&str>) {
        let Some(room) = self.rooms.get(room_id) else {
            return;
        };
        let Ok(raw) = serde_json::to_string(msg) else {
            return;
        };
        let payload = Arc::<str>::from(raw);
        for pid in &room.player_ids {
            if exclude_id == Some(pid.as_str()) {
                continue;
            }
            if let Some(p) = self.players.get(pid) {
                let _ = p.tx.try_send(WsOut::Text(payload.clone()));
            }
        }
    }

    fn cleanup_empty_room(&mut self, room_id: &str) -> bool {
        let Some(room) = self.rooms.get_mut(room_id) else {
            return false;
        };
        let players_ref = &self.players;
        room.player_ids.retain(|pid| {
            players_ref
                .get(pid)
                .map(|p| !p.tx.is_closed())
                .unwrap_or(false)
        });
        if !room.player_ids.is_empty() {
            return false;
        }
        self.rooms.remove(room_id);
        true
    }

    fn leave_current_room(&mut self, player_id: &str) {
        let prev_room_id = self.players.get_mut(player_id).and_then(|p| {
            p.respawn_at = 0;
            p.room_id.take()
        });
        if let Some(rid) = prev_room_id {
            if let Some(room) = self.rooms.get_mut(&rid) {
                room.player_ids.retain(|id| id != player_id);
            }
            self.cleanup_empty_room(&rid);
            self.broadcast_lobby_stats();
        }
    }

    fn ensure_room(
        &mut self,
        room_id: &str,
        preferred_map: MapId,
        preferred_mode: GameMode,
        preferred_bot_count: Option<i32>,
    ) -> bool {
        if self.rooms.contains_key(room_id) {
            return true;
        }
        if self.rooms.len() >= MAX_ROOMS {
            return false;
        }
        let default_bots = if preferred_mode == GameMode::Extraction {
            4
        } else {
            3
        };
        let initial_bots = preferred_bot_count
            .map(|c| c.clamp(0, 12))
            .unwrap_or(default_bots);
        let now = now_ms();
        let storm = {
            let s = field(preferred_map).storm;
            if s > 0.0 { s } else { 56.0 }
        };
        let zones =
            create_safe_extraction_zones(preferred_map, storm, 2, &mut self.extract_zone_seq);
        let jitter = rand::thread_rng().gen_range(0..14000u64);
        self.rooms.insert(
            room_id.to_string(),
            RoomState {
                map_id: preferred_map,
                game_mode: preferred_mode,
                bot_count: initial_bots,
                room_epoch: 1,
                tick: 0,
                ct_score: 0,
                t_score: 0,
                team_winner: None,
                tdm_reset_at: 0,
                opened_crates: HashSet::new(),
                dynamic_crates: Vec::new(),
                next_crate_respawn_at: now + 15_000,
                extraction_zones: zones,
                next_extract_refresh_at: now + 55_000,
                destroyed_obstacles: HashSet::new(),
                active_nuke_drop: None,
                next_nuke_drop_at: now + 18_000 + jitter,
                processed_shots: HashMap::new(),
                raid_started_at: now,
                raid_ended_until: 0,
                player_ids: Vec::with_capacity(MAX_PLAYERS_PER_ROOM),
            },
        );
        true
    }

    fn check_tdm_round_win(&mut self, room_id: &str) {
        let Some(room) = self.rooms.get_mut(room_id) else {
            return;
        };
        if room.game_mode != GameMode::Tdm || room.team_winner.is_some() {
            return;
        }
        if room.ct_score >= TDM_WIN_TARGET {
            room.team_winner = Some(TeamId::CT);
        } else if room.t_score >= TDM_WIN_TARGET {
            room.team_winner = Some(TeamId::T);
        }
        if let Some(winner) = room.team_winner {
            let ct_score = room.ct_score;
            let t_score = room.t_score;
            room.tdm_reset_at = now_ms() + 5_000;
            self.broadcast_room(
                room_id,
                &json!({
                    "type": "teamWin",
                    "winner": winner,
                    "ctScore": ct_score,
                    "tScore": t_score,
                }),
                None,
            );
        }
    }

    fn register_player(&mut self, tx: mpsc::Sender<WsOut>) -> Option<String> {
        if self.players.len() >= MAX_CONNECTED_PLAYERS {
            return None;
        }
        let seq = self.next_player_seq;
        self.next_player_seq += 1;
        let id = format!("p-{}", seq);
        let sp = pick_spawn(None, &self.players, None, None);
        let team = if self.next_player_seq % 2 == 0 {
            TeamId::CT
        } else {
            TeamId::T
        };
        let now = now_ms();
        let welcome = json!({
            "type": "welcome",
            "id": id,
            "team": team,
            "spawn": sp,
            "stats": self.get_lobby_stats(),
        });
        send_json(&tx, &welcome);

        self.players.insert(
            id.clone(),
            Player {
                id: id.clone(),
                tx,
                is_alive: true,
                last_seen_at: now,
                last_death_at: 0,
                respawn_at: 0,
                room_id: None,
                name: format!("Operator_{}", seq),
                team,
                squad_id: 1,
                life_id: 1,
                x: sp.x,
                y: sp.y,
                z: sp.z,
                yaw: sp.yaw,
                pitch: 0.0,
                crouching: false,
                airborne: false,
                tactical: 0,
                hp: 100,
                armor: 0,
                has_helmet: false,
                score: 0,
                pending_score: 0,
                last_extract_alert_at: 0,
                alive: true,
                kills: 0,
                deaths: 0,
                headshots: 0,
                weapon_key: "usps".to_string(),
            },
        );
        Some(id)
    }

    fn disconnect_player(&mut self, player_id: &str) {
        self.leave_current_room(player_id);
        self.players.remove(player_id);
    }

    fn handle_message(&mut self, player_id: &str, msg: Value) {
        let now = now_ms();
        let (tx, cur_room_id) = match self.players.get_mut(player_id) {
            Some(p) => {
                p.is_alive = true;
                p.last_seen_at = now;
                (p.tx.clone(), p.room_id.clone())
            }
            None => return,
        };

        let Some(msg_type) = msg.get("type").and_then(|v| v.as_str()) else {
            return;
        };

        match msg_type {
            "leave" => {
                self.leave_current_room(player_id);
                let stats = self.get_lobby_stats();
                send_json(&tx, &json!({ "type": "left", "stats": stats }));
            }
            "ping" => {
                let t = msg.get("t").and_then(|v| v.as_u64()).unwrap_or(now);
                let stats = self.get_lobby_stats();
                send_json(
                    &tx,
                    &json!({
                        "type": "pong",
                        "t": t,
                        "serverTime": now,
                        "stats": stats,
                    }),
                );
            }
            "join" => {
                let target_room = sanitize_text(msg.get("roomId"), "dust2-public", 24).to_lowercase();
                let fallback_name = self
                    .players
                    .get(player_id)
                    .map(|p| p.name.clone())
                    .unwrap_or_else(|| "Operator".to_string());
                let clean_name = sanitize_text(msg.get("name"), &fallback_name, 16);
                let requested_map =
                    MapId::from_str_or_default(msg.get("mapId").and_then(|v| v.as_str()));
                let requested_mode =
                    GameMode::from_str_or_default(msg.get("gameMode").and_then(|v| v.as_str()));
                let preferred_team = match msg.get("team").and_then(|v| v.as_str()) {
                    Some("CT") => Some(TeamId::CT),
                    Some("T") => Some(TeamId::T),
                    _ => None,
                };
                let preferred_squad = msg
                    .get("squadId")
                    .and_then(|v| v.as_u64().or_else(|| v.as_str().and_then(|s| s.parse().ok())))
                    .filter(|&n| (1..=4).contains(&n))
                    .map(|n| n as u8);
                let requested_bot_count = msg
                    .get("botCount")
                    .and_then(|v| v.as_f64())
                    .filter(|n| n.is_finite())
                    .map(|n| (n.round() as i32).clamp(0, 12));

                if let Some(p) = self.players.get_mut(player_id) {
                    p.name = clean_name;
                }

                if !self.ensure_room(
                    &target_room,
                    requested_map,
                    requested_mode,
                    requested_bot_count,
                ) {
                    send_json(
                        &tx,
                        &json!({
                            "type": "error",
                            "message": "服务器房间数已达上限，请加入已有房间。",
                        }),
                    );
                    return;
                }

                let already_in_room = cur_room_id.as_deref() == Some(target_room.as_str());
                if !already_in_room
                    && self
                        .rooms
                        .get(&target_room)
                        .map(|r| r.player_ids.len() >= MAX_PLAYERS_PER_ROOM)
                        .unwrap_or(false)
                {
                    send_json(
                        &tx,
                        &json!({
                            "type": "error",
                            "message": "房间已满 (16/16)，请更换房间号。",
                        }),
                    );
                    return;
                }

                let mut changed_map = false;
                if let Some(room) = self.rooms.get_mut(&target_room) {
                    let is_sole_occupant = room.player_ids.len() == 1
                        && room.player_ids.iter().any(|id| id == player_id);
                    changed_map = room.map_id != requested_map && is_sole_occupant;
                    if room.player_ids.is_empty() || is_sole_occupant {
                        if room.map_id != requested_map || room.game_mode != requested_mode {
                            room.opened_crates.clear();
                            room.dynamic_crates.clear();
                            room.destroyed_obstacles.clear();
                            room.active_nuke_drop = None;
                            room.next_crate_respawn_at = now + 15_000;
                            let storm = {
                                let s = field(requested_map).storm;
                                if s > 0.0 { s } else { 56.0 }
                            };
                            room.extraction_zones = create_safe_extraction_zones(
                                requested_map,
                                storm,
                                2,
                                &mut self.extract_zone_seq,
                            );
                            room.next_extract_refresh_at = now + 55_000;
                            room.raid_started_at = now;
                            room.raid_ended_until = 0;
                            room.room_epoch += 1;
                        }
                        room.map_id = requested_map;
                        room.game_mode = requested_mode;
                        if let Some(bc) = requested_bot_count {
                            room.bot_count = bc;
                        }
                    }
                }

                let (chosen_team, chosen_squad, room_mode) = {
                    let room = self.rooms.get(&target_room).unwrap();
                    let (ct_count, t_count) = count_room_teams(room, &self.players, Some(player_id));
                    let team = preferred_team.unwrap_or_else(|| {
                        if ct_count <= t_count {
                            TeamId::CT
                        } else {
                            TeamId::T
                        }
                    });
                    let squad =
                        assign_extraction_squad(room, &self.players, preferred_squad, Some(player_id));
                    (team, squad, room.game_mode)
                };

                let (prev_team, prev_squad) = match self.players.get(player_id) {
                    Some(p) => (p.team, p.squad_id),
                    None => return,
                };
                let switching_room = !already_in_room;
                let switching_team = prev_team != chosen_team;
                let switching_squad = room_mode == GameMode::Extraction && prev_squad != chosen_squad;

                if switching_room {
                    self.leave_current_room(player_id);
                    if let Some(p) = self.players.get_mut(player_id) {
                        p.room_id = Some(target_room.clone());
                    }
                    if let Some(room) = self.rooms.get_mut(&target_room) {
                        if !room.player_ids.iter().any(|id| id == player_id) {
                            room.player_ids.push(player_id.to_string());
                        }
                    }
                }

                if let Some(p) = self.players.get_mut(player_id) {
                    p.team = chosen_team;
                    p.squad_id = chosen_squad;
                }

                if switching_room || switching_team || switching_squad || changed_map {
                    let pt = {
                        let room = self.rooms.get(&target_room);
                        pick_spawn(room, &self.players, Some(chosen_team), Some(chosen_squad))
                    };
                    if let Some(p) = self.players.get_mut(player_id) {
                        p.x = pt.x;
                        p.y = pt.y;
                        p.z = pt.z;
                        p.yaw = pt.yaw;
                        p.tactical = 0;
                        p.hp = 100;
                        p.pending_score = 0;
                        p.last_extract_alert_at = 0;
                        p.alive = true;
                        p.respawn_at = 0;
                        p.life_id += 1;
                    }
                }

                let stats = self.get_lobby_stats();
                if let (Some(room), Some(p)) =
                    (self.rooms.get(&target_room), self.players.get(player_id))
                {
                    let raid_elapsed = (now.saturating_sub(room.raid_started_at) / 1000) as i64;
                    let raid_time_left = (EXTRACTION_RAID_SEC - raid_elapsed).max(0);
                    send_json(
                        &tx,
                        &json!({
                            "type": "joined",
                            "protocolVersion": COMBAT_PROTOCOL_VERSION,
                            "roomEpoch": room.room_epoch,
                            "lifeId": p.life_id,
                            "roomId": target_room,
                            "mapId": room.map_id,
                            "gameMode": room.game_mode,
                            "botCount": room.bot_count,
                            "team": p.team,
                            "squadId": p.squad_id,
                            "score": p.score,
                            "pendingScore": p.pending_score,
                            "ctScore": room.ct_score,
                            "tScore": room.t_score,
                            "teamWinner": room.team_winner,
                            "openedCrates": room.opened_crates.iter().collect::<Vec<_>>(),
                            "dynamicCrates": room.dynamic_crates,
                            "extractionZones": room.extraction_zones,
                            "destroyedObstacles": room.destroyed_obstacles.iter().collect::<Vec<_>>(),
                            "activeNukeDrop": room.active_nuke_drop,
                            "raidTimeLeft": raid_time_left,
                            "spawn": { "x": p.x, "y": p.y, "z": p.z, "yaw": p.yaw },
                            "stats": stats,
                        }),
                    );
                }
                self.broadcast_lobby_stats();
            }
            _ => {
                let Some(room_id) = cur_room_id else {
                    return;
                };
                self.handle_room_message(player_id, &room_id, tx, msg_type, &msg, now);
            }
        }
    }

    fn handle_room_message(
        &mut self,
        player_id: &str,
        room_id: &str,
        tx: mpsc::Sender<WsOut>,
        msg_type: &str,
        msg: &Value,
        now: u64,
    ) {
        let map_id = self
            .rooms
            .get(room_id)
            .map(|r| r.map_id)
            .unwrap_or(MapId::Dust2);
        let bounds = field(map_id);

        match msg_type {
            "state" => {
                if let Some(p) = self.players.get_mut(player_id) {
                    if !p.alive {
                        return;
                    }
                    p.x = clamp_num(msg.get("x"), -bounds.limit_x, bounds.limit_x, p.x);
                    p.y = clamp_num(msg.get("y"), 0.0, 18.0, p.y);
                    p.z = clamp_num(msg.get("z"), -bounds.limit_z, bounds.limit_z, p.z);
                    p.yaw = clamp_num(msg.get("yaw"), -100.0, 100.0, p.yaw);
                    p.pitch = clamp_num(msg.get("pitch"), -1.6, 1.6, 0.0);
                    p.crouching = msg.get("crouching").and_then(|v| v.as_bool()).unwrap_or(false);
                    p.airborne = msg.get("airborne").and_then(|v| v.as_bool()).unwrap_or(false);
                    p.tactical = clamp_num(msg.get("m"), 0.0, 600.0, 0.0).round() as i32;
                    if let Some(wk) = msg.get("weaponKey").and_then(|v| v.as_str()) {
                        if is_valid_held_item(wk) {
                            p.weapon_key.clear();
                            p.weapon_key.push_str(wk);
                        }
                    }
                }
            }
            "buy" => {
                let item_id = msg.get("itemId").and_then(|v| v.as_str()).unwrap_or("");
                let Some(cost) = item_cost(item_id) else {
                    return;
                };
                let Some(p) = self.players.get_mut(player_id) else {
                    return;
                };
                if !p.alive {
                    return;
                }
                if p.score <= 0 || p.score < cost {
                    send_json(
                        &tx,
                        &json!({
                            "type": "buyResult",
                            "ok": false,
                            "itemId": item_id,
                            "score": p.score,
                            "reason": if p.score <= 0 { "无得分或负得分，无法购买装备" } else { "积分不足" },
                        }),
                    );
                    return;
                }
                p.score -= cost;
                if item_id == "armor" {
                    p.armor = 100;
                    p.has_helmet = true;
                }
                send_json(
                    &tx,
                    &json!({
                        "type": "buyResult",
                        "ok": true,
                        "itemId": item_id,
                        "score": p.score,
                        "armor": p.armor,
                        "hasHelmet": p.has_helmet,
                    }),
                );
            }
            "setBots" => {
                let next_count = {
                    let Some(room) = self.rooms.get_mut(room_id) else {
                        return;
                    };
                    let n = clamp_num(msg.get("count"), 0.0, 12.0, room.bot_count as f64).round()
                        as i32;
                    room.bot_count = n.clamp(0, 12);
                    room.bot_count
                };
                self.broadcast_room(
                    room_id,
                    &json!({
                        "type": "roomBots",
                        "botCount": next_count,
                    }),
                    None,
                );
            }
            "botScore" => {
                let (game_mode, bot_count, team_winner) = match self.rooms.get(room_id) {
                    Some(r) => (r.game_mode, r.bot_count, r.team_winner),
                    None => return,
                };
                if bot_count <= 0 {
                    return;
                }
                let delta = clamp_num(msg.get("delta"), -200.0, 400.0, 0.0).round() as i32;
                let is_head = msg.get("isHead").and_then(|v| v.as_bool()).unwrap_or(false);
                let player_team = {
                    let Some(p) = self.players.get_mut(player_id) else {
                        return;
                    };
                    if game_mode == GameMode::Extraction {
                        if delta > 0 {
                            p.pending_score = (p.pending_score + delta).clamp(0, 99999);
                            p.kills += 1;
                            if is_head {
                                p.headshots += 1;
                            }
                        } else if delta < 0 {
                            p.pending_score = 0;
                            p.deaths += 1;
                            p.armor = 0;
                            p.has_helmet = false;
                        }
                    } else {
                        p.score = (p.score + delta).clamp(-5000, 99999);
                        if delta > 0 {
                            p.kills += 1;
                            if is_head {
                                p.headshots += 1;
                            }
                        } else if delta < 0 {
                            p.deaths += 1;
                            p.armor = 0;
                            p.has_helmet = false;
                        }
                    }
                    p.team
                };
                if game_mode == GameMode::Tdm && team_winner.is_none() && delta != 0 {
                    if let Some(room) = self.rooms.get_mut(room_id) {
                        if delta > 0 {
                            match player_team {
                                TeamId::CT => room.ct_score += 1,
                                TeamId::T => room.t_score += 1,
                            }
                        } else {
                            match player_team {
                                TeamId::CT => room.t_score += 1,
                                TeamId::T => room.ct_score += 1,
                            }
                        }
                    }
                    self.check_tdm_round_win(room_id);
                }
            }
            "lootCrate" => {
                let Some(p) = self.players.get(player_id) else {
                    return;
                };
                if !p.alive {
                    return;
                }
                let opener_name = p.name.clone();
                let crate_id = sanitize_text(msg.get("crateId"), "", 48);
                if crate_id.is_empty() {
                    return;
                }
                {
                    let Some(room) = self.rooms.get_mut(room_id) else {
                        return;
                    };
                    if room.game_mode != GameMode::Extraction || room.opened_crates.contains(&crate_id)
                    {
                        return;
                    }
                    room.opened_crates.insert(crate_id.clone());
                    room.dynamic_crates.retain(|c| c.id != crate_id);
                }
                let bonus = clamp_num(msg.get("scoreBonus"), 0.0, 1500.0, 0.0).round() as i32;
                if bonus > 0 {
                    if let Some(p) = self.players.get_mut(player_id) {
                        p.pending_score = (p.pending_score + bonus).clamp(0, 999_999);
                    }
                }
                self.broadcast_room(
                    room_id,
                    &json!({
                        "type": "crateOpened",
                        "crateId": crate_id,
                        "openerId": player_id,
                        "openerName": opener_name,
                    }),
                    None,
                );
            }
            "claimNuke" => {
                let Some(p) = self.players.get(player_id) else {
                    return;
                };
                if !p.alive {
                    return;
                }
                let claimer_name = p.name.clone();
                let drop_id = sanitize_text(msg.get("dropId"), "", 48);
                let zone_name = {
                    let Some(room) = self.rooms.get_mut(room_id) else {
                        return;
                    };
                    if room.game_mode != GameMode::Extraction {
                        return;
                    }
                    let Some(drop) = room.active_nuke_drop.as_mut() else {
                        return;
                    };
                    if drop.claimed_by.is_some() || drop.drop_id != drop_id {
                        return;
                    }
                    drop.claimed_by = Some(player_id.to_string());
                    drop.claimed_by_name = Some(claimer_name.clone());
                    let zn = drop.zone_name.clone();
                    room.next_nuke_drop_at =
                        now + 75_000 + rand::thread_rng().gen_range(0..25_000u64);
                    zn
                };
                self.broadcast_room(
                    room_id,
                    &json!({
                        "type": "nukeClaimed",
                        "dropId": drop_id,
                        "claimerId": player_id,
                        "claimerName": claimer_name,
                        "zoneName": zone_name,
                    }),
                    None,
                );
            }
            "laserBeam" => {
                let can_fire = self
                    .players
                    .get(player_id)
                    .map(|p| p.alive || now.saturating_sub(p.last_death_at) <= 500)
                    .unwrap_or(false);
                if !can_fire {
                    return;
                }
                let (Some(from_arr), Some(to_arr)) = (
                    msg.get("from").and_then(|v| v.as_array()),
                    msg.get("to").and_then(|v| v.as_array()),
                ) else {
                    return;
                };
                let mut destroyed_ids: Vec<String> = Vec::new();
                let all_destroyed: Vec<String> = {
                    let Some(room) = self.rooms.get_mut(room_id) else {
                        return;
                    };
                    if let Some(raw_ids) = msg.get("destroyedIds").and_then(|v| v.as_array()) {
                        for item in raw_ids {
                            if destroyed_ids.len() >= 64 {
                                break;
                            }
                            if let Some(s) = item.as_str() {
                                if is_valid_obs_id(s) || is_valid_glass_id(s) {
                                    room.destroyed_obstacles.insert(s.to_string());
                                    destroyed_ids.push(s.to_string());
                                }
                            }
                        }
                    }
                    room.destroyed_obstacles.iter().cloned().collect()
                };
                self.broadcast_room(
                    room_id,
                    &json!({
                        "type": "laserBeam",
                        "shooterId": player_id,
                        "from": [
                            clamp_num(from_arr.first(), -bounds.limit_x - 2.0, bounds.limit_x + 2.0, 0.0),
                            clamp_num(from_arr.get(1), -5.0, 28.0, 0.0),
                            clamp_num(from_arr.get(2), -bounds.limit_z - 2.0, bounds.limit_z + 2.0, 0.0),
                        ],
                        "to": [
                            clamp_num(to_arr.first(), -280.0, 280.0, 0.0),
                            clamp_num(to_arr.get(1), -20.0, 90.0, 0.0),
                            clamp_num(to_arr.get(2), -280.0, 280.0, 0.0),
                        ],
                        "destroyedIds": destroyed_ids,
                        "allDestroyedObstacles": all_destroyed,
                    }),
                    Some(player_id),
                );
            }
            "shatterGlass" => {
                let can_fire = self
                    .players
                    .get(player_id)
                    .map(|p| p.alive || now.saturating_sub(p.last_death_at) <= 500)
                    .unwrap_or(false);
                if !can_fire {
                    return;
                }
                let Some(glass_id) = msg.get("glassId").and_then(|v| v.as_str()) else {
                    return;
                };
                if !is_valid_glass_id(glass_id) {
                    return;
                }
                let newly_shattered = {
                    let Some(room) = self.rooms.get_mut(room_id) else {
                        return;
                    };
                    if room.destroyed_obstacles.len() >= 256 {
                        false
                    } else {
                        room.destroyed_obstacles.insert(glass_id.to_string())
                    }
                };
                if newly_shattered {
                    self.broadcast_room(
                        room_id,
                        &json!({
                            "type": "glassShattered",
                            "glassId": glass_id,
                            "shooterId": player_id,
                        }),
                        Some(player_id),
                    );
                }
            }
            "extractAlert" => {
                let valid_room = self
                    .rooms
                    .get(room_id)
                    .map(|r| r.game_mode == GameMode::Extraction && r.raid_ended_until == 0)
                    .unwrap_or(false);
                if !valid_room || msg.get("state").and_then(|v| v.as_str()) != Some("start") {
                    return;
                }
                let alert_info = {
                    let Some(p) = self.players.get_mut(player_id) else {
                        return;
                    };
                    if !p.alive || now.saturating_sub(p.last_extract_alert_at) < 7_000 {
                        return;
                    }
                    p.last_extract_alert_at = now;
                    (p.name.clone(), p.x, p.z)
                };
                let zone_name = sanitize_text(msg.get("zoneName"), "撤离点", 28);
                self.broadcast_room(
                    room_id,
                    &json!({
                        "type": "playerExtracting",
                        "playerId": player_id,
                        "playerName": alert_info.0,
                        "zoneName": zone_name,
                        "x": clamp_num(msg.get("x"), -bounds.limit_x, bounds.limit_x, alert_info.1),
                        "z": clamp_num(msg.get("z"), -bounds.limit_z, bounds.limit_z, alert_info.2),
                        "state": "start",
                    }),
                    Some(player_id),
                );
            }
            "extractSuccess" => {
                let valid_room = self
                    .rooms
                    .get(room_id)
                    .map(|r| r.game_mode == GameMode::Extraction && r.raid_ended_until == 0)
                    .unwrap_or(false);
                if !valid_room {
                    return;
                }
                let drop_bag_bonus = clamp_num(msg.get("dropBagBonus"), 0.0, 4000.0, 0.0);
                let client_payout = clamp_num(msg.get("payout"), 0.0, 12000.0, 0.0);
                let (player_name, new_score, payout) = {
                    let Some(p) = self.players.get_mut(player_id) else {
                        return;
                    };
                    if !p.alive {
                        return;
                    }
                    let payout = if p.pending_score > 0 {
                        ((p.pending_score as f64) + drop_bag_bonus).round() as i32
                    } else {
                        client_payout.round() as i32
                    };
                    if payout <= 0 {
                        return;
                    }
                    p.score = (p.score + payout).clamp(-5000, 999_999);
                    p.pending_score = 0;
                    (p.name.clone(), p.score, payout)
                };
                send_json(
                    &tx,
                    &json!({
                        "type": "extracted",
                        "score": new_score,
                        "pendingScore": 0,
                        "payout": payout,
                    }),
                );
                let zone_name = sanitize_text(msg.get("zoneName"), "撤离点", 28);
                self.broadcast_room(
                    room_id,
                    &json!({
                        "type": "playerExtracting",
                        "playerId": player_id,
                        "playerName": player_name,
                        "zoneName": zone_name,
                        "state": "complete",
                    }),
                    Some(player_id),
                );
            }
            "resetRaid" => {
                let should_reset = self
                    .rooms
                    .get(room_id)
                    .map(|r| {
                        let elapsed = (now.saturating_sub(r.raid_started_at) / 1000) as i64;
                        r.game_mode == GameMode::Extraction
                            && (r.player_ids.len() <= 1 || elapsed >= EXTRACTION_RAID_SEC - 5)
                    })
                    .unwrap_or(false);
                if !should_reset {
                    return;
                }
                let (zones, pids) = {
                    let room = self.rooms.get_mut(room_id).unwrap();
                    room.opened_crates.clear();
                    room.dynamic_crates.clear();
                    room.next_crate_respawn_at = now + 15_000;
                    let storm = {
                        let s = field(room.map_id).storm;
                        if s > 0.0 { s } else { 56.0 }
                    };
                    room.extraction_zones = create_safe_extraction_zones(
                        room.map_id,
                        storm,
                        2,
                        &mut self.extract_zone_seq,
                    );
                    room.next_extract_refresh_at = now + 55_000;
                    room.destroyed_obstacles.clear();
                    room.active_nuke_drop = None;
                    room.raid_started_at = now;
                    room.raid_ended_until = 0;
                    room.next_nuke_drop_at =
                        now + 18_000 + rand::thread_rng().gen_range(0..14_000u64);
                    (room.extraction_zones.clone(), room.player_ids.clone())
                };
                for pid in &pids {
                    if let Some(p) = self.players.get_mut(pid) {
                        p.score = 0;
                        p.pending_score = 0;
                        p.kills = 0;
                        p.deaths = 0;
                        p.headshots = 0;
                    }
                }
                self.broadcast_room(
                    room_id,
                    &json!({
                        "type": "raidReset",
                        "raidTimeLeft": EXTRACTION_RAID_SEC,
                        "extractionZones": zones,
                    }),
                    None,
                );
            }
            "shoot" => {
                let alive = self.players.get(player_id).map(|p| p.alive).unwrap_or(false);
                if !alive {
                    return;
                }
                let (Some(from_arr), Some(to_arr)) = (
                    msg.get("from").and_then(|v| v.as_array()),
                    msg.get("to").and_then(|v| v.as_array()),
                ) else {
                    return;
                };
                let shot_id = msg
                    .get("shotId")
                    .and_then(|v| v.as_str())
                    .map(|s| s.chars().take(32).collect::<String>());
                let seed = msg
                    .get("seed")
                    .and_then(|v| v.as_u64())
                    .map(|n| (n & 0xFFFF_FFFF) as u32);
                let weapon_key = msg
                    .get("weaponKey")
                    .and_then(|v| v.as_str())
                    .filter(|wk| is_valid_held_item(wk))
                    .unwrap_or("usps");
                let mut payload = json!({
                    "type": "shoot",
                    "shooterId": player_id,
                    "from": [
                        clamp_num(from_arr.first(), -bounds.limit_x - 2.0, bounds.limit_x + 2.0, 0.0),
                        clamp_num(from_arr.get(1), -5.0, 28.0, 0.0),
                        clamp_num(from_arr.get(2), -bounds.limit_z - 2.0, bounds.limit_z + 2.0, 0.0),
                    ],
                    "to": [
                        clamp_num(to_arr.first(), -220.0, 220.0, 0.0),
                        clamp_num(to_arr.get(1), -20.0, 90.0, 0.0),
                        clamp_num(to_arr.get(2), -220.0, 220.0, 0.0),
                    ],
                    "weaponKey": weapon_key,
                });
                if let Some(obj) = payload.as_object_mut() {
                    if let Some(sid) = shot_id {
                        obj.insert("shotId".to_string(), Value::String(sid));
                    }
                    if let Some(sd) = seed {
                        obj.insert("seed".to_string(), json!(sd));
                    }
                }
                self.broadcast_room(room_id, &payload, Some(player_id));
            }
            "grenade" => {
                let thrower_name = match self.players.get(player_id) {
                    Some(p) if p.alive => p.name.clone(),
                    _ => return,
                };
                let (Some(origin_arr), Some(vel_arr)) = (
                    msg.get("origin").and_then(|v| v.as_array()),
                    msg.get("vel").and_then(|v| v.as_array()),
                ) else {
                    return;
                };
                let g_type = match msg.get("grenadeType").and_then(|v| v.as_str()) {
                    Some("flash") => "flash",
                    Some("molotov") => "molotov",
                    Some("frag") => "frag",
                    _ => "smoke",
                };
                self.broadcast_room(
                    room_id,
                    &json!({
                        "type": "grenade",
                        "throwerId": player_id,
                        "throwerName": thrower_name,
                        "grenadeType": g_type,
                        "origin": [
                            clamp_num(origin_arr.first(), -bounds.limit_x - 2.0, bounds.limit_x + 2.0, 0.0),
                            clamp_num(origin_arr.get(1), 0.0, 20.0, 0.0),
                            clamp_num(origin_arr.get(2), -bounds.limit_z - 2.0, bounds.limit_z + 2.0, 0.0),
                        ],
                        "vel": [
                            clamp_num(vel_arr.first(), -45.0, 45.0, 0.0),
                            clamp_num(vel_arr.get(1), -30.0, 35.0, 0.0),
                            clamp_num(vel_arr.get(2), -45.0, 45.0, 0.0),
                        ],
                    }),
                    Some(player_id),
                );
            }
            "hit" => {
                self.handle_hit(player_id, room_id, tx, msg, now);
            }
            _ => {}
        }
    }

    fn handle_hit(
        &mut self,
        player_id: &str,
        room_id: &str,
        tx: mpsc::Sender<WsOut>,
        msg: &Value,
        now: u64,
    ) {
        let (shooter_alive, shooter_team, shooter_squad, shooter_name) =
            match self.players.get(player_id) {
                Some(p) => (p.alive, p.team, p.squad_id, p.name.clone()),
                None => return,
            };
        let (game_mode, raid_ended_until, server_tick, target_in_room) = {
            let Some(room) = self.rooms.get(room_id) else {
                return;
            };
            let target_id = msg.get("targetId").and_then(|v| v.as_str()).unwrap_or("");
            (
                room.game_mode,
                room.raid_ended_until,
                room.tick,
                room.player_ids.iter().any(|id| id == target_id),
            )
        };
        if !shooter_alive || raid_ended_until > 0 {
            return;
        }

        let target_id = msg.get("targetId").and_then(|v| v.as_str()).unwrap_or("");
        let shot_id: String = msg
            .get("shotId")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .chars()
            .take(40)
            .collect();

        let reject = |reason: &str| {
            if !shot_id.is_empty() {
                send_json(
                    &tx,
                    &json!({
                        "type": "fireResult",
                        "shotId": shot_id,
                        "accepted": false,
                        "reason": reason,
                        "targetId": target_id,
                    }),
                );
            }
        };

        let (target_alive, target_life_id, target_team, target_squad, target_armor, target_helmet) =
            match self.players.get(target_id) {
                Some(t) if target_in_room => (
                    t.alive,
                    t.life_id,
                    t.team,
                    t.squad_id,
                    t.armor,
                    t.has_helmet,
                ),
                _ => {
                    reject("target_dead");
                    return;
                }
            };

        if !target_alive {
            reject("target_dead");
            return;
        }
        let raw_wkey = msg.get("weaponKey").and_then(|v| v.as_str()).unwrap_or("");
        if target_id == player_id && raw_wkey != "molotov" && raw_wkey != "frag" {
            reject("self_hit");
            return;
        }
        if let Some(req_life) = msg.get("targetLifeId").and_then(|v| v.as_u64()) {
            if req_life as u32 != target_life_id {
                reject("stale_life");
                return;
            }
        }
        if (game_mode == GameMode::Tdm && target_id != player_id && target_team == shooter_team)
            || (game_mode == GameMode::Extraction
                && target_id != player_id
                && target_squad == shooter_squad)
        {
            reject("friendly_fire");
            return;
        }

        if !shot_id.is_empty() {
            let dedup_key = format!("{}:{}:{}", player_id, shot_id, target_id);
            let Some(room) = self.rooms.get_mut(room_id) else {
                return;
            };
            if room.processed_shots.contains_key(&dedup_key) {
                reject("duplicate");
                return;
            }
            room.processed_shots.insert(dedup_key, now);
            if room.processed_shots.len() > 400 {
                room.processed_shots
                    .retain(|_, ts| now.saturating_sub(*ts) <= 10_000);
            }
        }

        let (w_key, spec) = match weapon_max_dmg(raw_wkey) {
            Some(s) => (raw_wkey, s),
            None => ("usps", weapon_max_dmg("usps").unwrap()),
        };

        let no_head = w_key == "molotov" || w_key == "frag";
        let has_split = msg.get("bodyDmg").and_then(|v| v.as_f64()).is_some()
            || msg.get("headDmg").and_then(|v| v.as_f64()).is_some();

        let (mut body_dmg, mut head_dmg) = if has_split {
            let b = clamp_num(msg.get("bodyDmg"), 0.0, spec.body, 0.0);
            let h = if no_head {
                0.0
            } else {
                clamp_num(msg.get("headDmg"), 0.0, spec.head, 0.0)
            };
            if b + h > spec.head {
                let scale = spec.head / (b + h).max(1.0);
                ((b * scale).round(), (h * scale).round())
            } else {
                (b, h)
            }
        } else {
            let is_head_legacy =
                msg.get("isHead").and_then(|v| v.as_bool()).unwrap_or(false) && !no_head;
            let raw_legacy = clamp_num(
                msg.get("dmg"),
                1.0,
                if is_head_legacy { spec.head } else { spec.body },
                25.0,
            );
            if is_head_legacy {
                (0.0, raw_legacy)
            } else {
                (raw_legacy, 0.0)
            }
        };

        body_dmg = body_dmg.max(0.0);
        head_dmg = head_dmg.max(0.0);
        if body_dmg + head_dmg <= 0.0 {
            reject("zero_dmg");
            return;
        }

        let is_head = head_dmg > 0.0;
        let settled =
            resolve_armor_damage(w_key, body_dmg, head_dmg, target_armor, target_helmet);

        let (hp_before, hp_after, target_tx, victim_name, killed) = {
            let Some(t) = self.players.get_mut(target_id) else {
                return;
            };
            t.armor = settled.armor_after;
            t.has_helmet = settled.has_helmet_after;
            let before = t.hp;
            t.hp = (t.hp - settled.applied_hp).max(0);
            let killed = t.hp <= 0;
            (before, t.hp, t.tx.clone(), t.name.clone(), killed)
        };

        let mut dmg_msg = json!({
            "type": "damage",
            "hp": hp_after,
            "armor": settled.armor_after,
            "appliedHp": settled.applied_hp,
            "armorAbsorbed": settled.armor_absorbed,
            "attackerId": player_id,
            "attackerName": shooter_name,
            "isHead": is_head,
            "burning": w_key == "molotov",
        });
        if !shot_id.is_empty() {
            if let Some(obj) = dmg_msg.as_object_mut() {
                obj.insert("shotId".to_string(), Value::String(shot_id.clone()));
            }
        }
        send_json(&target_tx, &dmg_msg);

        let mut receipt = json!({
            "type": "fireResult",
            "accepted": true,
            "targetId": target_id,
            "targetLifeId": target_life_id,
            "appliedHp": settled.applied_hp,
            "actualHpLost": hp_before - hp_after,
            "armorAbsorbed": settled.armor_absorbed,
            "isHead": is_head,
            "killed": killed,
            "remainingHp": hp_after,
            "serverTick": server_tick,
        });
        if !shot_id.is_empty() {
            if let Some(obj) = receipt.as_object_mut() {
                obj.insert("shotId".to_string(), Value::String(shot_id.clone()));
            }
        }
        send_json(&tx, &receipt);

        if killed {
            let (victim_score, victim_pending) = {
                let t = self.players.get_mut(target_id).unwrap();
                t.alive = false;
                t.last_death_at = now;
                t.respawn_at = now + 3_000;
                t.deaths += 1;
                t.armor = 0;
                t.has_helmet = false;
                if game_mode == GameMode::Extraction {
                    t.pending_score = 0;
                } else {
                    t.score = (t.score - 200).clamp(-5000, 99999);
                }
                (t.score, t.pending_score)
            };

            let (killer_score, killer_pending) = {
                let p = self.players.get_mut(player_id).unwrap();
                if target_id != player_id {
                    p.kills += 1;
                    if is_head {
                        p.headshots += 1;
                    }
                    let reward = 300 + if is_head { 100 } else { 0 };
                    if game_mode == GameMode::Extraction {
                        p.pending_score = (p.pending_score + reward).clamp(0, 99999);
                    } else {
                        p.score = (p.score + reward).clamp(-5000, 99999);
                    }
                }
                (p.score, p.pending_score)
            };

            if target_id != player_id && game_mode == GameMode::Tdm {
                let should_check = if let Some(room) = self.rooms.get_mut(room_id) {
                    if room.team_winner.is_none() {
                        match shooter_team {
                            TeamId::CT => room.ct_score += 1,
                            TeamId::T => room.t_score += 1,
                        }
                        true
                    } else {
                        false
                    }
                } else {
                    false
                };
                if should_check {
                    self.check_tdm_round_win(room_id);
                }
            }

            let mut kill_msg = json!({
                "type": "kill",
                "killerId": player_id,
                "killerName": shooter_name,
                "killerTeam": shooter_team,
                "killerSquad": shooter_squad,
                "killerScore": killer_score,
                "killerPendingScore": killer_pending,
                "victimId": target_id,
                "victimName": victim_name,
                "victimTeam": target_team,
                "victimSquad": target_squad,
                "victimScore": victim_score,
                "victimPendingScore": victim_pending,
                "weapon": spec.label,
                "isHead": is_head,
            });
            if !shot_id.is_empty() {
                if let Some(obj) = kill_msg.as_object_mut() {
                    obj.insert("shotId".to_string(), Value::String(shot_id));
                }
            }
            self.broadcast_room(room_id, &kill_msg, None);
        }
    }

    fn sweep_heartbeat(&mut self) {
        let now = now_ms();
        let mut stale_ids: Vec<String> = Vec::new();
        for (pid, p) in &mut self.players {
            if p.tx.is_closed() || !p.is_alive || now.saturating_sub(p.last_seen_at) > 25_000 {
                stale_ids.push(pid.clone());
            } else {
                p.is_alive = false;
                let _ = p.tx.try_send(WsOut::Ping);
            }
        }

        let mut changed = false;
        for pid in stale_ids {
            if let Some(p) = self.players.remove(&pid) {
                let _ = p.tx.try_send(WsOut::Close);
                if let Some(rid) = p.room_id {
                    if let Some(room) = self.rooms.get_mut(&rid) {
                        room.player_ids.retain(|id| id != &pid);
                    }
                    self.cleanup_empty_room(&rid);
                    changed = true;
                }
            }
        }

        let room_ids: Vec<String> = self.rooms.keys().cloned().collect();
        for rid in room_ids {
            if self.cleanup_empty_room(&rid) {
                changed = true;
            }
        }
        if changed {
            self.broadcast_lobby_stats();
        }
    }

    fn tick_rooms(&mut self) {
        if self.rooms.is_empty() {
            return;
        }
        let server_time = now_ms();
        let mut lobby_dirty = false;
        let room_ids: Vec<String> = self.rooms.keys().cloned().collect();

        for room_id in room_ids {
            if self.cleanup_empty_room(&room_id) {
                lobby_dirty = true;
                continue;
            }

            // 1. Handle TDM 5s auto-reset
            if let Some(room) = self.rooms.get_mut(&room_id) {
                room.tick += 1;
                if room.tdm_reset_at > 0 && server_time >= room.tdm_reset_at {
                    room.tdm_reset_at = 0;
                    room.ct_score = 0;
                    room.t_score = 0;
                    room.team_winner = None;
                }
            }

            // 2. Handle dead player 3s respawns
            let due_respawns: Vec<(String, TeamId, u8)> = {
                let Some(room) = self.rooms.get(&room_id) else {
                    continue;
                };
                room.player_ids
                    .iter()
                    .filter_map(|pid| {
                        let p = self.players.get(pid)?;
                        if !p.alive && p.respawn_at > 0 && server_time >= p.respawn_at {
                            Some((pid.clone(), p.team, p.squad_id))
                        } else {
                            None
                        }
                    })
                    .collect()
            };

            for (pid, team, squad_id) in due_respawns {
                let pt = {
                    let room = self.rooms.get(&room_id);
                    pick_spawn(room, &self.players, Some(team), Some(squad_id))
                };
                if let Some(p) = self.players.get_mut(&pid) {
                    p.x = pt.x;
                    p.y = pt.y;
                    p.z = pt.z;
                    p.yaw = pt.yaw;
                    p.tactical = 0;
                    p.hp = 100;
                    p.armor = 0;
                    p.has_helmet = false;
                    p.alive = true;
                    p.respawn_at = 0;
                    p.life_id += 1;
                    send_json(
                        &p.tx,
                        &json!({
                            "type": "respawn",
                            "lifeId": p.life_id,
                            "spawn": pt,
                            "score": p.score,
                            "pendingScore": p.pending_score,
                        }),
                    );
                }
            }

            // 3. Handle Extraction raid lifecycle (end, 3s reset, nuke drops, safe zones, crate refills)
            let is_extraction = self
                .rooms
                .get(&room_id)
                .map(|r| r.game_mode == GameMode::Extraction)
                .unwrap_or(false);

            if is_extraction {
                self.tick_extraction_room(&room_id, server_time);
            }

            // 4. Serialize single shared snapshot per room & push with backpressure guard
            let Some(room) = self.rooms.get(&room_id) else {
                continue;
            };
            let mut snap_players: Vec<SnapshotPlayer<'_>> =
                Vec::with_capacity(room.player_ids.len());
            for pid in &room.player_ids {
                if let Some(p) = self.players.get(pid) {
                    snap_players.push(SnapshotPlayer {
                        id: &p.id,
                        name: &p.name,
                        team: p.team,
                        squad_id: p.squad_id,
                        life_id: p.life_id,
                        x: (p.x * 100.0).round() / 100.0,
                        y: (p.y * 100.0).round() / 100.0,
                        z: (p.z * 100.0).round() / 100.0,
                        yaw: (p.yaw * 1000.0).round() / 1000.0,
                        pitch: (p.pitch * 1000.0).round() / 1000.0,
                        crouching: p.crouching,
                        airborne: if p.alive && p.airborne {
                            Some(true)
                        } else {
                            None
                        },
                        m: if p.alive && p.tactical != 0 {
                            Some(p.tactical)
                        } else {
                            None
                        },
                        hp: p.hp,
                        armor: p.armor,
                        has_helmet: p.has_helmet,
                        score: p.score,
                        pending_score: p.pending_score,
                        alive: p.alive,
                        kills: p.kills,
                        deaths: p.deaths,
                        headshots: p.headshots,
                        weapon_key: &p.weapon_key,
                    });
                }
            }

            let raid_time_left = if room.game_mode == GameMode::Extraction {
                if room.raid_ended_until > 0 {
                    0
                } else {
                    let elapsed = (server_time.saturating_sub(room.raid_started_at) / 1000) as i64;
                    (EXTRACTION_RAID_SEC - elapsed).max(0)
                }
            } else {
                0
            };

            let raid_ended_countdown =
                if room.game_mode == GameMode::Extraction && room.raid_ended_until > server_time {
                    let rem_ms = room.raid_ended_until - server_time;
                    (((rem_ms + 999) / 1000) as i64).max(1)
                } else {
                    0
                };

            let is_ext = room.game_mode == GameMode::Extraction;
            let snap = SnapshotPayload {
                msg_type: "snapshot",
                tick: room.tick,
                server_time,
                map_id: room.map_id,
                game_mode: room.game_mode,
                bot_count: room.bot_count,
                ct_score: room.ct_score,
                t_score: room.t_score,
                team_winner: room.team_winner,
                raid_time_left,
                raid_ended_countdown,
                opened_crates: if is_ext {
                    Some(room.opened_crates.iter().map(|s| s.as_str()).collect())
                } else {
                    None
                },
                extraction_zones: if is_ext {
                    Some(room.extraction_zones.as_slice())
                } else {
                    None
                },
                destroyed_obstacles: if is_ext || !room.destroyed_obstacles.is_empty() {
                    Some(room.destroyed_obstacles.iter().map(|s| s.as_str()).collect())
                } else {
                    None
                },
                active_nuke_drop: if is_ext {
                    Some(room.active_nuke_drop.as_ref())
                } else {
                    None
                },
                players: snap_players,
            };

            if let Ok(raw) = serde_json::to_string(&snap) {
                let payload = Arc::<str>::from(raw);
                for pid in &room.player_ids {
                    if let Some(p) = self.players.get(pid) {
                        // Reserve 16 slots in outbound queue for critical events (kill/damage/respawn)
                        if p.tx.capacity() >= 16 {
                            let _ = p.tx.try_send(WsOut::Text(payload.clone()));
                        }
                    }
                }
            }
        }

        if lobby_dirty {
            self.broadcast_lobby_stats();
        }
    }

    fn tick_extraction_room(&mut self, room_id: &str, server_time: u64) {
        let (elapsed, raid_ended_until, map_id, pids) = {
            let Some(room) = self.rooms.get(room_id) else {
                return;
            };
            (
                (server_time.saturating_sub(room.raid_started_at) / 1000) as i64,
                room.raid_ended_until,
                room.map_id,
                room.player_ids.clone(),
            )
        };

        if raid_ended_until > 0 {
            if server_time >= raid_ended_until {
                let zones = {
                    let room = self.rooms.get_mut(room_id).unwrap();
                    room.raid_ended_until = 0;
                    room.opened_crates.clear();
                    room.dynamic_crates.clear();
                    room.next_crate_respawn_at = server_time + 15_000;
                    let storm = {
                        let s = field(map_id).storm;
                        if s > 0.0 { s } else { 56.0 }
                    };
                    room.extraction_zones = create_safe_extraction_zones(
                        map_id,
                        storm,
                        2,
                        &mut self.extract_zone_seq,
                    );
                    room.next_extract_refresh_at = server_time + 55_000;
                    room.destroyed_obstacles.clear();
                    room.active_nuke_drop = None;
                    room.raid_started_at = server_time;
                    room.next_nuke_drop_at =
                        server_time + 18_000 + rand::thread_rng().gen_range(0..14_000u64);
                    room.extraction_zones.clone()
                };

                let mut spawns: HashMap<String, SpawnPoint> = HashMap::with_capacity(pids.len());
                for pid in &pids {
                    let team_sq = self.players.get(pid).map(|p| (p.team, p.squad_id));
                    if let Some((team, squad_id)) = team_sq {
                        let pt = {
                            let room = self.rooms.get(room_id);
                            pick_spawn(room, &self.players, Some(team), Some(squad_id))
                        };
                        if let Some(p) = self.players.get_mut(pid) {
                            p.x = pt.x;
                            p.y = pt.y;
                            p.z = pt.z;
                            p.yaw = pt.yaw;
                            p.hp = 100;
                            p.armor = 0;
                            p.has_helmet = false;
                            p.score = 0;
                            p.pending_score = 0;
                            p.kills = 0;
                            p.deaths = 0;
                            p.headshots = 0;
                            p.tactical = 0;
                            p.alive = true;
                            p.respawn_at = 0;
                            p.life_id += 1;
                            p.last_extract_alert_at = 0;
                        }
                        spawns.insert(pid.clone(), pt);
                    }
                }

                self.broadcast_room(
                    room_id,
                    &json!({
                        "type": "raidReset",
                        "raidTimeLeft": EXTRACTION_RAID_SEC,
                        "extractionZones": zones,
                        "spawns": spawns,
                    }),
                    None,
                );
            }
            return;
        }

        if elapsed >= EXTRACTION_RAID_SEC {
            if let Some(room) = self.rooms.get_mut(room_id) {
                room.raid_ended_until = server_time + 3_000;
            }
            let mut standings: Vec<Value> = pids
                .iter()
                .filter_map(|pid| self.players.get(pid))
                .map(|p| {
                    json!({
                        "id": p.id,
                        "name": p.name,
                        "team": p.team,
                        "squadId": p.squad_id,
                        "score": p.score,
                        "pendingScore": p.pending_score,
                        "kills": p.kills,
                        "deaths": p.deaths,
                        "headshots": p.headshots,
                        "alive": p.alive,
                    })
                })
                .collect();
            standings.sort_by(|a, b| {
                let sa = a.get("score").and_then(|v| v.as_i64()).unwrap_or(0);
                let sb = b.get("score").and_then(|v| v.as_i64()).unwrap_or(0);
                let ka = a.get("kills").and_then(|v| v.as_i64()).unwrap_or(0);
                let kb = b.get("kills").and_then(|v| v.as_i64()).unwrap_or(0);
                let da = a.get("deaths").and_then(|v| v.as_i64()).unwrap_or(0);
                let db = b.get("deaths").and_then(|v| v.as_i64()).unwrap_or(0);
                sb.cmp(&sa).then_with(|| kb.cmp(&ka)).then_with(|| da.cmp(&db))
            });
            self.broadcast_room(
                room_id,
                &json!({
                    "type": "raidEnded",
                    "countdownSec": 3,
                    "standings": standings,
                }),
                None,
            );
            return;
        }

        // Random nuke drop
        let nuke_broadcast: Option<NukeDropState> = {
            let room = self.rooms.get_mut(room_id).unwrap();
            let unclaimed_missing = match &room.active_nuke_drop {
                None => true,
                Some(d) => d.claimed_by.is_some(),
            };
            if server_time >= room.next_nuke_drop_at
                && unclaimed_missing
                && EXTRACTION_RAID_SEC - elapsed > 20
            {
                let drop = create_random_nuke_drop(map_id, &mut self.nuke_drop_seq);
                room.active_nuke_drop = Some(drop.clone());
                room.next_nuke_drop_at = server_time + 95_000;
                Some(drop)
            } else {
                None
            }
        };
        if let Some(drop) = nuke_broadcast {
            self.broadcast_room(
                room_id,
                &json!({
                    "type": "nukeDrop",
                    "drop": drop,
                }),
                None,
            );
        }

        // Dynamic extraction points strictly inside shrinking safe zone
        let ez_broadcast: Option<(Vec<ExtractionZoneState>, &'static str)> = {
            let room = self.rooms.get_mut(room_id).unwrap();
            let cur_safe_r = (get_room_storm_radius(room, server_time) - 3.5).max(7.0);
            let any_out = room.extraction_zones.is_empty()
                || room
                    .extraction_zones
                    .iter()
                    .any(|ez| ez.x.hypot(ez.z) > cur_safe_r);
            if (any_out || server_time >= room.next_extract_refresh_at)
                && EXTRACTION_RAID_SEC - elapsed > 8
            {
                let count = if cur_safe_r >= 24.0 { 2 } else { 1 };
                room.extraction_zones = create_safe_extraction_zones(
                    map_id,
                    cur_safe_r,
                    count,
                    &mut self.extract_zone_seq,
                );
                room.next_extract_refresh_at = server_time + 55_000;
                Some((
                    room.extraction_zones.clone(),
                    if any_out { "storm" } else { "rotate" },
                ))
            } else {
                None
            }
        };
        if let Some((zones, reason)) = ez_broadcast {
            self.broadcast_room(
                room_id,
                &json!({
                    "type": "extractZonesUpdated",
                    "zones": zones,
                    "reason": reason,
                }),
                None,
            );
        }

        // Periodic supply crate replenishment inside safe storm circle
        let crates_broadcast: Option<Vec<DynamicCrateState>> = {
            let room = self.rooms.get_mut(room_id).unwrap();
            if server_time >= room.next_crate_respawn_at && EXTRACTION_RAID_SEC - elapsed > 12 {
                room.next_crate_respawn_at = server_time + 15_000;
                let safe_r = (get_room_storm_radius(room, server_time) - 4.5).max(8.0);
                let mut safe_unopened = 0usize;
                for c in &field(map_id).crates {
                    if !room.opened_crates.contains(&c.id) && c.x.hypot(c.z) <= safe_r {
                        safe_unopened += 1;
                    }
                }
                for c in &room.dynamic_crates {
                    if c.x.hypot(c.z) <= safe_r {
                        safe_unopened += 1;
                    }
                }
                if safe_unopened < 6 && room.dynamic_crates.len() < 14 {
                    let need = (6 - safe_unopened).min(2);
                    let fresh =
                        create_replenish_crates(room, safe_r, need, &mut self.dynamic_crate_seq);
                    if !fresh.is_empty() {
                        room.dynamic_crates.extend(fresh.iter().cloned());
                        Some(fresh)
                    } else {
                        None
                    }
                } else {
                    None
                }
            } else {
                None
            }
        };
        if let Some(fresh) = crates_broadcast {
            self.broadcast_room(
                room_id,
                &json!({
                    "type": "cratesSpawned",
                    "crates": fresh,
                }),
                None,
            );
        }
    }
}

async fn api_rooms(State(state): State<AppState>) -> Json<LobbyStats> {
    let stats = state
        .game
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get_lobby_stats();
    Json(stats)
}

async fn ws_upgrade(ws: WebSocketUpgrade, State(state): State<AppState>) -> impl IntoResponse {
    ws.max_message_size(WS_MAX_MESSAGE_BYTES)
        .max_frame_size(WS_MAX_MESSAGE_BYTES)
        .on_upgrade(move |socket| handle_ws_connection(socket, state))
}

async fn handle_ws_connection(socket: WebSocket, state: AppState) {
    let (mut ws_tx, mut ws_rx) = socket.split();
    let (tx, mut rx) = mpsc::channel::<WsOut>(WS_CHANNEL_CAPACITY);

    let player_id = {
        let mut guard = state.game.lock().unwrap_or_else(|e| e.into_inner());
        guard.register_player(tx)
    };
    let Some(player_id) = player_id else {
        let _ = ws_tx.send(Message::Close(None)).await;
        return;
    };

    let writer = tokio::spawn(async move {
        while let Some(out) = rx.recv().await {
            let res = match out {
                WsOut::Text(text) => ws_tx.send(Message::Text(text.to_string())).await,
                WsOut::Ping => ws_tx.send(Message::Ping(Vec::new())).await,
                WsOut::Close => {
                    let _ = ws_tx.send(Message::Close(None)).await;
                    break;
                }
            };
            if res.is_err() {
                break;
            }
        }
    });

    while let Some(frame) = ws_rx.next().await {
        match frame {
            Ok(Message::Text(text)) => {
                if let Ok(parsed) = serde_json::from_str::<Value>(&text) {
                    let mut guard = state.game.lock().unwrap_or_else(|e| e.into_inner());
                    guard.handle_message(&player_id, parsed);
                }
            }
            Ok(Message::Pong(_)) => {
                let mut guard = state.game.lock().unwrap_or_else(|e| e.into_inner());
                if let Some(p) = guard.players.get_mut(&player_id) {
                    p.is_alive = true;
                    p.last_seen_at = now_ms();
                }
            }
            Ok(Message::Ping(_)) => {
                // Axum/tungstenite replies to client Ping frames automatically.
                let mut guard = state.game.lock().unwrap_or_else(|e| e.into_inner());
                if let Some(p) = guard.players.get_mut(&player_id) {
                    p.is_alive = true;
                    p.last_seen_at = now_ms();
                }
            }
            Ok(Message::Close(_)) | Err(_) => break,
            Ok(Message::Binary(_)) => {}
        }
    }

    writer.abort();
    {
        let mut guard = state.game.lock().unwrap_or_else(|e| e.into_inner());
        guard.disconnect_player(&player_id);
    }
}

fn content_type_for(path: &Path) -> &'static str {
    match path.extension().and_then(|e| e.to_str()).unwrap_or("") {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "application/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "wasm" => "application/wasm",
        "txt" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

async fn static_fallback(State(state): State<AppState>, uri: Uri) -> Response {
    let Some(dist_dir) = state.dist_dir.as_ref() else {
        return (StatusCode::NOT_FOUND, "Not Found").into_response();
    };

    let raw_path = uri.path().trim_start_matches('/');
    if raw_path.contains("..") || raw_path.contains('\\') || raw_path.contains('\0') {
        return (StatusCode::BAD_REQUEST, "Bad Path").into_response();
    }

    let rel = if raw_path.is_empty() {
        "index.html"
    } else {
        raw_path
    };

    let candidate = dist_dir.join(rel);
    let resolved = match tokio::fs::canonicalize(&candidate).await {
        Ok(p) if p.starts_with(dist_dir.as_ref()) && p.is_file() => Some(p),
        _ => {
            if !rel.contains('.') {
                let idx = dist_dir.join("index.html");
                match tokio::fs::canonicalize(&idx).await {
                    Ok(p) if p.starts_with(dist_dir.as_ref()) && p.is_file() => Some(p),
                    _ => None,
                }
            } else {
                None
            }
        }
    };

    let Some(file_path) = resolved else {
        return (StatusCode::NOT_FOUND, "Not Found").into_response();
    };

    match tokio::fs::read(&file_path).await {
        Ok(bytes) => {
            let mime = content_type_for(&file_path);
            let cache = if rel.starts_with("assets/") {
                "public, max-age=31536000, immutable"
            } else {
                "no-cache"
            };
            (
                StatusCode::OK,
                [(header::CONTENT_TYPE, mime), (header::CACHE_CONTROL, cache)],
                bytes,
            )
                .into_response()
        }
        Err(_) => (StatusCode::NOT_FOUND, "Not Found").into_response(),
    }
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };

    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut sig) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            sig.recv().await;
        }
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(3000);
    let bind_host = std::env::var("BIND_ADDR").unwrap_or_else(|_| "0.0.0.0".to_string());
    let dist_dir = std::env::var("DIST_DIR")
        .ok()
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("dist"));
    let canonical_dist = std::fs::canonicalize(&dist_dir).ok().map(Arc::new);

    // Pre-initialize static map registry once at startup.
    let _ = field(MapId::Dust2);

    let game = Arc::new(Mutex::new(GameServer::new()));

    // 10s heartbeat & stale-connection sweeper
    {
        let hb_game = Arc::clone(&game);
        tokio::spawn(async move {
            let mut ticker = interval(Duration::from_secs(10));
            ticker.set_missed_tick_behavior(MissedTickBehavior::Skip);
            loop {
                ticker.tick().await;
                let mut guard = hb_game.lock().unwrap_or_else(|e| e.into_inner());
                guard.sweep_heartbeat();
            }
        });
    }

    // 25Hz (40ms) authoritative snapshot & raid lifecycle loop
    {
        let tick_game = Arc::clone(&game);
        tokio::spawn(async move {
            let mut ticker = interval(Duration::from_millis(40));
            ticker.set_missed_tick_behavior(MissedTickBehavior::Skip);
            loop {
                ticker.tick().await;
                let mut guard = tick_game.lock().unwrap_or_else(|e| e.into_inner());
                guard.tick_rooms();
            }
        });
    }

    let app_state = AppState {
        game,
        dist_dir: canonical_dist,
    };

    let app = Router::new()
        .route("/api/rooms", get(api_rooms))
        .route("/ws", get(ws_upgrade))
        .fallback(get(static_fallback))
        .with_state(app_state);

    let addr: SocketAddr = format!("{}:{}", bind_host, port)
        .parse()
        .expect("invalid BIND_ADDR or PORT");
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("failed to bind TCP listener");

    println!("CS:WEB 4K Rust server listening on http://{}", addr);

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .expect("server error");
}
