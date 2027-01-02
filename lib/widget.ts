// Widget iPhone : sépare les vrais RDV des « pauses ».
// Un RDV ajouté dans l'admin sans nom ni contact sert de pause : il ne compte ni comme client ni dans la recette.
export type WidgetRow = {
  starts_at: string; ends_at: string; is_first_visit: boolean;
  services: { name: string; price_eur: number } | null;
  clients: { first_name: string; phone: string | null; email: string | null } | null;
};

/** Même règle que isPause dans components/AdminApp.tsx. */
export const isPauseRow = (a: WidgetRow) =>
  !!a.clients && ['Pause', 'Sans nom'].includes(a.clients.first_name) && !a.clients.phone && !a.clients.email;

export const splitRows = (rows: WidgetRow[]) => ({
  appts: rows.filter((a) => !isPauseRow(a)),
  pauses: rows.filter(isPauseRow),
});
