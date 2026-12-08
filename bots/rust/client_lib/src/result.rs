//! The end of a game: who is still alive, and the result message.

use crate::game::Game;
use crate::object::{Object, Position};
use std::io::{BufRead, IsTerminal};
use std::sync::mpsc;
use std::time::Duration;

/// How long to wait for ENTER before the result is revealed.
const ENTER_PRESS_TIMEOUT: Duration = Duration::from_secs(30);

/// Returns the own core nearest to the top left corner of the board.
pub(crate) fn own_core(game: &Game) -> Option<&Object> {
    game.nearest_object(Position::default(), |o| {
        o.core().is_some_and(|d| d.team_id == game.my_team_id)
    })
}

/// Reports whether a core of another team has hit points left.
pub(crate) fn has_living_opponent_core(game: &Game) -> bool {
    game.objects
        .iter()
        .any(|o| o.core().is_some_and(|d| d.team_id != game.my_team_id) && o.is_alive())
}

/// Reports whether the game is over: the own core is missing or dead, or no
/// opposing core is alive.
pub(crate) fn is_game_over(game: &Game) -> bool {
    !own_core(game).is_some_and(Object::is_alive) || !has_living_opponent_core(game)
}

/// Returns the result message of the game.
pub(crate) fn result_message(game: &Game) -> &'static str {
    if own_core(game).is_some_and(Object::is_alive) && !has_living_opponent_core(game) {
        "Game over! You won!"
    } else {
        "Game over! You lost!"
    }
}

/// Waits up to 30 seconds for the user to press ENTER before the result is
/// revealed. Returns at once if standard input is not a terminal.
fn await_enter_press() {
    if !std::io::stdin().is_terminal() {
        return;
    }
    println!("The game has ended! But who won?...");
    println!("Press ENTER to reveal the result...");
    let (sender, receiver) = mpsc::channel();
    std::thread::spawn(move || {
        let mut line = String::new();
        let _ = std::io::stdin().lock().read_line(&mut line);
        let _ = sender.send(());
    });
    let _ = receiver.recv_timeout(ENTER_PRESS_TIMEOUT);
}

/// Prints the result of the game, after the optional ENTER prompt.
pub(crate) fn print_game_result(game: &Game) {
    await_enter_press();
    println!("{}", result_message(game));
}
