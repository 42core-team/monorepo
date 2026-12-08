---
title: "🧩 Config"
permalink: "rust_Config"
sidebarTitle: "🧩 Config"
---

`game.config` contains the server configuration of the running game, including grid and economy values, world generator data, core positions and component rules. It does not change during the game. Unknown fields sent by the server are ignored and missing fields take their default value.

```rust
pub struct Config {
    pub grid_size: u32,
    pub seed: String,
    pub idle_income: u32,
    pub idle_income_timeout: u32,
    pub max_unit_standing_cooldown: u32,
    pub deposit_hp: u32,
    pub deposit_income: u32,
    pub gem_pile_income: u32,
    pub core_hp: u32,
    pub initial_gems: u32,
    pub wall_hp: u32,
    pub world_generator: String,
    pub world_generator_config: serde_json::Value,
    pub components: ComponentsConfig,
    pub core_positions: Vec<Position>,
}

pub struct ComponentsConfig {
    pub max_components_per_unit: u32,
    pub unit_default_cost: u32,
    pub unit_default_properties: UnitProperties,
    pub components: Vec<Component>,
    pub invalid_conditions: Vec<InvalidComponentCondition>,
}

impl Config {
    pub fn component_by_id(&self, id: &str) -> Option<&Component>;
}
```

Each `Component` has the fields `id`, `properties` (a list of `ComponentPropertyModification` with `name` and `modification`), `cost`, `visualizer_asset_priority` and `visualizer_asset_path`. An `InvalidComponentCondition` has a `message` and the raw `condition` as a `serde_json::Value`.

```rust
if let Some(combat) = game.config.component_by_id("combat") {
    println!("{}", combat.cost);
}
```

`world_generator_config` and the invalid-condition expressions are `serde_json::Value` because their structure varies by generator and rule expression. See [UnitProperties](reference/rust/objects/UnitProperties) for the property names.
