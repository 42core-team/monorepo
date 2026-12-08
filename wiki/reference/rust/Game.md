---
title: "🧩 Game state"
permalink: "rust_Game"
sidebarTitle: "🧩 Game"
---

`Game` is the current state. The library creates it in `start_game` and updates it before each call of your tick callback. It is passed to the callback as `&Game`, so you cannot change it, and you never need a global or a handle in your helper functions: pass `&Game` to them.

```rust
#[derive(Clone, Debug, Default)]
pub struct Game {
    pub config: Config,
    pub objects: Vec<Object>,
    pub elapsed_ticks: u64,
    pub my_team_id: u32,
    // private position index
}
```

`config` is the fixed game configuration. `objects` contains the current cores, units, deposits, walls and gem piles in server order. New objects are appended and objects reported as dead are removed. `elapsed_ticks` counts the ticks since the game started and `my_team_id` is your team ID.

Objects are stored by value in the vector, and a reference to one is only valid inside the callback. The borrow checker enforces this. Keep object IDs rather than references between ticks and look them up again with [`object_by_id`](reference/rust/getters/ObjectByID).

Server action error messages are printed by the library and do not end `start_game`. Transport and protocol errors do.

```rust
use core_lib::{Actions, Game};

fn tick(game: &Game, _act: &mut Actions) {
    println!("tick {}, objects {}", game.elapsed_ticks, game.objects.len());
}
```

`Game::new(config, my_team_id)` creates an empty game, which is useful in tests. If you change `objects` or object positions of a `Game` that you own, call `Game::reindex()` afterwards so that `object_at_pos` finds the right objects.

See [start_game](reference/rust/StartGame), [game getters](reference/rust/getters/GameGetters), [Object](reference/rust/objects/Object) and [Config](reference/rust/config/Config).
