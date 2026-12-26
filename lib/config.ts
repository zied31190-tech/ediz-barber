// Infos du salon : modifie ici si quelque chose change.
export const SALON = {
  name: 'Ediz Barber',
  city: 'Auterive',
  instagram: 'ediz_barber',
  instagramUrl: 'https://instagram.com/ediz_barber',
};

export const RULES = [
  "Merci d'arriver à l'heure : un retard décale tous les clients suivants.",
  "En cas d'absence sans prévenir, la prestation manquée devra être réglée avant de pouvoir réserver à nouveau.",
];

// Prestations plus proposées en ligne (gardées en base : enlève le nom d'ici pour les remettre).
export const HIDDEN_SERVICES = ['Teinture et coupe'];

// Coupe urgente : affichée uniquement quand il n'y a plus aucun créneau libre.
export const URGENT = { name: 'Coupe urgente', price: 25 };

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '');
