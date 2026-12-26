import {escapeHTML} from './escapeHTML.js';

class ToastManager {
    constructor() {
        this.container = null;
        this.defaultDuration = 3000;
        this.init();
    }

    init() {
        if (!this.container) {
            this.container = document.createElement('div');
            this.container.id = 'toast-container';
            this.container.className = 'fixed bottom-s13 right-s13 z-50 flex flex-col gap-s8 pointer-events-none';
            document.body.appendChild(this.container);
        }
    }

    show(message, type = 'info', duration = this.defaultDuration) {
        const toast = document.createElement('div');

        const baseClasses = 'pointer-events-auto flex items-center gap-s13 px-s21 py-s13 rounded-lg border shadow-lg backdrop-blur-sm transform transition-all duration-200 translate-x-full opacity-0';

        const typeStyles = {
            success: 'bg-success/10 border-success/20 text-success',
            error: 'bg-error/10 border-error/20 text-error',
            warning: 'bg-warning/10 border-warning/20 text-warning',
            info: 'bg-primary/10 border-primary/20 text-primary'
        };

        const icons = {
            success: 'check-circle',
            error: 'x-circle',
            warning: 'alert-triangle',
            info: 'info'
        };

        toast.className = `${baseClasses} ${typeStyles[type] || typeStyles.info}`;
        toast.innerHTML = `
            <i data-lucide="${icons[type] || icons.info}" class="w-5 h-5 flex-shrink-0"></i>
            <span class="text-body">${escapeHTML(message)}</span>
            <button aria-label="Dismiss" class="ml-s8 p-s5 rounded hover:bg-white/10 transition-colors">
                <i data-lucide="x" class="w-4 h-4"></i>
            </button>
        `;

        toast.querySelector('button').addEventListener('click', () => this.dismiss(toast));
        this.container.appendChild(toast);

        if (window.lucide) window.lucide.createIcons({ nodes: [toast] });

        requestAnimationFrame(() => {
            toast.classList.remove('translate-x-full', 'opacity-0');
            toast.classList.add('translate-x-0', 'opacity-100');
        });

        if (duration > 0) setTimeout(() => this.dismiss(toast), duration);
    }

    dismiss(toast) {
        toast.classList.remove('translate-x-0', 'opacity-100');
        toast.classList.add('translate-x-full', 'opacity-0');
        setTimeout(() => toast.remove(), 200);
    }

    success(message, duration) { return this.show(message, 'success', duration); }
    error(message, duration) { return this.show(message, 'error', duration); }
    warning(message, duration) { return this.show(message, 'warning', duration); }
}

window.toast = new ToastManager();
