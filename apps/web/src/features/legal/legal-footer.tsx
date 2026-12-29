import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';

const LINK_CLASS =
  'inline-flex min-h-11 items-center whitespace-nowrap rounded-md px-2 text-muted-foreground hover:text-foreground hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary';

/**
 * The small Terms / Privacy links at the end of the home page (owner 2026-12-29). In the flow, never fixed: `mt-auto` in `<main>`'s
 * flex column puts it at the bottom of the screen on a short page and after the last card on a long one. The home page renders it
 * outside its Suspense boundary, so both links are in the server HTML. The 9 px text is the owner's exception A-13.
 */
export function LegalFooter() {
  const t = useTranslations('Legal');
  const tMenu = useTranslations('UserMenu');

  return (
    <footer className="mt-auto shrink-0 px-4 pt-5 lg:px-8 lg:pb-2 lg:pt-6">
      <nav
        aria-label={t('footerNav')}
        className="flex flex-wrap items-center justify-center gap-1 border-t border-dashed border-ink/40 font-mono text-[9px] font-bold uppercase tracking-wider"
      >
        <Link href="/terms" className={LINK_CLASS}>
          {tMenu('terms')}
        </Link>
        <span aria-hidden="true" className="text-ink">
          ·
        </span>
        <Link href="/privacy" className={LINK_CLASS}>
          {tMenu('privacy')}
        </Link>
      </nav>
    </footer>
  );
}
