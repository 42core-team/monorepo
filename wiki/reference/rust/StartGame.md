---
title: "⚙️ start_game"
permalink: "rust_StartGame"
sidebarTitle: "⚙️ start_game()"
---

```rust
pub fn start_game<F>(team_name: &str, tick: F, debug: bool) -> Result<(), Error>
where
    F: FnMut(&Game, &mut Actions);

pub fn start_game_with<F>(config: BotConfig, tick: F) -> Result<(), Error>
where
    F: FnMut(&Game, &mut Actions);
```

The library is the crate `core_lib`. Add it to your `Cargo.toml` as a path dependency, like the template bot does, and import what you need from its root. The package is called `core_lib` because `core` is the name of Rust's built-in crate.

```rust
use core_lib::{start_game, Actions, Game};

fn main() {
    let result = start_game("My Team", |_game: &Game, act: &mut Actions| {
        if let Err(e) = act.create_unit("Warrior", &["combat"]) {
            eprintln!("create warrior: {e}");
        }
    }, true);
    if let Err(e) = result {
        eprintln!("bot error: {e}");
    }
}
```

Like `core_startGame` in C, `start_game` reads the team ID from the first program argument and returns `Error::MissingTeamId` if it is missing or `Error::InvalidTeamId` if it is not a number. The server address comes from `SERVER_IP` and `SERVER_PORT`, defaulting to `127.0.0.1:4444`. An empty team name is replaced by a placeholder. `debug` enables protocol logging of the configuration, state and action packets.

When the game ends and standard input is a terminal, `start_game` waits up to 30 seconds for ENTER before printing whether you won.

`start_game` blocks until the game ends or an error occurs. Until the server accepts the connection, it retries every 350 milliseconds. Before each call of `tick` it updates the `Game`. The callback receives the state as `&Game`, which is read-only, and an `&mut Actions` that collects the actions and debug data of the tick. Both are arguments, so the library has no global state. `tick` is an `FnMut`, so a closure can own and change your bot's state between ticks. It runs on the thread that called `start_game`. The queued actions and debug data are sent when it returns.

A second concurrent or nested call returns `Error::GameAlreadyRunning`. On return, also after a panic in `tick`, the connection is closed and a later call starts with fresh state.

Disconnections, read timeouts (42 seconds), truncated frames and malformed protocol data return `Error::Io` or `Error::Protocol`. The underlying cause is available through `std::error::Error::source`. `start_game` returns `Ok(())` once a state update shows no living own core or no living opposing core, which includes a first tick on which such a core is already missing. Server action errors are printed on the next tick in red and do not stop the loop. See [Error](reference/rust/Error).

## BotConfig and start_game_with

```rust
pub struct BotConfig {
    pub team_id: u32,
    pub team_name: String,
    pub server_addr: String,
    pub debug: bool,
}

impl BotConfig {
    pub fn from_env(team_name: &str, debug: bool) -> Result<BotConfig, Error>;
}
```

`start_game(name, tick, debug)` is the same as `start_game_with(BotConfig::from_env(name, debug)?, tick)`. `from_env` reads the program arguments and environment as described above. Build a `BotConfig` by hand to choose the team ID and `server_addr` (in `host:port` form) yourself, for example to talk to a fake server in a test.

```rust
use core_lib::{start_game_with, Actions, BotConfig, Game};

fn run_local(tick: impl FnMut(&Game, &mut Actions)) {
    let config = BotConfig {
        team_id: 1,
        team_name: "My Team".to_string(),
        server_addr: "127.0.0.1:4444".to_string(),
        debug: false,
    };
    if let Err(e) = start_game_with(config, tick) {
        eprintln!("bot error: {e}");
    }
}
```

## CloseHandle

```rust
#[derive(Clone)]
pub struct CloseHandle { /* private */ }

impl Actions {
    pub fn close_handle(&self) -> CloseHandle;
}

impl CloseHandle {
    pub fn close(&self) -> Result<(), Error>;
}
```

`Actions::close_handle` returns a handle that ends the running game from any thread. It is cheap to clone and can be moved to another thread. `close` shuts the connection down, which makes `start_game` return an I/O error. Calling it again while the game loop is still unwinding does nothing and returns `Ok`. After the game has ended it returns `Error::ClientUnavailable`. The actions of a closed game also return that error, and the debug functions do nothing.

```rust
use core_lib::{start_game, Actions, Game};
use std::time::Duration;

fn main() {
    let mut watchdog_started = false;
    let result = start_game("My Team", move |game: &Game, act: &mut Actions| {
        if !watchdog_started {
            watchdog_started = true;
            let handle = act.close_handle();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_secs(60));
                let _ = handle.close();
            });
        }
        println!("tick {}", game.elapsed_ticks);
    }, false);
    if let Err(e) = result {
        eprintln!("bot error: {e}");
    }
}
```
