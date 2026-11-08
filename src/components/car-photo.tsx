import Image from "next/image";
import { CarArt } from "@/components/car-art";
import type { carCategoryEnum } from "@/db/schema";
import { cn } from "@/lib/utils";

/** Vraie photo de la voiture (sa photo principale) ; à défaut, le dessin de sa carrosserie. */
export function CarPhoto({
  url,
  category,
  color,
  alt,
  className,
  sizes = "240px",
}: {
  url?: string | null;
  category: (typeof carCategoryEnum.enumValues)[number];
  color: string;
  alt: string;
  className?: string;
  sizes?: string;
}) {
  return (
    <div className={cn("relative aspect-[16/10] overflow-hidden rounded-xl bg-gradient-to-b from-chalk to-mist/60", className)}>
      {url ? (
        <Image src={url} alt={alt} fill sizes={sizes} className="object-cover" />
      ) : (
        <CarArt category={category} color={color} className="absolute inset-x-3 bottom-2 w-[calc(100%-1.5rem)]" />
      )}
    </div>
  );
}
