---
title: "⚙️ add_object_info"
permalink: "rust_AddObjectInfo"
sidebarTitle: "⚙️ add_object_info()"
---

```rust
impl Actions {
    pub fn add_object_info(&mut self, obj: &Object, text: &str);
}
```

Appends visualizer text to an object for the current tick. The text is sent together with the actions of the tick. It does nothing if the game is closed. To format text, use `format!`.

```rust
if let Some(data) = unit.unit() {
    act.add_object_info(unit, &format!("carrying {} gems\n", data.gems));
}
```
