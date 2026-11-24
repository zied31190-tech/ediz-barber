import 'server-only';
import nodemailer from 'nodemailer';
import { SALON, RULES, SITE_URL } from './config';
import { escapeHtml } from './validate';
import { frenchDate, parisDay, parisHM } from './time.ts';

// Envoi des mails.
// - Resend (recommandé) si RESEND_API_KEY et MAIL_FROM sont définis : adresse du domaine du salon,
//   signée SPF/DKIM, donc beaucoup moins de spams.
// - Sinon, Gmail du salon (mot de passe d'application) comme avant.
// Les réponses des clients partent toujours vers le Gmail du salon (GMAIL_USER).
const useResend = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
const useGmail = () => Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
export const mailConfigured = () => useResend() || useGmail();

type Outgoing = { to: string; subject: string; html: string; text: string };

async function deliver(m: Outgoing): Promise<void> {
  const replyTo = process.env.GMAIL_USER || undefined;
  if (useResend()) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: `${SALON.name} <${process.env.MAIL_FROM}>`,
        to: [m.to],
        subject: m.subject,
        html: m.html,
        text: m.text,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
    if (!res.ok) throw new Error(`Resend ${res.status} : ${await res.text()}`);
    return;
  }
  await nodemailer
    .createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
    })
    .sendMail({ from: `"${SALON.name}" <${process.env.GMAIL_USER}>`, replyTo, ...m });
}

// Avec Gmail les mails tombent souvent en spam : on demande au client de les signaler « non-spam ».
// Avec Resend + domaine vérifié, ce message n'a plus lieu d'être.
const spamTip = () => !useResend();

export type MailAppt = {
  firstName: string;
  email: string;
  serviceName: string;
  price: number;
  startsAt: Date;
  endsAt: Date;
  cancelToken: string;
};

type Kind = 'confirmation' | 'eve' | '3h' | 'cancelled';

function subject(kind: Kind, a: MailAppt): string {
  const when = `${frenchDate(parisDay(a.startsAt))} à ${parisHM(a.startsAt)}`;
  switch (kind) {
    case 'confirmation': return `RDV confirmé : ${when}`;
    case 'eve': return `Rappel : ton RDV demain à ${parisHM(a.startsAt)}`;
    case '3h': return `Rappel : ton RDV aujourd'hui à ${parisHM(a.startsAt)}`;
    case 'cancelled': return `RDV annulé : ${when}`;
  }
}

function html(kind: Kind, a: MailAppt): string {
  const name = escapeHtml(a.firstName);
  const date = frenchDate(parisDay(a.startsAt));
  const hours = `${parisHM(a.startsAt)} – ${parisHM(a.endsAt)}`;
  const rdvUrl = `${SITE_URL}/rdv/${a.cancelToken}`;

  const title = {
    confirmation: `C'est réservé, ${name} !`,
    eve: `Salut ${name}, on se voit demain !`,
    '3h': `Salut ${name}, on se voit tout à l'heure !`,
    cancelled: `Ton RDV est bien annulé, ${name}.`,
  }[kind];

  const btn = (href: string, label: string, dark = true) =>
    `<a href="${href}" style="display:block;text-align:center;padding:14px;border-radius:12px;font-weight:600;text-decoration:none;margin-top:10px;${
      dark ? 'background:#0E0F11;color:#FFFFFF' : 'border:1px solid #0E0F11;color:#0E0F11'
    }">${label}</a>`;

  const rules =
    kind === 'cancelled'
      ? ''
      : `<div style="border:1px solid #D5D8DD;border-radius:12px;padding:16px;font-size:14px;line-height:1.5;margin-top:16px">
          <strong>À retenir</strong><br>${RULES.map((r) => `• ${escapeHtml(r)}`).join('<br>')}
        </div>`;

  let actions = '';
  if (kind === 'confirmation') {
    actions =
      (spamTip()
        ? `<p style="font-size:14px;line-height:1.5;margin:16px 0 0;padding:12px;border-radius:10px;background:#FFF4D6">Ce mail était dans tes <strong>spams</strong> ? Appuie sur <strong>« Signaler comme non-spam »</strong> pour bien recevoir tes rappels.</p>`
        : '') +
      btn(rdvUrl, 'Voir mon RDV') +
      btn(SALON.instagramUrl, `Une question ? @${SALON.instagram}`, false);
  } else if (kind === 'cancelled') {
    actions = btn(SITE_URL, 'Reprendre un RDV');
  } else {
    actions =
      btn(SALON.instagramUrl, `Me contacter · @${SALON.instagram}`);
  }

  return `<!doctype html><html lang="fr"><body style="margin:0;background:#E9EBEE;font-family:Arial,Helvetica,sans-serif;color:#0E0F11">
  <div style="max-width:560px;margin:0 auto;padding:24px">
    <div style="background:#FFFFFF;border-radius:16px;overflow:hidden">
      <div style="background:#0E0F11;padding:20px 24px;color:#FFFFFF;font-weight:bold;letter-spacing:3px">EDIZ BARBER</div>
      <div style="padding:24px">
        <h1 style="font-size:22px;margin:0 0 16px">${title}</h1>
        <div style="background:#F4F5F7;border-radius:12px;padding:16px;line-height:1.7">
          <strong>${escapeHtml(a.serviceName)}</strong> · ${a.price} €<br>
          ${date[0].toUpperCase() + date.slice(1)} · ${hours}<br>
          ${SALON.city}
        </div>
        ${rules}
        ${actions}
        <p style="font-size:12px;color:#5C626B;margin-top:20px">Tu reçois ce mail car tu as réservé chez ${SALON.name}.</p>
      </div>
    </div>
  </div></body></html>`;
}

function text(kind: Kind, a: MailAppt): string {
  const date = frenchDate(parisDay(a.startsAt));
  const intro = {
    confirmation: `C'est réservé, ${a.firstName} !`,
    eve: `Salut ${a.firstName}, on se voit demain !`,
    '3h': `Salut ${a.firstName}, on se voit tout à l'heure !`,
    cancelled: `Ton RDV est bien annulé, ${a.firstName}.`,
  }[kind];
  const lines = [
    intro,
    '',
    `${a.serviceName} · ${a.price} €`,
    `${date[0].toUpperCase() + date.slice(1)} · ${parisHM(a.startsAt)} – ${parisHM(a.endsAt)}`,
    SALON.city,
  ];
  if (kind !== 'cancelled') lines.push('', 'À retenir :', ...RULES.map((r) => `- ${r}`));
  if (kind === 'confirmation' && spamTip()) lines.push('', 'Ce mail était dans tes spams ? Signale-le comme non-spam pour bien recevoir tes rappels.');
  if (kind === 'confirmation') lines.push('', `Voir mon RDV : ${SITE_URL}/rdv/${a.cancelToken}`);
  lines.push('', `Une question ? Instagram @${SALON.instagram}`, '', SALON.name);
  return lines.join('\n');
}

export async function sendMail(kind: Kind, a: MailAppt): Promise<void> {
  if (!mailConfigured()) {
    console.warn('Mail non envoyé : ni Resend (RESEND_API_KEY + MAIL_FROM) ni Gmail configuré');
    return;
  }
  await deliver({
    to: a.email,
    subject: subject(kind, a),
    html: html(kind, a),
    text: text(kind, a), // version texte : les filtres anti-spam se méfient des mails sans texte brut
  });
}

/** Mail avec le code de connexion. */
export async function sendLoginCode(email: string, code: string, ttlMin: number): Promise<void> {
  if (!mailConfigured()) {
    throw new Error('Envoi de mail non configuré (RESEND_API_KEY + MAIL_FROM, ou GMAIL_USER + GMAIL_APP_PASSWORD)');
  }
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#E9EBEE;font-family:Arial,Helvetica,sans-serif;color:#0E0F11">
  <div style="max-width:560px;margin:0 auto;padding:24px">
    <div style="background:#FFFFFF;border-radius:16px;overflow:hidden">
      <div style="background:#0E0F11;padding:20px 24px;color:#FFFFFF;font-weight:bold;letter-spacing:3px">EDIZ BARBER</div>
      <div style="padding:24px">
        <h1 style="font-size:22px;margin:0 0 8px">Ton code de connexion</h1>
        <p style="margin:0 0 16px;color:#5C626B">Tape ce code sur le site pour te connecter. Il est valable ${ttlMin} minutes.</p>
        <div style="background:#F4F5F7;border-radius:12px;padding:18px;text-align:center;font-size:34px;font-weight:bold;letter-spacing:10px">${code}</div>
        ${spamTip() ? `<p style="font-size:14px;line-height:1.5;margin:16px 0 0;padding:12px;border-radius:10px;background:#FFF4D6">
          Ce mail était dans tes <strong>spams</strong> ? Appuie sur <strong>« Signaler comme non-spam »</strong>
          (ou « Ce n'est pas un spam ») : sinon tu ne recevras pas tes confirmations et tes rappels de RDV.
        </p>` : ''}
        <p style="font-size:12px;color:#5C626B;margin-top:20px">Tu n'as pas demandé ce code ? Ignore ce mail, personne ne pourra se connecter sans lui.</p>
      </div>
    </div>
  </div></body></html>`;
  const text = [
    'Ton code de connexion Ediz Barber :',
    '',
    code,
    '',
    `Valable ${ttlMin} minutes.`,
    ...(spamTip()
      ? ['', 'Ce mail était dans tes spams ? Signale-le comme non-spam, sinon tu ne recevras pas tes confirmations et tes rappels de RDV.']
      : []),
    '',
    "Tu n'as pas demandé ce code ? Ignore ce mail.",
  ].join('\n');
  await deliver({ to: email, subject: `${code} : ton code de connexion ${SALON.name}`, html, text });
}
