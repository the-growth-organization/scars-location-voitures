import { Check, X, AlertTriangle } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { cn, formatDate } from "@/lib/utils";

/**
 * Étapes numérotées d'une réservation, affichées à l'horizontale, pour que chacun sache où on en est
 * et ce qu'il reste à faire.
 *
 * Équipe (administrateur, responsable d'agence) :
 *   1 Demande reçue → 2 Validation → 3 Contrat et documents → 4 Remise des clés → 5 Retour et clôture
 * Client :
 *   1 Demande envoyée → 2 Confirmation de l'agence → 3 Contrat et documents → 4 Prise de la voiture → 5 Restitution
 */
export type StepsData = {
  status: "pending" | "confirmed" | "ongoing" | "completed" | "rejected" | "cancelled";
  createdAt: Date;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  clientSigned: boolean;
  agencySigned: boolean;
  docsComplete: boolean;
  pickedUpAt: Date | null;
  returnedAt: Date | null;
};

const KEYS = ["request", "validation", "contract", "pickup", "return"] as const;

export async function ReservationSteps({ side, data: d, locale }: { side: "staff" | "client"; data: StepsData; locale: string }) {
  const t = await getTranslations("Steps");
  const confirmed = ["confirmed", "ongoing", "completed"].includes(d.status);
  const started = ["ongoing", "completed"].includes(d.status) || Boolean(d.pickedUpAt);
  const ended = d.status === "completed" || Boolean(d.returnedAt);
  const contractDone = side === "staff" ? d.clientSigned && d.agencySigned : d.clientSigned && d.docsComplete;
  const done = [true, confirmed, contractDone, started, ended];
  const dates: (Date | null)[] = [d.createdAt, d.confirmedAt, null, d.pickedUpAt, d.returnedAt];
  const stopped = d.status === "rejected" || d.status === "cancelled";
  // Étape en cours : celle qui suit la dernière étape faite ; une étape sautée reste signalée.
  const lastDone = done.lastIndexOf(true);
  const current = stopped ? Math.min(lastDone + 1, KEYS.length - 1) : lastDone + 1;
  const finished = !stopped && current >= KEYS.length;

  const contractDetail = [
    { label: t("signClient"), ok: d.clientSigned },
    ...(side === "staff" ? [{ label: t("signAgency"), ok: d.agencySigned }] : []),
    { label: t("docs"), ok: d.docsComplete },
  ];

  return (
    <section aria-label={t("title")} className="no-print rounded-[22px] border border-mist bg-paper p-4 sm:p-5">
      <ol className="scroll-thin flex gap-1 overflow-x-auto pb-1">
        {KEYS.map((k, i) => {
          const isDone = done[i];
          const isCurrent = i === current && !finished;
          const missed = !isDone && i < current;
          const isStop = stopped && i === current;
          return (
            <li key={k} aria-current={isCurrent ? "step" : undefined} className="relative flex min-w-[8.5rem] flex-1 flex-col items-center text-center">
              {/* Trait entre deux étapes */}
              {i > 0 && <span aria-hidden className={cn("absolute top-4 h-0.5", i <= current ? "bg-majorelle/50" : "bg-mist")} style={{ insetInlineEnd: "calc(50% + 1.25rem)", width: "calc(100% - 2.5rem + 0.25rem)" }} />}
              <span
                className={cn(
                  "relative z-[1] grid size-8 place-items-center rounded-full border-2 text-sm font-bold tabular",
                  isStop ? "border-danger bg-danger text-white" : isDone ? "border-majorelle bg-majorelle text-white dark:text-[#0f1322]" : missed ? "border-saffron bg-saffron/15 text-saffron-ink" : isCurrent ? "border-majorelle bg-majorelle-soft text-majorelle ring-4 ring-majorelle/15" : "border-mist-2 bg-paper text-ink-3",
                )}
              >
                {isStop ? <X className="size-4" /> : isDone ? <Check className="size-4" /> : missed ? <AlertTriangle className="size-3.5" /> : i + 1}
              </span>
              <span className={cn("mt-2 text-xs font-bold", isDone || isCurrent ? "text-ink" : "text-ink-3")}>
                <span className="tabular">{i + 1}.</span> {t(`${side}.${k}`)}
              </span>
              <span className="mt-0.5 text-[11px] text-ink-3">
                {isStop ? t(d.status === "rejected" ? "rejected" : "cancelled") : isDone ? (dates[i] ? formatDate(dates[i]!, locale) : t("done")) : missed ? t("missed") : isCurrent ? t("inProgress") : t("upcoming")}
              </span>
            </li>
          );
        })}
      </ol>
      {/* Ce qu'il reste à faire à l'étape en cours */}
      <div className={cn("mt-4 rounded-xl px-4 py-3 text-sm", stopped ? "bg-danger-soft text-danger" : finished ? "bg-palm-soft text-palm" : "bg-majorelle-soft/60 text-ink")}>
        {stopped ? (
          <p className="font-semibold">{t(d.status === "rejected" ? "stoppedRejected" : "stoppedCancelled")}</p>
        ) : finished ? (
          <p className="font-semibold">{t(`${side}.finished`)}</p>
        ) : (
          <>
            <p>
              <span className="font-bold">{t("stepOf", { n: current + 1, total: KEYS.length })}</span> · {t(`${side}.todo.${KEYS[current]}`)}
            </p>
            {KEYS[current] === "contract" && (
              <ul className="mt-2 flex flex-wrap gap-2">
                {contractDetail.map((c) => (
                  <li key={c.label} className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", c.ok ? "bg-palm-soft text-palm" : "bg-paper text-ink-3 ring-1 ring-mist")}>
                    {c.ok ? <Check className="size-3" /> : <span className="size-1.5 rounded-full bg-ink-3" aria-hidden />}
                    {c.label}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  );
}
