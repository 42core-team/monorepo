use crate::config::Config;

#[test]
fn decodes_renamed_fields_and_ignores_unknown_ones() {
    let config: Config = serde_json::from_str(
        r#"{
        "gridSize":20,
        "initialGems":250,
        "idleIncomeTimeOut":42,
        "somethingNew":{"a":1},
        "worldGeneratorConfig":{"walls":3},
        "corePositions":[{"x":1,"y":2}],
        "components":{
            "unitDefaultProperties":{
                "hp":5,"baseActionCooldown":3,"gemsPerCooldownStep":15,"maxGems":40,
                "damageReductionPercent":0,"damageCore":1,"damageUnit":2,"damageObject":3,
                "postSpawnCoreCooldown":4
            },
            "components":[{"id":"combat","cost":7,"visualizer_asset_priority":2,
                "visualizer_asset_path":"a.png",
                "properties":[{"name":"damageUnit","modification":-2}]}],
            "invalidConditions":[{"message":"no","condition":{"all":[1,2]}}]
        }
    }"#,
    )
    .unwrap();
    let properties = &config.components.unit_default_properties;
    assert_eq!(config.grid_size, 20);
    assert_eq!(config.initial_gems, 250);
    assert_eq!(config.idle_income_timeout, 42);
    assert_eq!(properties.gems_per_cooldown_step, 15);
    assert_eq!(properties.max_gems, 40);
    assert_eq!(properties.post_spawn_core_cooldown, 4);
    assert_eq!(config.core_positions[0].y, 2);
    assert_eq!(config.world_generator_config["walls"], 3);
    let combat = config.component_by_id("combat").unwrap();
    assert_eq!(combat.cost, 7);
    assert_eq!(combat.visualizer_asset_priority, 2);
    assert_eq!(combat.visualizer_asset_path, "a.png");
    assert_eq!(combat.properties[0].modification, -2);
    assert_eq!(
        config.components.invalid_conditions[0].condition["all"][1],
        2
    );
    assert!(config.component_by_id("missing").is_none());
}

#[test]
fn missing_fields_default() {
    let config: Config = serde_json::from_str(r#"{"gridSize":4}"#).unwrap();
    assert_eq!(config.grid_size, 4);
    assert_eq!(config.core_hp, 0);
    assert!(config.components.components.is_empty());
    assert!(config.world_generator_config.is_null());
}

#[test]
fn negative_unsigned_values_are_rejected() {
    assert!(serde_json::from_str::<Config>(r#"{"gridSize":-1}"#).is_err());
}

#[test]
fn negative_property_values_saturate() {
    let config: Config = serde_json::from_str(
        r#"{"components":{"unitDefaultProperties":{"hp":-4,"baseActionCooldown":-3,"maxGems":99999999999},"components":[{"id":"x","cost":-1,"properties":[{"name":"hp","modification":-99999999999}]}]}}"#,
    )
    .unwrap();
    let props = &config.components.unit_default_properties;
    assert_eq!((props.hp, props.base_action_cooldown), (0, -3));
    assert_eq!(props.max_gems, u32::MAX);
    let component = config.component_by_id("x").unwrap();
    assert_eq!(component.cost, 0);
    assert_eq!(component.properties[0].modification, i32::MIN);
}
