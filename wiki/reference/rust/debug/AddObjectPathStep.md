---
title: "⚙️ add_object_path_step"
permalink: "rust_AddObjectPathStep"
sidebarTitle: "⚙️ add_object_path_step()"
---

```rust
impl Actions {
    pub fn add_object_path_step(&mut self, unit: &Object, pos: Position);
}
```

Appends a visualizer path position for an object for the current tick. It does nothing if the game is closed. [`travel`](reference/rust/actions/Travel) adds its chosen route automatically.
