const BADGES = {
    wifi: '🛜', ethernet: '🔌', exitlag: '🚀', vpn: '🔒', virtual: '🧪', other: '•',
};
const BADGE_LABEL = {
    wifi: 'WiFi', ethernet: 'Ethernet', exitlag: 'ExitLag', vpn: 'VPN', virtual: 'Virtual', other: 'Other',
};

export class NetworkSettingsHandler {
    constructor(container) {
        this.container = container;
        this.interfaces = [];
        this.state = null;
        this.pendingSelection = null;
        this.shown = null;
    }

    async load(preservePending = false) {
        const [ifacesRes, stateRes] = await Promise.all([
            fetch('/api/network/interfaces'),
            fetch('/api/network/state'),
        ]);
        if (!ifacesRes.ok || !stateRes.ok) {
            this.shown = null;
            this.container.innerHTML = `<div class="setting-callout bg-error/10">Failed to load network configuration.</div>`;
            return;
        }
        this.interfaces = await ifacesRes.json();
        this.state = await stateRes.json();
        const loaded = JSON.stringify([this.interfaces, this.state]);
        if (preservePending && loaded === this.shown) return;
        this.shown = loaded;
        if (!preservePending) this.pendingSelection = null;
        this.render();
    }

    isLocked() {
        return this.container.hasAttribute('data-locked');
    }

    render() {
        const locked = this.isLocked();
        const activeNames = new Set((this.state?.captureInterfaces ?? []).map(c => c.name));
        const checkedNames = this.pendingSelection ?? activeNames;
        const banner = this.renderBanner();
        const rows = this.interfaces.map(i => this.renderRow(i, checkedNames.has(i.name), locked)).join('');
        const lan = (this.state?.lanAddresses ?? []).map(a => {
            const safe = escapeHTML(a);
            return `<li><a data-lan-url href="http://${safe}:5001/" target="_blank" rel="noopener noreferrer" class="link link-primary break-all">http://${safe}:5001/</a></li>`;
        }).join('');
        this.container.innerHTML = `
            <div class="setting-list">${banner}${this.renderExitLagNotice()}</div>
            <h3>Capture interfaces</h3>
            <p class="setting-note mt-0 mb-s8">Captured packets are merged across all checked interfaces. Tick at least one to start capture.</p>
            <div class="setting-list">${rows}</div>
            <div class="mt-s13 flex flex-wrap items-center gap-s8">
                <button type="button" class="btn btn-sm text-note" data-action="refresh"${locked ? ' disabled' : ''}>Refresh list</button>
                <button type="button" class="btn btn-sm btn-primary text-note" data-action="apply" disabled>Apply changes</button>
                ${locked ? '<span class="text-note text-base-content/70">Only the PC running the radar can change this.</span>' : ''}
            </div>
            <h3>LAN access</h3>
            <p class="setting-note mt-0">Reachable from devices on the same local network. Independent of the capture interfaces above.</p>
            <ul class="mt-s8 list-disc pl-s21">${lan || '<li class="text-base-content/70">No LAN address detected.</li>'}</ul>
        `;
        this.bindEvents();
        this.updateApplyState();
    }

    renderExitLagNotice() {
        return `
            <div class="setting-callout" data-exitlag-notice>
                <p>
                    <strong>Using ExitLag?</strong>
                    Open ExitLag &rarr; Settings &rarr; Advanced Options &rarr; Redirection method and select NDIS (legacy).
                    The default WFP mode hides Albion's traffic from packet capture; the radar will see no packets.
                </p>
            </div>
        `;
    }

    renderBanner() {
        if (this.state?.status === 'awaiting_interfaces') {
            return `<div class="setting-callout bg-warning/10">⚠ Capture not running. Pick at least one interface below to start.</div>`;
        }
        const n = (this.state?.captureInterfaces ?? []).length;
        return `<div class="setting-callout bg-success/10">✓ Capturing on ${n} interface${n > 1 ? 's' : ''}.</div>`;
    }

    renderRow(iface, checked, locked) {
        const badge = BADGES[iface.category] ?? BADGES.other;
        const label = BADGE_LABEL[iface.category] ?? BADGE_LABEL.other;
        const unavail = iface.isAvailable ? '' : ' <span class="text-base-content/70">(unavailable)</span>';
        return `
            <label class="setting-item flex-wrap" data-iface="${escapeHTML(iface.name)}">
                <input type="checkbox" class="checkbox checkbox-primary checkbox-xs" ${checked ? 'checked' : ''} ${iface.isAvailable && !locked ? '' : 'disabled'}>
                <span class="setting-tag border-base-content/40 text-base-content">${badge} ${label}</span>
                <span class="min-w-40 flex-1 wrap-anywhere">${escapeHTML(iface.description || iface.name)}${unavail}</span>
                <span class="text-note whitespace-nowrap text-base-content/70">${escapeHTML(iface.address || '')}</span>
            </label>
        `;
    }

    bindEvents() {
        for (const cb of this.container.querySelectorAll('[data-iface] input')) {
            cb.addEventListener('change', () => this.updateApplyState());
        }
        const applyBtn = this.container.querySelector('[data-action="apply"]');
        applyBtn?.addEventListener('click', () => this.apply());
        const refreshBtn = this.container.querySelector('[data-action="refresh"]');
        refreshBtn?.addEventListener('click', () => this.refresh());
    }

    updateApplyState() {
        const selected = [...this.selectedNames()].sort();
        const current = (this.state?.captureInterfaces ?? []).map(c => c.name).sort();
        const same = selected.length === current.length && selected.every((n, i) => n === current[i]);
        this.pendingSelection = same ? null : new Set(selected);
        const btn = this.container.querySelector('[data-action="apply"]');
        if (btn) btn.disabled = same || this.isLocked();
    }

    selectedNames() {
        return [...this.container.querySelectorAll('[data-iface] input:checked')]
            .map(cb => cb.closest('[data-iface]').dataset.iface);
    }

    async apply() {
        const btn = this.container.querySelector('[data-action="apply"]');
        if (btn?.disabled) return;
        if (btn) btn.disabled = true;
        try {
            const names = this.selectedNames();
            const res = await fetch('/api/network/interfaces', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({names}),
            });
            if (!res.ok) {
                const txt = await res.text();
                window.toast?.error?.(`Apply failed: ${txt}`);
                await this.load();
                return;
            }
            window.toast?.success?.('Capture interfaces updated.');
            await this.load();
        } catch (err) {
            window.toast?.error?.(`Network error: ${err.message ?? err}`);
            if (btn) btn.disabled = false;
        }
    }

    async refresh() {
        try {
            const r = await fetch('/api/network/refresh', {method: 'POST'});
            if (!r.ok) {
                window.toast?.error?.('Refresh failed.');
                return;
            }
            await this.load();
        } catch (err) {
            window.toast?.error?.(`Refresh error: ${err.message ?? err}`);
        }
    }
}

function escapeHTML(s) {
    return String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
}
