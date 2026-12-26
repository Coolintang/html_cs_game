use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::OnceLock;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MapId {
    Dust2,
    Warehouse,
    Mirage,
    Berth4,
}

impl MapId {
    pub fn from_str_or_default(raw: Option<&str>) -> Self {
        match raw {
            Some("warehouse") => Self::Warehouse,
            Some("mirage") => Self::Mirage,
            Some("berth4") => Self::Berth4,
            _ => Self::Dust2,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Dust2 => "dust2",
            Self::Warehouse => "warehouse",
            Self::Mirage => "mirage",
            Self::Berth4 => "berth4",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum TeamId {
    CT,
    T,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpawnPoint {
    pub x: f64,
    pub y: f64,
    pub z: f64,
    pub yaw: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub team: Option<TeamId>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlueprintCrate {
    pub id: String,
    pub x: f64,
    pub y: f64,
    pub z: f64,
    pub tier: u8,
    pub label: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MapData {
    pub half_x: f64,
    pub half_z: f64,
    pub limit_x: f64,
    pub limit_z: f64,
    pub storm: f64,
    pub zones: Vec<String>,
    pub sites: Vec<[f64; 2]>,
    pub goals: Vec<[f64; 2]>,
    pub exits: Vec<[f64; 2]>,
    pub blocks: Vec<[f64; 5]>,
    pub spawns: Vec<SpawnPoint>,
    pub crates: Vec<BlueprintCrate>,
}

struct MapsRegistry {
    dust2: MapData,
    warehouse: MapData,
    mirage: MapData,
    berth4: MapData,
}

static MAPS_REGISTRY: OnceLock<MapsRegistry> = OnceLock::new();

fn registry() -> &'static MapsRegistry {
    MAPS_REGISTRY.get_or_init(|| {
        let raw = include_str!("maps_data.json");
        let mut parsed: HashMap<String, MapData> =
            serde_json::from_str(raw).expect("invalid embedded maps_data.json");
        MapsRegistry {
            dust2: parsed.remove("dust2").expect("missing dust2 map"),
            warehouse: parsed.remove("warehouse").expect("missing warehouse map"),
            mirage: parsed.remove("mirage").expect("missing mirage map"),
            berth4: parsed.remove("berth4").expect("missing berth4 map"),
        }
    })
}

pub fn field(map_id: MapId) -> &'static MapData {
    let reg = registry();
    match map_id {
        MapId::Dust2 => &reg.dust2,
        MapId::Warehouse => &reg.warehouse,
        MapId::Mirage => &reg.mirage,
        MapId::Berth4 => &reg.berth4,
    }
}

pub fn callout(map_id: MapId, x: f64, z: f64) -> &'static str {
    let m = field(map_id);
    for (i, site) in m.sites.iter().enumerate() {
        if (x - site[0]).hypot(z - site[1]) < 9.0 {
            return match map_id {
                MapId::Dust2 => {
                    if i > 0 {
                        "B区·东市风塔"
                    } else {
                        "A区·西门红拱"
                    }
                }
                MapId::Warehouse => {
                    if i > 0 {
                        "B区·青钢船坞"
                    } else {
                        "A区·琥珀泊位"
                    }
                }
                MapId::Mirage => {
                    if i > 0 {
                        "B区·南东庭"
                    } else {
                        "A区·北西庭"
                    }
                }
                MapId::Berth4 => {
                    if i > 0 {
                        "B区·东龙门泊位"
                    } else {
                        "A区·北维修坪"
                    }
                }
            };
        }
    }

    if x.abs() > m.half_x * 0.46 && z.abs() > m.half_z * 0.46 {
        let nw = x < 0.0 && z < 0.0;
        let ne = x >= 0.0 && z < 0.0;
        let sw = x < 0.0 && z >= 0.0;
        return match map_id {
            MapId::Dust2 => {
                if nw {
                    "西北风帆磨坊"
                } else if ne {
                    "东北绿洲水塔"
                } else if sw {
                    "西南蓝穹市集"
                } else {
                    "东南赤岩烽火台"
                }
            }
            MapId::Warehouse => {
                if nw {
                    "西北红白灯塔"
                } else if ne {
                    "东北双子油罐"
                } else if sw {
                    "西南黄塔吊坞"
                } else {
                    "东南蒸汽烟囱"
                }
            }
            MapId::Mirage => {
                if nw {
                    "西北青瓦茶亭"
                } else if ne {
                    "东北星象仪台"
                } else if sw {
                    "西南翠枫石塔"
                } else {
                    "东南晚霞金钟楼"
                }
            }
            MapId::Berth4 => {
                if nw {
                    "西北维修车间"
                } else if ne {
                    "东北龙门吊台"
                } else if sw {
                    "西南检查岗亭"
                } else {
                    "东南撤离船坞"
                }
            }
        };
    }

    let idx = if z.abs() > m.half_z * 0.52 {
        if z < 0.0 { 3 } else { 4 }
    } else if x.abs() > m.half_x * 0.32 {
        if x < 0.0 { 0 } else { 2 }
    } else {
        1
    };

    m.zones.get(idx).map(|s| s.as_str()).unwrap_or("中央区域")
}
