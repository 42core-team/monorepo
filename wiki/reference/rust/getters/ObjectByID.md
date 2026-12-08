---
title: "⚙️ object_by_id"
permalink: "rust_ObjectByID"
sidebarTitle: "⚙️ object_by_id()"
---

```rust
impl Game {
    pub fn object_by_id(&self, id: u32) -> Option<&Object>;
}
```

Returns the current object with `id`, or `None` when it is absent, for example because it was destroyed. Unlike the Go getter, it does not return an error.

```rust
let Some(object) = game.object_by_id(saved_id) else {
    return;
};
```
