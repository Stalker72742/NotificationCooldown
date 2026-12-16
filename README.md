# NotificationCooldown

**English** · [Русский](README.ru.md)

A [BetterDiscord](https://betterdiscord.app) plugin that stops one chatty person or channel from flooding you with notifications.

You know the type:

> hey
> so
> listen
> about yesterday
> ...

You get the first few pings. The rest stay silent until they stop typing for a while.

## How it works

With the default settings:

1. Someone sends **3 messages within 15 seconds**. You see all three notifications.
2. That source is now muted: no popup, no sound, no taskbar flash.
3. Every new message from it restarts a **3 minute** timer.
4. Once it has been quiet for 3 minutes, notifications come back.

```mermaid
flowchart TB
    A[Notifications on] -- "3 messages in 15 s" --> B[Muted]
    B -- "new message: timer restarts" --> B
    B -- "3 minutes of silence" --> A
```

Slower conversations are never muted, and sources do not affect each other. Unread badges keep working, so you can always see that something arrived.

## Install

1. Install [BetterDiscord](https://betterdiscord.app) if you do not have it yet.
2. Download [`NotificationCooldown.plugin.js`](https://raw.githubusercontent.com/Stalker72742/NotificationCooldown/main/NotificationCooldown.plugin.js) (right click → *Save link as*).
3. In Discord, open *Settings → BetterDiscord → Plugins*, open the plugins folder and put the file there.
4. Enable **NotificationCooldown** in the list.

No other plugins or libraries are needed.

## Settings

| Setting | What it does | Default |
|---|---|---|
| Messages to trigger muting | How many messages turn muting on. These are still shown. | 3 |
| Trigger window, seconds | How quickly they have to arrive. `0` means any speed. | 15 |
| Mute until quiet for, minutes | How long the source has to stay silent before notifications return. | 3 |
| What counts as one source | The whole chat or channel, or each person separately. | Whole chat or channel |

Changing a setting unmutes everyone and starts counting afresh.

## What it covers

- Desktop notifications, with their sound and taskbar flash
- Sound-only mode, when desktop notifications are turned off in Discord
- The in-game overlay

## Good to know

- Direct mentions are muted like any other message.
- Reading the chat or replying does not reset the timer.
- Push notifications on your phone are not affected: Discord's servers send those.
- The plugin relies on Discord's internal code, so a Discord update can break it. If it cannot find what it needs, it tells you when it starts.
- Client mods, BetterDiscord included, are against Discord's Terms of Service. Use at your own risk.

## Tests

The muting logic is tested against a small mock of Discord. You need Node.js 20 or newer:

```sh
node --test
```

## About

This is a vibe-coded project: the idea is mine, the code was written with [Claude Code](https://claude.com/claude-code). Bug reports and pull requests are welcome.

Released under the [MIT License](LICENSE).
