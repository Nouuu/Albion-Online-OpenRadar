import {CATEGORIES} from '../constants/LoggerConstants.js';
import settingsSync from './SettingsSync.js';
import {OperationCodes} from './OperationCodes.js';

const COALESCABLE_EVENTS = new Set([3, 6, 91]);
// Operation 0: Photon key exchange, the first response on every new server connection.
const CONNECTION_OPENED = 0;
const JOIN_WAIT_MS = 5000;

export class WebSocketEventQueue {
    constructor() {
        this.eventQueue = new Map();
        this.flushScheduled = false;
        this.flushCallback = null;
        this.rafId = null;  // Track RAF for cleanup
        this.joinTimer = null;
        this.onVisibilityChange = () => {
            if (this.eventQueue.size === 0) return;
            if (!document.hidden) {
                this.flush();
                return;
            }

            if (this.rafId !== null) {
                cancelAnimationFrame(this.rafId);
                this.rafId = null;
                this.flushScheduled = false;
            }
            // A hidden tab gets no animation frame: flush now instead of piling up.
            this.flush();
        };
        document.addEventListener('visibilitychange', this.onVisibilityChange);
    }

    get enableCoalescing() {
        return settingsSync.getBool('settingDebugWsCoalescing');
    }

    setFlushCallback(callback) {
        this.flushCallback = callback;
    }

    parseMessage(msg) {
        const dict = typeof msg.dictionary === 'string' ? JSON.parse(msg.dictionary) : msg.dictionary;
        return { code: msg.code, params: dict.parameters };
    }

    queueRawMessage(rawData) {
        try {
            const data = JSON.parse(rawData);
            if (data.type === 'zoneTrail') {
                this.deliver('zoneTrail', data.messages.map(this.parseMessage));
                return;
            }
            const messages = data.type === 'batch' ? data.messages : [data];

            for (const msg of messages) {
                const { code, params } = this.parseMessage(msg);
                this.queueEventInternal(code, params);
            }
        } catch (e) {
            window.logger?.warn(CATEGORIES.NETWORK, 'MalformedWSMessage', {error: e?.message});
        }
    }

    queueEventInternal(messageType, params) {
        if (messageType !== 'event') {
            const operation = messageType === 'response' ? params[253] : null;
            if (operation === CONNECTION_OPENED) this.holdUntilJoin();
            this.deliver(messageType, params);
            if (operation === OperationCodes.Join) this.release();
            return;
        }

        const eventCode = params[252];
        const entityId = params[0];

        const queueKey = this.enableCoalescing && COALESCABLE_EVENTS.has(eventCode)
            ? `${eventCode}-${entityId}`
            : params;

        this.eventQueue.set(queueKey, { messageType, params });
        this.scheduleFlush();
    }

    // One message the handlers cannot read must not stop the ones after it
    deliver(messageType, params) {
        try {
            this.flushCallback?.(messageType, params);
        } catch (error) {
            window.logger?.error(CATEGORIES.NETWORK, 'MessageHandlerFailed', {
                messageType, code: params[252] ?? params[253], error: error?.message
            });
        }
    }

    holdUntilJoin() {
        this.release();
        this.joinTimer = setTimeout(() => this.release(), JOIN_WAIT_MS);
    }

    release() {
        clearTimeout(this.joinTimer);
        this.joinTimer = null;
        this.flush();
    }

    scheduleFlush() {
        // A hidden tab gets no animation frame: flush now instead of piling up.
        if (document.hidden) return this.flush();
        if (this.flushScheduled) return;
        this.flushScheduled = true;
        this.rafId = requestAnimationFrame(() => this.flush());
    }

    flush() {
        if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        this.flushScheduled = false;
        if (this.joinTimer !== null || this.eventQueue.size === 0) return;

        // Guard: Don't flush if callback was cleared (destroyed)
        if (!this.flushCallback) return;

        const events = [...this.eventQueue.values()];
        this.eventQueue.clear();
        for (const {messageType, params} of events) this.deliver(messageType, params);
    }

    destroy() {
        document.removeEventListener('visibilitychange', this.onVisibilityChange);
        // Cancel pending frame first
        if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        this.flushScheduled = false;
        clearTimeout(this.joinTimer);
        this.joinTimer = null;

        this.eventQueue.clear();
        this.flushCallback = null;
    }
}

let instance = null;

export function getEventQueue() {
    if (!instance) instance = new WebSocketEventQueue();
    return instance;
}

export function destroyEventQueue() {
    if (instance) {
        instance.destroy();
        instance = null;
    }
}