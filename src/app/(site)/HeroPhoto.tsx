"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

// Shows public/hr-interviewer.webp; until it has loaded (or if the file is missing) the illustration is shown.
export function HeroPhoto({ children }: { children: ReactNode }) {
  const [ok, setOk] = useState(false);
  const img = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    if (img.current?.complete && img.current.naturalWidth > 0) setOk(true);
  }, []);
  return (
    <>
      {!ok && children}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={img} src="/hr-interviewer.webp" alt="" onLoad={() => setOk(true)} className={`h-full w-full object-cover object-[58%_18%] ${ok ? "" : "hidden"}`} />
    </>
  );
}
