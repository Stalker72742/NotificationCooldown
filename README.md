# NotificationCooldown

A [BetterDiscord](https://betterdiscord.app) plugin that stops one chatty person or channel from flooding you with notifications.

By default, when someone sends 3 messages within 15 seconds, you see those three notifications and the rest are muted: no popup, no sound, no taskbar flash. Every new message restarts the timer, and notifications come back after 3 minutes of silence. Unread badges keep working.

It also works with the in-game overlay and when Discord is set to sound only.

## Install

1. Download [`NotificationCooldown.plugin.js`](https://raw.githubusercontent.com/Stalker72742/NotificationCooldown/main/NotificationCooldown.plugin.js) (right click → *Save link as*).
2. In Discord, open *Settings → BetterDiscord → Plugins*, open the plugins folder and put the file there.
3. Enable **NotificationCooldown** in the list.

## Settings

| Setting | What it does | Default |
|---|---|---|
| Messages to trigger muting | How many messages turn muting on. These are still shown. | 3 |
| Trigger window, seconds | How quickly they have to arrive. `0` means any speed. | 15 |
| Mute until quiet for, minutes | How long the source has to stay silent before notifications return. | 3 |
| What counts as one source | The whole chat or channel, or each person separately. | Whole chat or channel |

## Good to know

- Direct mentions are muted too.
- Reading the chat or replying does not reset the timer.
- Phone notifications are not affected.
- A Discord update can break the plugin.
- Client mods are against Discord's Terms of Service. Use at your own risk.

Vibe-coded with [Claude Code](https://claude.com/claude-code). [MIT License](LICENSE).
