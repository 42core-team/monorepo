---
title: "🧩 Position"
permalink: "rust_Position"
sidebarTitle: "🧩 Position"
---

```rust
pub struct Position {
    pub x: u32,
    pub y: u32,
}

impl Position {
    pub const fn new(x: u32, y: u32) -> Self;
}

impl Game {
    pub fn is_pos_valid(&self, pos: Position) -> bool;
    pub fn distance(&self, a: Position, b: Position) -> u64;
}
```

Coordinates are zero indexed and valid from zero through `game.config.grid_size - 1`. `x` grows to the right and `y` grows downward. `distance` returns the Manhattan distance, which is the minimum number of moves between two tiles on an empty board. `Position` implements `Copy`, `Eq`, `Hash` and `Default`, and it is `(0, 0)` by default.
