---
title: "⚙️ travel"
permalink: "rust_Travel"
sidebarTitle: "⚙️ travel()"
---

Queues one optimal move or attack toward a destination and adds the selected route to the unit's visualizer debug path.

```rust
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TravelAction {
    Block,
    Pass,
    Attack,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TileTravelability {
    pub weight: u32,
    pub action: TravelAction,
}

pub type TravelPolicy<'a> = dyn Fn(Position, &Object) -> TileTravelability + 'a;

impl Actions {
    pub fn travel(
        &mut self,
        game: &Game,
        unit: &Object,
        target: Position,
        policy: Option<&TravelPolicy<'_>>,
    ) -> Result<(), Error>;
}
```

`travel` needs the `&Game` because it plans the route over the whole board. Pass `None` for the default policy:

- Empty tiles cost 1.
- Friendly units can be passed. They cost more the longer their cooldown is.
- Friendly cores block.
- Gem piles block if the unit cannot carry more gems.
- Other objects that the unit cannot damage block.
- Other objects that the unit can damage are marked for attack and cost the number of attacks needed to destroy them, plus one.

Returns errors for a closed game (`Error::ClientUnavailable`), a `unit` that is not a unit, or an origin or destination outside the board. If the unit is already at the destination or no route makes progress, nothing is queued and `Ok` is returned. Otherwise `Ok` means an action was queued or travel is waiting for an occupant; it does not guarantee server execution. Server error messages are printed by the library.

`travel` does not check the unit's action cooldown. Check it before calling:

```rust
if let Some(data) = unit.unit() {
    if data.action_cooldown <= 0 {
        if let Err(e) = act.travel(game, unit, enemy_core.pos, None) {
            eprintln!("travel: {e}");
        }
    }
}
```

A custom policy is called once for every tile of the board each time a route is planned. It receives the tile position and the traveling unit. `TravelAction::Block` excludes a tile. `Pass` allows routing through it and waits if its occupant is still there when it becomes the next tile. `Attack` allows routing through it and attacks its occupant when it becomes the next tile. `weight` is the cost of entering the tile and is ignored for `Block`. If the target is unreachable, `travel` approaches the closest reachable tile by Manhattan distance, breaking distance ties by path cost.

The policy is passed as a reference to a closure:

```rust
let avoid_danger = |pos: Position, _unit: &Object| {
    if game.object_at_pos(pos).is_some_and(|o| o.is_enemy(game.my_team_id)) {
        TileTravelability { weight: 0, action: TravelAction::Block }
    } else {
        TileTravelability { weight: 1, action: TravelAction::Pass }
    }
};
if let Err(e) = act.travel(game, warrior, goal, Some(&avoid_danger)) {
    eprintln!("travel: {e}");
}
```
