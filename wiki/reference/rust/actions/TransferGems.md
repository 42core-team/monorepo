---
title: "⚙️ transfer_gems"
permalink: "rust_TransferGems"
sidebarTitle: "⚙️ transfer_gems()"
---

```rust
impl Actions {
    pub fn transfer_gems(
        &mut self,
        source: &Object,
        target_pos: Position,
        amount: u32,
    ) -> Result<(), Error>;
}
```

Queues a transfer to the object at `target_pos`, or a gem drop on an empty position. A closed game (`Error::ClientUnavailable`), a source that is neither a unit nor a core (`Error::WrongObjectType`) and a destination outside the board (`Error::InvalidPosition`) return errors. `Ok` means queued locally. Available gems, cooldown, ownership and range remain server-side checks; server error messages are printed by the library. Cores do not have a unit action cooldown.

The example uses `own_core` from the template's `getters.rs`.

```rust
if let Some(data) = carrier.unit() {
    if let Some(own) = own_core(game) {
        if let Err(e) = act.transfer_gems(carrier, own.pos, data.gems) {
            eprintln!("transfer gems: {e}");
        }
    }
}
```
