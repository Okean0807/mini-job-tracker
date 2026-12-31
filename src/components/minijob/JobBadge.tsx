import { SpriteIcon } from "@/components/minijob/SpriteIcon";
import { jobSprite, readableOn } from "@/lib/minijob/sprite-ids";
import type { Job } from "@/lib/minijob/types";
import { cn } from "@/lib/utils";

/** Farbfeld des Jobs mit Kategorie-Symbol (Dekoration, der Name steht daneben). */
export function JobBadge({
  job,
  className,
}: {
  job: Pick<Job, "name" | "color" | "industrySectorId">;
  className?: string;
}) {
  return (
    <span
      className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", className)}
      style={{ backgroundColor: job.color, color: readableOn(job.color) }}
      aria-hidden
    >
      <SpriteIcon name={jobSprite(job)} />
    </span>
  );
}
