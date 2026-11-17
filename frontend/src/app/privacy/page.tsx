'use client';

import { LegalPage, type LegalDoc } from '@/components/legal/LegalPage';
import { COMPANY_NAME, CONTACT_EMAIL } from '@/lib/contact';

// Template prepared for OnzScore; to be reviewed by a lawyer before launch.
// Keep it in line with what the code actually stores (see the services' migrations).
const fr: LegalDoc = {
  title: 'Politique de confidentialité',
  intro: `Cette politique explique quelles données OnzScore (${COMPANY_NAME}) collecte, pourquoi, avec qui elles sont partagées et quels sont vos droits.`,
  sections: [
    { title: 'Données que nous collectons', body: [[
      'Compte : nom d’utilisateur, adresse email, mot de passe (stocké uniquement sous forme chiffrée irréversible), date de confirmation de votre âge.',
      'Abonnement et paiements : offre, statut, montants, moyen de paiement utilisé et identifiants de transaction. Nous ne recevons jamais votre numéro de carte ni votre code Mobile Money.',
      'Utilisation : vos propres pronostics (« Mes pronostics »), votre code de parrainage et, le cas échéant, le compte qui vous a parrainé.',
      'Notifications : si vous les activez, l’adresse technique fournie par votre navigateur pour vous envoyer des notifications, et votre langue.',
      'Sécurité : les informations de session nécessaires pour vous garder connecté, des compteurs d’usage et des identifiants pseudonymisés pour prévenir les essais gratuits répétés.',
    ]] },
    { title: 'Ce que nous ne faisons pas', body: ['Nous ne vendons pas vos données et ne les utilisons pas pour de la publicité ciblée. Nous ne partageons pas vos données avec des opérateurs de paris.'] },
    { title: 'Pourquoi nous les utilisons', body: [[
      'fournir le service et votre accès VIP ;',
      'traiter les paiements et prévenir la fraude (y compris au parrainage) ;',
      'vous envoyer les emails nécessaires (validation de l’adresse et réinitialisation du mot de passe) et les notifications que vous avez activées ;',
      'calculer les résultats publics des pronostics, qui ne contiennent aucune donnée personnelle.',
    ]] },
    { title: 'Prestataires', body: [
      'Nous faisons appel à des prestataires qui traitent des données pour notre compte :',
      [
        'Stripe (paiements par carte) et CinetPay (paiements Mobile Money) ;',
        'Z.ai : les questions posées à l’assistant OnzScore AI lui sont transmises avec les données du match, sans votre nom ni votre email. Nous ne conservons pas le contenu de ces conversations, seulement le nombre de messages du jour ;',
        'Amazon Web Services (envoi des emails), notre hébergeur et Cloudflare Turnstile, lorsqu’il est activé, pour vérifier les inscriptions ;',
        'les services de notification de votre navigateur (Google, Apple, Mozilla) si vous activez les notifications.',
      ],
      'Ces prestataires peuvent être situés hors de votre pays, notamment aux États-Unis et en Asie.',
    ] },
    { title: 'Cookies et stockage local', body: [
      'Nous utilisons uniquement des cookies et un stockage local nécessaires au fonctionnement : votre session, votre langue, le code de parrainage d’un lien d’invitation (30 jours), votre choix sur la bannière d’installation et les combinés que vous enregistrez sur votre appareil. Aucun cookie publicitaire.',
    ] },
    { title: 'Durée de conservation', body: [
      'Un cookie de sécurité signé permet de reconnaître le navigateur pendant 180 jours. Nous conservons des empreintes protégées de l’adresse e-mail et de cet identifiant pour vérifier si un essai a déjà été accordé, y compris après suppression du compte. Ces empreintes ne contiennent ni le mot de passe ni l’adresse e-mail en clair.',
      'Vos données de compte sont conservées tant que votre compte existe. Lorsque vous supprimez votre compte, vos données de compte et vos pronostics sont effacés ; les traces de paiement peuvent être conservées le temps exigé par les obligations comptables et légales.',
    ] },
    { title: 'Vos droits', body: [
      `Vous pouvez accéder à vos données, les corriger, demander leur suppression ou vous opposer à un traitement en écrivant à ${CONTACT_EMAIL}. Vous pouvez aussi supprimer votre compte directement depuis votre profil.`,
      'Si vous résidez en Côte d’Ivoire, vous bénéficiez des droits prévus par la loi n° 2013-450 du 19 juin 2013 relative à la protection des données à caractère personnel et pouvez saisir l’ARTCI.',
    ] },
    { title: 'Mineurs', body: ['OnzScore est réservé aux personnes de 18 ans ou plus. Nous supprimons tout compte dont nous apprenons qu’il appartient à un mineur.'] },
    { title: 'Sécurité', body: ['Les communications sont chiffrées (HTTPS), les mots de passe sont stockés sous forme chiffrée irréversible et l’accès aux données est limité aux services qui en ont besoin.'] },
    { title: 'Modifications', body: ['Nous pouvons mettre à jour cette politique ; la date en haut de la page indique la dernière version.'] },
  ],
};

const en: LegalDoc = {
  title: 'Privacy Policy',
  intro: `This policy explains what data OnzScore (${COMPANY_NAME}) collects, why, who it is shared with and what your rights are.`,
  sections: [
    { title: 'Data we collect', body: [[
      'Account: username, email address, password (stored only as an irreversible hash), the date you confirmed your age.',
      'Subscription and payments: plan, status, amounts, the payment method used and transaction identifiers. We never receive your card number or Mobile Money PIN.',
      'Usage: your own picks ("My picks"), your referral code and, where relevant, the account that referred you.',
      'Notifications: if you turn them on, the technical address your browser provides to send them, and your language.',
      'Security: session information needed to keep you signed in, usage counters and pseudonymous identifiers to prevent repeated free trials.',
    ]] },
    { title: 'What we do not do', body: ['We do not sell your data or use it for targeted advertising. We do not share your data with betting operators.'] },
    { title: 'Why we use it', body: [[
      'to provide the service and your VIP access;',
      'to process payments and prevent fraud (including referral fraud);',
      'to send necessary emails (email verification and password reset) and the notifications you turned on;',
      'to compute the public prediction results, which contain no personal data.',
    ]] },
    { title: 'Service providers', body: [
      'We use providers that process data on our behalf:',
      [
        'Stripe (card payments) and CinetPay (Mobile Money payments);',
        'Z.ai: questions asked to the OnzScore AI assistant are sent to it with the match data, without your name or email. We do not keep the content of these conversations, only the number of messages that day;',
        'Amazon Web Services (sending emails), our hosting provider and Cloudflare Turnstile, when enabled, to verify registrations;',
        'your browser’s notification services (Google, Apple, Mozilla) if you turn notifications on.',
      ],
      'These providers may be located outside your country, notably in the United States and Asia.',
    ] },
    { title: 'Cookies and local storage', body: [
      'We only use cookies and local storage needed for the service to work: your session, your language, the referral code from an invite link (30 days), your choice on the install banner and combos you save on your device. No advertising cookies.',
    ] },
    { title: 'How long we keep it', body: [
      'A signed security cookie recognizes the browser for 180 days. We retain protected hashes of the email address and that identifier to check whether a trial was already granted, including after account deletion. These hashes contain neither the password nor the plain email address.',
      'Account data is kept while your account exists. When you delete your account, your account data and picks are erased; payment records may be kept as long as accounting and legal obligations require.',
    ] },
    { title: 'Your rights', body: [
      `You can access, correct or ask us to delete your data, or object to its use, by writing to ${CONTACT_EMAIL}. You can also delete your account directly from your profile.`,
      'Residents of Côte d’Ivoire have the rights set out in Law No. 2013-450 of 19 June 2013 on the protection of personal data and may contact the ARTCI.',
    ] },
    { title: 'Minors', body: ['OnzScore is for people aged 18 or over. We delete any account we learn belongs to a minor.'] },
    { title: 'Security', body: ['Connections are encrypted (HTTPS), passwords are stored as irreversible hashes, and access to data is limited to the services that need it.'] },
    { title: 'Changes', body: ['We may update this policy; the date at the top shows the latest version.'] },
  ],
};

export default function PrivacyPage() {
  return <LegalPage docs={{ fr, en }} updated="2026-11-16" />;
}
