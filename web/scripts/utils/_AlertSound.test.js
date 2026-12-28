// synthetic: the backend playing a sound is not observable in a capture
import {describe, test, expect, beforeEach, afterEach, vi} from 'vitest';

const {registryDefault} = await vi.hoisted(() => import('./SettingsRegistry.js'));

vi.mock('./SettingsSync.js', () => ({
    default: {
        get: vi.fn(key => registryDefault(key)),
        getFloat: vi.fn(key => registryDefault(key)),
    },
}));

const {AlertSound, biteSound} = await import('./AlertSound.js');
const settingsSync = (await import('./SettingsSync.js')).default;

const stubFetch = (response) => {
    const fetchMock = vi.fn().mockResolvedValue(response);
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
};

const accepted = () => stubFetch({ok: true, status: 204});
const refused = (status) => stubFetch({ok: false, status});
const sent = (fetchMock, call = 0) => JSON.parse(fetchMock.mock.calls[call][1].body);

// The Android shell injects window.OpenRadarNative (see FullscreenButton.js);
// its Go audio player is a stub, so alerts there must play in the WebView.
const stubNativeBridge = () => {
    window.OpenRadarNative = {toggleFullscreen: vi.fn(() => false)};
};

const stubAudio = ({rejects = false} = {}) => {
    const instances = [];
    class FakeAudio {
        constructor(src) {
            this.src = src;
            this.volume = 1;
            this.play = vi.fn(() => rejects
                ? Promise.reject(new Error('NotAllowedError'))
                : Promise.resolve());
            instances.push(this);
        }
    }
    vi.stubGlobal('Audio', FakeAudio);
    return instances;
};

describe('AlertSound', () => {
    let toast;

    beforeEach(() => {
        delete window.OpenRadarNative;
        toast = {warning: vi.fn(), error: vi.fn(), info: vi.fn(), success: vi.fn()};
        window.toast = toast;
        window.logger = {debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn()};
        settingsSync.get.mockImplementation(key => registryDefault(key));
        settingsSync.getFloat.mockImplementation(key => registryDefault(key));
    });

    afterEach(() => {
        delete window.OpenRadarNative;
        vi.unstubAllGlobals();
    });

    // @verified 2026-08-23: playback lives in the Go process, which no window state can throttle.
    test('synthetic: an alert asks the backend to play', async () => {
        const fetchMock = accepted();
        const sound = new AlertSound();

        await sound.play();

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock.mock.calls[0][0]).toBe('/api/alert/play');
        expect(fetchMock.mock.calls[0][1].method).toBe('POST');
        expect(sent(fetchMock)).toEqual({file: 'player.wav', volume: 1});
    });

    test('@verified 2026-12-27: synthetic: a bite plays its own sound at its own volume, a threat keeps its own', async () => {
        const stored = {settingAlertSoundFile: 'brass.wav', settingAlertSoundVolume: 0.8, settingResourcesFishingBiteSoundFile: 'coin.wav', settingResourcesFishingBiteSoundVolume: 0.3};
        settingsSync.get.mockImplementation(key => stored[key]);
        settingsSync.getFloat.mockImplementation(key => stored[key]);
        const fetchMock = accepted();

        await biteSound.play();
        await biteSound.preview();
        await new AlertSound().play();

        expect([0, 1, 2].map(call => sent(fetchMock, call))).toEqual([
            {file: 'coin.wav', volume: 0.3}, {file: 'coin.wav', volume: 0.3}, {file: 'brass.wav', volume: 0.8},
        ]);
    });

    // @verified 2026-08-23: two threats are two alerts, the backend decides what to do with the overlap.
    test('synthetic: each trigger sends its own request', async () => {
        const fetchMock = accepted();
        const sound = new AlertSound();

        await sound.play();
        await sound.play();

        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    // @verified 2026-08-23: the level is read per alert, so a change applies without a reload. Zero
    // is silence, and it is a different control from the on/off toggle.
    test.each([0.25, 0])('synthetic: an alert sends the stored volume %s', async (volume) => {
        settingsSync.getFloat.mockReturnValue(volume);
        const fetchMock = accepted();
        const sound = new AlertSound();

        await sound.play();

        expect(sent(fetchMock).volume).toBe(volume);
    });

    // @verified 2026-08-23: a stale selection must fall back audibly, never to silence.
    test('synthetic: an unknown selection falls back to the default and warns', async () => {
        settingsSync.get.mockReturnValue('deleted.wav');
        const fetchMock = accepted();
        const sound = new AlertSound();

        await sound.play();

        expect(sent(fetchMock).file).toBe('player.wav');
        expect(window.logger.warn).toHaveBeenCalledWith(
            expect.anything(), 'AlertSoundMissing', expect.objectContaining({stored: 'deleted.wav'}));
    });

    // @verified 2026-08-23: above zero preview shows the player the level their alerts will use. At
    // zero that would show nothing, and a preview button that stays silent reads as broken.
    test.each([[0.4, 0.4], [0, 1]])('synthetic: preview at volume %s sends %s', async (stored, expected) => {
        settingsSync.getFloat.mockReturnValue(stored);
        const fetchMock = accepted();
        const sound = new AlertSound();

        await sound.preview();

        expect(sent(fetchMock).volume).toBe(expected);
    });

    // @verified 2026-12-15: on Android the Go player is a stub that always
    // answers 503, and the WebView is on the same phone as the server
    // (loopback only), so the alert must play locally and never ask the backend.
    test('synthetic: in the Android WebView an alert plays locally, not via the backend', async () => {
        stubNativeBridge();
        const instances = stubAudio();
        const fetchMock = accepted();
        const sound = new AlertSound();

        await sound.play();

        expect(fetchMock).not.toHaveBeenCalled();
        expect(instances).toHaveLength(1);
        expect(instances[0].src).toBe('/sounds/player.wav');
        expect(instances[0].volume).toBe(1);
        expect(instances[0].play).toHaveBeenCalledTimes(1);
        expect(window.logger.warn).not.toHaveBeenCalled();
        expect(toast.warning).not.toHaveBeenCalled();
    });

    // @verified 2026-12-15: local playback honours the selected file and the
    // stored volume; preview at stored zero still previews audibly at full volume.
    test('synthetic: in the Android WebView preview plays the selected file at full volume when stored is zero', async () => {
        stubNativeBridge();
        const instances = stubAudio();
        settingsSync.get.mockReturnValue('brass.wav');
        settingsSync.getFloat.mockReturnValue(0);
        accepted();
        const sound = new AlertSound();

        await sound.preview();

        expect(instances).toHaveLength(1);
        expect(instances[0].src).toBe('/sounds/brass.wav');
        expect(instances[0].volume).toBe(1);
        expect(instances[0].play).toHaveBeenCalledTimes(1);
    });

    // @verified 2026-12-15: a WebView-blocked local playback is still reported
    // once, instead of silently swallowing the threat alert.
    test('synthetic: in the Android WebView a blocked local playback raises the warning', async () => {
        stubNativeBridge();
        stubAudio({rejects: true});
        const fetchMock = accepted();
        const sound = new AlertSound();

        await sound.play();
        await sound.play();

        expect(fetchMock).not.toHaveBeenCalled();
        expect(window.logger.warn).toHaveBeenCalled();
        expect(toast.warning).toHaveBeenCalledTimes(1);
    });

    // @verified 2026-08-23: a machine with no audio device is the one failure the player cannot fix from here.
    test('synthetic: a backend without audio raises a persistent warning', async () => {
        refused(503);
        const sound = new AlertSound();

        await sound.play();

        expect(window.logger.warn).toHaveBeenCalled();
        expect(toast.warning).toHaveBeenCalledTimes(1);
        expect(toast.warning.mock.calls[0][1]).toBe(0);
    });

    // @verified 2026-08-23: the status is what separates a missing sound from a machine that cannot play.
    test('synthetic: a refused request records the status', async () => {
        refused(404);
        const sound = new AlertSound();

        await sound.play();

        expect(window.logger.warn).toHaveBeenCalledWith(
            expect.anything(), 'AlertSoundFailed', expect.objectContaining({status: 404}));
    });

    // @verified 2026-08-23: a radar that stopped answering must not swallow the alert silently.
    test('synthetic: an unreachable backend is reported', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Failed to fetch')));
        const sound = new AlertSound();

        await expect(sound.play()).resolves.toBeUndefined();

        expect(window.logger.warn).toHaveBeenCalled();
        expect(toast.warning).toHaveBeenCalledTimes(1);
    });

    // @verified 2026-08-09: a stream of hostiles cannot bury the screen in toasts.
    test('synthetic: repeated failures warn the user once', async () => {
        refused(503);
        const sound = new AlertSound();

        await sound.play();
        await sound.play();
        await sound.play();

        expect(toast.warning).toHaveBeenCalledTimes(1);
        expect(window.logger.warn).toHaveBeenCalledTimes(3);
    });

    // @verified 2026-08-09: a working alert stays silent in the interface, and a played attempt must
    // still be distinguishable in the log from one that never started.
    test('synthetic: a successful play warns about nothing and records a debug line', async () => {
        accepted();
        const sound = new AlertSound();

        await sound.play();

        expect(toast.warning).not.toHaveBeenCalled();
        expect(window.logger.warn).not.toHaveBeenCalled();
        expect(window.logger.debug).toHaveBeenCalledWith(
            expect.anything(), 'AlertSoundPlayed', expect.anything());
    });
});
