---
title: "⚙️ objects_filter_count"
permalink: "rust_ObjectsFilterCount"
sidebarTitle: "⚙️ objects_filter_count()"
---

```rust
impl Game {
    pub fn objects_filter_count(&self, predicate: Option<&dyn Fn(&Object) -> bool>) -> usize;
}
```

Counts objects matching a predicate without allocating a result vector. `None` counts every object.

```rust
let walls = game.objects_filter_count(Some(&|obj: &Object| obj.kind == ObjectType::Wall));
let all = game.objects_filter_count(None);
```
