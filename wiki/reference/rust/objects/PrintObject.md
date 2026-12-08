---
title: "⚙️ print_object"
permalink: "rust_PrintObject"
sidebarTitle: "⚙️ print_object()"
---

```rust
impl Game {
    pub fn print_object(&self, obj: &Object);
    pub fn print_objects<'a>(&self, objects: impl IntoIterator<Item = &'a Object>);
    pub fn print_field(&self);
    pub fn log(&self, message: impl std::fmt::Display);
}
```

`print_object` writes the common and type-specific current state of an object to standard output for debugging. `print_objects` does that for each object and prints a `---` line before every object, including the first. `print_field` writes the current tick and an ASCII map of the board. Cores and units of your team are shown as `C` and `U`, those of other teams as `c` and `u`. Deposits, walls and gem piles are always `D`, `W` and `G`, and empty tiles are dots. `log` writes a message and a newline to standard output.

```rust
game.print_objects(game.objects_filter(|obj| obj.kind == ObjectType::Unit));
```
