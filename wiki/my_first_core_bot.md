In this guide, you will build a small bot that creates a custom unit and sends it towards the opponent. You will learn how unit design, game ticks, object searches, and travel fit together.

Every code example is available in C, Go and Rust. Pick your language with the **C** / **Go** / **Rust** tabs on any code block; all other code blocks and explanations follow your choice.

---

## Before you start

If you have not created a team and cloned your repository yet, follow the [Getting Started Guide](README) first.

Run `make` once and watch the replay in the visualizer before changing anything.

- Watch the game from start to finish & enjoy seeing your team be killed by the noob default opponent. 😂
- Have a look at all the different objects in the game and how they differ. Hover with your mouse and look at the tooltip to see what kind of data is associated with each object. What does each do?
- Can you see the differently colored bars behind the objects? Do you understand what they mean? What color represents what? Hint: The tooltip information uses the same color coding.
- Can you figure out why some units move faster than others? When do units move?
- You may also want to familiarize yourself with the hotkeys that the visualizer supports, which will be very handy later on.
- Feel free to run `make` a few times and watch how the map changes and how your units react differently.

What actually happened in your game depends on your map layout, but most likely, your units either got stuck because of walls or reached their opponent's core and then didn't attack it.

> Can you come up with a theory as to why that happened? Your units didn't even try to attack that wall or the core - it's almost like they didn't have the ability to attack those objects altogether...

::: lang c

Open `my-core-bot/src/main.c`. Your starting bot may or may not already have some starter code, we will be starting from 0 either way.

:::

::: lang go

Open `my-core-bot/main.go`. Your starting bot may or may not already have some starter code, we will be starting from 0 either way.

:::

::: lang rust

Open `my-core-bot/src/main.rs`. Your starting bot may or may not already have some starter code, we will be starting from 0 either way.

:::

## The default program

Let's start by looking at the shape of a CORE bot.

::: code-group labels=[C, Go, Rust]

```c
#include "bot.h"

void ft_on_tick(unsigned long tick);

int main(int argc, char **argv)
{
	return core_startGame("My CORE Bot", argc, argv, ft_on_tick, false);
}

void ft_on_tick(unsigned long tick)
{
	printf("-----> [⚡️ TICK %lu 🔥]\n", tick);
}
```

```go
package main

import (
	"fmt"
	"os"

	"github.com/42core-team/go-client-lib"
)

func tick(elapsedTicks uint) {
	fmt.Printf("-----> [⚡️ TICK %d 🔥]\n", elapsedTicks)
}

func main() {
	if err := core.StartGame("My CORE Bot", tick, false); err != nil {
		fmt.Printf("Bot error: %v\n", err)
		os.Exit(1)
	}
}
```

```rust
use core_lib::{start_game, Actions, Game};

fn tick(game: &Game, _act: &mut Actions) {
    println!("-----> [⚡️ TICK {} 🔥]", game.elapsed_ticks);
}

fn main() {
    if let Err(e) = start_game("My CORE Bot", tick, false) {
        println!("Bot error: {e}");
        std::process::exit(1);
    }
}
```

:::

::: lang c

`#include "bot.h"` gives you the CORE library and the helper functions that came with your bot. `main` starts the library and passes it `ft_on_tick` as a callback. When the main function runs, the library is not yet set up, so there are no objects to access and no game state to manipulate. Be careful—and probably just never touch the main function to be safe.

The `ft_on_tick` callback is your bot's game loop. Every tick, the library updates all the information it stores (e.g. `game.objects`), then calls `ft_on_tick` and allows you to make decisions based on what changed. Here, you will put your main logic.

:::

::: lang go

Importing `github.com/42core-team/go-client-lib` gives you the CORE library as the package `core`. `main` starts the library and passes it `tick` as a callback. When the main function runs, the library is not yet set up, so there are no objects to access and no game state to manipulate. Be careful—and probably just never touch the main function to be safe.

The `tick` callback is your bot's game loop. Every tick, the library updates all the information it stores (e.g. `core.Game.Objects`), then calls `tick` and allows you to make decisions based on what changed. Here, you will put your main logic. Only read the game state and call library functions from inside `tick`, never from other goroutines, and treat the state as read-only.

:::

::: lang rust

`use core_lib::{...}` brings the CORE library into scope. It is the crate `core_lib`. `main` starts the library and passes it `tick` as a callback. When the main function runs, the library is not yet set up, so there are no objects to access and no game state to manipulate. Be careful, and probably just never touch the main function to be safe.

The `tick` callback is your bot's game loop. Every tick, the library updates all the information it stores (e.g. `game.objects`), then calls `tick` and allows you to make decisions based on what changed. Here, you will put your main logic. The callback receives the state as a read-only `&Game` and an `&mut Actions`, on which you queue everything you want to do in this tick. There is no global state, so pass `game` and `act` on to your helper functions.

:::

Change the `"My CORE Bot"` string in the `main` function to a name you like, run `make`, and look at your core in the visualizer. You now have your own name! Already feels more like your own team now, doesn't it?

---

## Building your first unit

To do anything in the game, you perform actions. Most actions are executed by units, which can walk around, destroy stuff, and most importantly: hit your opponent on the head really hard.

Units are highly dynamic: Their many properties are affected by components which you control, making for over 3000 possible combinations - but which of those combinations are useful to defeat your opponent is on you to figure out.

To help you do this, we've created a unit builder to make creating units easy. Open your event on the CORE website and go to the **Unit Builder**. Play around with it for a while! Getting good units set up is critical. It's recommended that you read through the [Unit Builder and property guide](documentation/unit_builder) at some point to understand what each property does.

Components change a unit's cost, health, speed, carrying capacity, damage and other properties, which can be seen in the sidebar on the right.

For our first unit, make something that can:

- damage other units (unit damage > 0)
- damage the opponent's core (core damage > 0)
- damage walls that may be in the way (object damage > 0)
- survive long enough to reach them (health > 5)

This unit is a decent all-rounder. It's slow but will be able to do everything at once, making it perfect to get started. You should go back to the unit builder later and optimize this.

::: lang c

Name your unit, then scroll down and copy the C [create action](reference/c/actions/core_action_createUnit) line generated by your event's Unit Builder. For our purposes here, we'll pretend it's called `"Warrior"`.

Have another look at the unit that failed to attack the opponent's core in your first replay. Since it only had `combat`, it had `damage_unit` but no `damage_core` or `damage_object`. Therefore, it couldn't have attacked walls or cores.

:::

::: lang go

Name your unit, then scroll down and copy the Go [create action](reference/go/actions/CreateUnit) line generated by your event's Unit Builder. For our purposes here, we'll pretend it's called `"Warrior"`.

Have another look at the unit that failed to attack the opponent's core in your first replay. Since it only had `combat`, it had `DamageUnit` but no `DamageCore` or `DamageObject`. Therefore, it couldn't have attacked walls or cores.

:::

::: lang rust

Name your unit, then scroll down and copy the Rust [create action](reference/rust/actions/CreateUnit) line generated by your event's Unit Builder. For our purposes here, we'll pretend it's called `"Warrior"`.

Have another look at the unit that failed to attack the opponent's core in your first replay. Since it only had `combat`, it had `damage_unit` but no `damage_core` or `damage_object`. Therefore, it couldn't have attacked walls or cores.

:::

---

## Spawning the first unit

Replace the tick function with this, replacing the comment with the line you copied from the unit builder:

::: code-group labels=[C, Go, Rust]

```c
void ft_on_tick(unsigned long tick)
{
	printf("-----> [⚡️ TICK %lu 🔥]\n", tick);

	/* ADD YOUR CREATEUNIT LINE HERE FROM THE UNIT BUILDER */
}
```

```go
func tick(elapsedTicks uint) {
	fmt.Printf("-----> [⚡️ TICK %d 🔥]\n", elapsedTicks)

	/* ADD YOUR CREATEUNIT LINE HERE FROM THE UNIT BUILDER */
}
```

```rust
fn tick(game: &Game, act: &mut Actions) {
    println!("-----> [⚡️ TICK {} 🔥]", game.elapsed_ticks);

    /* ADD YOUR CREATEUNIT LINE HERE FROM THE UNIT BUILDER */
}
```

:::

Run the bot again. You should see a unit appear next to your core - and then not to do absolutely anything. If you wait a while, another one may even spawn! Can you figure out why it takes so long?

You are currently asking for another unit on every tick, whether you can buy it or not. This is creating a lot of action failures. To make your code reliable, you should get rid of them.
There are two reasons the create action requests are failing:

1. Your core does not have enough gems stored to buy a new unit.
2. The core has a spawn cooldown, a cooldown that counts down from some number to 0 after every time a unit was spawned. It can't spawn new units during this time.

To fix this, let's first get a reference to the core:

::: code-group labels=[C, Go, Rust]

```c
t_obj *own_core = ft_get_core_own();
```

```go
own := ownCore()
```

```rust
let own = own_core(game);
```

:::

::: lang c

This line gets a reference to our own core. Every object in the game is represented as a `t_obj` struct, with a type union for object-specific fields. By typing out `t_obj` in your editor and then right clicking to go to the definition, you can find the definition of the `t_obj` struct and observe how it works, which will be critical to know about in the future.

`ft_get_core_own` is one of the helpers in `getters.c`, the second starter file which you can keep tweaking. Open that file and read it. It uses the library's [getter filtering](documentation/getter_filtering) functions to find objects in the current game state. The getter filtering system is a replacement to make filtering for objects as easy as possible because the C language doesn't have lambda functions. You can create your own getter functions using getter filtering as well, the ones provided here are just some basics to help you get started. (-> [`core_get_objs_filter`](reference/c/getters/core_get_objs_filter))

:::

::: lang go

This line gets a reference to our own core. Every object in the game is a `*game.Object`. Fields that only some object types have, like a core's gems, are read through `CoreData()`, `UnitData()` and `DepositData()`. They return an error if the object is `nil` or of another type, so checking the error covers both cases. By typing out `game.Object` in your editor and going to its definition, you can see how it works, which will be critical to know about in the future.

`ownCore` is one of the helpers in `getters.go`, the second starter file which you can keep tweaking. Open that file and read it. It uses the library's [getter filtering](documentation/getter_filtering) functions to find objects in the current game state. You can create your own getters the same way, the ones provided here are just some basics to help you get started. (-> [`ObjectsFilter`](reference/go/getters/ObjectsFilter))

:::

::: lang rust

This line gets a reference to our own core. Every object in the game is an `Object`. Fields that only some object types have, like a core's gems, are read through `core()`, `unit()` and `deposit()`. They return `None` if the object has another type, so checking the result covers that case. By typing out `Object` in your editor and going to its definition, you can see how it works, which will be critical to know about in the future.

`own_core` is one of the helpers in `getters.rs`, the second starter file which you can keep tweaking. Open that file and read it. It uses the library's [getter filtering](documentation/getter_filtering) functions to find objects in the current game state. It returns an `Option`, because the core may be gone. You can create your own getters the same way, the ones provided here are just some basics to help you get started. (-> [`objects_filter`](reference/rust/getters/ObjectsFilter))

:::

We can now address the first problem (not enough gems) by doing this check:

::: code-group labels=[C, Go, Rust]

```c
int my_unit_cost = 156; // replace with whatever the unit costs as reported by the unit builder
if (own_core && own_core->s_core.gems >= my_unit_cost)
	// spawn unit
```

```go
myUnitCost := uint(156) // replace with whatever the unit costs as reported by the unit builder
if data, err := own.CoreData(); err == nil && data.Gems >= myUnitCost {
	// spawn unit
}
```

```rust
let my_unit_cost = 156; // replace with whatever the unit costs as reported by the unit builder
if own.and_then(|c| c.core()).is_some_and(|data| data.gems >= my_unit_cost) {
    // spawn unit
}
```

:::

We can address the second problem (core is on spawn cooldown) by doing this check:

::: code-group labels=[C, Go, Rust]

```c
if (own_core && own_core->s_core.spawn_cooldown == 0)
	// spawn unit
```

```go
if data, err := own.CoreData(); err == nil && data.SpawnCooldown == 0 {
	// spawn unit
}
```

```rust
if own.and_then(|c| c.core()).is_some_and(|data| data.spawn_cooldown == 0) {
    // spawn unit
}
```

:::

So, putting it all together, things could look like this:

::: code-group labels=[C, Go, Rust]

```c
t_obj *own_core = ft_get_core_own();
int my_unit_cost = 156; // replace with whatever the unit costs as reported by the unit builder

if (own_core && own_core->s_core.gems >= my_unit_cost && own_core->s_core.spawn_cooldown == 0)
	core_action_createUnit(/* ... */);
```

```go
myUnitCost := uint(156) // replace with whatever the unit costs as reported by the unit builder

if data, err := ownCore().CoreData(); err == nil && data.Gems >= myUnitCost && data.SpawnCooldown == 0 {
	core.CreateUnit(/* ... */)
}
```

```rust
let my_unit_cost = 156; // replace with whatever the unit costs as reported by the unit builder

if let Some(data) = own_core(game).and_then(|c| c.core()) {
    if data.gems >= my_unit_cost && data.spawn_cooldown == 0 {
        let _ = act.create_unit("Warrior", &[/* ... */]);
    }
}
```

:::

Whether you choose to prevent action failures or not is up to you. We highly recommend it, because it will make debugging a lot easier if something fails for a reason you aren't yet aware of. We will not be preventing action failures in this guide going forward for the sake of brevity, it is hereby a task for the reader.

::: lang go

In Go, action functions like `core.CreateUnit` also return an error. It only reports problems the library can detect itself, such as passing an object that is not a unit. A `nil` error does not mean the action will succeed, because gameplay rules are checked by the server. This guide ignores these errors for brevity; in your bot, log them:

```go
if err := core.CreateUnit("Warrior", "combat"); err != nil {
	fmt.Printf("create unit: %v\n", err)
}
```

:::

::: lang rust

In Rust, action methods like `act.create_unit` also return a `Result`, and the compiler warns if you ignore it. It only reports problems the library can detect itself, such as passing an object that is not a unit. An `Ok` does not mean the action will succeed, because gameplay rules are checked by the server. This guide discards these results with `let _ =` for brevity; in your bot, log them:

```rust
if let Err(e) = act.create_unit("Warrior", &["combat"]) {
    eprintln!("create unit: {e}");
}
```

:::

You can also see the action failures tied to a specific unit in the visualizer if you scroll way down.

---

## Finding our units

Since the create action runs asynchronously, we can only find the unit we created in the tick after it was created. We need to find our unit because we need to know which unit we want to force to do stuff.

The easiest way to do this is to give the unit meaningful names. You can do this in the unit builder or change the first argument in the create action call. For now, we will assume you called your first unit `"Warrior"`.

Because we used a meaningful name, the library can collect all of our units with the `"Warrior"` label for us:

::: code-group labels=[C, Go, Rust]

```c
t_obj **warriors = core_get_units_byName("Warrior");

for (size_t i = 0; warriors && warriors[i]; i++)
{
	t_obj *warrior = warriors[i];
	// Make this warrior do something.
}

free(warriors);
```

```go
for _, warrior := range core.UnitsByName("Warrior") {
	// Make this warrior do something.
}
```

```rust
for warrior in game.units_by_name("Warrior") {
    // Make this warrior do something.
}
```

:::

(The name lookup is case-sensitive, be careful to provide the exact same string.)

::: lang c

The result is a `NULL`-terminated array. The library owns the objects inside it, but you own the array itself. Free the array when you are done; do **not** free the individual warriors.

> NEVER, EVER, NEVER!!! free a `t_obj` struct. Absolutely everything will blow up. DO NOT! Only free arrays containing `t_obj`s: `t_obj **` (note the double pointer **), never free a `t_obj *` directly (single pointer *). All arrays the library uses are NULL-terminated.

If you need a more complicated selection than a name can express, use [`core_get_objs_filter`](reference/c/getters/core_get_objs_filter) with your own condition function. The helpers in `getters.c` show several examples.

:::

::: lang go

The result is a new slice that you can keep or change, but the objects in it belong to the library: never modify them. They are updated in place every tick, and an object is removed from the game when it is destroyed. If you need to remember a unit across ticks, store its `ID` and look it up again with [`core.ObjectByID`](reference/go/getters/ObjectByID).

If you need a more complicated selection than a name can express, use [`core.ObjectsFilter`](reference/go/getters/ObjectsFilter) with your own condition function. The helpers in `getters.go` show several examples.

:::

::: lang rust

The result is a new `Vec` of references that you can keep or change for the rest of the tick, but the objects themselves belong to the library and are read-only. They are updated every tick, and an object is removed from the game when it is destroyed. If you need to remember a unit across ticks, store its `id` and look it up again with [`game.object_by_id`](reference/rust/getters/ObjectByID).

If you need a more complicated selection than a name can express, use [`game.objects_filter`](reference/rust/getters/ObjectsFilter) with your own closure. The helpers in `getters.rs` show several examples.

:::

---

## Travelling to the opponent's core

Now let's give every warrior a destination. What direction could be better than the opponent core, for our enemies shall shiver in fear!

The starter bot includes a helper that finds the opponent's core. Beyond that, we'll need our second action after create: travel. It will handle both moving to where we want our units to go and attacking for us:

::: code-group labels=[C, Go, Rust]

```c
core_action_travel(warrior, opponent_core->pos, NULL);
```

```go
core.Travel(warrior, enemyCore.Pos, nil)
```

```rust
let _ = act.travel(game, warrior, enemy_core.pos, None);
```

:::

::: lang c

The first input is the unit to move, the second is the position it wants to move to. The final input is the weight function to use, which defines the exact logic used by the Dijkstra algorithm which powers the travel action. By passing `NULL`, you select the default travel logic, which will probably suit you well to get started.

:::

::: lang go

The first input is the unit to move, the second is the position it wants to move to. The final input is the travel policy to use, which defines the exact logic used by the Dijkstra algorithm which powers the travel action. By passing `nil`, you select the default travel logic, which will probably suit you well to get started.

:::

::: lang rust

The first input is the game state, which the route planner reads. The second is the unit to move and the third is the position it wants to move to. The final input is the travel policy to use, which defines the exact logic used by the Dijkstra algorithm which powers the travel action. By passing `None`, you select the default travel logic, which will probably suit you well to get started.

:::

The default travel logic is configured to automatically attack objects and enemy units and cores when they are in your way, it will not attack your team.

Calling the travel action only makes the unit take a single step or attack once. If you want a unit to make the full journey to a destination, you need to call it repeatedly.

::: lang c

It is likely you will want to configure the movements of your unit in more detail in the future though, in that case, please read the specific [core_action_travel function reference](reference/c/actions/core_action_travel).

:::

::: lang go

It is likely you will want to configure the movements of your unit in more detail in the future though, in that case, please read the specific [Travel function reference](reference/go/actions/Travel).

:::

::: lang rust

It is likely you will want to configure the movements of your unit in more detail in the future though, in that case, please read the specific [travel function reference](reference/rust/actions/Travel).

:::

::: code-group labels=[C, Go, Rust]

```c
t_obj *opponent_core = ft_get_core_opponent();
t_obj **warriors = core_get_units_byName("Warrior");

for (size_t i = 0; opponent_core && warriors && warriors[i]; i++)
	core_action_travel(warriors[i], opponent_core->pos, NULL);

free(warriors);
```

```go
enemyCore := opponentCore()

for _, warrior := range core.UnitsByName("Warrior") {
	if enemyCore != nil {
		core.Travel(warrior, enemyCore.Pos, nil)
	}
}
```

```rust
let Some(enemy_core) = opponent_core(game) else {
    return;
};

for warrior in game.units_by_name("Warrior") {
    let _ = act.travel(game, warrior, enemy_core.pos, None);
}
```

:::

Run the game again. Your warriors should now work their way towards the opponent's core, attack breakable obstacles in the route, and finally attack the core itself. Whether you win or not is pretty much a game of luck right now—it depends on whether your units or your opponent's units reach the opposite core earlier.

For now, just run the game a few times until you win. Success! You won!

> _Why doesn't the unit take a step each tick?_ The action cooldown (the blue bar behind the unit) limits how often units can perform actions. Units can only take a step when their action cooldown is at 0. If it isn't, the move won't work and will produce an action error - so you should add a check to avoid that!

Later, you may want to decide yourself which tiles a unit may cross. Instead of the default, pass your own function. It is called for every tile and returns how expensive the tile is and what to do with its occupant:

::: code-group labels=[C, Go, Rust]

```c
static t_tile_travelability avoid_danger(t_pos pos, const t_obj *unit)
{
	(void)unit;
	if (is_dangerous(pos)) // your own check
		return (t_tile_travelability){0, CORE_TRAVEL_BLOCK};
	return (t_tile_travelability){1, CORE_TRAVEL_PASS};
}

core_action_travel(warrior, opponent_core->pos, avoid_danger);
```

```go
avoidDanger := func(pos game.Position, unit *game.Object) core.TileTravelability {
	if isDangerous(pos) { // your own check
		return core.TileTravelability{Action: core.TravelBlock}
	}
	return core.TileTravelability{Weight: 1, Action: core.TravelPass}
}

core.Travel(warrior, enemyCore.Pos, avoidDanger)
```

```rust
let avoid_danger = |pos: Position, _unit: &Object| {
    if is_dangerous(pos) { // your own check
        TileTravelability { weight: 0, action: TravelAction::Block }
    } else {
        TileTravelability { weight: 1, action: TravelAction::Pass }
    }
};

let _ = act.travel(game, warrior, enemy_core.pos, Some(&avoid_danger));
```

:::

A blocked tile is never entered. A passable tile can be crossed, but if something stands on it, the unit waits instead of attacking. Return the attack action for tiles whose occupant the unit should destroy on the way.

---

## Attacking opponent units directly

Winning sometimes ain't it. We shall win every time!

Here's an idea for an improvement to our current logic:

For each warrior, find the nearest opposing unit. If one exists, target it. If there are no opposing units left, continue towards the opponent's core.

::: lang c

The starter's `getters.c` already contains exactly the helper we need: `ft_get_units_opponent_nearest`.

:::

::: lang go

The starter's `getters.go` already contains exactly the helper we need: `nearestOpponentUnit`.

:::

::: lang rust

The starter's `getters.rs` already contains exactly the helper we need: `nearest_opponent_unit`.

:::

::: code-group labels=[C, Go, Rust]

```c
t_obj *opponent_core = ft_get_core_opponent();

// do this for each warrior:
t_obj *nearest_enemy = ft_get_units_opponent_nearest(warrior->pos);

if (nearest_enemy)
	core_action_travel(warrior, nearest_enemy->pos, NULL);
else if (opponent_core)
	core_action_travel(warrior, opponent_core->pos, NULL);
```

```go
enemyCore := opponentCore()

// do this for each warrior:
nearestEnemy := nearestOpponentUnit(warrior.Pos)

if nearestEnemy != nil {
	core.Travel(warrior, nearestEnemy.Pos, nil)
} else if enemyCore != nil {
	core.Travel(warrior, enemyCore.Pos, nil)
}
```

```rust
let enemy_core = opponent_core(game);

// do this for each warrior:
let nearest_enemy = nearest_opponent_unit(game, warrior.pos);

if let Some(enemy) = nearest_enemy {
    let _ = act.travel(game, warrior, enemy.pos, None);
} else if let Some(enemy_core) = enemy_core {
    let _ = act.travel(game, warrior, enemy_core.pos, None);
}
```

:::

Run it!

Your warriors should stop marching past enemies and fight them first. Once the opponent has no units left, they return to the original objective.

> Can you explain why targeting an enemy works for both movement and attacking even though the code only calls the travel action?

AWESOME! You should have a bot that can put up a real fight now.

---

## A second unit & mining gems

Finally, let's go a step further! We can win against the default bot, but that isn't saying much - real opponents will put up a much harder fight! Therefore, it is now time to do the one thing everything life is truly about in the end: Capitalism. Yayy.

We can spawn a few units with our current setup, but not enough to hold off a serious opponent. To do that, we'll need more womanpower! And to get more units, we'll need gems. Lots of them, preferably.

Let's mine a few!

Across the map you can see deposit objects spread about the place. They are rocks with a very high gem density! If we manage to extract them, our core will overflow with riches!

Return to the Unit Builder and design a second role. Choose components that increase the object damage (so it can mine deposits efficiently), the max gems (so it can hold a good amount of gems at once) and the gem carrying efficiency (so it doesn't get a lot slower when holding only a few gems).

Let's keep one miner alive, then spend later spawn opportunities on warriors.

::: code-group labels=[C, Go, Rust]

```c
t_obj *own_core = ft_get_core_own();
if (own_core && own_core->s_core.spawn_cooldown == 0)
{
	if (core_get_units_byName_count("Miner") < 1)
		core_action_createUnit(/* ... */); // create miner
	else
		core_action_createUnit(/* ... */); // create warrior
}
```

```go
if data, err := ownCore().CoreData(); err == nil && data.SpawnCooldown == 0 {
	if core.UnitsByNameCount("Miner") < 1 {
		core.CreateUnit(/* ... */) // create miner
	} else {
		core.CreateUnit(/* ... */) // create warrior
	}
}
```

```rust
if own_core(game).and_then(|c| c.core()).is_some_and(|data| data.spawn_cooldown == 0) {
    if game.units_by_name_count("Miner") < 1 {
        let _ = act.create_unit("Miner", &[/* ... */]); // create miner
    } else {
        let _ = act.create_unit("Warrior", &[/* ... */]); // create warrior
    }
}
```

:::

Now send each miner to the nearest deposit:

::: code-group labels=[C, Go, Rust]

```c
t_obj **miners = core_get_units_byName("Miner");

for (size_t i = 0; miners && miners[i]; i++)
{
	t_obj *nearest_deposit = ft_get_deposit_nearest(miners[i]->pos);
	if (nearest_deposit)
		core_action_travel(miners[i], nearest_deposit->pos, NULL);
}

free(miners);
```

```go
for _, miner := range core.UnitsByName("Miner") {
	if deposit := nearestDeposit(miner.Pos); deposit != nil {
		core.Travel(miner, deposit.Pos, nil)
	}
}
```

```rust
for miner in game.units_by_name("Miner") {
    if let Some(deposit) = nearest_deposit(game, miner.pos) {
        let _ = act.travel(game, miner, deposit.pos, None);
    }
}
```

:::

Run the bot and watch carefully. The miner destroys the deposit, but your core does not receive the gems. When a deposit breaks, it leaves a gem pile on the map. Our code only searches for deposits, so the miner immediately chooses another rock.

Change the search to include both deposits and gem piles:

::: code-group labels=[C, Go, Rust]

```c
t_obj *nearest_resource = ft_get_deposit_gems_nearest(miner->pos);
if (nearest_resource)
	core_action_travel(miner, nearest_resource->pos, NULL);
```

```go
if resource := nearestDepositOrGemPile(miner.Pos); resource != nil {
	core.Travel(miner, resource.Pos, nil)
}
```

```rust
if let Some(resource) = nearest_deposit_or_gem_pile(game, miner.pos) {
    let _ = act.travel(game, miner, resource.pos, None);
}
```

:::

::: lang c

Now the miner breaks the deposit and collects the resulting pile. The gems are in `miner->s_unit.gems`, though - not in the core. We still need to bring them home.

:::

::: lang go

Now the miner breaks the deposit and collects the resulting pile. The gems are in the miner's `UnitData().Gems`, though - not in the core. We still need to bring them home.

:::

::: lang rust

Now the miner breaks the deposit and collects the resulting pile. The gems are in the miner's `unit()` data, in the field `gems`, though, and the core has none of them yet. We still need to bring them home.

:::

If the miner carries gems, target our own core and request a transfer using the transfer gems action. Otherwise, keep mining:

::: code-group labels=[C, Go, Rust]

```c
if (miner->s_unit.gems > 0)
{
	// Got Gems? Bring them Home!
	t_obj *own_core = ft_get_core_own();
	if (own_core)
	{
		core_action_travel(miner, own_core->pos, NULL);
		core_action_transferGems(miner, own_core->pos, miner->s_unit.gems);
	}
}
else
{
	// No Gems? Let's find some!
	t_obj *nearest_resource = ft_get_deposit_gems_nearest(miner->pos);
	if (nearest_resource)
		core_action_travel(miner, nearest_resource->pos, NULL);
}
```

```go
if data, err := miner.UnitData(); err == nil && data.Gems > 0 {
	// Got Gems? Bring them Home!
	if own := ownCore(); own != nil {
		core.Travel(miner, own.Pos, nil)
		core.TransferGems(miner, own.Pos, data.Gems)
	}
} else {
	// No Gems? Let's find some!
	if resource := nearestDepositOrGemPile(miner.Pos); resource != nil {
		core.Travel(miner, resource.Pos, nil)
	}
}
```

```rust
match miner.unit() {
    Some(data) if data.gems > 0 => {
        // Got Gems? Bring them Home!
        if let Some(own) = own_core(game) {
            let _ = act.travel(game, miner, own.pos, None);
            let _ = act.transfer_gems(miner, own.pos, data.gems);
        }
    }
    _ => {
        // No Gems? Let's find some!
        if let Some(resource) = nearest_deposit_or_gem_pile(game, miner.pos) {
            let _ = act.travel(game, miner, resource.pos, None);
        }
    }
}
```

:::

Awesome - it works! Your bot now designs two different kinds of unit, fights enemy units, mines resources, and brings the gems home to fund reinforcements.

I hope you enjoyed the tutorial.

---

## What next?

- You have warriors set up to defeat any opponent close to them right now, but what if the opponent is closing in on your core? You should have a defense force!
- Tweak the unit builder - both units we've made right now are very generic. Does splitting up responsibilities into more units that in return are less expensive and quicker make sense?
- Does prioritizing opponent units that are made for mining only make sense? Or should you target opponent units that could damage your core, then your units, first?

- Read the [tips and tricks](tips_and_tricks), as well as the [FAQ](faq) and the [Basics](basics) at the very least. They contain vital information.
- For every function and struct, there is an explainer of how exactly it works with a code example, along with tips and tricks and disclaimers to save you time in the reference section of the wiki. Skimming it for every function you use is very valuable.
