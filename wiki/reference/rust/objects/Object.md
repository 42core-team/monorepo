---
title: "🧩 Object"
permalink: "rust_Object"
sidebarTitle: "🧩 Object"
---

```rust
pub struct Object {
    pub id: u32,
    pub kind: ObjectType,
    pub pos: Position,
    pub hp: u32,
    pub team_id: u32,
    pub data: ObjectData,
}
```

`team_id` is the owning team, or 0 if the object is neutral. Unlike in Go and C, there is no field for your own data on the object. Keep your own state in a struct or closure, keyed by `id`. Objects are stored by value in `game.objects`, so use the typed accessors to read the details that the server owns:

```rust
pub struct UnitData {
    pub team_id: u32,
    pub gems: u32,
    pub action_cooldown: i32,
    pub components: Vec<String>,
    pub properties: UnitProperties,
    pub name: String,
}

pub struct CoreData {
    pub team_id: u32,
    pub gems: u32,
    pub spawn_cooldown: u32,
}

pub struct DepositData {
    pub gems: u32,
}

pub enum ObjectData {
    Unit(UnitData),
    Core(CoreData),
    Deposit(DepositData),
    Wall,
}
```

`action_cooldown` is signed: zero and negative values mean the unit is ready. Helpers include `is_alive`, `is_enemy(my_team_id)`, `is_friendly(my_team_id)` and `is_of_type`. `is_enemy` is false for neutral objects. `is_friendly` is only true for units and cores of your team.

```rust
impl Object {
    pub fn unit(&self) -> Option<&UnitData>;
    pub fn core(&self) -> Option<&CoreData>;
    pub fn deposit(&self) -> Option<&DepositData>;

    pub fn unit_data(&self) -> Result<&UnitData, Error>;
    pub fn core_data(&self) -> Result<&CoreData, Error>;
    pub fn deposit_data(&self) -> Result<&DepositData, Error>;
}
```

`unit`, `core` and `deposit` return `None` if the object has another type or its data is missing. The `*_data` variants return the reason instead: `Error::WrongObjectType` for an incompatible object type and `Error::InvalidObjectData` for a missing or mismatched payload. `deposit` and `deposit_data` accept both deposits and gem piles.

```rust
let Some(data) = unit.unit() else {
    return;
};
println!("{}", data.gems);
```

You can also match on `obj.data` directly. `Object::new(id, kind, pos)` creates an object with empty data, which is useful in tests.
