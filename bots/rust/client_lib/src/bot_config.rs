//! How a bot connects to the server.

use crate::error::Error;

/// The team name used if an empty one is given.
pub(crate) const DEFAULT_TEAM_NAME: &str = "Mysteriously unnamed Team";

/// Describes how a bot connects to the server.
///
/// [`start_game`](crate::start_game) builds it with [`BotConfig::from_env`].
/// Build it by hand for [`start_game_with`](crate::start_game_with), for
/// example to talk to a fake server in tests.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct BotConfig {
    /// Team ID assigned by the server operator.
    pub team_id: u32,
    /// Name shown in the visualizer.
    pub team_name: String,
    /// Server address in `host:port` form.
    pub server_addr: String,
    /// Log configuration, state and action packets.
    pub debug: bool,
}

impl BotConfig {
    /// Builds the configuration from the program arguments and environment,
    /// like the other official clients: the team id is the first program
    /// argument, and the server address is read from the `SERVER_IP` and
    /// `SERVER_PORT` environment variables, which default to `127.0.0.1` and
    /// `4444`. An empty `team_name` is replaced by a placeholder name.
    pub fn from_env(team_name: &str, debug: bool) -> Result<BotConfig, Error> {
        let args: Vec<String> = std::env::args().collect();
        let ip = std::env::var("SERVER_IP").ok();
        let port = std::env::var("SERVER_PORT").ok();
        BotConfig::from_parts(&args, ip.as_deref(), port.as_deref(), team_name, debug)
    }

    /// Like [`BotConfig::from_env`], with the inputs passed explicitly.
    /// `args[0]` is the program name and `args[1]` the team id. Empty `ip`
    /// and `port` count as unset.
    pub(crate) fn from_parts(
        args: &[String],
        ip: Option<&str>,
        port: Option<&str>,
        team_name: &str,
        debug: bool,
    ) -> Result<BotConfig, Error> {
        let raw = args.get(1).ok_or(Error::MissingTeamId)?;
        let team_id = parse_team_id(raw)?;
        let team_name = if team_name.is_empty() {
            DEFAULT_TEAM_NAME
        } else {
            team_name
        };
        let port = port.filter(|p| !p.is_empty()).unwrap_or("4444");
        let host = ip.filter(|h| !h.is_empty()).unwrap_or("127.0.0.1");
        let server_addr = if host.contains(':') {
            format!("[{host}]:{port}")
        } else {
            format!("{host}:{port}")
        };
        Ok(BotConfig {
            team_id,
            team_name: team_name.to_string(),
            server_addr,
            debug,
        })
    }
}

fn parse_team_id(raw: &str) -> Result<u32, Error> {
    let invalid =
        |reason: String| Error::InvalidTeamId(format!("invalid team id {raw:?}: {reason}"));
    if raw.starts_with('+') {
        return Err(invalid("invalid syntax".to_string()));
    }
    raw.parse::<u32>().map_err(|e| invalid(e.to_string()))
}
