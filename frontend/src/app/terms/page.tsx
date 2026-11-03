'use client';

import { LegalPage, type LegalDoc } from '@/components/legal/LegalPage';
import { COMPANY_NAME, CONTACT_EMAIL } from '@/lib/contact';

// Template prepared for OnzScore; to be reviewed by a lawyer before launch.
const fr: LegalDoc = {
  title: 'Conditions générales d’utilisation',
  intro: `Les présentes conditions régissent l’utilisation du site et de l’application OnzScore, édités par ${COMPANY_NAME}. En créant un compte ou en utilisant le service, vous les acceptez.`,
  sections: [
    { title: 'Éditeur', body: [`OnzScore est édité par ${COMPANY_NAME}, société à responsabilité limitée immatriculée dans l’État du Maryland (États-Unis). Contact : ${CONTACT_EMAIL}.`] },
    { title: 'Nature du service', body: [
      'OnzScore est un outil d’analyse statistique du football : probabilités, pronostics, coupons et analyses de matchs produits par un modèle informatique.',
      'OnzScore n’est pas un opérateur de paris. Nous ne prenons aucun pari, ne détenons aucun fonds de joueur et ne versons aucun gain.',
      'Aucun pronostic n’est garanti. Les probabilités sont des estimations ; même les pronostics les plus confiants perdent régulièrement, comme le montre notre historique public. Toute décision de parier est prise sous votre seule responsabilité. Les analyses sont fournies à titre indicatif et ne constituent pas un conseil de pari.',
    ] },
    { title: 'Accès au service', body: [
      'Le service est réservé aux personnes âgées de 18 ans ou plus. En vous inscrivant, vous confirmez avoir 18 ans ou plus.',
      'Vous êtes responsable de la confidentialité de votre mot de passe et de l’exactitude des informations fournies. Un seul compte par personne.',
    ] },
    { title: 'Offres gratuite et VIP', body: [
      'L’offre gratuite donne accès au pronostic gratuit du jour, aux matchs, à une partie des marchés et à l’historique public.',
      'L’offre VIP donne accès à l’ensemble des marchés, des coupons et des analyses. Elle peut être obtenue :',
      [
        'par carte bancaire (paiement traité par Stripe) : abonnement mensuel renouvelé automatiquement, résiliable à tout moment depuis votre profil ; l’accès VIP reste actif jusqu’à la fin de la période payée ;',
        'par carte bancaire, en paiement unique (traité par Stripe) : pass VIP d’une durée fixe indiquée avant le paiement, sans abonnement ni renouvellement automatique ;',
        'par Mobile Money (paiement traité par CinetPay) : pass VIP d’une durée fixe indiquée avant le paiement, sans renouvellement automatique.',
      ],
      'Chaque nouveau compte bénéficie une seule fois d’un essai VIP gratuit de 3 jours, sans carte bancaire. Rien n’est prélevé à la fin de l’essai : le compte repasse simplement à l’offre gratuite.',
      'Les prix applicables sont ceux affichés au moment de l’achat.',
    ] },
    { title: 'Remboursements', body: [
      'Le contenu VIP est un service numérique accessible immédiatement après le paiement. Sauf disposition légale contraire, il n’est pas remboursable une fois activé.',
      `En cas de double paiement, d’erreur de facturation ou d’impossibilité d’accéder au VIP de notre fait, écrivez-nous à ${CONTACT_EMAIL} dans les 14 jours : nous corrigerons ou rembourserons.`,
    ] },
    { title: 'Parrainage', body: [
      'Chaque utilisateur dispose d’un code de parrainage. Lorsqu’une personne inscrite avec ce code effectue son premier paiement VIP, le parrain reçoit des jours VIP (durée indiquée dans votre profil), dans la limite d’un plafond mensuel.',
      'Une seule récompense par personne parrainée. Les jours de parrainage n’ont aucune valeur monétaire et ne sont ni échangeables ni remboursables.',
      'Toute fraude (faux comptes, comptes multiples, auto-parrainage) entraîne l’annulation des récompenses et peut entraîner la suspension du compte.',
    ] },
    { title: 'Assistant IA', body: ['Les réponses de l’assistant « OnzScore AI » sont générées automatiquement à partir des données du match. Elles peuvent contenir des erreurs et ne constituent pas un conseil. Le nombre de messages par jour est limité.'] },
    { title: 'Utilisation autorisée', body: [
      'Le contenu VIP est destiné à votre usage personnel. Il est interdit de le revendre, de le republier ou de le partager en masse (groupes WhatsApp ou Telegram payants, par exemple).',
      'Il est interdit d’extraire automatiquement les données du service, de tenter d’en contourner les protections ou d’en perturber le fonctionnement.',
    ] },
    { title: 'Jeu responsable', body: ['Les paris comportent un risque de perte d’argent et de dépendance. Ne pariez jamais l’argent dont vous avez besoin. Notre page « Jeu responsable » indique où trouver de l’aide.'] },
    { title: 'Responsabilité', body: [
      'Le service est fourni « en l’état ». Les données sportives proviennent de fournisseurs tiers et peuvent comporter des retards ou des erreurs.',
      `Dans les limites permises par la loi, ${COMPANY_NAME} ne saurait être tenue responsable des pertes liées à des paris, ni des dommages indirects résultant de l’utilisation du service.`,
    ] },
    { title: 'Suspension et suppression', body: ['Vous pouvez supprimer votre compte à tout moment depuis votre profil. Nous pouvons suspendre un compte en cas de violation des présentes conditions.'] },
    { title: 'Modifications', body: ['Nous pouvons modifier ces conditions. La date de mise à jour figure en haut de la page ; en cas de changement important, nous vous en informerons dans l’application.'] },
    { title: 'Droit applicable', body: ['Les présentes conditions sont régies par le droit de l’État du Maryland (États-Unis), sans préjudice des dispositions protectrices impératives du pays de résidence du consommateur.'] },
  ],
};

const en: LegalDoc = {
  title: 'Terms of Service',
  intro: `These terms govern the use of the OnzScore website and app, published by ${COMPANY_NAME}. By creating an account or using the service, you accept them.`,
  sections: [
    { title: 'Publisher', body: [`OnzScore is published by ${COMPANY_NAME}, a limited liability company registered in the State of Maryland (USA). Contact: ${CONTACT_EMAIL}.`] },
    { title: 'What the service is', body: [
      'OnzScore is a football statistical analysis tool: probabilities, predictions, coupons and match analyses produced by a computer model.',
      'OnzScore is not a betting operator. We do not take bets, hold player funds or pay out winnings.',
      'No prediction is guaranteed. Probabilities are estimates; even the most confident predictions lose regularly, as our public track record shows. Any decision to bet is yours alone. Analyses are indicative only and are not betting advice.',
    ] },
    { title: 'Access', body: [
      'The service is for people aged 18 or over. By signing up you confirm you are 18 or older.',
      'You are responsible for keeping your password confidential and for the accuracy of the information you provide. One account per person.',
    ] },
    { title: 'Free and VIP plans', body: [
      'The free plan includes the daily free pick, matches, part of the markets and the public track record.',
      'VIP includes every market, coupon and analysis. It can be obtained:',
      [
        'by card (payment processed by Stripe): a monthly subscription that renews automatically and can be cancelled at any time from your profile; VIP stays active until the end of the paid period;',
        'by card as a one-off payment (processed by Stripe): a VIP pass of a fixed length shown before payment, with no subscription and no automatic renewal;',
        'by Mobile Money (payment processed by CinetPay): a VIP pass of a fixed length shown before payment, with no automatic renewal.',
      ],
      'Each new account gets a free 3-day VIP trial once, with no card. Nothing is charged when it ends: the account simply returns to the free plan.',
      'The prices that apply are those shown at the time of purchase.',
    ] },
    { title: 'Refunds', body: [
      'VIP content is a digital service available immediately after payment. Unless the law says otherwise, it is not refundable once activated.',
      `If you were charged twice, billed in error, or could not access VIP because of us, write to ${CONTACT_EMAIL} within 14 days and we will fix it or refund you.`,
    ] },
    { title: 'Referrals', body: [
      'Every user has a referral code. When someone who signed up with it makes their first VIP payment, the referrer receives VIP days (the number is shown in your profile), up to a monthly cap.',
      'One reward per referred person. Referral days have no cash value and cannot be exchanged or refunded.',
      'Fraud (fake or multiple accounts, self-referral) cancels the rewards and may lead to suspension of the account.',
    ] },
    { title: 'AI assistant', body: ['Answers from "OnzScore AI" are generated automatically from the match data. They can be wrong and are not advice. The number of messages per day is limited.'] },
    { title: 'Acceptable use', body: [
      'VIP content is for your personal use. Reselling, republishing or mass-sharing it (for example in paid WhatsApp or Telegram groups) is not allowed.',
      'Automated extraction of data from the service, attempts to bypass its protections or to disrupt it are not allowed.',
    ] },
    { title: 'Responsible gambling', body: ['Betting carries a risk of losing money and of addiction. Never bet money you need. Our Responsible use page lists where to find help.'] },
    { title: 'Liability', body: [
      'The service is provided "as is". Sports data comes from third-party providers and may be delayed or contain errors.',
      `To the extent permitted by law, ${COMPANY_NAME} is not liable for betting losses or for indirect damages arising from use of the service.`,
    ] },
    { title: 'Suspension and deletion', body: ['You can delete your account at any time from your profile. We may suspend an account that breaches these terms.'] },
    { title: 'Changes', body: ['We may update these terms. The date at the top shows the latest version; we will tell you in the app about any significant change.'] },
    { title: 'Governing law', body: ['These terms are governed by the laws of the State of Maryland (USA), without prejudice to the mandatory consumer protections of the user’s country of residence.'] },
  ],
};

export default function TermsPage() {
  return <LegalPage docs={{ fr, en }} />;
}
