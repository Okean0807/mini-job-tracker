import { SPRITE_URL, type SpriteId } from "@/lib/minijob/sprite-ids";
import { cn } from "@/lib/utils";

interface SpriteIconProps {
  name: SpriteId;
  className?: string;
  /** Nur setzen, wenn kein sichtbarer Text daneben steht; sonst ist das Symbol Dekoration. */
  label?: string;
}

/** Symbol aus dem lokalen SVG-Sprite (im Precache des Service Workers, also offline verfügbar). */
export function SpriteIcon({ name, className, label }: SpriteIconProps) {
  return (
    <svg
      className={cn("size-5 shrink-0", className)}
      focusable="false"
      data-sprite={name}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <use href={`${SPRITE_URL}#${name}`} />
    </svg>
  );
}
