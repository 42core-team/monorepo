// The getters are a toolbox; the template bot only uses some of them.
#[allow(dead_code)]
mod getters;

use core_lib::{start_game, Actions, Game};
use getters::{opponent_core, own_units};

const TEAM_NAME: &str = "Gridmaster";

fn tick(game: &Game, act: &mut Actions) {
    if let Err(e) = act.create_unit("Gridfighter", &["combat", "siege", "health"]) {
        eprintln!("Queue fighter: {e}");
    }

    let Some(enemy_core) = opponent_core(game) else {
        return;
    };

    for unit in own_units(game) {
        let Some(data) = unit.unit() else {
            eprintln!("Read unit: unit {} has no data", unit.id);
            continue;
        };
        if data.action_cooldown <= 0 {
            if let Err(e) = act.travel(game, unit, enemy_core.pos, None) {
                eprintln!("Travel: {e}");
            }
        }
    }
}

fn main() {
    if let Err(e) = start_game(TEAM_NAME, tick, false) {
        println!("Bot error: {e}");
        std::process::exit(1);
    }
}
