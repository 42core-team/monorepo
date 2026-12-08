//! Conversions for the signed integers of the server protocol.
//!
//! The server sends plain signed integers: dead cores keep a negative hp,
//! unit properties are sums of modifications and may be negative, and
//! cooldowns are clamped to the `u32` range. The library parses them as
//! `i64` and saturates them into the public field types instead of failing.

use serde::{Deserialize, Deserializer};

/// Clamps `value` into `0..=u32::MAX`.
pub(crate) fn to_u32(value: i64) -> u32 {
    u32::try_from(value.clamp(0, i64::from(u32::MAX))).unwrap_or(u32::MAX)
}

/// Clamps `value` into the `i32` range.
pub(crate) fn to_i32(value: i64) -> i32 {
    i32::try_from(value.clamp(i64::from(i32::MIN), i64::from(i32::MAX))).unwrap_or(0)
}

/// `deserialize_with` function that reads any integer and clamps it to `u32`.
pub(crate) fn de_u32<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u32, D::Error> {
    i64::deserialize(deserializer).map(to_u32)
}

/// `deserialize_with` function that reads any integer and clamps it to `i32`.
pub(crate) fn de_i32<'de, D: Deserializer<'de>>(deserializer: D) -> Result<i32, D::Error> {
    i64::deserialize(deserializer).map(to_i32)
}
