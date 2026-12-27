import { AppHeader, PageContainer, PageHeader } from '@festgrid/ui';
import Markdown, { type Components } from 'react-markdown';
import { Link } from '@/i18n/navigation';

const LINK_CLASS =
  'font-medium underline underline-offset-4 break-words rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary';

const MARKDOWN_COMPONENTS: Components = {
  h2: ({ children }) => <h2 className="pt-4 text-xl font-bold">{children}</h2>,
  h3: ({ children }) => <h3 className="pt-2 text-lg font-bold">{children}</h3>,
  p: ({ children }) => <p className="leading-relaxed">{children}</p>,
  ul: ({ children }) => <ul className="list-disc space-y-2 ps-6 leading-relaxed">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal space-y-2 ps-6 leading-relaxed">{children}</ol>,
  // A path of this site keeps the reader's language; anything else is a plain anchor.
  a: ({ href, children }) =>
    href?.startsWith('/') ? (
      <Link href={href} className={LINK_CLASS}>
        {children}
      </Link>
    ) : (
      <a href={href} className={LINK_CLASS}>
        {children}
      </a>
    ),
};

export function LegalDocumentView({ title, lastUpdatedText, body }: { title: string; lastUpdatedText: string; body: string }) {
  return (
    <PageContainer fullWidth={false} className="max-w-3xl lg:min-w-0">
      <AppHeader />
      <PageHeader title={title} description={lastUpdatedText} />
      <div className="space-y-4">
        <Markdown components={MARKDOWN_COMPONENTS}>{body}</Markdown>
      </div>
    </PageContainer>
  );
}
