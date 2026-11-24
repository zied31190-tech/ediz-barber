# Ediz Barber : site de réservation

Site de réservation de coupes pour Ediz Barber (Auterive) : parcours client, admin sur iPhone, rappels par mail (la veille à 21 h et 3 h avant), notifications des nouveaux RDV, flux calendrier.

**Technos** : Next.js (hébergé sur Vercel) · Supabase (base de données PostgreSQL) · Gmail (envoi des mails) · Web Push (notifications).

## Comment c'est organisé

| Dossier / fichier | Rôle |
|---|---|
| `app/page.tsx` | Accueil : liste des prestations |
| `components/BookingFlow.tsx` | Choix du créneau + connexion + règles |
| `components/AccountLogin.tsx` + `lib/client-auth.ts` | Comptes clients : connexion par code reçu par mail |
| `app/compte` | Page « Mon compte » (infos + prochains RDV) |
| `app/rdv/[token]` | Page du RDV (confirmation, ajout au calendrier, annulation) |
| `app/admin` + `components/AdminApp.tsx` | Espace admin (planning, horaires, clients, réglages) |
| `app/api/...` | Le « serveur » : chaque dossier = une adresse appelée par les pages |
| `lib/slots.ts` | Calcul des créneaux libres |
| `lib/reminders.ts` | Règles des rappels et de l'annulation |
| `lib/booking.ts` | Création d'un RDV (vérifications, mail, notif) |
| `lib/mail.ts` | Mails (confirmation, rappels, annulation) |
| `lib/config.ts` | Infos du salon et texte des règles |
| `supabase/schema.sql` | Création des tables |
| `supabase/cron.sql` | Envoi automatique des rappels toutes les 10 min |
| `tests/` | Tests de la logique (`npm test`) |

## Sécurité, en bref
- La base Supabase est fermée au public (RLS activé, aucune règle) : seul le serveur du site y accède, avec la clé secrète stockée dans Vercel.
- L'admin est protégé par un mot de passe et un cookie signé (HMAC), valable 60 jours.
- Les clients se connectent avec un code à 6 chiffres reçu par mail (valable 10 min, 5 essais, 1 envoi par minute), puis restent connectés 1 an (cookie signé). Il faut être connecté pour réserver.
- Une contrainte en base empêche deux RDV de se chevaucher, même si deux clients cliquent en même temps.
- Les créneaux sont recalculés côté serveur au moment de réserver : on ne fait pas confiance au navigateur.

## Mise en ligne
Voir le guide pas à pas fourni avec le projet (Supabase → Gmail → Vercel → rappels → iPhone).

## Modifier les prestations
Supabase → Table Editor → `services`. Mettre `active` à `false` pour masquer une prestation sans la supprimer.

## Déploiement
Vercel (plan Hobby) ne déploie que les commits dont l’auteur est le propriétaire du compte : les commits doivent être signés avec le compte GitHub zied31190-tech.
