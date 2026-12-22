'use strict';

/**
 * Public chat messages written while nobody else is in the room.
 * They are kept in this browser, per room and author, so they survive a page reload
 * and can be delivered to each person who joins later.
 */
class WaitingMessages {
    static PREFIX = 'CHAT_WAITING:';
    static MAX_AGE = 24 * 60 * 60 * 1000;

    constructor(roomId, peerName) {
        // The author is part of the key: tabs of the same browser can be different participants
        this.key = WaitingMessages.PREFIX + JSON.stringify([roomId, peerName]);
        WaitingMessages.removeExpired();
        this.messages = WaitingMessages.read(this.key);
    }

    static read(key) {
        try {
            const messages = JSON.parse(localStorage.getItem(key));
            if (!Array.isArray(messages)) return [];
            return messages.filter(
                (m) =>
                    typeof m?.id === 'string' &&
                    typeof m.msg === 'string' &&
                    Number.isFinite(m.createdAt) &&
                    Date.now() - m.createdAt < WaitingMessages.MAX_AGE
            );
        } catch (err) {
            return [];
        }
    }

    static write(key, messages) {
        try {
            messages.length ? localStorage.setItem(key, JSON.stringify(messages)) : localStorage.removeItem(key);
        } catch (err) {
            console.warn('Waiting chat messages not saved, kept until the page is closed', err);
        }
    }

    static removeExpired() {
        try {
            Object.keys(localStorage)
                .filter((key) => key.startsWith(WaitingMessages.PREFIX))
                .forEach((key) => WaitingMessages.write(key, WaitingMessages.read(key)));
        } catch (err) {
            console.warn('Waiting chat messages cleanup failed', err);
        }
    }

    save() {
        WaitingMessages.write(this.key, this.messages);
    }

    list() {
        return [...this.messages];
    }

    get(id) {
        return this.messages.find((m) => m.id === id);
    }

    add(msg, raw) {
        const createdAt = Date.now();
        const id = `${createdAt}-${Math.random().toString(36).slice(2, 12)}`;
        const message = { id, msg, raw, createdAt, delivered: false };
        this.messages.push(message);
        this.save();
        return message;
    }

    update(id, changes) {
        const message = this.get(id);
        if (!message) return;
        Object.assign(message, changes);
        this.save();
    }

    remove(id) {
        if (!this.get(id)) return;
        this.messages = this.messages.filter((m) => m.id !== id);
        this.save();
    }

    clear() {
        this.messages = [];
        this.save();
    }
}
