import { PageHero } from "@/components/site/page-hero";
import { site } from "@/lib/site";

export function LegalPage({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return (
    <>
      <PageHero eyebrow="Policies" title={title} intro={intro} />
      <article className="mx-auto max-w-3xl px-5 py-16 sm:px-8">
        <p className="text-sm text-muted-foreground">Last updated: {site.policiesUpdated}</p>
        <div className="nw-prose">{children}</div>
      </article>
    </>
  );
}
