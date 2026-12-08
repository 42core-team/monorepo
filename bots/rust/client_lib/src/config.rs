//! The game configuration sent by the server.

use crate::object::{Position, UnitProperties};
use serde::Deserialize;
use serde_json::Value;

/// The amount `modification` that a component adds to the unit property
/// called `name`, such as `"hp"` or `"damageUnit"`. See [`UnitProperties`].
#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(default)]
pub struct ComponentPropertyModification {
    /// Name of the modified property.
    pub name: String,
    /// Amount added to the property.
    #[serde(deserialize_with = "crate::saturate::de_i32")]
    pub modification: i32,
}

/// A building block of a unit. A unit's properties are the default unit
/// properties plus the modifications of all its components.
#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(default)]
pub struct Component {
    /// ID passed to [`Actions::create_unit`](crate::Actions::create_unit).
    pub id: String,
    /// Property modifications.
    pub properties: Vec<ComponentPropertyModification>,
    /// Gems added to the unit cost.
    #[serde(deserialize_with = "crate::saturate::de_u32")]
    pub cost: u32,
    /// Used by the visualizer only.
    #[serde(deserialize_with = "crate::saturate::de_i32")]
    pub visualizer_asset_priority: i32,
    /// Used by the visualizer only.
    pub visualizer_asset_path: String,
}

/// A rule that rejects certain combinations of components.
#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
#[serde(default)]
pub struct InvalidComponentCondition {
    /// Explains why a unit matching the condition is rejected.
    pub message: String,
    /// The raw rule as sent by the server.
    pub condition: Value,
}

/// Describes how units are built from components.
#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
#[serde(default)]
pub struct ComponentsConfig {
    /// Maximum number of components in a unit.
    #[serde(rename = "maxComponentsPerUnit")]
    pub max_components_per_unit: u32,
    /// Gems a unit costs before component costs.
    #[serde(rename = "unitDefaultCost")]
    pub unit_default_cost: u32,
    /// Properties before component modifications.
    #[serde(rename = "unitDefaultProperties")]
    pub unit_default_properties: UnitProperties,
    /// Available components.
    pub components: Vec<Component>,
    /// Rejected component combinations.
    #[serde(rename = "invalidConditions")]
    pub invalid_conditions: Vec<InvalidComponentCondition>,
}

/// The game configuration sent by the server at the start of a game. It does
/// not change during the game. Unknown fields are ignored and missing fields
/// take their default value.
#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
#[serde(default)]
pub struct Config {
    /// Width and height of the square board.
    #[serde(rename = "gridSize")]
    pub grid_size: u32,
    /// World generation seed, if published.
    pub seed: String,
    /// Gems each core receives per tick.
    #[serde(rename = "idleIncome")]
    pub idle_income: u32,
    /// Number of ticks during which idle income is paid.
    #[serde(rename = "idleIncomeTimeOut")]
    pub idle_income_timeout: u32,
    /// Limit for the negative cooldown an idle unit can build up.
    #[serde(rename = "maxUnitStandingCooldown")]
    pub max_unit_standing_cooldown: u32,
    /// Initial hit points of deposits.
    #[serde(rename = "depositHp")]
    pub deposit_hp: u32,
    /// Base number of gems in a generated deposit.
    #[serde(rename = "depositIncome")]
    pub deposit_income: u32,
    /// Base number of gems in a generated gem pile.
    #[serde(rename = "gemPileIncome")]
    pub gem_pile_income: u32,
    /// Initial hit points of cores.
    #[serde(rename = "coreHp")]
    pub core_hp: u32,
    /// Gems each core starts with.
    #[serde(rename = "initialGems")]
    pub initial_gems: u32,
    /// Initial hit points of walls.
    #[serde(rename = "wallHp")]
    pub wall_hp: u32,
    /// Name of the world generator.
    #[serde(rename = "worldGenerator")]
    pub world_generator: String,
    /// Raw world generator settings.
    #[serde(rename = "worldGeneratorConfig")]
    pub world_generator_config: Value,
    /// Unit components and rules.
    pub components: ComponentsConfig,
    /// Possible core positions.
    #[serde(rename = "corePositions")]
    pub core_positions: Vec<Position>,
}

impl Config {
    /// Returns the component with the given id, if it exists.
    pub fn component_by_id(&self, id: &str) -> Option<&Component> {
        self.components.components.iter().find(|c| c.id == id)
    }
}
