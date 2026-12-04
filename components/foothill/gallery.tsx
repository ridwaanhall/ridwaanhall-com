"use client";

import { AnimatePresence, motion } from "motion/react";
import { SiteImage } from "@/components/foothill/site-image";
import { useEffect, useRef, useState } from "react";

import { Icon } from "@/components/foothill/icons";

/**
 * A record's images, in three shapes decided by the count and the width.
 *
 * One image is a single 16 by 10 cover. Two or more are a large lead frame
 * crossfading between them with a strip of thumbnails under it whose underline
 * slides to the one shown, and on a phone (under 640px) that pair gives way to
 * a horizontal scroll-snap row at 88% width with a mono "1 / 4" counter.
 * Which one shows is CSS (`.pd-gal` in `site.css`); the snap row's pictures are
 * lazy, so the one that is hidden is never fetched.
 *
 * The strip is six columns however many images there are (`.gal-strip` in
 * `site.css`), so a thumbnail is the same size on every project: sized by the
 * count, two screenshots would be drawn half the page wide.
 *
 * Each image says what it is from `media_asset.alt` when somebody has written
 * one, and otherwise from the record -- "<title>, image 2 of 5" -- which is
 * the fallback `scripts/check-image-alt.mjs` looks for in the HTML.
 */
export function Gallery({ images, alts = [], title }: { images: string[]; alts?: string[]; title: string }) {
  const [current, setCurrent] = useState(0);
  const [snapAt, setSnapAt] = useState(0);
  const [box, setBox] = useState<number | null>(null);
  const count = images.length;
  if (!count) return null;
  const altFor = (i: number) => alts[i] || (count > 1 ? `${title}, image ${i + 1} of ${count}` : title);

  return (
    <div className="pd-gal" data-multi={count > 1 ? "" : undefined}>
      <div className="pd-desk">
        <div className="thumb pd-lead">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={current}
              style={{ position: "absolute", inset: 0 }}
              initial={{ opacity: 0, scale: 1.02 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4 }}
            >
              <button type="button" className="gal-open" aria-label={`Open image ${current + 1} of ${count} full size`} onClick={() => setBox(current)}>
                <SiteImage src={images[current]} alt={altFor(current)} fill sizes="(min-width: 1200px) 1072px, 100vw" priority={current === 0} />
              </button>
            </motion.div>
          </AnimatePresence>
        </div>
        {count > 1 && (
          <div className="gal-strip">
            {images.map((src, i) => (
              <button
                key={src}
                type="button"
                onClick={() => setCurrent(i)}
                aria-label={`Image ${i + 1} of ${count}`}
                aria-pressed={i === current}
                className="thumb-btn"
              >
                <div className="thumb" style={{ borderColor: i === current ? "var(--fh-ink)" : undefined }}>
                  <SiteImage src={src} alt="" fill sizes="180px" />
                </div>
                {i === current && <motion.span className="gal-mark" layoutId="gal" />}
              </button>
            ))}
          </div>
        )}
      </div>
      {count > 1 && (
        <div className="pd-phone">
          <ul
            className="pd-snap"
            onScroll={(event) => {
              const row = event.currentTarget;
              const first = row.firstElementChild as HTMLElement | null;
              if (!first) return;
              const next = Math.round(row.scrollLeft / (first.offsetWidth + 8));
              setSnapAt((prev) => (prev === next ? prev : Math.max(0, Math.min(count - 1, next))));
            }}
          >
            {images.map((src, i) => (
              <li key={src} className="thumb pd-slide">
                <button type="button" className="gal-open" aria-label={`Open image ${i + 1} of ${count} full size`} onClick={() => setBox(i)}>
                  <SiteImage src={src} alt={altFor(i)} fill sizes="88vw" loading="lazy" />
                </button>
              </li>
            ))}
          </ul>
          <p className="pd-count mono" aria-live="off">
            {snapAt + 1} / {count}
          </p>
        </div>
      )}
      {box !== null && <Lightbox images={images} altFor={altFor} start={box} onClose={() => setBox(null)} />}
    </div>
  );
}

/**
 * The full-screen viewer: a native modal dialog, so focus is trapped, Escape
 * closes it and the page behind is inert. Arrow keys and a horizontal swipe
 * step through the images; a tap outside a control closes it.
 */
function Lightbox({ images, altFor, start, onClose }: { images: string[]; altFor: (i: number) => string; start: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState(start);
  const down = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  const count = images.length;

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = before;
      if (node.open) node.close();
    };
  }, []);

  const step = (by: number) => setAt((i) => (i + by + count) % count);

  return (
    <dialog
      ref={dialog}
      className="gal-lb"
      aria-label="Image viewer"
      onClose={onClose}
      onKeyDown={(event) => {
        if (count < 2) return;
        if (event.key === "ArrowLeft") step(-1);
        else if (event.key === "ArrowRight") step(1);
      }}
    >
      <div
        className="gal-lb-stage"
        onPointerDown={(event) => {
          down.current = { x: event.clientX, y: event.clientY };
          moved.current = false;
        }}
        onPointerUp={(event) => {
          const from = down.current;
          down.current = null;
          if (!from) return;
          const dx = event.clientX - from.x;
          const dy = event.clientY - from.y;
          if (Math.abs(dx) > 10 || Math.abs(dy) > 10) moved.current = true;
          if (count > 1 && Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
        }}
        onPointerCancel={() => {
          down.current = null;
        }}
        onClick={() => {
          if (!moved.current) dialog.current?.close();
        }}
      >
        <SiteImage key={at} src={images[at]} alt={altFor(at)} fill sizes="100vw" draggable={false} />
      </div>
      <button type="button" className="gal-lb-btn gal-lb-close" aria-label="Close" onClick={() => dialog.current?.close()}>
        <Icon name="x" size={18} />
      </button>
      {count > 1 && (
        <>
          <button type="button" className="gal-lb-btn gal-lb-prev" aria-label="Previous image" onClick={() => step(-1)}>
            <Icon name="back" size={18} />
          </button>
          <button type="button" className="gal-lb-btn gal-lb-next" aria-label="Next image" onClick={() => step(1)}>
            <Icon name="back" size={18} />
          </button>
        </>
      )}
      <p className="gal-lb-count mono" aria-live="polite">
        {at + 1} / {count}
      </p>
    </dialog>
  );
}
