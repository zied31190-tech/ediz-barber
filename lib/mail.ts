import 'server-only';
import nodemailer from 'nodemailer';
import { SALON, RULES, SITE_URL } from './config';
import { escapeHtml } from './validate';
import { dayLabel, isAfterMidnight, parisHM } from './time.ts';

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
  const when = `${dayLabel(a.startsAt)} à ${parisHM(a.startsAt)}`;
  switch (kind) {
    case 'confirmation': return `RDV confirmé : ${when}`;
    case 'eve': return isAfterMidnight(a.startsAt) ? `Rappel : ton RDV ${when}` : `Rappel : ton RDV demain à ${parisHM(a.startsAt)}`;
    case '3h': return `Rappel : ton RDV ${isAfterMidnight(a.startsAt) ? 'cette nuit' : "aujourd'hui"} à ${parisHM(a.startsAt)}`;
    case 'cancelled': return `RDV annulé : ${when}`;
  }
}

function html(kind: Kind, a: MailAppt): string {
  const name = escapeHtml(a.firstName);
  const date = dayLabel(a.startsAt);
  const hours = `${parisHM(a.startsAt)} – ${parisHM(a.endsAt)}`;
  const rdvUrl = `${SITE_URL}/rdv/${a.cancelToken}`;

  const title = {
    confirmation: `C'est réservé, ${name} !`,
    eve: `Salut ${name}, on se voit demain${isAfterMidnight(a.startsAt) ? ' soir' : ''} !`,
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
  const date = dayLabel(a.startsAt);
  const intro = {
    confirmation: `C'est réservé, ${a.firstName} !`,
    eve: `Salut ${a.firstName}, on se voit demain${isAfterMidnight(a.startsAt) ? ' soir' : ''} !`,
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

/** Mail avec le code de vérification (une seule fois, à la création du compte ou sur un nouveau téléphone). */
export async function sendLoginCode(email: string, code: string, ttlMin: number): Promise<void> {
  if (!mailConfigured()) {
    throw new Error('Envoi de mail non configuré (RESEND_API_KEY + MAIL_FROM, ou GMAIL_USER + GMAIL_APP_PASSWORD)');
  }
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#E9EBEE;font-family:Arial,Helvetica,sans-serif;color:#0E0F11">
  <div style="max-width:560px;margin:0 auto;padding:24px">
    <div style="background:#FFFFFF;border-radius:16px;overflow:hidden">
      <div style="background:#0E0F11;padding:20px 24px;color:#FFFFFF;font-weight:bold;letter-spacing:3px">EDIZ BARBER</div>
      <div style="padding:24px">
        <h1 style="font-size:22px;margin:0 0 8px">Ton code de vérification</h1>
        <p style="margin:0 0 16px;color:#5C626B">Tape ce code sur le site pour confirmer ton adresse mail. Il est valable ${ttlMin} minutes.</p>
        <div style="background:#F4F5F7;border-radius:12px;padding:18px;text-align:center;font-size:34px;font-weight:bold;letter-spacing:10px">${code}</div>
        <p style="font-size:12px;color:#5C626B;margin-top:20px">Tu n'as pas demandé ce code ? Ignore ce mail.</p>
      </div>
    </div>
  </div></body></html>`;
  const text = [
    `Ton code de vérification ${SALON.name} :`,
    '',
    code,
    '',
    `Valable ${ttlMin} minutes.`,
    '',
    "Tu n'as pas demandé ce code ? Ignore ce mail.",
  ].join('\n');
  await deliver({ to: email, subject: `${code} : ton code de vérification ${SALON.name}`, html, text });
}

/** Mail « Ton compte est créé » (compte créé par l'admin), avec le lien pour choisir son mot de passe. */
export async function sendAccountCreated(firstName: string, email: string, token: string, days: number): Promise<void> {
  if (!mailConfigured()) throw new Error('Envoi de mail non configuré');
  const url = `${SITE_URL}/compte/activer/${token}`;
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#E9EBEE;font-family:Arial,Helvetica,sans-serif;color:#0E0F11">
  <div style="max-width:560px;margin:0 auto;padding:24px">
    <div style="background:#FFFFFF;border-radius:16px;overflow:hidden">
      <div style="background:#0E0F11;padding:20px 24px;color:#FFFFFF;font-weight:bold;letter-spacing:3px">EDIZ BARBER</div>
      <div style="padding:24px">
        <h1 style="font-size:22px;margin:0 0 8px">Ton compte est créé, ${escapeHtml(firstName)}&nbsp;!</h1>
        <p style="margin:0 0 16px;color:#5C626B;line-height:1.5">Je t'ai créé un compte pour réserver tes coupes en ligne. Il te reste juste à choisir ton mot de passe.</p>
        <div style="background:#F4F5F7;border-radius:12px;padding:16px;line-height:1.7">Ton mail de connexion<br><strong>${escapeHtml(email)}</strong></div>
        <a href="${url}" style="display:block;text-align:center;padding:14px;border-radius:12px;font-weight:600;text-decoration:none;margin-top:16px;background:#0E0F11;color:#FFFFFF">Choisir mon mot de passe</a>
        <p style="font-size:12px;color:#5C626B;margin-top:20px;line-height:1.5">Ce lien est personnel et valable ${days} jours. Tu ne connais pas ${SALON.name} ? Ignore ce mail.</p>
      </div>
    </div>
  </div></body></html>`;
  const text = [
    `Ton compte est créé, ${firstName} !`, '',
    "Je t'ai créé un compte pour réserver tes coupes en ligne. Il te reste juste à choisir ton mot de passe.", '',
    `Ton mail de connexion : ${email}`, `Choisir mon mot de passe : ${url}`, '',
    `Ce lien est personnel et valable ${days} jours. Tu ne connais pas ${SALON.name} ? Ignore ce mail.`,
  ].join('\n');
  await deliver({ to: email, subject: `Ton compte ${SALON.name} est créé`, html, text });
}
