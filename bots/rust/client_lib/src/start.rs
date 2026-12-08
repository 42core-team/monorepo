//! Entry points that start a game.

use crate::actions::Actions;
use crate::bot_config::BotConfig;
use crate::close::Shared;
use crate::connection::Connection;
use crate::error::Error;
use crate::game::Game;
use crate::game_loop::play;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

/// Whether a game is running in this process.
static RUNNING: AtomicBool = AtomicBool::new(false);

/// Clears [`RUNNING`] when the game ends, also if the tick callback panics.
struct RunGuard;

impl Drop for RunGuard {
    fn drop(&mut self) {
        RUNNING.store(false, Ordering::SeqCst);
    }
}

/// Marks the connection as closed when the game ends, also on a panic.
struct FinishGuard(Arc<Shared>);

impl Drop for FinishGuard {
    fn drop(&mut self) {
        self.0.finish();
    }
}

/// Connects to the server and plays one game as team `team_name`.
///
/// The team id is read from the first program argument, and the server
/// address from the `SERVER_IP` and `SERVER_PORT` environment variables,
/// which default to `127.0.0.1` and `4444`. An empty `team_name` is replaced
/// by a placeholder name. If `debug` is true, the configuration, state and
/// action packets are logged to standard output.
///
/// Until the server accepts the connection, `start_game` retries every few
/// hundred milliseconds. It then logs in, receives the game configuration and
/// calls `tick` once per game tick with the updated [`Game`] and an
/// [`Actions`] sink. Actions and debug data queued during `tick` are sent to
/// the server when `tick` returns.
///
/// `start_game` blocks until the game ends or the connection fails, and
/// closes the connection before it returns. It returns `Ok` once a state
/// update shows no living own core or no living opposing core. This includes
/// a first tick on which such a core is missing, so `Ok` does not necessarily
/// mean that a core was destroyed or that the game was completed.
///
/// Only one game may run per process at a time: it returns
/// [`Error::GameAlreadyRunning`] if another call is still in progress.
///
/// Calling this function is the same as calling
/// [`start_game_with`] with [`BotConfig::from_env`].
pub fn start_game<F>(team_name: &str, tick: F, debug: bool) -> Result<(), Error>
where
    F: FnMut(&Game, &mut Actions),
{
    let config = BotConfig::from_env(team_name, debug)?;
    start_game_with(config, tick)
}

/// Like [`start_game`], with an explicit [`BotConfig`] instead of program
/// arguments and environment variables.
pub fn start_game_with<F>(config: BotConfig, mut tick: F) -> Result<(), Error>
where
    F: FnMut(&Game, &mut Actions),
{
    if RUNNING
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err(Error::GameAlreadyRunning);
    }
    let _running = RunGuard;
    let mut conn = Connection::connect(&config.server_addr, config.debug)?;
    let shared = Shared::new(Some(conn.socket_clone()?));
    let _finish = FinishGuard(Arc::clone(&shared));
    play(&mut conn, shared, &config, &mut tick)
}
