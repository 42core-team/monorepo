---
title: "⚙️ Rust debug methods"
permalink: "rust_Debug"
sidebarTitle: "⚙️ Debug methods"
---

```rust
impl Actions {
    pub fn add_object_info(&mut self, obj: &Object, text: &str);
    pub fn add_object_path_step(&mut self, unit: &Object, pos: Position);
}
```

Debug data is sent with the actions of the current tick and then reset. Repeated info calls for the same object concatenate their text, so end each entry with a newline. Repeated path calls append positions. Both methods do nothing if the game is closed.

```rust
act.add_object_info(
    unit,
    &format!("target: {} at ({},{})\n", target.id, target.pos.x, target.pos.y),
);
act.add_object_path_step(unit, target.pos);
```
