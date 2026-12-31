import { useEffect, useState } from "react";
import type { SavedParcelProperty } from "../data/parcels.ts";
import { fallbackPhoto, loadDisplayPhoto } from "../lib/propertyPhoto.ts";

export function PropertyPhoto({
  row,
  alt,
  className,
}: {
  row: SavedParcelProperty;
  alt: string;
  className?: string;
}) {
  const [src, setSrc] = useState(() => fallbackPhoto(row));
  useEffect(() => {
    let cancelled = false;
    setSrc(fallbackPhoto(row));
    void loadDisplayPhoto(row).then((next) => {
      if (!cancelled) setSrc(next);
    });
    return () => {
      cancelled = true;
    };
  }, [row]);
  return <img className={className} src={src} alt={alt} />;
}
