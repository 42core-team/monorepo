---
title: "⚙️ create_unit"
permalink: "rust_CreateUnit"
sidebarTitle: "⚙️ create_unit()"
---

Queues a component-based unit creation request.

```rust
impl Actions {
    pub fn create_unit(&mut self, name: &str, components: &[&str]) -> Result<(), Error>;
}
```

An empty `name` asks the server to generate one. Component IDs must form a design accepted by the event's Unit Builder.

```rust
if let Err(e) = act.create_unit("Tank", &["armor", "health", "health"]) {
    eprintln!("create tank: {e}");
}
if let Err(e) = act.create_unit("", &["mobility"]) { // generated name
    eprintln!("create scout: {e}");
}
```

Returns `Error::ClientUnavailable` if the game is closed, and nothing else. `Ok` means queued locally. The server may later reject the action because of component rules, cost, spawn cooldown or unavailable spawn positions; server error messages are printed by the library. See [Unit Builder](documentation/unit_builder) and [UnitData](reference/rust/objects/Object).
