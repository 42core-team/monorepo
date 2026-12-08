---
title: "🧩 UnitProperties"
permalink: "rust_UnitProperties"
sidebarTitle: "🧩 UnitProperties"
---

`UnitProperties` contains effective values derived from a unit's components:

```rust
pub struct UnitProperties {
    pub hp: u32,
    pub base_action_cooldown: i32,
    pub gems_per_cooldown_step: u32,
    pub max_gems: u32,
    pub damage_reduction_percent: i32,
    pub damage_core: u32,
    pub damage_unit: u32,
    pub damage_object: u32,
    pub post_spawn_core_cooldown: u32,
}
```

Call `unit.unit()`, handle the `None`, then read `data.properties`. `base_action_cooldown` and `damage_reduction_percent` are signed and may be negative or outside `0..=100`. The other values are unsigned. Component modifications in the configuration are signed (`ComponentPropertyModification::modification` is an `i32`). The same type describes `config.components.unit_default_properties`. See the [Unit Builder property guide](documentation/unit_builder).
