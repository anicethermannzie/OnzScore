'use strict';

const { CODE_TTL_MINUTES } = require('../utils/otp');

// Every e-mail the service sends, in the account's language. Plain text on purpose: it reads the
// same everywhere and nothing in it can be mistaken for a link we did not write.
// No wording about betting: OnzScore is a statistics tool.

const TEXTS = {
  fr: {
    verify_link: ({ url }) => ({
      subject: 'Confirmez votre adresse e-mail OnzScore',
      text:
        `Pour confirmer votre adresse e-mail, ouvrez ce lien :\n\n${url}\n\n`
        + 'Ce lien est valable 24 heures.\n\n'
        + 'Votre essai VIP de 72 heures démarre à la confirmation, uniquement si cette adresse et cet appareil n’ont jamais bénéficié d’un essai.\n\n'
        + 'Si vous n’êtes pas à l’origine de cette demande, ignorez ce message : rien ne changera sur le compte.',
    }),
    verify_email: ({ code }) => ({
      subject: 'Votre code de vérification OnzScore',
      text:
        `Votre code de vérification OnzScore : ${code}\n\n`
        + `Il est valable ${CODE_TTL_MINUTES} minutes. Saisissez-le dans l’application pour confirmer votre adresse e-mail.\n\n`
        + 'Ne partagez jamais ce code : personne chez OnzScore ne vous le demandera. '
        + 'Si vous n’êtes pas à l’origine de cette demande, ignorez ce message, rien ne changera sur le compte.',
    }),
    new_device: ({ code, device }) => ({
      subject: 'Votre code de connexion OnzScore',
      text:
        `Votre code de connexion OnzScore : ${code}\n\n`
        + `Quelqu’un vient de saisir le mot de passe de votre compte depuis un appareil que nous ne connaissons pas${device ? ` (${device})` : ''}. `
        + `Saisissez ce code pour terminer la connexion. Il est valable ${CODE_TTL_MINUTES} minutes.\n\n`
        + 'Si ce n’est pas vous, ne communiquez pas ce code et changez votre mot de passe dès maintenant.',
    }),
    password_reset: ({ url }) => ({
      subject: 'Réinitialisez votre mot de passe OnzScore',
      text:
        'Quelqu’un a demandé la réinitialisation du mot de passe de ce compte OnzScore.\n\n'
        + `Réinitialiser le mot de passe : ${url}\n\n`
        + 'Ce lien expire dans 1 heure. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message : votre mot de passe ne changera pas.',
    }),
  },
  en: {
    verify_link: ({ url }) => ({
      subject: 'Confirm your OnzScore email address',
      text:
        `To confirm your email address, open this link:\n\n${url}\n\n`
        + 'This link is valid for 24 hours.\n\n'
        + 'Your 72-hour VIP trial starts when you confirm, and only if this address and this device have never had a trial.\n\n'
        + 'If you did not make this request, ignore this message: nothing will change on the account.',
    }),
    verify_email: ({ code }) => ({
      subject: 'Your OnzScore verification code',
      text:
        `Your OnzScore verification code: ${code}\n\n`
        + `It is valid for ${CODE_TTL_MINUTES} minutes. Enter it in the app to confirm your e-mail address.\n\n`
        + 'Never share this code: nobody at OnzScore will ask for it. '
        + 'If you did not make this request, ignore this message and nothing will change on the account.',
    }),
    new_device: ({ code, device }) => ({
      subject: 'Your OnzScore sign-in code',
      text:
        `Your OnzScore sign-in code: ${code}\n\n`
        + `Someone just entered your account password from a device we do not recognise${device ? ` (${device})` : ''}. `
        + `Enter this code to finish signing in. It is valid for ${CODE_TTL_MINUTES} minutes.\n\n`
        + 'If this was not you, do not share the code and change your password now.',
    }),
    password_reset: ({ url }) => ({
      subject: 'Reset your OnzScore password',
      text:
        'Someone requested a password reset for this OnzScore account.\n\n'
        + `Reset your password: ${url}\n\n`
        + 'This link expires in 1 hour. If you did not request this, you can ignore this email: your password will not change.',
    }),
  },
};

/**
 * @param {'verify_email'|'verify_link'|'new_device'|'password_reset'} kind @param {'fr'|'en'} locale
 * Every type listed above must exist in both languages: tests/emailTemplates.test.js reads this line.
 * An unknown type fails here, loudly and before anything is sent, instead of as a TypeError.
 */
function render(kind, locale, vars) {
  const language = Object.prototype.hasOwnProperty.call(TEXTS, locale) ? locale : 'fr';
  // Own properties only: "toString" or "constructor" are not templates.
  if (!Object.prototype.hasOwnProperty.call(TEXTS[language], kind)) throw new Error(`Unknown e-mail template: ${kind}/${language}`);
  return TEXTS[language][kind](vars);
}

module.exports = { render };
