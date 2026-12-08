---
title: "🧩 enum Error"
permalink: "rust_Error"
sidebarTitle: "🧩 Error"
---

```rust
#[non_exhaustive]
pub enum Error {
    MissingTeamId,
    InvalidTeamId(String),
    Io { context: &'static str, source: std::io::Error },
    Protocol { context: &'static str, source: serde_json::Error },
    InvalidObjectData(String),
    WrongObjectType(String),
    InvalidPosition { x: u32, y: u32 },
    GameAlreadyRunning,
    ClientUnavailable,
}
```

`core_lib::Error` is the error type of the whole library. It implements `Display` and `std::error::Error`, and `source` returns the cause of `Io` and `Protocol`. The enum is `#[non_exhaustive]`, so a `match` on it needs a wildcard arm.

| Variant                | Returned when                                                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| `MissingTeamId`        | `start_game` found no first program argument.                                                  |
| `InvalidTeamId`        | The first program argument is not a valid team ID. The message contains the value.             |
| `Io`                   | Reading from or writing to the server failed, or `CloseHandle::close` could not shut down.     |
| `Protocol`             | A packet from the server could not be parsed.                                                  |
| `InvalidObjectData`    | Object data is missing, does not match the object type, or has an unknown type.                |
| `WrongObjectType`      | An object has a type without the requested data, for example a wall passed as the unit.        |
| `InvalidPosition`      | A position lies outside the board.                                                             |
| `GameAlreadyRunning`   | Another game is still running in this process.                                                 |
| `ClientUnavailable`    | No game is running, or its connection was closed.                                              |

The errors of the [action methods](reference/rust/actions/Move) only report malformed calls. Gameplay rules are checked by the server, so `Ok` only means that the action was queued.

```rust
use core_lib::{Actions, Error, Object, Position};

fn step_right(act: &mut Actions, unit: &Object) {
    let target = Position::new(unit.pos.x + 1, unit.pos.y);
    match act.move_unit(unit, target) {
        Ok(()) => {}
        Err(Error::InvalidPosition { x, y }) => println!("({x}, {y}) is off the board"),
        Err(e) => eprintln!("move: {e}"),
    }
}
```
