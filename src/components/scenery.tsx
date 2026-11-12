import { cn } from "@/lib/utils";

/**
 * Décor de Rabat qui défile derrière la voiture (tour Mohammed VI et Grand Théâtre au bord du Bouregreg,
 * minaret, palmiers, dunes, Atlas) :
 * la voiture reste lisible pendant que le paysage avance, d'où l'impression de rouler en continu.
 * Deux tuiles identiques côte à côte, translatées de -50 % en boucle. Chaque tuile garde ses proportions
 * (jamais rognée) : la tour dépasse le toit de la voiture et passe en entier dans la vue.
 */
function Tile({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 800 120" className={cn("aspect-[800/120] h-full w-auto shrink-0", className)} aria-hidden>
      {/* Atlas au loin */}
      <path d="M0 120 L60 70 L110 95 L180 40 L250 92 L320 60 L400 100 L470 52 L540 90 L620 45 L700 88 L760 66 L800 80 L800 120 Z" fill="currentColor" opacity="0.35" />
      {/* Dunes */}
      <path d="M0 120 Q90 88 190 108 T400 104 T610 106 T800 110 L800 120 Z" fill="currentColor" opacity="0.55" />
      {/* Minaret façon Koutoubia */}
      <g fill="currentColor" opacity="0.8">
        <rect x="292" y="40" width="22" height="80" />
        <rect x="297" y="26" width="12" height="14" />
        <rect x="301" y="16" width="4" height="10" />
        <circle cx="303" cy="13" r="3" />
        <rect x="288" y="40" width="30" height="4" />
      </g>
      {/* Rabat : Grand Théâtre (coque aux lignes fluides) au pied de la tour Mohammed VI (fusée effilée de 250 m) */}
      <g fill="currentColor">
        {/* Théâtre : grande coque basse, une vague qui retombe vers la tour */}
        <path d="M548 120 C552 104 566 94 584 94 C596 86 612 84 622 92 C630 98 634 108 636 120 Z" opacity="0.8" />
        <path d="M560 120 C566 108 580 102 596 104 C606 98 618 100 624 110 L626 120 Z" opacity="0.45" />
        <path d="M584 94 C594 96 600 102 602 112 L598 112 C596 104 591 99 582 97 Z" opacity="0.5" />
        {/* Tour : base évasée, corps galbé, pointe fine */}
        <path d="M642 120 C641 96 642 60 646 30 C648 18 650 9 652 3 C654 9 656 18 658 30 C662 60 663 96 662 120 Z" opacity="0.85" />
        <path d="M638 120 L640 108 L664 108 L666 120 Z" opacity="0.85" />
        <rect x="651.4" y="0" width="1.2" height="5" opacity="0.85" />
        {/* Arêtes de la façade (plis verticaux) */}
        <path d="M652 6 C650 40 649 80 649 120 L651 120 C651 80 651.5 40 652 6 Z" opacity="0.35" />
        <path d="M652 6 C654 40 655 80 655 120 L657 120 C656.5 80 655 40 652 6 Z" opacity="0.2" />
      </g>
      {/* Palmiers */}
      {[[90, 1], [470, 0.85], [735, 1.05]].map(([x, s]) => (
        <g key={x} transform={`translate(${x} 120) scale(${s})`} fill="currentColor" opacity="0.85">
          <path d="M-2 0 Q-6 -40 2 -72 L6 -72 Q0 -40 4 0 Z" />
          <path d="M4 -72 Q-20 -86 -38 -70 Q-18 -78 4 -70 Z" />
          <path d="M4 -72 Q28 -88 44 -70 Q24 -78 4 -70 Z" />
          <path d="M4 -74 Q-6 -98 -24 -100 Q-6 -90 3 -72 Z" />
          <path d="M4 -74 Q16 -100 34 -96 Q16 -90 5 -72 Z" />
          <path d="M4 -72 Q-14 -66 -26 -50 Q-12 -62 4 -69 Z" />
          <path d="M4 -72 Q22 -66 32 -50 Q18 -62 4 -69 Z" />
        </g>
      ))}
      {/* Petits buissons */}
      {[160, 410, 520, 690, 780].map((x) => (
        <ellipse key={x} cx={x} cy="117" rx="14" ry="6" fill="currentColor" opacity="0.7" />
      ))}
    </svg>
  );
}

/**
 * photo : vraie photo de Rabat (Site public → Photo du décor) ; elle défile lentement de gauche à droite
 * puis revient, en partant du cadrage choisi. Sans photo : le décor dessiné.
 */
export function Scenery({ className, photo }: { className?: string; photo?: { url: string; focus: number } | null }) {
  if (photo?.url)
    return (
      <div className={cn("pointer-events-none overflow-hidden", className)} aria-hidden>
        <div
          className="scenery-photo h-full w-full bg-cover"
          style={{ backgroundImage: `url("${photo.url}")`, ["--focus" as string]: `${photo.focus}%` }}
        />
      </div>
    );
  return (
    <div className={cn("pointer-events-none overflow-hidden text-mist-2", className)} aria-hidden>
      <div className="scenery-run flex h-full w-max">
        <Tile />
        <Tile />
      </div>
    </div>
  );
}
