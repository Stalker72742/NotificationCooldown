"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const NotificationCooldown = require("../NotificationCooldown.plugin.js");

const SECOND = 1000;
const MINUTE = 60 * SECOND;

let now = 1e12;
Date.now = () => now;

/** A small mock of the parts of Discord and BetterDiscord the plugin touches. */
function setup(settings, {modulesMissing = false} = {}) {
    const saved = settings && {limit: 3, burst: 0, minutes: 5, source: "channel", ...settings};
    const log = {shown: [], sounds: [], overlay: [], toasts: [], saved: null};
    const discord = {desktopNotifications: true, gameFocused: false, channelNotifies: true};

    const notifications = {
        showNotification: async (icon, title, body, info) => {
            log.shown.push(info.message_id ?? info.notif_type);
            return {notification: {}};
        },
        playNotificationSound: sound => { log.sounds.push(sound); }
    };

    const entries = [
        {name: "MessageStore", actionHandler: () => {}},
        {
            name: "OverlayNotificationsStore",
            actionHandler: event => {
                if (!discord.channelNotifies) return false;
                log.overlay.push(event.message.id);
            }
        },
        {
            name: "NotificationStore",
            actionHandler: event => {
                if (!discord.channelNotifies || discord.gameFocused) return false;
                if (!discord.desktopNotifications) {
                    notifications.playNotificationSound("message1", 0.4);
                    return false;
                }
                notifications.showNotification("", "", "", {
                    notif_type: "MESSAGE_CREATE",
                    notif_user_id: event.message.author.id,
                    message_id: event.message.id,
                    channel_id: event.channelId
                }, {}).then(() => {});
            }
        }
    ];
    const handlers = {getOrderedActionHandlers: () => entries};

    const undo = [];
    const patch = (object, key, wrap) => {
        const original = object[key];
        object[key] = wrap(original);
        undo.push(() => { object[key] = original; });
    };

    global.BdApi = {
        Data: {load: () => saved, save: (_, __, value) => { log.saved = {...value}; }, recache() {}},
        Logger: {error() {}},
        UI: {showToast: text => log.toasts.push(text), buildSettingsPanel: panel => panel},
        Webpack: {
            getByKeys: () => modulesMissing ? undefined : notifications,
            getStore: name => name === "UserStore"
                ? {_dispatcher: {_actionHandlers: handlers}}
                : {getFocusedPID: () => discord.gameFocused ? 42 : null}
        },
        Patcher: {
            instead: (_, object, key, callback) => patch(object, key, original => function (...args) {
                return callback(this, args, original);
            }),
            after: (_, object, key, callback) => patch(object, key, original => function (...args) {
                const result = original.apply(this, args);
                return callback(this, args, result) ?? result;
            }),
            unpatchAll: () => undo.splice(0).reverse().forEach(restore => restore())
        }
    };

    const plugin = new NotificationCooldown();
    plugin.start();

    let id = 0;
    const send = (channelId = "A", author = "u1", extra = {}) => {
        const event = {type: "MESSAGE_CREATE", channelId, message: {id: `m${++id}`, author: {id: author}, ...extra}};
        for (const entry of handlers.getOrderedActionHandlers(event)) entry.actionHandler(event);
    };
    return {plugin, log, discord, send, notifications, handlers, entries};
}

const times = (count, action) => { for (let i = 0; i < count; i++) action(); };

test("uses the documented defaults", () => {
    const {plugin} = setup();
    assert.deepEqual(plugin.settings, {limit: 3, burst: 15, minutes: 3, source: "channel"});
});

test("shows the first messages of a burst and mutes the rest", () => {
    const {send, log} = setup({burst: 5});
    times(6, () => { send(); now += SECOND; });
    assert.deepEqual(log.shown, ["m1", "m2", "m3"]);
});

test("does not mute messages slower than the trigger window", () => {
    const {send, log} = setup({burst: 5});
    times(20, () => { send(); now += 3 * SECOND; });
    assert.equal(log.shown.length, 20);
});

test("treats the trigger window as inclusive", () => {
    const inside = setup({burst: 5});
    inside.send(); now += 2500; inside.send(); now += 2500; inside.send(); inside.send();
    assert.equal(inside.log.shown.length, 3);

    const outside = setup({burst: 5});
    outside.send(); now += 2500; outside.send(); now += 2501; outside.send(); now += 2600; outside.send();
    assert.equal(outside.log.shown.length, 4);
});

test("a window of 0 triggers at any speed", () => {
    const {send, log} = setup({burst: 0});
    times(6, () => { send(); now += MINUTE; });
    assert.equal(log.shown.length, 3);
});

test("every message restarts the timer", () => {
    const {send, log} = setup({burst: 5, minutes: 5});
    times(3, () => send());
    times(10, () => { now += 4 * MINUTE; send(); });
    assert.equal(log.shown.length, 3);
    now += 5 * MINUTE; send();
    assert.equal(log.shown.length, 4);
});

test("keeps sources apart by channel", () => {
    const {send, log} = setup();
    times(5, () => send("A"));
    times(2, () => send("B"));
    assert.equal(log.shown.length, 5);
});

test("can treat each person as a source", () => {
    const {send, log} = setup({source: "author"});
    times(5, () => send("A", "u1"));
    send("A", "u2");
    send("B", "u1");
    assert.deepEqual(log.shown, ["m1", "m2", "m3", "m6"]);
});

test("mutes sound-only notifications", () => {
    const {send, log, discord} = setup();
    discord.desktopNotifications = false;
    times(6, () => send());
    assert.equal(log.sounds.length, 3);
});

test("mutes the overlay but lets game invites through", () => {
    const {send, log, discord} = setup();
    discord.gameFocused = true;
    times(6, () => send());
    assert.equal(log.overlay.length, 3);
    send("A", "u1", {activity: {type: 1}});
    assert.equal(log.overlay.length, 4);

    discord.gameFocused = false;
    send();
    assert.equal(log.shown.length, 0, "still muted after leaving the game");
});

test("leaves unrelated sounds and notifications alone", () => {
    const {send, log, notifications} = setup();
    times(6, () => send());
    notifications.playNotificationSound("other");
    notifications.showNotification("", "", "", {notif_type: "ACTIVITY_START"}, {});
    assert.deepEqual(log.sounds, ["other"]);
    assert.equal(log.shown.at(-1), "ACTIVITY_START");
});

test("does not count messages Discord would not notify about", () => {
    const {send, log, discord} = setup();
    discord.channelNotifies = false;
    times(9, () => send());
    discord.channelNotifies = true;
    send();
    assert.equal(log.shown.length, 1);
});

test("a muted notification still returns a promise", () => {
    const {send, notifications} = setup({limit: 1});
    send();
    const info = {notif_type: "MESSAGE_CREATE", message_id: "x", channel_id: "A"};
    assert.ok(notifications.showNotification("", "", "", info, {}) instanceof Promise);
});

test("saves valid settings and ignores an empty field", () => {
    const {plugin, log} = setup();
    const {onChange} = plugin.getSettingsPanel();
    onChange(null, "limit", 2);
    onChange(null, "limit", NaN);
    onChange(null, "limit", 0);
    onChange(null, "minutes", "1");
    onChange(null, "burst", 0);
    onChange(null, "burst", NaN);
    assert.deepEqual(log.saved, {limit: 2, burst: 0, minutes: 1, source: "channel"});
});

test("restores Discord when stopped", () => {
    const {plugin, send, log, handlers, entries} = setup();
    times(5, () => send());
    plugin.stop();
    times(4, () => send());
    assert.equal(log.shown.length, 7);
    assert.equal(handlers.getOrderedActionHandlers(), entries);
});

test("warns instead of crashing when Discord internals are missing", () => {
    const {plugin, send, log} = setup(undefined, {modulesMissing: true});
    assert.equal(log.toasts.length, 1);
    send();
    plugin.stop();
});
