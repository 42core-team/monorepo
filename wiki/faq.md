---
title: "⁉️ Frequently asked questions"
permalink: "faq"
sidebarTitle: "FAQ"
---

### 💃 Do I need to adhere to 42 Norminette?

> No! _Dobby is free!_

::: lang go

> Norminette is a style guide for C, so it doesn't apply to Go either. We do recommend formatting your code with `gofmt`, which most editors run on save.

:::

::: lang rust

> Norminette is a style guide for C, so it doesn't apply to Rust either. We do recommend formatting your code with `cargo fmt`, which most editors run on save.

:::

### 🔧 Where can I see the implementation of the client library?

> Check out [our GitHub](https://github.com/42core-team) to see all of the CORE source code - it may give you an easy starting point for some functionalities.

::: lang c

> The `core_lib.h` file can be found on our [GitHub](https://github.com/42core-team/monorepo/blob/dev/bots/c/client_lib/inc/core_lib.h) (careful: the latest version might not match the CORE version you are playing. Check the releases). It is also available in your filesystem under `/core/inc` and can most easily be found by Cmd-clicking the include in the `bot.h` header. The easiest option, however, is to use the wiki, which contains all the relevant information and more.

:::

::: lang go

> The Go client library lives in [`bots/go/client_lib`](https://github.com/42core-team/monorepo/tree/dev/bots/go/client_lib) on our GitHub (careful: the latest version might not match the CORE version you are playing. Check the releases). In your editor, go to the definition of any `core.` function to read its source and documentation. The easiest option, however, is to use the wiki, which contains all the relevant information and more.

:::

::: lang rust

> The Rust client library is the crate `core_lib` and lives in [`bots/rust/client_lib`](https://github.com/42core-team/monorepo/tree/dev/bots/rust/client_lib) on our GitHub (careful: the latest version might not match the CORE version you are playing. Check the releases). In your editor, go to the definition of any `core_lib` item to read its source and documentation, or run `cargo doc -p core_lib --open` in your bot folder (`my-core-bot`). The easiest option, however, is to use the wiki, which contains all the relevant information and more.

:::

### 🐞 What should I do if my bot isn't responding / starting up?

> First, make sure the **Docker container** is running properly, that you've cloned with SSH and that you're able to see logs from your bot in the terminal. Check for any errors in the console or in your logs. Double-check the user loop logic to ensure it’s being executed as expected. Quit the devcontainer and reopen it using the `make devcontainer` command.

### 🔍 It seems I am missing some files. Where are they?

> We have hidden some files when you open up your core bot repository in Visual Studio Code. These are not useful to you unless you want to start tinkering around a bit, so don't worry about us hiding critical info. We did this so nobody gets confused. If you want to disable it, look at the repository outside of VSCode or via the terminal, open `.vscode/settings.json` and remove every file you don't want hidden from the exclude list.
>
> If that doesn't help you, you probably accidentally deleted something. Well, it's a git repository for a reason.

### 📚 Are there any limitations to what I can add to the bot?

> Your bot will be run in a separate Docker container from the server and other bots, and this container won't have an internet connection.
>
> For more info: [Running on the Website](documentation/website_setup)

### 🔢 Are there limits to how many units or objects I can spawn / can be in the game at the same time?

> No.

### 🪻 Are there limits to how many gems units or cores can hold?

> Cores have no gem limit. A unit's `maxGems` limits how many gems it collects from a gem pile. Read more in the [Unit Builder guide](documentation/unit_builder#maxgems).

### 🧐 I have found a bug! What do I do?

> 👀

> (Please tell us and open a [GitHub issue](https://github.com/42core-team/monorepo/issues).)

### 💎 How do I pick up gem piles? How do I mine gem deposits?

::: lang c

> You can do both of those things via the [attack action](reference/c/actions/core_action_attack). Just stand next to the object with a unit that can attack that object type.

:::

::: lang go

> You can do both of those things via the [attack action](reference/go/actions/Attack). Just stand next to the object with a unit that can attack that object type.

:::

::: lang rust

> You can do both of those things via the [attack action](reference/rust/actions/Attack). Just stand next to the object with a unit that can attack that object type.

:::

Other questions? There is an "faq" channel in the CORE global discord for all your questions.
