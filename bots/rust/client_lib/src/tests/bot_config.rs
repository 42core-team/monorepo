use crate::bot_config::{BotConfig, DEFAULT_TEAM_NAME};
use crate::error::Error;

fn args(items: &[&str]) -> Vec<String> {
    items.iter().map(|s| s.to_string()).collect()
}

fn config(
    items: &[&str],
    ip: Option<&str>,
    port: Option<&str>,
    name: &str,
) -> Result<BotConfig, Error> {
    BotConfig::from_parts(&args(items), ip, port, name, true)
}

#[test]
fn missing_and_invalid_team_ids_are_rejected() {
    assert!(matches!(
        config(&["bot"], None, None, ""),
        Err(Error::MissingTeamId)
    ));
    for bad in ["red", "-1", "+3", "", "99999999999"] {
        let result = config(&["bot", bad], None, None, "");
        assert!(
            matches!(result, Err(Error::InvalidTeamId(_))),
            "{bad:?} gave {result:?}"
        );
    }
}

#[test]
fn defaults() {
    let c = config(&["bot", "3"], None, None, "Team").unwrap();
    assert_eq!(
        c,
        BotConfig {
            team_id: 3,
            team_name: "Team".into(),
            server_addr: "127.0.0.1:4444".into(),
            debug: true
        }
    );
}

#[test]
fn environment_and_extra_arguments() {
    let c = config(&["bot", "4", "extra"], Some("server"), Some("5555"), "Team").unwrap();
    assert_eq!(c.team_id, 4);
    assert_eq!(c.server_addr, "server:5555");
}

#[test]
fn empty_environment_values_count_as_unset() {
    let c = config(&["bot", "4"], Some(""), Some(""), "Team").unwrap();
    assert_eq!(c.server_addr, "127.0.0.1:4444");
}

#[test]
fn empty_team_name_gets_the_placeholder() {
    let c = config(&["bot", "5"], None, None, "").unwrap();
    assert_eq!(c.team_name, DEFAULT_TEAM_NAME);
    assert_eq!(DEFAULT_TEAM_NAME, "Mysteriously unnamed Team");
}

#[test]
fn ipv6_hosts_are_bracketed() {
    let c = config(&["bot", "1"], Some("::1"), Some("4444"), "T").unwrap();
    assert_eq!(c.server_addr, "[::1]:4444");
}
