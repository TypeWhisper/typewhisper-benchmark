/** Set when typewhisper.com shows this app inside its own page (src/embed.tsx), null on the site of its own. */
export interface Embed {
  /** Called after the app changed the address, so the page can update links that depend on it. */
  onUrlChange?: () => void;
  /** The page's own title, kept for the plain leaderboard. */
  title: string;
}

let current: Embed | null = null;

export const setEmbed = (embed: Embed): void => {
  current = embed;
};
export const embed = (): Embed | null => current;
