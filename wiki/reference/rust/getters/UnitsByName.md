---
title: "⚙️ units_by_name"
permalink: "rust_UnitsByName"
sidebarTitle: "⚙️ units_by_name()"
---

```rust
impl Game {
    pub fn units_by_name(&self, name: &str) -> Vec<&Object>;
    pub fn units_by_name_count(&self, name: &str) -> usize;
}
```

Returns or counts your units with the custom or generated name. Opposing units are excluded. An empty name or no matches returns an empty vector or zero.

```rust
for scout in game.units_by_name("Scout") {
    let Some(data) = scout.unit() else { continue };
    if data.action_cooldown <= 0 {
        if let Err(e) = act.travel(game, scout, goal, None) {
            eprintln!("travel: {e}");
        }
    }
}
```
