---
title: "⚙️ move_unit"
permalink: "rust_Move"
sidebarTitle: "⚙️ move_unit()"
---

```rust
impl Actions {
    pub fn move_unit(&mut self, unit: &Object, pos: Position) -> Result<(), Error>;
}
```

Queues a move to an adjacent empty position. Returns an error for a closed game ([`Error::ClientUnavailable`](reference/rust/Error)), an object that is not a unit (`Error::WrongObjectType`) or a destination outside the board (`Error::InvalidPosition`). The method is called `move_unit` because `move` is a Rust keyword.

`Ok` means queued locally, not executed. Cooldown, ownership, range and occupancy are validated by the server. Server error messages are printed by the library.

```rust
let right = Position::new(unit.pos.x + 1, unit.pos.y);
if let Err(e) = act.move_unit(unit, right) {
    eprintln!("move: {e}");
}
```

Use [`travel`](reference/rust/actions/Travel) for multi-tick routing.
