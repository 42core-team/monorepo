---
title: "⚙️ objects_filter"
permalink: "rust_ObjectsFilter"
sidebarTitle: "⚙️ objects_filter()"
---

```rust
impl Game {
    pub fn objects_filter(&self, predicate: impl FnMut(&Object) -> bool) -> Vec<&Object>;
}
```

Returns every object for which the predicate is true, in the order of `game.objects`. The predicate is any closure or function, so it can capture values such as a team ID.

```rust
let walls = game.objects_filter(|obj| obj.kind == ObjectType::Wall);
```
