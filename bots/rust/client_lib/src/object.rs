//! Objects on the board and their type-specific data.

use crate::error::Error;
use serde::{Deserialize, Serialize};

/// The kind of an [`Object`].
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(try_from = "i64", into = "u8")]
#[repr(u8)]
pub enum ObjectType {
    /// A team's base; destroying it eliminates the team.
    Core = 0,
    /// A unit built from components.
    Unit = 1,
    /// Holds gems; leaves a gem pile when destroyed.
    Deposit = 2,
    /// A destructible obstacle.
    Wall = 3,
    /// Loose gems that a unit collects by attacking them.
    GemPile = 4,
}

impl TryFrom<i64> for ObjectType {
    type Error = String;

    fn try_from(value: i64) -> Result<Self, String> {
        match value {
            0 => Ok(ObjectType::Core),
            1 => Ok(ObjectType::Unit),
            2 => Ok(ObjectType::Deposit),
            3 => Ok(ObjectType::Wall),
            4 => Ok(ObjectType::GemPile),
            other => Err(format!("unknown object type {other}")),
        }
    }
}

impl From<ObjectType> for u8 {
    fn from(kind: ObjectType) -> u8 {
        kind as u8
    }
}

impl ObjectType {
    /// The display name used by the print helpers.
    pub(crate) fn name(self) -> &'static str {
        match self {
            ObjectType::Core => "Core",
            ObjectType::Unit => "Unit",
            ObjectType::Deposit => "Deposit",
            ObjectType::Wall => "Wall",
            ObjectType::GemPile => "GemPile",
        }
    }
}

/// A tile on the board. `x` and `y` are zero-based and grow to the right and
/// downward.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Position {
    /// Column of the tile.
    pub x: u32,
    /// Row of the tile.
    pub y: u32,
}

impl Position {
    /// Returns the position with the given coordinates.
    pub const fn new(x: u32, y: u32) -> Self {
        Position { x, y }
    }
}

/// The properties of a unit, derived from the default unit properties and the
/// modifications of its components. The server sums signed integers; values
/// that do not fit a field are clamped, so negative values of the unsigned
/// fields read as 0.
#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(default)]
pub struct UnitProperties {
    /// Hit points at spawn.
    #[serde(deserialize_with = "crate::saturate::de_u32")]
    pub hp: u32,
    /// Ticks between actions, before the gem penalty; may be negative.
    #[serde(rename = "baseActionCooldown")]
    #[serde(deserialize_with = "crate::saturate::de_i32")]
    pub base_action_cooldown: i32,
    /// Carried gems that add one tick of action cooldown.
    #[serde(rename = "gemsPerCooldownStep")]
    #[serde(deserialize_with = "crate::saturate::de_u32")]
    pub gems_per_cooldown_step: u32,
    /// Maximum number of carried gems.
    #[serde(rename = "maxGems")]
    #[serde(deserialize_with = "crate::saturate::de_u32")]
    pub max_gems: u32,
    /// Percentage removed from incoming damage; may be outside `0..=100`.
    #[serde(rename = "damageReductionPercent")]
    #[serde(deserialize_with = "crate::saturate::de_i32")]
    pub damage_reduction_percent: i32,
    /// Damage dealt to cores.
    #[serde(rename = "damageCore")]
    #[serde(deserialize_with = "crate::saturate::de_u32")]
    pub damage_core: u32,
    /// Damage dealt to units.
    #[serde(rename = "damageUnit")]
    #[serde(deserialize_with = "crate::saturate::de_u32")]
    pub damage_unit: u32,
    /// Damage dealt to deposits and walls.
    #[serde(rename = "damageObject")]
    #[serde(deserialize_with = "crate::saturate::de_u32")]
    pub damage_object: u32,
    /// Spawn cooldown the core gets after creating this unit.
    #[serde(rename = "postSpawnCoreCooldown")]
    #[serde(deserialize_with = "crate::saturate::de_u32")]
    pub post_spawn_core_cooldown: u32,
}

/// The data of an object of type [`ObjectType::Unit`].
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct UnitData {
    /// Owning team.
    pub team_id: u32,
    /// Carried gems.
    pub gems: u32,
    /// Ticks until the next action; the unit is ready if this is `<= 0`.
    pub action_cooldown: i32,
    /// IDs of the components the unit was built from.
    pub components: Vec<String>,
    /// Properties derived from `components`.
    pub properties: UnitProperties,
    /// Name given at creation.
    pub name: String,
}

/// The data of an object of type [`ObjectType::Core`].
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct CoreData {
    /// Owning team.
    pub team_id: u32,
    /// Gems available to the team.
    pub gems: u32,
    /// Ticks until the core can create the next unit.
    pub spawn_cooldown: u32,
}

/// The data of an object of type [`ObjectType::Deposit`] or
/// [`ObjectType::GemPile`].
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct DepositData {
    /// Gems held by the deposit or gem pile.
    pub gems: u32,
}

/// The type-specific data of an [`Object`].
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ObjectData {
    /// Data of a unit.
    Unit(UnitData),
    /// Data of a core.
    Core(CoreData),
    /// Data of a deposit or a gem pile.
    Deposit(DepositData),
    /// Walls have no data.
    Wall,
}

impl ObjectData {
    /// Returns empty data matching `kind`.
    pub fn empty_for(kind: ObjectType) -> Self {
        match kind {
            ObjectType::Unit => ObjectData::Unit(UnitData::default()),
            ObjectType::Core => ObjectData::Core(CoreData::default()),
            ObjectType::Deposit | ObjectType::GemPile => {
                ObjectData::Deposit(DepositData::default())
            }
            ObjectType::Wall => ObjectData::Wall,
        }
    }
}

/// An entity on the board.
///
/// The type-specific data should be accessed through [`Object::unit`],
/// [`Object::core`] and [`Object::deposit`], which also check the object type.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Object {
    /// Unique ID, stable for the object's lifetime.
    pub id: u32,
    /// Kind of object.
    pub kind: ObjectType,
    /// Current tile.
    pub pos: Position,
    /// Remaining hit points.
    pub hp: u32,
    /// Owning team, or 0 if neutral.
    pub team_id: u32,
    /// Type-specific data.
    pub data: ObjectData,
}

impl Object {
    /// Creates an object of type `kind` with empty data of the matching kind.
    pub fn new(id: u32, kind: ObjectType, pos: Position) -> Self {
        Object {
            id,
            kind,
            pos,
            hp: 0,
            team_id: 0,
            data: ObjectData::empty_for(kind),
        }
    }

    /// Reports whether the object has hit points left.
    pub fn is_alive(&self) -> bool {
        self.hp > 0
    }

    /// Reports whether the object belongs to a team other than `my_team_id`.
    /// Neutral objects, such as walls and deposits, are not enemies.
    pub fn is_enemy(&self, my_team_id: u32) -> bool {
        self.team_id != my_team_id && self.team_id != 0
    }

    /// Reports whether the object is of type `kind`.
    pub fn is_of_type(&self, kind: ObjectType) -> bool {
        self.kind == kind
    }

    /// Reports whether the object is a unit or core that belongs to team
    /// `my_team_id`, judged by its type-specific data.
    pub fn is_friendly(&self, my_team_id: u32) -> bool {
        match self.kind {
            ObjectType::Unit => self.unit().is_some_and(|d| d.team_id == my_team_id),
            ObjectType::Core => self.core().is_some_and(|d| d.team_id == my_team_id),
            _ => false,
        }
    }

    /// Returns the unit data, or an error if the object is not a unit
    /// ([`Error::WrongObjectType`]) or its data is missing
    /// ([`Error::InvalidObjectData`]).
    pub fn unit_data(&self) -> Result<&UnitData, Error> {
        if self.kind != ObjectType::Unit {
            return Err(self.wrong_type("unit"));
        }
        match &self.data {
            ObjectData::Unit(data) => Ok(data),
            _ => Err(Error::InvalidObjectData(format!(
                "unit {} has no unit data",
                self.id
            ))),
        }
    }

    /// Returns the core data, or an error if the object is not a core
    /// ([`Error::WrongObjectType`]) or its data is missing
    /// ([`Error::InvalidObjectData`]).
    pub fn core_data(&self) -> Result<&CoreData, Error> {
        if self.kind != ObjectType::Core {
            return Err(self.wrong_type("core"));
        }
        match &self.data {
            ObjectData::Core(data) => Ok(data),
            _ => Err(Error::InvalidObjectData(format!(
                "core {} has no core data",
                self.id
            ))),
        }
    }

    /// Returns the deposit data of a deposit or gem pile, or an error if the
    /// object is of another type ([`Error::WrongObjectType`]) or its data is
    /// missing ([`Error::InvalidObjectData`]).
    pub fn deposit_data(&self) -> Result<&DepositData, Error> {
        if self.kind != ObjectType::Deposit && self.kind != ObjectType::GemPile {
            return Err(self.wrong_type("deposit or gem pile"));
        }
        match &self.data {
            ObjectData::Deposit(data) => Ok(data),
            _ => Err(Error::InvalidObjectData(format!(
                "object {} has no deposit data",
                self.id
            ))),
        }
    }

    /// Returns the unit data if the object is a unit with valid data.
    pub fn unit(&self) -> Option<&UnitData> {
        self.unit_data().ok()
    }

    /// Returns the core data if the object is a core with valid data.
    pub fn core(&self) -> Option<&CoreData> {
        self.core_data().ok()
    }

    /// Returns the deposit data if the object is a deposit or gem pile with
    /// valid data.
    pub fn deposit(&self) -> Option<&DepositData> {
        self.deposit_data().ok()
    }

    fn wrong_type(&self, expected: &str) -> Error {
        Error::WrongObjectType(format!(
            "object {}: expected {expected}, got type {}",
            self.id, self.kind as u8
        ))
    }
}
