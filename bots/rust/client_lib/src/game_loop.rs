//! The game loop: login, config, then one packet exchange per tick.

use crate::actions::Actions;
use crate::bot_config::BotConfig;
use crate::close::Shared;
use crate::connection::Connection;
use crate::error::Error;
use crate::game::Game;
use crate::packet::{ClientPacket, Login};
use crate::protocol::GameTick;
use crate::result::{is_game_over, print_game_result};
use std::sync::Arc;

/// Plays one game over `conn`: logs in, receives the configuration and calls
/// `tick` once per state update. Each iteration sends the queued actions and
/// debug data (also while empty, which answers the config before tick 0),
/// waits for the next state update, applies it and calls the callback.
///
/// Returns `Ok` once a state update shows no living own core or no living
/// opposing core. This includes a first tick on which such a core is missing,
/// so `Ok` does not necessarily mean that a core was destroyed or that the
/// game was completed.
pub(crate) fn play<F>(
    conn: &mut Connection,
    shared: Arc<Shared>,
    config: &BotConfig,
    tick: &mut F,
) -> Result<(), Error>
where
    F: FnMut(&Game, &mut Actions),
{
    let login = Login {
        id: config.team_id,
        password: "42",
        name: &config.team_name,
    };
    conn.send_json(&login, "send login packet")?;

    let line = conn.read_line("receive config")?;
    let mut game = Game::new(
        serde_json::from_str(&line).map_err(Error::protocol("parse config"))?,
        config.team_id,
    );
    conn.log_config(&line);
    let mut actions = Actions::new(shared);
    actions.set_grid_size(game.config.grid_size);

    loop {
        let (queued, debug_data) = actions.take_packet();
        conn.send_actions(
            &ClientPacket {
                actions: &queued,
                debug_data: &debug_data,
            },
            "send packet",
        )?;

        let line = conn.read_line("receive game tick")?;
        conn.log_state(&line);
        GameTick::parse(&line)?.apply_to(&mut game)?;

        tick(&game, &mut actions);
        if is_game_over(&game) {
            break;
        }
    }
    print_game_result(&game);
    Ok(())
}
