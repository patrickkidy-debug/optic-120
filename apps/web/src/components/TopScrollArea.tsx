import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Zone à défilement horizontal avec une barre noire bien visible EN HAUT
 * (synchronisée avec celle du bas) : on peut faire défiler un tableau large ou
 * le tableau des commandes sans descendre jusqu'en bas de la liste.
 * La barre du haut n'apparaît que si le contenu dépasse en largeur.
 */
export function TopScrollArea({ className = '', children }: { className?: string; children: ReactNode }) {
  const top = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const syncing = useRef(false);
  const [width, setWidth] = useState(0);
  const [overflow, setOverflow] = useState(false);

  useLayoutEffect(() => {
    const b = body.current;
    if (!b) return;
    const measure = () => {
      setWidth(b.scrollWidth);
      setOverflow(b.scrollWidth > b.clientWidth + 1);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(b);
    Array.from(b.children).forEach((c) => ro.observe(c));
    const mo = new MutationObserver(() => {
      Array.from(b.children).forEach((c) => ro.observe(c));
      measure();
    });
    mo.observe(b, { childList: true, subtree: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, []);

  function follow(from: HTMLDivElement | null, to: HTMLDivElement | null) {
    if (!from || !to) return;
    if (syncing.current) {
      syncing.current = false;
      return;
    }
    syncing.current = true;
    to.scrollLeft = from.scrollLeft;
  }

  return (
    <>
      {overflow && (
        <div
          ref={top}
          className="scroll-black mb-1 overflow-x-auto overflow-y-hidden"
          onScroll={() => follow(top.current, body.current)}
          aria-hidden
        >
          <div style={{ width, height: 1 }} />
        </div>
      )}
      <div ref={body} className={`scroll-black overflow-x-auto ${className}`} onScroll={() => follow(body.current, top.current)}>
        {children}
      </div>
    </>
  );
}
