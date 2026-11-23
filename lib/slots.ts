// Calcul des créneaux libres d'une journée.
// Fonction "pure" (pas d'accès à la base) pour pouvoir la tester facilement.

export type Interval = { start: Date; end: Date };

export type SlotInput = {
  dayStart: Date;      // ouverture (ex : jeudi 14:00)
  dayEnd: Date;        // fermeture (ex : jeudi 21:30)
  durationMin: number; // durée de la prestation
  busy: Interval[];    // RDV déjà pris + pauses
  now: Date;
  stepMin?: number;    // un créneau proposé toutes les X minutes
  minLeadMin?: number; // délai minimum avant un RDV (on ne réserve pas pour dans 10 min)
};

export function overlaps(a: Interval, b: Interval): boolean {
  // Deux intervalles se chevauchent si l'un commence avant que l'autre finisse, et inversement.
  return a.start < b.end && b.start < a.end;
}

export function computeSlots(input: SlotInput): Date[] {
  const step = (input.stepMin ?? 30) * 60_000;
  const duration = input.durationMin * 60_000;
  const earliest = input.now.getTime() + (input.minLeadMin ?? 60) * 60_000;
  const slots: Date[] = [];

  for (let t = input.dayStart.getTime(); t + duration <= input.dayEnd.getTime(); t += step) {
    if (t < earliest) continue;
    const candidate = { start: new Date(t), end: new Date(t + duration) };
    if (input.busy.some((b) => overlaps(candidate, b))) continue;
    slots.push(candidate.start);
  }
  return slots;
}
