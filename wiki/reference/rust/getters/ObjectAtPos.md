---
title: "⚙️ object_at_pos"
permalink: "rust_ObjectAtPos"
sidebarTitle: "⚙️ object_at_pos()"
---

```rust
impl Game {
    pub fn object_at_pos(&self, pos: Position) -> Option<&Object>;
}
```

Returns the object at a position, or `None` when it is empty or off the board. If several objects share a tile, it returns the first one in `game.objects`. Like `core_get_obj_from_pos` in C, it uses a position index that the library rebuilds after each state update, so it is cheap to call for every tile, for example from a custom [`TravelPolicy`](reference/rust/actions/Travel).

```rust
if let Some(obstacle) = game.object_at_pos(next) {
    let _ = act.attack(unit, obstacle);
}
```
