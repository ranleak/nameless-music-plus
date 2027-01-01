import type { CSSProperties } from "react";
import type { Track } from "@/lib/types";
import { cx } from "@/lib/utils";

function variantFor(id: string) {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  return hash % 6;
}

export function Artwork({ track, className, playing = false }: { track: Track | null; className?: string; playing?: boolean }) {
  const accent = track?.accent ?? "#fa3155";
  const title = track?.album ?? "Nameless Music+";
  const initials = title.split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
  const style = { "--art-accent": accent, backgroundImage: track?.artwork ? `url(${track.artwork})` : undefined } as CSSProperties;
  return (
    <div
      className={cx("artwork", `artwork-${variantFor(track?.id ?? "nameless")}`, track?.artwork && "has-image", className)}
      style={style}
      role="img"
      aria-label={`${title} artwork`}
    >
      <span className="artwork-noise" />
      <span className="artwork-orb" />
      <span className="artwork-monogram">{initials}</span>
      {playing && (
        <span className="artwork-eq" aria-label="Now playing">
          <i /><i /><i />
        </span>
      )}
    </div>
  );
}
