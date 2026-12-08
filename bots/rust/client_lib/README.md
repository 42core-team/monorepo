# core_lib

The official Rust client library for writing bots for the [CORE](https://coregame.sh) game.
A bot connects to the game server over TCP and talks newline-delimited JSON; this crate hides
that behind a small API. It mirrors the Go client library (`bots/go/client_lib`) and the C
client. Unlike them, it avoids global state: the tick callback receives the game state (`&Game`)
and an action sink (`&mut Actions`) as arguments.

## A minimal bot

```rust
use core_lib::{start_game, Actions, Game};

fn tick(game: &Game, act: &mut Actions) {
    println!("tick {}", game.elapsed_ticks);
    if let Err(e) = act.create_unit("Warrior", &["combat"]) {
        eprintln!("Queue warrior: {e}");
    }
}

fn main() {
    if let Err(e) = start_game("My CORE Bot", tick, false) {
        println!("Bot error: {e}");
        std::process::exit(1);
    }
}
```

Add the crate with a path dependency, as the template bots in `bots/rust/bot` do:

```toml
[dependencies]
core_lib = { path = "../../client_lib" }
```

The package is called `core_lib` because `core` is the name of Rust's built-in crate. It depends only on `serde` and `serde_json`. The minimum supported Rust version is 1.85.

## How it behaves

- `start_game` reads the team ID from the first program argument and the server address from
  `SERVER_IP` and `SERVER_PORT` (defaults `127.0.0.1` and `4444`). `start_game_with` takes a
  `BotConfig` instead, which is handy for tests.
- It retries the connection every 350 ms until the server accepts, logs in with the password
  `42`, receives the game configuration and answers it with an empty packet. After that it
  sends one packet per tick, even if nothing was queued.
- Reads time out after 42 seconds. Errors reported by the server are printed to standard
  output in red on the next tick.
- The game ends, and `start_game` returns `Ok`, once a state update shows no living own core or
  no living opposing core. If standard input is a terminal, the client then waits up to 30
  seconds for ENTER before it prints who won.
- Only one game runs per process; a second `start_game` returns `Error::GameAlreadyRunning`.
- Actions only reject malformed calls (a unit that is not a unit, a position outside the board).
  Cooldowns, ownership, range and costs are checked by the server.
- `Actions::travel` plans a route with Dijkstra over the whole board. Pass your own policy to
  decide which tiles cost what, or `None` for the default policy that the Go and C clients use.
- `Actions::close_handle()` returns a `CloseHandle` that ends the game from another thread.
  The Go client's global `Close` has no equivalent without global state.

## Differences from the Go client

- `Object::data` (free storage for bots) does not exist; keep your own state in a struct that
  the tick closure captures, and key it by object `id`.
- Distances are `u64`, counts are `usize`, and IDs, teams and coordinates are `u32`.
- `Actions::travel` orders equally distant tiles by index in its priority queue, where Go
  orders by distance only. Routes are deterministic, and may differ from Go in ties.
- Objects are stored by value in `Game::objects`; look them up with the `Game` methods.

## Development

```sh
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

The tests include an end-to-end test against a fake server on a local socket. The licence is the
one of the C client library, see `LICENSE`.
