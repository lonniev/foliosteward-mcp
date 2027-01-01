import { useEffect, useState } from "react";
import { glyphOf } from "../lib/personFaces.ts";

/** Stands in for a picture: the npub's avatar, or a ghosted head and shoulders where there is no npub. */
export function FacePlaceholder({ npub }: { npub: string }) {
  if (npub) return <span className="person-glyph" aria-hidden="true">{glyphOf(npub)}</span>;
  return (
    <svg className="person-headshot" data-testid="ghosted-headshot" aria-hidden="true" viewBox="0 0 80 100" preserveAspectRatio="xMidYMax slice">
      <path d="M40 20c9.400 0 16 7.200 16 17.500S49.400 58 40 58s-16-10.200-16-20.500S30.600 20 40 20z" />
      <path d="M33 53v9c0 4-3 6-8 7.500C14 73 7 79 5 100h70c-2-21-9-27-20-30.500-5-1.500-8-3.500-8-7.500v-9z" />
    </svg>
  );
}

/** A person's picture at the size of the page. */
export function PersonFace({ src, npub, name }: { src: string; npub: string; name: string }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  if (src && !broken) return <img src={src} alt={name} onError={() => setBroken(true)} />;
  return <div className="person-stand-in" role="img" aria-label={`${name}, no photo yet`}><FacePlaceholder npub={npub} /></div>;
}
