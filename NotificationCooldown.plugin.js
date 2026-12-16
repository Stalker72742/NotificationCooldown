/**
 * @name NotificationCooldown
 * @version 1.1.1
 * @author Stalker7274
 * @authorLink https://github.com/Stalker72742
 * @source https://github.com/Stalker72742/NotificationCooldown
 * @description When a source sends several messages within a short time, mutes its further notifications until it has been quiet for a set time. Every new message restarts the timer.
 */

"use strict";

const NAME = "NotificationCooldown";

const DEFAULTS = {
    limit: 3,       // messages that trigger muting (these are still shown)
    burst: 15,      // seconds they have to fit into, 0: any speed
    minutes: 3,     // minutes of silence before notifications come back
    source: "channel" // "channel": the whole chat, "author": each person separately
};

module.exports = class NotificationCooldown {
    start() {
        if (BdApi.Data.load(NAME, "settings")) BdApi.Data.recache(NAME); // pick up edits made to the config file
        this.settings = {...DEFAULTS, ...BdApi.Data.load(NAME, "settings")};
        this.sources = new Map();   // source -> {times, muted, last}
        this.lastDecision = null;   // one message can arrive here by several paths, count it once
        this.current = null;        // the message Discord is handling right now

        const {Webpack} = BdApi;
        const notifications = Webpack.getByKeys("showNotification", "playNotificationSound", {searchExports: true});
        const handlers = Webpack.getStore("UserStore")?._dispatcher?._actionHandlers;
        this.overlay = Webpack.getStore("OverlayBridgeStore");

        if (notifications) this.patchNotifications(notifications);
        if (handlers?.getOrderedActionHandlers) this.patchHandlers(handlers);

        if (!notifications || !handlers?.getOrderedActionHandlers) {
            BdApi.Logger.error(NAME, "Discord internal modules not found", {notifications, handlers});
            BdApi.UI.showToast(`${NAME}: Discord has changed, the plugin is only partly working`, {type: "error"});
        }
    }

    stop() {
        BdApi.Patcher.unpatchAll(NAME);
        this.sources?.clear();
        this.current = this.lastDecision = null;
    }

    // ---- Logic ----

    key(message) {
        return this.settings.source === "author" ? `author:${message.authorId}` : `channel:${message.channelId}`;
    }

    /** State of the source, unless it has already been quiet long enough. */
    active(key) {
        const state = this.sources.get(key);
        return state && Date.now() - state.last < this.settings.minutes * 60_000 ? state : null;
    }

    isMuted(message) {
        return this.active(this.key(message))?.muted ?? false;
    }

    /** Counts the message, restarts the timer and tells whether to show the notification. */
    register(message) {
        if (this.lastDecision?.id === message.id) return this.lastDecision.allowed;

        const {limit, burst} = this.settings;
        const key = this.key(message);
        const now = Date.now();
        const allowed = !this.isMuted(message);
        // Arrival times of the last `limit` messages: muting starts once they all fit into the burst window.
        const times = [...(this.active(key)?.times ?? []), now].slice(-limit);
        const isBurst = times.length >= limit && (burst === 0 || now - times[0] <= burst * 1000);
        this.sources.set(key, {times, muted: !allowed || isBurst, last: now});

        if (this.sources.size > 500) {
            for (const other of this.sources.keys()) if (!this.active(other)) this.sources.delete(other);
        }

        this.lastDecision = {id: message.id, allowed};
        return allowed;
    }

    // ---- Discord hooks ----

    patchNotifications(module) {
        // Regular notification: popup + sound + taskbar flash.
        BdApi.Patcher.instead(NAME, module, "showNotification", (that, args, original) => {
            const info = args[3];
            if (info?.notif_type === "MESSAGE_CREATE" && info.channel_id) {
                const message = {id: info.message_id, channelId: info.channel_id, authorId: info.notif_user_id};
                // Discord calls .then() on the result, so it has to be a Promise.
                if (!this.register(message)) return Promise.resolve();
            }
            return original.apply(that, args);
        });

        // Sound only: when desktop notifications are turned off in Discord.
        BdApi.Patcher.instead(NAME, module, "playNotificationSound", (that, args, original) => {
            if (this.current && !this.register(this.current)) return;
            return original.apply(that, args);
        });
    }

    patchHandlers(handlers) {
        BdApi.Patcher.after(NAME, handlers, "getOrderedActionHandlers", (_, [action], list) => {
            if (action?.type !== "MESSAGE_CREATE" || !Array.isArray(list)) return;
            return list.map(entry => {
                if (entry.name === "NotificationStore") return {...entry, actionHandler: this.trackCurrent(entry.actionHandler)};
                if (entry.name === "OverlayNotificationsStore") return {...entry, actionHandler: this.filterOverlay(entry.actionHandler)};
                return entry;
            });
        });
    }

    toMessage({channelId, message}) {
        return {id: message?.id, channelId, authorId: message?.author?.id};
    }

    /** Remembers the message while it is handled: the sound call does not say who it is from. */
    trackCurrent(handler) {
        return event => {
            this.current = this.toMessage(event);
            try {
                return handler(event);
            }
            finally {
                this.current = null;
            }
        };
    }

    /** In-game overlay notifications. Game invites are left alone. */
    filterOverlay(handler) {
        return event => {
            if (event.message?.activity || this.overlay?.getFocusedPID?.() == null) return handler(event);

            const message = this.toMessage(event);
            if (this.isMuted(message)) {
                this.register(message);
                return false;
            }
            const result = handler(event);
            if (result !== false) this.register(message); // false: Discord itself decided not to notify
            return result;
        };
    }

    // ---- Settings ----

    getSettingsPanel() {
        return BdApi.UI.buildSettingsPanel({
            settings: [
                {
                    type: "number",
                    id: "limit",
                    name: "Messages to trigger muting",
                    note: "These are still shown, further notifications from the source are muted.",
                    min: 1,
                    step: 1,
                    value: this.settings.limit
                },
                {
                    type: "number",
                    id: "burst",
                    name: "Trigger window, seconds",
                    note: "Muting starts only if that many messages arrive within this time. 0 = any speed.",
                    min: 0,
                    step: 1,
                    value: this.settings.burst
                },
                {
                    type: "number",
                    id: "minutes",
                    name: "Mute until quiet for, minutes",
                    note: "Notifications come back once the source has been quiet for this long. Every new message restarts the timer.",
                    min: 1,
                    step: 1,
                    value: this.settings.minutes
                },
                {
                    type: "radio", // the BetterDiscord dropdown menu can open in the wrong place
                    id: "source",
                    name: "What counts as one source",
                    value: this.settings.source,
                    options: [
                        {name: "Whole chat or channel", value: "channel"},
                        {name: "Each person separately", value: "author"}
                    ]
                }
            ],
            onChange: (_, id, value) => this.changeSetting(id, value)
        });
    }

    changeSetting(id, value) {
        if (id !== "source") {
            value = parseFloat(value);
            if (id === "limit") value = Math.round(value);
            // The field is briefly empty while typing.
            if (!(id === "burst" ? value >= 0 : value > 0)) return;
        }
        this.settings[id] = value;
        this.sources.clear(); // start counting afresh under the new rules
        BdApi.Data.save(NAME, "settings", this.settings);
    }
};
