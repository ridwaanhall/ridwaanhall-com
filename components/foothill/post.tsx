"use client";

import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { SPRING } from "@/components/foothill/controls";
import { Icon } from "@/components/foothill/icons";
import { notify } from "@/lib/notify";

type Entry = { id: string; label: string };

const LINK_PATH =
  "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7";

/**
 * A post's contents, drawn where the width allows: a ruled list in the rail
 * beside the text, or a scrolling row of pills under the head. The marker (or
 * the inked pill) follows the section being read.
 */
export function PostContents({ entries, variant = "rail" }: { entries: Entry[]; variant?: "rail" | "chips" }) {
  const [current, setCurrent] = useState(entries[0]?.id ?? "");
  const reduce = useReducedMotion();

  const nav = useRef<HTMLElement>(null);

  // The last heading whose top has reached 110px from the viewport top is the
  // one being read; before any has, the first. Recomputed on every scroll
  // frame, so a jump lands on the right entry.
  useEffect(() => {
    let frame = 0;
    const pick = () => {
      frame = 0;
      let active = entries[0]?.id ?? "";
      for (const { id } of entries) {
        const heading = document.getElementById(id);
        if (heading && heading.getBoundingClientRect().top <= 110) active = id;
      }
      setCurrent(active);
    };
    const queue = () => {
      if (!frame) frame = requestAnimationFrame(pick);
    };
    pick();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => {
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [entries]);

  // Keep the active pill in view inside its own row; the page is not scrolled.
  useEffect(() => {
    if (variant !== "chips") return;
    const row = nav.current;
    const pill = row?.querySelector<HTMLElement>('[data-on="true"]');
    if (!row || !pill) return;
    const at = pill.offsetLeft - row.offsetLeft;
    if (at < row.scrollLeft || at + pill.offsetWidth > row.scrollLeft + row.clientWidth)
      row.scrollTo({ left: at - (row.clientWidth - pill.offsetWidth) / 2, behavior: reduce ? "auto" : "smooth" });
  }, [current, variant, reduce]);

  const go = (id: string) => (event: React.MouseEvent) => {
    event.preventDefault();
    const target = document.getElementById(id);
    if (!target) return;
    window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 90, behavior: reduce ? "auto" : "smooth" });
    history.replaceState(null, "", `#${id}`);
  };

  if (variant === "chips") {
    return (
      <nav ref={nav} className="bd-chips" aria-label="On this page">
        {entries.map(({ id, label }) => (
          <a key={id} href={`#${id}`} data-on={current === id ? "true" : undefined} aria-current={current === id ? "location" : undefined} onClick={go(id)}>
            {label}
          </a>
        ))}
      </nav>
    );
  }

  return (
    <nav className="bd-toc" aria-label="On this page">
      <LayoutGroup id="bd-toc">
        {entries.map(({ id, label }) => (
          <a key={id} href={`#${id}`} data-on={current === id ? "true" : undefined} aria-current={current === id ? "location" : undefined} onClick={go(id)}>
            {current === id && <motion.span className="bd-mark" layoutId="bd-toc-mark" transition={SPRING} />}
            {label}
          </a>
        ))}
      </LayoutGroup>
    </nav>
  );
}

/** One square icon button that copies the link to the post. */
export function ShareCopy({ url }: { url: string }) {
  return (
    <button
      type="button"
      className="bd-ib"
      aria-label="Copy link"
      title="Copy link"
      onClick={() =>
        navigator.clipboard?.writeText(url).then(
          () => notify("Link copied", "success"),
          () => notify("The clipboard is not available here", "error"),
        )
      }
    >
      <Icon name="link" />
    </button>
  );
}

/**
 * The phone's floating bar: Contents (a sheet of the section links) and Share
 * (the system sheet where there is one, the link copied where there is not).
 * It leaves once the end of the article has gone above the viewport, so it
 * never sits over the comments, the related posts or the footer.
 */
export function PostBar({ entries, url, title }: { entries: Entry[]; url: string; title: string }) {
  const bar = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [gone, setGone] = useState(false);
  const reduce = useReducedMotion();

  useEffect(() => {
    const end = bar.current?.closest("main")?.querySelector("[data-bd-end]");
    if (!end) return;
    const observer = new IntersectionObserver(
      ([seen]) => setGone(!seen.isIntersecting && seen.boundingClientRect.top < 0),
      { threshold: 0 },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, []);

  // A bar that has left takes its sheet with it.
  const shown = open && !gone;
  useEffect(() => {
    if (!shown) return;
    sheet.current?.querySelector("a")?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      opener.current?.focus();
    };
    const away = (event: PointerEvent) => {
      if (!bar.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", away);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", away);
    };
  }, [shown]);

  const go = (id: string) => (event: React.MouseEvent) => {
    event.preventDefault();
    setOpen(false);
    const target = document.getElementById(id);
    if (!target) return;
    window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 90, behavior: reduce ? "auto" : "smooth" });
    history.replaceState(null, "", `#${id}`);
  };

  const share = async () => {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
      } catch {
        /* dismissed */
      }
      return;
    }
    navigator.clipboard?.writeText(url).then(
      () => notify("Link copied", "success"),
      () => notify("The clipboard is not available here", "error"),
    );
  };

  return (
    <div className="bd-bar" ref={bar} data-gone={gone ? "true" : undefined}>
      <AnimatePresence>
        {shown && (
          <motion.div
            key="sheet"
            ref={sheet}
            id="bd-sheet"
            className="bd-sheet"
            role="dialog"
            aria-label="On this page"
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
            transition={{ duration: 0.16 }}
          >
            {entries.map(({ id, label }) => (
              <a key={id} href={`#${id}`} onClick={go(id)}>
                {label}
              </a>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      {entries.length >= 2 && (
        <button ref={opener} type="button" className="bd-bar-btn" aria-expanded={shown} aria-controls="bd-sheet" onClick={() => setOpen((v) => !v)}>
          <Icon name="list" />
          Contents
        </button>
      )}
      <button type="button" className="bd-bar-btn" onClick={share}>
        <Icon name="link" />
        Share
      </button>
    </div>
  );
}

/**
 * The article's own tools, added to the rendered body once it is on the
 * page: a button beside each section heading that copies a link to it, and
 * Copy on every code block. The body is stored HTML rendered once by the
 * server, so these are added to it rather than rendered into it.
 */
export function ArticleTools({ target, url }: { target: string; url: string }) {
  useEffect(() => {
    const root = document.querySelector(target);
    if (!root) return;
    const added: HTMLElement[] = [];

    root.querySelectorAll<HTMLHeadingElement>("h2[id]").forEach((heading) => {
      if (heading.querySelector(".hanchor")) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "hanchor";
      button.setAttribute("aria-label", `Copy a link to “${heading.textContent?.trim()}”`);
      button.innerHTML = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${LINK_PATH}"/></svg>`;
      button.onclick = () =>
        navigator.clipboard?.writeText(`${url}#${heading.id}`).then(
          () => notify("Link to this section copied", "success"),
          () => notify("The clipboard is not available here", "error"),
        );
      heading.appendChild(button);
      added.push(button);
    });

    root.querySelectorAll("pre").forEach((pre) => {
      if (pre.parentElement?.classList.contains("codewrap")) return;
      const wrap = document.createElement("div");
      wrap.className = "codewrap";
      pre.before(wrap);
      wrap.appendChild(pre);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "copycode";
      button.textContent = "Copy";
      button.onclick = () =>
        navigator.clipboard?.writeText(pre.textContent ?? "").then(() => {
          button.textContent = "Copied";
          notify("Code copied", "success");
          setTimeout(() => (button.textContent = "Copy"), 1600);
        });
      wrap.appendChild(button);
      added.push(wrap);
    });

    return () => {
      added.forEach((el) => {
        if (el.classList.contains("codewrap")) {
          const pre = el.querySelector("pre");
          if (pre) el.before(pre);
        }
        el.remove();
      });
    };
  }, [target, url]);

  return null;
}
