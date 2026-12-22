'use strict';

/**
 * Copy of the chat kept in this browser tab, to show it again after a page reload (also done on reconnection).
 * It is bound to the running call (server-side session id), and the browser deletes it when the tab is closed.
 * Reloading while alone ends the call on the server: a reload or reconnection brings the chat back also in that case.
 */
class ChatHistory {
    static PREFIX = 'CHAT_HISTORY:';
    static MAX_MESSAGES = 200;

    constructor(roomId, peerName, sessionId) {
        this.key = ChatHistory.PREFIX + JSON.stringify([roomId, peerName]);
        this.sessionId = sessionId;
    }

    // The reconnection opens the join url: for the browser it's not a page reload
    keepForReconnection() {
        try {
            const history = JSON.parse(sessionStorage.getItem(this.key));
            if (history) sessionStorage.setItem(this.key, JSON.stringify({ ...history, reconnecting: true }));
        } catch (err) {
            console.warn('Chat history not available', err);
        }
    }

    static isPageReload() {
        return performance.getEntriesByType?.('navigation')[0]?.type === 'reload';
    }

    load() {
        try {
            const history = JSON.parse(sessionStorage.getItem(this.key));
            if (!history) return [];
            const isSameCall = !!this.sessionId && history.sessionId === this.sessionId;
            const isBack = history.reconnecting === true || ChatHistory.isPageReload();
            if ((isSameCall || isBack) && Array.isArray(history.messages)) {
                return history.messages.filter((m) => typeof m?.msg === 'string' && Number.isFinite(m.ts));
            }
            sessionStorage.removeItem(this.key); // Another call in the same room
        } catch (err) {
            console.warn('Chat history not available', err);
        }
        return [];
    }

    save(messages) {
        if (!this.sessionId) return;
        let recent = messages.slice(-ChatHistory.MAX_MESSAGES);
        while (recent.length) {
            try {
                sessionStorage.setItem(this.key, JSON.stringify({ sessionId: this.sessionId, messages: recent }));
                return;
            } catch (err) {
                // Storage full: keep the newest half
                recent = recent.slice(Math.ceil(recent.length / 2));
            }
        }
        try {
            sessionStorage.removeItem(this.key);
        } catch (err) {
            console.warn('Chat history not available', err);
        }
    }
}
