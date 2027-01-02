import * as EventRouter from '../core/EventRouter.js';
import {normalizeParams} from './loader.js';

export function receive({kind, parameters}, clearHandlers) {
    const received = normalizeParams(parameters);
    if (kind === 'request') EventRouter.onRequest(received);
    if (kind === 'response') EventRouter.onResponse(received, clearHandlers);
    if (kind === 'event') EventRouter.onEvent(received);
}
