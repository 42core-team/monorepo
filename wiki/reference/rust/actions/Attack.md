---
title: "⚙️ attack"
permalink: "rust_Attack"
sidebarTitle: "⚙️ attack()"
---

```rust
impl Actions {
    pub fn attack(&mut self, attacker: &Object, target: &Object) -> Result<(), Error>;
}
```

Queues an attack from a unit against an adjacent object. Damage comes from the attacker's current component-derived properties. A closed game (`Error::ClientUnavailable`) and an attacker that is not a unit (`Error::WrongObjectType`) return errors. `Ok` means queued locally; cooldown, ownership, range and whether the target still exists are checked by the server. Server error messages are printed by the library.

```rust
if let Some(target) = game.object_at_pos(next) {
    if let Err(e) = act.attack(unit, target) {
        eprintln!("attack: {e}");
    }
}
```

Units can attack only when their action cooldown is zero or negative.
