import { Link } from "react-router-dom";
import { Heart } from "lucide-react";
import { useBranding } from '@/hooks/useBranding';
import { useStatsOpen } from '@/hooks/useSettings';
import kottenMark from '@/assets/kotten-mark.svg';

export function PublicFooter() {
  const currentYear = new Date().getFullYear();
  const branding = useBranding();
  const statsOpen = useStatsOpen();

  return (
    <footer className="relative z-10 border-t border-border/50 bg-card/50 backdrop-blur-sm">
      <div className="container mx-auto px-4 py-8">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          {/* Logo & Copyright */}
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <img src={kottenMark} alt="" className="h-6 w-6" />
            <span>© {currentYear} {branding.brand_domain}</span>
            <span className="hidden sm:inline">·</span>
            <span className="hidden sm:inline-flex items-center gap-1">
              Skapad med <Heart className="w-3 h-3 text-primary fill-primary" /> av engagerade föräldrar
            </span>
          </div>

          {/* Links */}
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 sm:gap-x-6 text-sm">
            <Link to="/apps" className="text-muted-foreground hover:text-foreground transition-colors">
              Appar
            </Link>
            <Link to="/resurser" className="text-muted-foreground hover:text-foreground transition-colors">
              Resurser
            </Link>
            <Link to="/bladverket" className="text-muted-foreground hover:text-foreground transition-colors">
              Arbetsblad
            </Link>
            <a href="https://bildstod.skolappar.org/" className="text-muted-foreground hover:text-foreground transition-colors">
              Bildstöd
            </a>
            <Link to="/vad-ska-man-kunna" className="text-muted-foreground hover:text-foreground transition-colors">
              Vad ska man kunna?
            </Link>
            <Link to="/for-skolor" className="text-muted-foreground hover:text-foreground transition-colors">
              För skolor
            </Link>
            {statsOpen && (
              <Link to="/siffror" className="text-muted-foreground hover:text-foreground transition-colors">
                Siffror
              </Link>
            )}
            <Link to="/villkor" className="text-muted-foreground hover:text-foreground transition-colors">
              Villkor
            </Link>
            <Link to="/integritet" className="text-muted-foreground hover:text-foreground transition-colors">
              Integritet
            </Link>
            <Link to="/rapportera" className="text-muted-foreground hover:text-foreground transition-colors">
              Rapportera
            </Link>
            <span className="text-muted-foreground"># Magnus Froste</span>
          </div>
        </div>
        {/* The apps per subject – pages search engines can find */}
        <nav aria-label="Appar per ämne" className="mt-4 flex flex-wrap justify-center gap-x-3 gap-y-1 text-sm">
          {[["matte", "Matteappar"], ["sprak", "Språkappar"], ["stem", "STEM-appar"], ["samhalle", "Samhällsappar"], ["kreativt", "Kreativa appar"]].map(([slug, name]) => (
            <Link key={slug} to={`/appar/${slug}`} className="text-muted-foreground hover:text-foreground transition-colors">{name}</Link>
          ))}
        </nav>
        {/* What the gallery stands on – and where a parent can start */}
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Från Sverige{" · "}följer Lgr22{" · "}byggs i{" "}
          <a href="https://studio.shipholm.com/?utm_source=skolappar&utm_medium=referral" target="_blank" rel="noopener" className="underline underline-offset-4 hover:text-foreground">Shipholm Studio</a>
          {" · "}körs på{" "}
          <a href="https://shipholm.com/?utm_source=skolappar&utm_medium=referral" target="_blank" rel="noopener" className="underline underline-offset-4 hover:text-foreground">Shipholm</a>
          {" · "}AI-kraft från{" "}
          <a href="https://garageai.eu/?utm_source=skolappar&utm_medium=referral" target="_blank" rel="noopener" className="underline underline-offset-4 hover:text-foreground">GarageAI</a>
        </p>
      </div>
    </footer>
  );
}
