---
title: "⚙️ Game getters"
permalink: "rust_GameGetters"
sidebarTitle: "⚙️ Game getters"
---

```rust
impl Game {
    pub fn object_by_id(&self, id: u32) -> Option<&Object>;
    pub fn object_at_pos(&self, pos: Position) -> Option<&Object>;
    pub fn objects_filter(&self, predicate: impl FnMut(&Object) -> bool) -> Vec<&Object>;
    pub fn objects_filter_count(&self, predicate: Option<&dyn Fn(&Object) -> bool>) -> usize;
    pub fn units_by_name(&self, name: &str) -> Vec<&Object>;
    pub fn units_by_name_count(&self, name: &str) -> usize;
    pub fn nearest_object(
        &self,
        from: Position,
        predicate: impl FnMut(&Object) -> bool,
    ) -> Option<&Object>;
}
```

The getters are methods of [`Game`](reference/rust/Game), so call them on the `&Game` that your tick callback receives. They return `Option` or `Vec` of references into the current state instead of errors. `None` and empty vectors mean that nothing matched. There are no nil predicates: `objects_filter_count(None)` counts every object. Name lookup includes only your team's units.

## Template helpers

Own and opponent getters live in the template's `my-core-bot/src/getters.rs`, not in the library. These ordinary functions take the `&Game` and can be edited to suit your bot:

```rust
pub fn own_core(game: &Game) -> Option<&Object>;
pub fn opponent_core(game: &Game) -> Option<&Object>;
pub fn own_units(game: &Game) -> Vec<&Object>;
pub fn opponent_units(game: &Game) -> Vec<&Object>;
pub fn nearest_opponent_unit(game: &Game, pos: Position) -> Option<&Object>;
pub fn nearest_deposit(game: &Game, pos: Position) -> Option<&Object>;
pub fn nearest_gem_pile(game: &Game, pos: Position) -> Option<&Object>;
pub fn nearest_deposit_or_gem_pile(game: &Game, pos: Position) -> Option<&Object>;
```

Opponent helpers match any team other than your own, just like the C template. Core and nearest-object helpers return `None` when nothing matches; unit-list helpers return an empty vector. Nearest searches use Manhattan distance and keep the first match on ties. Core searches use `(0, 0)` as their origin.

## Generic filtering

```rust
let deposits = game.objects_filter(|obj| obj.kind == ObjectType::Deposit);
let nearest = game.nearest_object(unit.pos, |obj| obj.kind == ObjectType::Deposit);
```
