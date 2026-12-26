// synthetic: inline mock fetch responses
import {describe, test, expect, beforeEach, vi, afterEach} from 'vitest';

const {NetworkSettingsHandler} = await import('./NetworkSettingsHandler.js');

describe('NetworkSettingsHandler', () => {
    let container;

    beforeEach(() => {
        document.body.innerHTML = '<div id="network-section"></div>';
        container = document.getElementById('network-section');
        globalThis.fetch = vi.fn();
    });

    afterEach(() => {
        document.body.innerHTML = '';
        vi.restoreAllMocks();
    });

    test('renders ExitLag NDIS notice card', async () => {
        globalThis.fetch
            .mockResolvedValueOnce({ok: true, json: async () => []})
            .mockResolvedValueOnce({ok: true, json: async () => ({captureInterfaces: [], lanAddresses: [], status: 'awaiting_interfaces'})});

        const h = new NetworkSettingsHandler(container);
        await h.load();

        const notice = container.querySelector('[data-exitlag-notice]');
        expect(notice).toBeTruthy();
        expect(notice.textContent).toMatch(/ExitLag/);
        expect(notice.textContent).toMatch(/NDIS/);
        expect(notice.textContent).toMatch(/legacy/i);
    });

    test('renders one row per interface with badge and current selection', async () => {
        globalThis.fetch
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ([
                    {name: 'a', description: 'Wi-Fi', address: '192.168.1.1', category: 'wifi', isPersisted: true, isAvailable: true},
                    {name: 'b', description: 'TAP-Windows', address: '10.8.0.1', category: 'vpn', isPersisted: false, isAvailable: true},
                ]),
            })
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({captureInterfaces: [{name: 'a'}], lanAddresses: ['192.168.1.5'], status: 'running'}),
            });

        const h = new NetworkSettingsHandler(container);
        await h.load();

        const rows = container.querySelectorAll('[data-iface]');
        expect(rows.length).toBe(2);

        const wifiRow = container.querySelector('[data-iface="a"]');
        expect(wifiRow.textContent).toContain('Wi-Fi');
        expect(wifiRow.querySelector('input[type="checkbox"]').checked).toBe(true);

        const vpnRow = container.querySelector('[data-iface="b"]');
        expect(vpnRow.querySelector('input[type="checkbox"]').checked).toBe(false);
    });

    test('@verified 2026-12-26: a row reads as its kind in plain words, its name, then its address', async () => {
        const kinds = ['wifi', 'ethernet', 'exitlag', 'vpn', 'virtual', 'other', 'unheard of'];
        globalThis.fetch
            .mockResolvedValueOnce({ok: true, json: async () => kinds.map(category => ({name: category, description: 'Card', address: '10.0.0.1', category, isAvailable: true}))})
            .mockResolvedValueOnce({ok: true, json: async () => ({captureInterfaces: [], lanAddresses: [], status: 'running'})});

        await new NetworkSettingsHandler(container).load();

        const rows = [...container.querySelectorAll('[data-iface]')].map(row => [...row.querySelectorAll('span')].map(el => el.textContent.trim()));
        expect(rows).toEqual(['WiFi', 'Ethernet', 'ExitLag', 'VPN', 'Virtual', 'Other', 'Other'].map(kind => [kind, 'Card', '10.0.0.1']));
    });

    test('apply submits selected names to backend and refetches state', async () => {
        globalThis.fetch
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ([
                    {name: 'a', description: 'Wi-Fi', address: '1', category: 'wifi', isPersisted: true, isAvailable: true},
                    {name: 'b', description: 'Eth', address: '2', category: 'ethernet', isPersisted: false, isAvailable: true},
                ]),
            })
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({captureInterfaces: [{name: 'a'}], lanAddresses: [], status: 'running'}),
            })
            .mockResolvedValueOnce({ok: true, json: async () => ({status: 'ok'})})
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ([
                    {name: 'a', description: 'Wi-Fi', address: '1', category: 'wifi', isPersisted: true, isAvailable: true},
                    {name: 'b', description: 'Eth', address: '2', category: 'ethernet', isPersisted: true, isAvailable: true},
                ]),
            })
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({captureInterfaces: [{name: 'a'}, {name: 'b'}], lanAddresses: [], status: 'running'}),
            });

        const h = new NetworkSettingsHandler(container);
        await h.load();

        container.querySelector('[data-iface="b"] input').click();
        await h.apply();

        const post = globalThis.fetch.mock.calls.find(c => c[0] === '/api/network/interfaces' && c[1]?.method === 'POST');
        expect(post).toBeDefined();
        const body = JSON.parse(post[1].body);
        expect(body.names.sort()).toEqual(['a', 'b']);
    });

    test('renders LAN addresses as clickable URLs', async () => {
        globalThis.fetch
            .mockResolvedValueOnce({ok: true, json: async () => []})
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({captureInterfaces: [], lanAddresses: ['192.168.1.5', '10.0.0.3'], status: 'awaiting_interfaces'}),
            });

        const h = new NetworkSettingsHandler(container);
        await h.load();

        const links = container.querySelectorAll('[data-lan-url]');
        expect(links.length).toBe(2);
        expect(links[0].href).toContain('192.168.1.5');
        expect(links[1].href).toContain('10.0.0.3');
    });

    test('rows, action buttons and LAN links wrap instead of widening a narrow page', async () => {
        globalThis.fetch
            .mockResolvedValueOnce({ok: true, json: async () => ([
                {name: 'a', description: 'Intel(R) I211 Gigabit Network Connection', address: '192.168.1.37', category: 'ethernet', isPersisted: true, isAvailable: true},
            ])})
            .mockResolvedValueOnce({ok: true, json: async () => ({captureInterfaces: [{name: 'a'}], lanAddresses: ['192.168.1.37'], status: 'running'})});

        const h = new NetworkSettingsHandler(container);
        await h.load();

        expect(container.querySelector('[data-iface="a"]').classList.contains('flex-wrap')).toBe(true);
        expect(container.querySelector('[data-action="refresh"]').parentElement.classList.contains('flex-wrap')).toBe(true);
        expect(container.querySelector('[data-lan-url]').classList.contains('break-all')).toBe(true);
    });

    test('each row is a checkbox tile whose address stays on the line while the name wraps in place', async () => {
        globalThis.fetch
            .mockResolvedValueOnce({ok: true, json: async () => ([
                {name: 'a', description: 'Intel(R) I211 Gigabit Network Connection', address: '192.168.1.37', category: 'ethernet', isPersisted: true, isAvailable: true},
            ])})
            .mockResolvedValueOnce({ok: true, json: async () => ({captureInterfaces: [{name: 'a'}], lanAddresses: [], status: 'running'})});

        const h = new NetworkSettingsHandler(container);
        await h.load();

        const row = container.querySelector('[data-iface="a"]');
        const [box, , name, address] = row.children;
        expect([row.tagName, row.classList.contains('setting-item')]).toEqual(['LABEL', true]);
        expect([...box.classList].sort()).toEqual(['checkbox', 'checkbox-primary', 'checkbox-xs']);
        expect(name.classList.contains('flex-1')).toBe(true);
        expect(address.classList.contains('whitespace-nowrap')).toBe(true);
    });

    test('shows awaiting banner when capture is not running', async () => {
        globalThis.fetch
            .mockResolvedValueOnce({ok: true, json: async () => []})
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({captureInterfaces: [], lanAddresses: [], status: 'awaiting_interfaces'}),
            });

        const h = new NetworkSettingsHandler(container);
        await h.load();

        expect(container.textContent).toContain('Capture not running');
    });

    test('shows success banner when capturing on N interfaces', async () => {
        globalThis.fetch
            .mockResolvedValueOnce({ok: true, json: async () => []})
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({captureInterfaces: [{name: 'a'}, {name: 'b'}], lanAddresses: [], status: 'running'}),
            });

        const h = new NetworkSettingsHandler(container);
        await h.load();

        expect(container.textContent).toMatch(/Capturing on 2 interface/i);
    });

    test('apply enables when current is non-empty and user clears selection', async () => {
        globalThis.fetch
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ([
                    {name: 'a', description: 'Wi-Fi', address: '1', category: 'wifi', isPersisted: true, isAvailable: true},
                ]),
            })
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({captureInterfaces: [{name: 'a'}], lanAddresses: [], status: 'running'}),
            });

        const h = new NetworkSettingsHandler(container);
        await h.load();

        let btn = container.querySelector('[data-action="apply"]');
        expect(btn.disabled).toBe(true);

        container.querySelector('[data-iface="a"] input').click();
        btn = container.querySelector('[data-action="apply"]');
        expect(btn.disabled).toBe(false);
    });

    test('apply shows error toast on backend 400 then reloads to the server truth', async () => {
        globalThis.fetch
            .mockResolvedValueOnce({ok: true, json: async () => [
                {name: 'a', description: 'Wi-Fi', address: '1', category: 'wifi', isPersisted: false, isAvailable: true},
            ]})
            .mockResolvedValueOnce({ok: true, json: async () => ({captureInterfaces: [], lanAddresses: [], status: 'awaiting_interfaces'})})
            .mockResolvedValueOnce({ok: false, status: 400, text: async () => 'unknown interface names: [zzz]'})
            .mockResolvedValueOnce({ok: true, json: async () => [
                {name: 'a', description: 'Wi-Fi', address: '1', category: 'wifi', isPersisted: false, isAvailable: true},
            ]})
            .mockResolvedValueOnce({ok: true, json: async () => ({captureInterfaces: [], lanAddresses: [], status: 'awaiting_interfaces'})});

        const errorToast = vi.fn();
        window.toast = {error: errorToast, success: vi.fn()};

        const h = new NetworkSettingsHandler(container);
        await h.load();
        container.querySelector('[data-iface="a"] input').click();
        await h.apply();

        expect(errorToast).toHaveBeenCalledWith(expect.stringContaining('unknown interface names'));
        expect(globalThis.fetch).toHaveBeenCalledTimes(5);
        expect(container.querySelector('[data-iface="a"] input').checked).toBe(false);
        expect(container.querySelector('[data-action="apply"]').disabled).toBe(true);
    });

    test('apply handles network failure (fetch throws)', async () => {
        globalThis.fetch
            .mockResolvedValueOnce({ok: true, json: async () => [
                {name: 'a', description: 'Wi-Fi', address: '1', category: 'wifi', isPersisted: false, isAvailable: true},
            ]})
            .mockResolvedValueOnce({ok: true, json: async () => ({captureInterfaces: [], lanAddresses: [], status: 'awaiting_interfaces'})})
            .mockRejectedValueOnce(new Error('connection refused'));

        const errorToast = vi.fn();
        window.toast = {error: errorToast, success: vi.fn()};

        const h = new NetworkSettingsHandler(container);
        await h.load();
        container.querySelector('[data-iface="a"] input').click();
        await h.apply();

        expect(errorToast).toHaveBeenCalledWith(expect.stringContaining('connection refused'));
    });

    test('refresh refetches both endpoints', async () => {
        globalThis.fetch
            .mockResolvedValueOnce({ok: true, json: async () => []})
            .mockResolvedValueOnce({ok: true, json: async () => ({captureInterfaces: [], lanAddresses: [], status: 'awaiting_interfaces'})})
            .mockResolvedValueOnce({ok: true, json: async () => null})
            .mockResolvedValueOnce({ok: true, json: async () => [
                {name: 'new', description: 'Brand new iface', address: '10.0.0.99', category: 'ethernet', isPersisted: false, isAvailable: true},
            ]})
            .mockResolvedValueOnce({ok: true, json: async () => ({captureInterfaces: [], lanAddresses: ['10.0.0.99'], status: 'awaiting_interfaces'})});

        const h = new NetworkSettingsHandler(container);
        await h.load();
        await h.refresh();

        const rows = container.querySelectorAll('[data-iface]');
        expect(rows.length).toBe(1);
        expect(container.querySelector('[data-iface="new"]')).toBeTruthy();
    });

    test('locked network section disables controls and shows the reason, on load and on a later render', async () => {
        container.setAttribute('data-locked', '');
        globalThis.fetch
            .mockResolvedValueOnce({ok: true, json: async () => ([
                {name: 'a', description: 'Wi-Fi', address: '1', category: 'wifi', isPersisted: true, isAvailable: true},
            ])})
            .mockResolvedValueOnce({ok: true, json: async () => ({captureInterfaces: [{name: 'a'}], lanAddresses: [], status: 'running'})})
            .mockResolvedValueOnce({ok: true, json: async () => ([
                {name: 'a', description: 'Wi-Fi', address: '1', category: 'wifi', isPersisted: true, isAvailable: true},
            ])})
            .mockResolvedValueOnce({ok: true, json: async () => ({captureInterfaces: [{name: 'a'}], lanAddresses: [], status: 'running'})});

        const h = new NetworkSettingsHandler(container);
        await h.load();

        expect(container.querySelector('[data-iface="a"] input').disabled).toBe(true);
        expect(container.querySelector('[data-action="refresh"]').disabled).toBe(true);
        expect(container.querySelector('[data-action="apply"]').disabled).toBe(true);
        expect(container.textContent).toContain('Only the PC running the radar can change this.');

        await h.load();

        expect(container.querySelector('[data-iface="a"] input').disabled).toBe(true);
        expect(container.querySelector('[data-action="refresh"]').disabled).toBe(true);
        expect(container.querySelector('[data-action="apply"]').disabled).toBe(true);
        expect(container.textContent).toContain('Only the PC running the radar can change this.');
    });

    test('a poll reload keeps a checkbox the user ticked but has not applied', async () => {
        globalThis.fetch
            .mockResolvedValueOnce({ok: true, json: async () => ([
                {name: 'a', description: 'Wi-Fi', address: '1', category: 'wifi', isPersisted: true, isAvailable: true},
                {name: 'b', description: 'Eth', address: '2', category: 'ethernet', isPersisted: true, isAvailable: true},
            ])})
            .mockResolvedValueOnce({ok: true, json: async () => ({captureInterfaces: [{name: 'a'}], lanAddresses: [], status: 'running'})})
            .mockResolvedValueOnce({ok: true, json: async () => ([
                {name: 'a', description: 'Wi-Fi', address: '1', category: 'wifi', isPersisted: true, isAvailable: true},
                {name: 'b', description: 'Eth', address: '2', category: 'ethernet', isPersisted: true, isAvailable: true},
            ])})
            .mockResolvedValueOnce({ok: true, json: async () => ({captureInterfaces: [{name: 'a'}], lanAddresses: [], status: 'running'})});

        const h = new NetworkSettingsHandler(container);
        await h.load();

        container.querySelector('[data-iface="b"] input').click();
        expect(container.querySelector('[data-action="apply"]').disabled).toBe(false);

        await h.load(true);

        expect(container.querySelector('[data-iface="a"] input').checked).toBe(true);
        expect(container.querySelector('[data-iface="b"] input').checked).toBe(true);
        expect(container.querySelector('[data-action="apply"]').disabled).toBe(false);
    });

    test('@verified 2026-12-26: a poll that brings nothing new leaves the section alone, so the keyboard focus stays', async () => {
        const answer = (addresses = []) => {
            globalThis.fetch
                .mockResolvedValueOnce({ok: true, json: async () => ([{name: 'a', description: 'Wi-Fi', address: '1', category: 'wifi', isPersisted: true, isAvailable: true}])})
                .mockResolvedValueOnce({ok: true, json: async () => ({captureInterfaces: [{name: 'a'}], lanAddresses: addresses, status: 'running'})});
        };
        const h = new NetworkSettingsHandler(container);
        answer();
        await h.load();
        const box = container.querySelector('[data-iface="a"] input');
        box.focus();

        answer();
        await h.load(true);
        expect(document.activeElement).toBe(box);

        answer(['192.168.1.5']);
        await h.load(true);
        expect(container.querySelectorAll('[data-lan-url]')).toHaveLength(1);

        globalThis.fetch.mockResolvedValueOnce({ok: false}).mockResolvedValueOnce({ok: false});
        await h.load(true);
        expect(container.textContent).toContain('Failed to load network configuration.');
        answer(['192.168.1.5']);
        await h.load(true);
        expect(container.querySelectorAll('[data-iface]')).toHaveLength(1);
    });

    test('a plain reload drops an unapplied tick and reflects the server truth', async () => {
        globalThis.fetch
            .mockResolvedValueOnce({ok: true, json: async () => ([
                {name: 'a', description: 'Wi-Fi', address: '1', category: 'wifi', isPersisted: true, isAvailable: true},
                {name: 'b', description: 'Eth', address: '2', category: 'ethernet', isPersisted: true, isAvailable: true},
            ])})
            .mockResolvedValueOnce({ok: true, json: async () => ({captureInterfaces: [{name: 'a'}], lanAddresses: [], status: 'running'})})
            .mockResolvedValueOnce({ok: true, json: async () => ([
                {name: 'a', description: 'Wi-Fi', address: '1', category: 'wifi', isPersisted: true, isAvailable: true},
                {name: 'b', description: 'Eth', address: '2', category: 'ethernet', isPersisted: true, isAvailable: true},
            ])})
            .mockResolvedValueOnce({ok: true, json: async () => ({captureInterfaces: [{name: 'a'}], lanAddresses: [], status: 'running'})});

        const h = new NetworkSettingsHandler(container);
        await h.load();

        container.querySelector('[data-iface="b"] input').click();
        await h.load();

        expect(container.querySelector('[data-iface="a"] input').checked).toBe(true);
        expect(container.querySelector('[data-iface="b"] input').checked).toBe(false);
        expect(container.querySelector('[data-action="apply"]').disabled).toBe(true);
    });

    test('escapes html in interface description', async () => {
        globalThis.fetch
            .mockResolvedValueOnce({ok: true, json: async () => [
                {name: 'evil', description: '<script>alert(1)</script>', address: '<img>', category: 'wifi', isPersisted: false, isAvailable: true},
            ]})
            .mockResolvedValueOnce({ok: true, json: async () => ({captureInterfaces: [], lanAddresses: [], status: 'awaiting_interfaces'})});

        const h = new NetworkSettingsHandler(container);
        await h.load();

        expect(container.innerHTML).not.toContain('<script>alert(1)</script>');
        expect(container.innerHTML).not.toContain('<img>');
        expect(container.textContent).toContain('alert(1)');
    });
});
