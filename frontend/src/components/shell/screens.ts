import { tk } from '@/i18n/translate';

export type BottomTab = 'matches' | 'live' | 'vip' | 'favorites' | 'analyses';

export interface Screen {
  /** Header title (English source string, translated where it is rendered). */
  title: string;
  /** What the "?" button explains: one or two plain sentences about this screen. */
  help: string;
  /** The bottom-bar entry this screen belongs to, when it is one of the five. */
  tab?: BottomTab;
  /** Screens reached from another one show a back arrow instead of the menu button. */
  back?: string;
  /** The page-specific header button. */
  action?: 'live';
}

const HELP_DEFAULT = tk('OnzScore shows football statistics and the probabilities its model calculates. Nothing here is a guarantee.');

const EXACT: Record<string, Screen> = {
  '/': {
    title: tk('Matches'),
    tab: 'matches',
    action: 'live',
    help: tk('Each match shows the chance the model gives the home side, the draw and the away side, then six figures in percent. A figure is a probability, never a certainty.'),
  },
  '/live': {
    title: tk('Live'),
    tab: 'live',
    help: tk('Matches being played right now, with the score and the minute. The live reading sets what the model saw before kick-off against the score.'),
  },
  '/vip': {
    title: tk('VIP'),
    tab: 'vip',
    help: tk('VIP opens every figure of every match: the 18 markets, all the signals and the detailed analysis.'),
  },
  '/favorites': {
    title: tk('Favorites'),
    tab: 'favorites',
    help: tk('The matches and the competitions you marked with a star. Stars are kept on this device.'),
  },
  '/analyses': {
    title: tk('Analyses'),
    tab: 'analyses',
    help: tk('The selections the model picked out today and the weekend set, each with its probability.'),
  },
  '/matches': { title: tk('Matches'), back: '/', help: HELP_DEFAULT },
  '/picks': { title: tk('Analyses'), back: '/analyses', help: HELP_DEFAULT },
  '/predictions': { title: tk('Analyses'), back: '/analyses', help: HELP_DEFAULT },
  '/profile': { title: tk('Profile'), help: tk('Your account, your plan and your personal reminders.') },
  '/settings': { title: tk('Settings'), help: tk('Language, notifications and what the match list shows.') },
  '/leagues': { title: tk('Competitions'), help: tk('Every competition OnzScore follows. Star one to see it first in the match list.') },
  '/track-record': { title: tk('Model record'), help: tk('How often the model was right, measured on finished matches. Misses are counted too.') },
  '/teams': { title: tk('Teams'), help: tk('Type the name of a team to see its match of the day and its next matches, whatever the date.') },
  '/stats/streaks': { title: tk('Team streaks'), help: tk('Teams on a run of wins, matches unbeaten, matches with over 2.5 goals or both teams scoring, counted on finished matches of the season.') },
  '/stats/head-to-head': { title: tk('Head-to-head'), help: tk('For today’s matches: how many times the two teams met lately and who won.') },
  '/stats/goals': { title: tk('Goal stats'), help: tk('Goals per match and the share of matches over 1.5, 2.5 and 3.5 goals, team by team.') },
  '/stats/half-time': { title: tk('Half-time and full time'), help: tk('How matches went from half-time to full time: the nine combinations, for the season and, for VIP members, for today’s matches.') },
  '/my-picks': { title: tk('My selections'), help: tk('The outcomes you chose, locked at kick-off and compared with the result.') },
  '/my-coupons': { title: tk('My combos'), back: '/my-picks', help: tk('The combos you saved, locked at the first kick-off and checked after the matches.') },
  '/login': { title: tk('Sign In'), back: '/', help: HELP_DEFAULT },
  '/register': { title: tk('Create an account'), back: '/', help: HELP_DEFAULT },
  '/forgot-password': { title: tk('Forgot password'), back: '/login', help: HELP_DEFAULT },
  '/reset-password': { title: tk('New password'), back: '/login', help: HELP_DEFAULT },
  '/contact': { title: tk('Contact us'), help: HELP_DEFAULT },
  '/responsible-gaming': { title: tk('Responsible use'), help: HELP_DEFAULT },
  '/terms': { title: tk('Terms of Service'), help: HELP_DEFAULT },
  '/privacy': { title: tk('Privacy Policy'), help: HELP_DEFAULT },
};

const PREFIX: [string, Screen][] = [
  ['/predictions/', { title: tk('Match'), back: '/', help: tk('The probabilities of this match, the recent form of both teams, their last meetings and the goal figures.') }],
  ['/teams/', { title: tk('Team'), back: '/teams', help: tk('A team’s recent form, its next matches and its season statistics.') }],
  ['/leagues/', { title: tk('Competition'), back: '/leagues', help: tk('The table and the matches of this competition.') }],
  ['/billing/', { title: tk('VIP'), back: '/vip', help: HELP_DEFAULT }],
];

/** Pages that keep their own chrome: the public landing and the first-run welcome. */
const BARE = ['/decouvrir', '/welcome'];

export const hasShell = (pathname: string) => !BARE.some((p) => pathname === p || pathname.startsWith(`${p}/`));

export function screenFor(pathname: string): Screen {
  const exact = EXACT[pathname];
  if (exact) return exact;
  const prefixed = PREFIX.find(([prefix]) => pathname.startsWith(prefix));
  return prefixed ? prefixed[1] : { title: 'OnzScore', help: HELP_DEFAULT };
}
