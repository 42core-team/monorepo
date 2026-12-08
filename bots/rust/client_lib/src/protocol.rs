//! Incoming state packets and how they are applied to the [`Game`].

use crate::error::Error;
use crate::game::Game;
use crate::object::{Object, ObjectData, ObjectType, UnitProperties};
use crate::saturate::{to_i32, to_u32};
use serde::Deserialize;
use std::collections::HashMap;

/// Every integer is parsed as `i64` and saturated when applied, see
/// [`crate::saturate`].
///
/// An update of the properties of a unit. Only present fields change.
#[derive(Debug, Default, Deserialize)]
pub(crate) struct PropertiesDiff {
    hp: Option<i64>,
    #[serde(rename = "baseActionCooldown")]
    base_action_cooldown: Option<i64>,
    #[serde(rename = "gemsPerCooldownStep")]
    gems_per_cooldown_step: Option<i64>,
    #[serde(rename = "maxGems")]
    max_gems: Option<i64>,
    #[serde(rename = "damageReductionPercent")]
    damage_reduction_percent: Option<i64>,
    #[serde(rename = "damageCore")]
    damage_core: Option<i64>,
    #[serde(rename = "damageUnit")]
    damage_unit: Option<i64>,
    #[serde(rename = "damageObject")]
    damage_object: Option<i64>,
    #[serde(rename = "postSpawnCoreCooldown")]
    post_spawn_core_cooldown: Option<i64>,
}

/// One entry of the `objects` array. The first tick carries full objects;
/// later ticks carry only the changed fields plus `id`. Removals are
/// `state: "dead"`.
#[derive(Debug, Default, Deserialize)]
pub(crate) struct ObjectDiff {
    pub id: Option<i64>,
    #[serde(rename = "type")]
    pub kind: Option<i64>,
    x: Option<i64>,
    y: Option<i64>,
    hp: Option<i64>,
    #[serde(rename = "teamId")]
    team_id: Option<i64>,
    gems: Option<i64>,
    #[serde(rename = "ActionCooldown", alias = "actionCooldown")]
    action_cooldown: Option<i64>,
    #[serde(rename = "SpawnCooldown", alias = "spawnCooldown")]
    spawn_cooldown: Option<i64>,
    components: Option<Vec<String>>,
    properties: Option<PropertiesDiff>,
    name: Option<String>,
    pub state: Option<String>,
}

/// A state packet from the server.
#[derive(Debug, Default, Deserialize)]
pub(crate) struct GameTick {
    #[serde(default)]
    pub objects: Option<Vec<ObjectDiff>>,
    #[serde(default)]
    pub errors: Option<Vec<String>>,
    #[serde(default)]
    pub tick: u64,
}

impl GameTick {
    /// Parses one state line.
    pub fn parse(line: &str) -> Result<GameTick, Error> {
        serde_json::from_str(line).map_err(Error::protocol("error unmarshalling game tick"))
    }

    /// Applies the tick to `game`: sets the tick counter, prints the server
    /// errors in red, and applies the object updates in order.
    pub fn apply_to(&self, game: &mut Game) -> Result<(), Error> {
        game.elapsed_ticks = self.tick;
        for message in self.errors.iter().flatten() {
            println!("\x1b[31m{message}\x1b[0m");
        }
        let result = apply_objects(game, self.objects.as_deref().unwrap_or_default());
        game.reindex();
        result
    }
}

fn id_index(objects: &[Object]) -> HashMap<u32, usize> {
    let mut ids = HashMap::with_capacity(objects.len());
    for (i, obj) in objects.iter().enumerate() {
        ids.entry(obj.id).or_insert(i);
    }
    ids
}

fn unknown_type(id: u32, kind: i64) -> Error {
    Error::InvalidObjectData(format!("object {id} has unknown type {kind}"))
}

fn apply_objects(game: &mut Game, updates: &[ObjectDiff]) -> Result<(), Error> {
    let mut ids = id_index(&game.objects);
    for update in updates {
        let Some(id) = update.id.map(to_u32) else {
            continue;
        };
        if update.state.as_deref() == Some("dead") {
            if let Some(i) = ids.get(&id).copied() {
                game.objects.remove(i);
                ids = id_index(&game.objects);
            }
            continue;
        }
        if let Some(&i) = ids.get(&id) {
            apply_update(&mut game.objects[i], update)?;
            continue;
        }
        let Some(raw_kind) = update.kind else {
            return Err(Error::InvalidObjectData(format!(
                "new object {id} has no type"
            )));
        };
        let kind = ObjectType::try_from(raw_kind).map_err(|_| unknown_type(id, raw_kind))?;
        let mut object = Object::new(id, kind, Default::default());
        apply_update(&mut object, update)?;
        ids.insert(id, game.objects.len());
        game.objects.push(object);
    }
    Ok(())
}

fn apply_update(object: &mut Object, update: &ObjectDiff) -> Result<(), Error> {
    if let Some(raw_kind) = update.kind {
        object.kind =
            ObjectType::try_from(raw_kind).map_err(|_| unknown_type(object.id, raw_kind))?;
    }
    if let Some(x) = update.x {
        object.pos.x = to_u32(x);
    }
    if let Some(y) = update.y {
        object.pos.y = to_u32(y);
    }
    if let Some(hp) = update.hp {
        object.hp = to_u32(hp);
    }
    if let Some(team_id) = update.team_id {
        object.team_id = to_u32(team_id);
    }
    match (object.kind, &mut object.data) {
        (ObjectType::Unit, ObjectData::Unit(data)) => {
            if let Some(v) = update.team_id {
                data.team_id = to_u32(v);
            }
            if let Some(v) = update.gems {
                data.gems = to_u32(v);
            }
            if let Some(v) = update.action_cooldown {
                data.action_cooldown = to_i32(v);
            }
            if let Some(v) = &update.components {
                data.components.clone_from(v);
            }
            if let Some(v) = &update.properties {
                apply_properties(&mut data.properties, v);
            }
            if let Some(v) = &update.name {
                data.name.clone_from(v);
            }
        }
        (ObjectType::Core, ObjectData::Core(data)) => {
            if let Some(v) = update.team_id {
                data.team_id = to_u32(v);
            }
            if let Some(v) = update.gems {
                data.gems = to_u32(v);
            }
            if let Some(v) = update.spawn_cooldown {
                data.spawn_cooldown = to_u32(v);
            }
        }
        (ObjectType::Deposit | ObjectType::GemPile, ObjectData::Deposit(data)) => {
            if let Some(v) = update.gems {
                data.gems = to_u32(v);
            }
        }
        (ObjectType::Wall, _) => {}
        (kind, _) => {
            return Err(Error::InvalidObjectData(format!(
                "object {} of type {} has data of another type",
                object.id, kind as u8
            )))
        }
    }
    Ok(())
}

fn apply_properties(properties: &mut UnitProperties, update: &PropertiesDiff) {
    if let Some(v) = update.hp {
        properties.hp = to_u32(v);
    }
    if let Some(v) = update.base_action_cooldown {
        properties.base_action_cooldown = to_i32(v);
    }
    if let Some(v) = update.gems_per_cooldown_step {
        properties.gems_per_cooldown_step = to_u32(v);
    }
    if let Some(v) = update.max_gems {
        properties.max_gems = to_u32(v);
    }
    if let Some(v) = update.damage_reduction_percent {
        properties.damage_reduction_percent = to_i32(v);
    }
    if let Some(v) = update.damage_core {
        properties.damage_core = to_u32(v);
    }
    if let Some(v) = update.damage_unit {
        properties.damage_unit = to_u32(v);
    }
    if let Some(v) = update.damage_object {
        properties.damage_object = to_u32(v);
    }
    if let Some(v) = update.post_spawn_core_cooldown {
        properties.post_spawn_core_cooldown = to_u32(v);
    }
}
