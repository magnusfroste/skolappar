import { Link } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Printer } from "lucide-react";
import { PublicNav } from "@/components/PublicNav";
import { PublicFooter } from "@/components/PublicFooter";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
// The same file the server prerenders (server/prerender.mjs, FOR_SCHOOLS): one text, two readers.
import source from "../../server/content/for-skolor.md?raw";

const head = /^---\n([\s\S]*?)\n---\n/.exec(source.replace(/\r\n?/g, "\n"));
const field = (key: string) => new RegExp(`^${key}:\\s*(.+)$`, "m").exec(head?.[1] || "")?.[1].trim() || "";
const markdown = head ? source.replace(/\r\n?/g, "\n").slice(head[0].length).trim() : source;

/**
 * "För skolor": for the principal, the IT department and the data protection officer – what is kept,
 * where it runs, how apps are reviewed. Teachers forward it, often as a PDF, so it prints cleanly.
 * The text is server/content/for-skolor.md; every claim there is checked against the code.
 */
export default function ForSchools() {
  return (
    <>
      <SEO title={field("title")} description={field("description")} url="/for-skolor" />

      <div className="for-skolor min-h-screen bg-background flex flex-col">
        <div className="print:hidden">
          <PublicNav variant="solid" />
        </div>

        <main className="flex-1 container max-w-3xl mx-auto px-4 py-10 md:py-12 print:max-w-none print:p-0">
          <div className="mb-6 flex justify-end print:hidden">
            <Button variant="outline" size="sm" className="gap-2 rounded-full" onClick={() => window.print()}>
              <Printer className="h-4 w-4" aria-hidden="true" /> Skriv ut eller spara som PDF
            </Button>
          </div>
          <article className="min-w-0 break-words">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                h1: ({ children }) => <h1 className="text-3xl md:text-4xl font-heading font-bold text-foreground mb-4 text-balance">{children}</h1>,
                h2: ({ children }) => <h2 className="text-xl md:text-2xl font-heading font-bold text-foreground mt-10 mb-3 print:mt-6 break-after-avoid">{children}</h2>,
                p: ({ children }) => <p className="text-muted-foreground leading-relaxed mb-4 print:text-black">{children}</p>,
                ul: ({ children }) => <ul className="list-disc pl-6 space-y-2 mb-4 text-muted-foreground print:text-black">{children}</ul>,
                li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                strong: ({ children }) => <strong className="font-semibold text-foreground print:text-black">{children}</strong>,
                // the "Kort" box at the top: the whole answer in one place
                blockquote: ({ children }) => (
                  <aside className="for-skolor-kort my-6 rounded-2xl border-2 border-primary/40 bg-primary/5 p-5 md:p-6 [&>p]:mb-2 [&>ul]:mb-0 print:break-inside-avoid">
                    {children}
                  </aside>
                ),
                a: ({ href = "", children }) =>
                  href.startsWith("/") ? (
                    <Link to={href} className="text-primary underline underline-offset-2 hover:text-primary/80">{children}</Link>
                  ) : (
                    <a href={href} {...(href.startsWith("http") ? { target: "_blank", rel: "noopener" } : {})}
                      className="text-primary underline underline-offset-2 hover:text-primary/80">{children}</a>
                  ),
              }}
            >
              {markdown}
            </ReactMarkdown>
          </article>
        </main>

        <div className="print:hidden">
          <PublicFooter />
        </div>
      </div>
    </>
  );
}
