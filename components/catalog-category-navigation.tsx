"use client";

import { useEffect, useRef, useState } from "react";

type Category = { id: string; title: string };

export function CatalogCategoryNavigation({ categories, label }: { categories: Category[]; label: string }) {
  const bar = useRef<HTMLElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState(categories[0]?.id);

  useEffect(() => {
    const sections = categories.flatMap(({ id }) => {
      const section = document.getElementById(id);
      return section ? [section] : [];
    });
    const siteHeader = document.querySelector<HTMLElement>("[data-site-header]");
    let frame = 0;

    function updateActive() {
      const bounds = bar.current?.getBoundingClientRect();
      const headerHeight = siteHeader?.offsetHeight ?? 0;
      const offset = Math.min(0, Math.max(0, bounds?.top ?? headerHeight) - headerHeight);
      siteHeader?.style.setProperty("--catalog-header-offset", `${offset}px`);
      const visibleTop = (bounds?.bottom ?? 0) + 16;
      let current = sections[0];
      for (const section of sections) {
        if (section.getBoundingClientRect().top > visibleTop) break;
        current = section;
      }
      setActiveId(current?.id);
    }

    function scheduleUpdate() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(updateActive);
    }

    updateActive();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    return () => {
      cancelAnimationFrame(frame);
      siteHeader?.style.removeProperty("--catalog-header-offset");
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, [categories]);

  useEffect(() => {
    const list = row.current;
    const active = list?.querySelector('[aria-current="location"]');
    if (!list || !active) return;
    const viewport = list.getBoundingClientRect();
    const link = active.getBoundingClientRect();
    if (link.left < viewport.left || link.right > viewport.right) {
      list.scrollLeft += link.left - viewport.left - 12;
    }
  }, [activeId]);

  const next = categories[categories.findIndex(category => category.id === activeId) + 1];
  if (!categories.length) return null;

  return (
    <nav ref={bar} data-catalog-navigation id="menu-categories" aria-label={label}
      className="sticky top-0 z-30 flex min-w-0 items-center gap-2 rounded-b-lg border-x border-b border-gold/25 bg-paper px-3 shadow-sm sm:gap-4 sm:px-5">
      <div ref={row} className="flex min-h-14 min-w-0 flex-1 items-stretch gap-5 overflow-x-auto whitespace-nowrap font-ui text-sm sm:gap-7">
        {categories.map(({ id, title }) => (
          <a key={id} href={`#${id}`} aria-current={id === activeId ? "location" : undefined}
            className="flex shrink-0 items-center border-b-2 border-transparent px-0.5 font-semibold text-ink/75 hover:text-ink focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-moss aria-[current=location]:border-moss aria-[current=location]:text-moss">
            {title === "Miscellaneous" ? "Misc." : title}
          </a>
        ))}
      </div>
      {next && (
        <a href={`#${next.id}`}
          className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-moss px-3 font-ui text-xs font-semibold text-white hover:bg-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss sm:px-4 sm:text-sm">
          Next Category <span aria-hidden="true">→</span>
          <span className="sr-only">: {next.title}</span>
        </a>
      )}
    </nav>
  );
}
