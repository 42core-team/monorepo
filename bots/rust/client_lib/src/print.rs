//! Human-readable output of the game state on standard output.

use crate::game::Game;
use crate::object::{Object, ObjectType};
use std::fmt::Display;

impl Game {
    /// Writes `message` followed by a newline to standard output.
    pub fn log(&self, message: impl Display) {
        println!("{message}");
    }

    /// Writes the current tick and an ASCII map of the board to standard
    /// output. Each tile shows the first letter of its object type, or a dot
    /// if it is empty. Deposits, walls and gem piles are always `D`, `W` and
    /// `G`. Cores and units are upper case (`C`, `U`) for team `my_team_id`
    /// and lower case (`c`, `u`) for all others.
    pub fn print_field(&self) {
        print!("{}", self.field_text());
    }

    pub(crate) fn field_text(&self) -> String {
        let size = self.config.grid_size as usize;
        if size == 0 {
            return "Game config not loaded\n".to_string();
        }
        let mut grid = vec![vec![".".to_string(); size]; size];
        for obj in &self.objects {
            if !self.is_pos_valid(obj.pos) {
                continue;
            }
            let symbol = match obj.kind {
                ObjectType::Core => "c",
                ObjectType::Unit => "u",
                ObjectType::Deposit => "D",
                ObjectType::Wall => "W",
                ObjectType::GemPile => "G",
            };
            let symbol = if obj.is_friendly(self.my_team_id) {
                symbol.to_uppercase()
            } else {
                symbol.to_string()
            };
            grid[obj.pos.y as usize][obj.pos.x as usize] = symbol;
        }
        let mut text = format!("Tick: {}\n", self.elapsed_ticks);
        for row in grid {
            text.push_str(&row.join(" "));
            text.push('\n');
        }
        text
    }

    /// Writes the properties of `obj` to standard output.
    pub fn print_object(&self, obj: &Object) {
        print!("{}", object_text(obj));
    }

    /// Calls [`Game::print_object`] for each object, printing a `---` line
    /// before every object, including the first.
    pub fn print_objects<'a>(&self, objects: impl IntoIterator<Item = &'a Object>) {
        for obj in objects {
            println!("---");
            self.print_object(obj);
        }
    }

    /// Writes a summary of the game configuration to standard output.
    pub fn print_config(&self) {
        print!("{}", self.config_text());
    }

    pub(crate) fn config_text(&self) -> String {
        let c = &self.config;
        let mut text = format!(
            "Game Config:\n  Grid Size: {}\n  Idle Income: {}\n  Max Unit Standing Cooldown: {}\n  Components Per Unit: {}\n",
            c.grid_size, c.idle_income, c.max_unit_standing_cooldown, c.components.max_components_per_unit
        );
        for component in &c.components.components {
            text.push_str(&format!(
                "  Component {} (cost {})\n",
                component.id, component.cost
            ));
        }
        text
    }
}

pub(crate) fn object_text(obj: &Object) -> String {
    let mut text = format!(
        "ID: {}\nType: {}\nPosition: ({}, {})\nHP: {}\n",
        obj.id,
        obj.kind.name(),
        obj.pos.x,
        obj.pos.y,
        obj.hp
    );
    match obj.kind {
        ObjectType::Core => match obj.core_data() {
            Ok(d) => text.push_str(&format!(
                "Team ID: {}\nGems: {}\nSpawn Cooldown: {}\n",
                d.team_id, d.gems, d.spawn_cooldown
            )),
            Err(e) => text.push_str(&format!("{e}\n")),
        },
        ObjectType::Unit => match obj.unit_data() {
            Ok(d) => text.push_str(&format!(
                "Name: {}\nTeam ID: {}\nGems: {}\nAction Cooldown: {}\nComponents: {}\n",
                d.name,
                d.team_id,
                d.gems,
                d.action_cooldown,
                d.components.join(", ")
            )),
            Err(e) => text.push_str(&format!("{e}\n")),
        },
        ObjectType::Deposit | ObjectType::GemPile => match obj.deposit_data() {
            Ok(d) => text.push_str(&format!("Gems: {}\n", d.gems)),
            Err(e) => text.push_str(&format!("{e}\n")),
        },
        ObjectType::Wall => {}
    }
    text
}
