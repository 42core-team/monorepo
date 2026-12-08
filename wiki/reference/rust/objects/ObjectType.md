---
title: "🔢 ObjectType"
permalink: "rust_ObjectType"
sidebarTitle: "🔢 ObjectType"
---

```rust
pub enum ObjectType {
    Core = 0,
    Unit = 1,
    Deposit = 2,
    Wall = 3,
    GemPile = 4,
}
```

The value determines which typed data accessor applies. `ObjectType` implements `Clone`, `Copy`, `PartialEq`, `Eq` and `Hash`. Bomb and build object types belonged to an older ruleset and are no longer part of the Rust client protocol. A packet with an unknown type returns `Error::InvalidObjectData`.
