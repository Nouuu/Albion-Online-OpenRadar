class ImageCache {
    constructor() {
        this.MAX_RESOURCES = 500;
        this.MAX_MAPS = 50;

        this.images = new Map();
        this.map_images = new Map();

        this.loading_images = new Set();
        this.loading_map_images = new Set();
    }

    _evictIfNeeded(cache, maxSize) {
        if (cache.size <= maxSize) return;

        const entries = [...cache.entries()].sort((a, b) => a[1].lastAccess - b[1].lastAccess);
        const toRemove = entries.slice(0, cache.size - maxSize);

        for (const [key] of toRemove) {
            cache.delete(key);
        }
    }

    _getCacheForContainer(container) {
        switch (container) {
            case "Resources":
                return { cache: this.images, loading: this.loading_images, max: this.MAX_RESOURCES };
            case "Maps":
                return { cache: this.map_images, loading: this.loading_map_images, max: this.MAX_MAPS };
            default:
                return null;
        }
    }

    preloadImageAndAddToList(path, container) {
        return new Promise((resolve, reject) => {
            const ctx = this._getCacheForContainer(container);
            if (!ctx) {
                reject(new Error(`Unknown container type: ${container}`));
                return;
            }

            const { cache, loading, max } = ctx;

            if (cache.has(path)) {
                const entry = cache.get(path);
                entry.lastAccess = Date.now();
                if (entry.image === null) {
                    reject(new Error('Image previously failed to load (404)'));
                } else {
                    resolve();
                }
                return;
            }

            if (loading.has(path)) {
                resolve();
                return;
            }

            this._evictIfNeeded(cache, max - 1);

            loading.add(path);
            const img = new Image();
            img.onload = () => {
                cache.set(path, { image: img, lastAccess: Date.now() });
                loading.delete(path);
                resolve();
            };
            img.onerror = () => {
                cache.set(path, { image: null, lastAccess: Date.now() });
                loading.delete(path);
                reject(new Error('Image failed to load (404)'));
            };
            img.src = path;
        });
    }

    GetPreloadedImage(path, container) {
        const ctx = this._getCacheForContainer(container);
        if (!ctx) return undefined;

        const entry = ctx.cache.get(path);
        if (entry) {
            entry.lastAccess = Date.now();
            return entry.image;
        }
        return undefined;
    }
}

const imageCache = new ImageCache();
export default imageCache;
