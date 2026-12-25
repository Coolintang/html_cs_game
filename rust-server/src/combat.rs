pub const COMBAT_PROTOCOL_VERSION: u32 = 2;

#[derive(Debug, Clone, Copy)]
pub struct WeaponDmgSpec {
    pub body: f64,
    pub head: f64,
    pub label: &'static str,
}

#[derive(Debug, Clone, Copy)]
pub struct DamageResolution {
    pub applied_hp: i32,
    pub armor_absorbed: i32,
    pub armor_after: i32,
    pub has_helmet_after: bool,
}

pub fn item_cost(item_id: &str) -> Option<i32> {
    match item_id {
        "glock" => Some(200),
        "fiveseven" => Some(250),
        "deagle" => Some(300),
        "revolver" => Some(350),
        "mac10" => Some(350),
        "mp9" => Some(400),
        "nova" => Some(450),
        "xm1014" => Some(520),
        "p90" => Some(550),
        "famas" => Some(500),
        "m4a1s" => Some(600),
        "ak47" => Some(700),
        "aug" => Some(780),
        "ssg08" => Some(650),
        "negev" => Some(850),
        "awp" => Some(1000),
        "scar20" => Some(1150),
        "armor" => Some(250),
        "smoke" => Some(150),
        "flash" => Some(150),
        "molotov" => Some(200),
        "frag" => Some(200),
        _ => None,
    }
}

pub fn weapon_max_dmg(weapon_key: &str) -> Option<WeaponDmgSpec> {
    match weapon_key {
        "usps" => Some(WeaponDmgSpec { body: 32.0, head: 95.0, label: "USP-S" }),
        "glock" => Some(WeaponDmgSpec { body: 28.0, head: 86.0, label: "Glock-18" }),
        "fiveseven" => Some(WeaponDmgSpec { body: 34.0, head: 100.0, label: "Five-SeveN" }),
        "deagle" => Some(WeaponDmgSpec { body: 60.0, head: 132.0, label: "Desert Eagle" }),
        "revolver" => Some(WeaponDmgSpec { body: 74.0, head: 150.0, label: "R8 Revolver" }),
        "mac10" => Some(WeaponDmgSpec { body: 26.0, head: 74.0, label: "MAC-10" }),
        "mp9" => Some(WeaponDmgSpec { body: 28.0, head: 82.0, label: "MP9" }),
        "nova" => Some(WeaponDmgSpec { body: 165.0, head: 240.0, label: "Nova" }),
        "xm1014" => Some(WeaponDmgSpec { body: 118.0, head: 198.0, label: "XM1014" }),
        "p90" => Some(WeaponDmgSpec { body: 30.0, head: 84.0, label: "P90" }),
        "famas" => Some(WeaponDmgSpec { body: 33.0, head: 98.0, label: "FAMAS" }),
        "m4a1s" => Some(WeaponDmgSpec { body: 36.0, head: 104.0, label: "M4A1-S" }),
        "ak47" => Some(WeaponDmgSpec { body: 40.0, head: 120.0, label: "AK-47" }),
        "aug" => Some(WeaponDmgSpec { body: 37.0, head: 110.0, label: "AUG A3" }),
        "negev" => Some(WeaponDmgSpec { body: 34.0, head: 92.0, label: "Negev" }),
        "ssg08" => Some(WeaponDmgSpec { body: 85.0, head: 210.0, label: "SSG 08" }),
        "awp" => Some(WeaponDmgSpec { body: 125.0, head: 280.0, label: "AWP" }),
        "scar20" => Some(WeaponDmgSpec { body: 68.0, head: 162.0, label: "SCAR-20" }),
        "laser_cannon" => Some(WeaponDmgSpec { body: 360.0, head: 500.0, label: "核能激光炮" }),
        "knife" => Some(WeaponDmgSpec { body: 155.0, head: 185.0, label: "M9 Bayonet" }),
        "molotov" => Some(WeaponDmgSpec { body: 22.0, head: 22.0, label: "燃烧弹" }),
        "frag" => Some(WeaponDmgSpec { body: 112.0, head: 112.0, label: "破片手雷" }),
        _ => None,
    }
}

pub fn is_valid_held_item(weapon_key: &str) -> bool {
    weapon_max_dmg(weapon_key).is_some()
        || matches!(
            weapon_key,
            "grenade_smoke" | "grenade_flash" | "grenade_molotov" | "grenade_frag"
        )
}

/// Authoritative armor & HP damage settlement identical to `src/shared/combat.ts`.
pub fn resolve_armor_damage(
    weapon_key: &str,
    body_dmg: f64,
    head_dmg: f64,
    armor: i32,
    has_helmet: bool,
) -> DamageResolution {
    let body_raw = body_dmg.round().max(0.0) as i32;
    let head_raw = head_dmg.round().max(0.0) as i32;
    let raw_total = body_raw + head_raw;

    let mut cur_armor = armor.max(0);
    let mut total_armor_absorbed = 0;
    let mut applied_hp = 0;

    if weapon_key == "laser_cannon" {
        let applied = raw_total.max(1);
        let broken_armor = cur_armor.min(100);
        return DamageResolution {
            applied_hp: applied,
            armor_absorbed: broken_armor,
            armor_after: (cur_armor - broken_armor).max(0),
            has_helmet_after: false,
        };
    }

    // 1. Headshot portion
    if head_raw > 0 {
        let helmet_blocks = !matches!(
            weapon_key,
            "molotov" | "frag" | "awp" | "ssg08" | "scar20" | "ak47" | "deagle" | "revolver"
        ) && has_helmet
            && cur_armor > 0;
        if helmet_blocks {
            let wanted_absorb = ((head_raw as f64) * 0.25).round() as i32;
            let absorbed = cur_armor.min(wanted_absorb);
            cur_armor -= absorbed;
            total_armor_absorbed += absorbed;
            let reduced = ((absorbed as f64) * 0.7).round() as i32;
            applied_hp += (head_raw - reduced).max(1);
        } else {
            applied_hp += head_raw;
        }
    }

    // 2. Body portion
    if body_raw > 0 {
        if weapon_key != "molotov" && cur_armor > 0 {
            let ratio = if weapon_key == "frag" { 0.18 } else { 0.24 };
            let wanted_absorb = ((body_raw as f64) * ratio).round() as i32;
            let absorbed = cur_armor.min(wanted_absorb);
            cur_armor -= absorbed;
            total_armor_absorbed += absorbed;
            let reduced = ((absorbed as f64) * 0.65).round() as i32;
            applied_hp += (body_raw - reduced).max(1);
        } else {
            applied_hp += body_raw;
        }
    }

    DamageResolution {
        applied_hp,
        armor_absorbed: total_armor_absorbed,
        armor_after: cur_armor,
        has_helmet_after: if cur_armor > 0 { has_helmet } else { false },
    }
}
