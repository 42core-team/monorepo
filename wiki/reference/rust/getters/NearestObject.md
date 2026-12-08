---
title: "⚙️ nearest_object"
permalink: "rust_NearestObject"
sidebarTitle: "⚙️ nearest_object()"
---

```rust
impl Game {
    pub fn nearest_object(
        &self,
        from: Position,
        predicate: impl FnMut(&Object) -> bool,
    ) -> Option<&Object>;
}
```

Returns the matching object with the smallest Manhattan distance to `from`, or `None` when none matches. Ties go to the object that appears first in `game.objects`.
