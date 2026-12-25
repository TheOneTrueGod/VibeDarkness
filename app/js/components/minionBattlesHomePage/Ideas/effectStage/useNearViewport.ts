import { useEffect, useState, type RefObject } from 'react';

/** The nearest ancestor that scrolls vertically, or null for the page itself. */
function scrollParent(el: HTMLElement): HTMLElement | null {
    for (let p = el.parentElement; p; p = p.parentElement) {
        if (/(auto|scroll|overlay)/.test(getComputedStyle(p).overflowY)) return p;
    }
    return null;
}

/**
 * True while `ref`'s element is on screen or within `margin` of it. The margin is measured from the
 * nearest scrolling panel (the Storybook and plan pages scroll an inner panel, and an observer's margin
 * only widens its root, not the panels that clip it). Without IntersectionObserver (old browsers, jsdom)
 * it is always true.
 */
export function useNearViewport(ref: RefObject<HTMLElement | null>, margin: string): boolean {
    const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined');
    useEffect(() => {
        const el = ref.current;
        if (!el || typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver(
            (entries) => {
                const entry = entries[entries.length - 1];
                if (entry) setNear(entry.isIntersecting);
            },
            { root: scrollParent(el), rootMargin: margin },
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, [ref, margin]);
    return near;
}
