import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Hammer, Sparkles, Menu, BookOpen, TestTube2, Lightbulb, Home, Printer, Route } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { useBranding } from '@/hooks/useBranding';
import { DarkModeToggle } from '@/components/DarkModeToggle';
import logoFallback from '@/assets/kotten-mark.svg';

interface PublicNavProps {
  variant?: 'transparent' | 'solid';
}

export function PublicNav({ variant = 'transparent' }: PublicNavProps) {
  const branding = useBranding();
  const logoImage = branding.brand_logo_url || logoFallback;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  const isActive = (path: string) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(path);
  };

  const navClasses = variant === 'solid' 
    ? 'sticky top-0 z-50 bg-background/80 backdrop-blur-md border-b border-border/50'
    : 'relative z-20';

  const closeMobileMenu = () => setMobileMenuOpen(false);

  return (
    <nav className={navClasses}>
      <div className="container mx-auto px-4 py-4">
        <div className="flex items-center justify-between">
          {/* Logo */}
          <Link 
            to="/" 
            className="flex items-center gap-2 text-xl font-heading font-bold text-foreground hover:text-primary transition-colors"
          >
            <img src={logoImage} alt={branding.brand_name} className="w-8 h-8 transition-transform duration-200 hover:scale-110" />
            <span className="hidden xs:inline">{branding.brand_domain}</span>
          </Link>
          
          {/* Desktop Navigation */}
          <div className="hidden sm:flex items-center gap-3">
            <Button variant="ghost" size="sm" asChild className={cn("gap-1.5", isActive('/') && "bg-muted text-foreground")}>
              <Link to="/">
                <Home className="w-4 h-4" />
                Hem
              </Link>
            </Button>
            <Button variant="ghost" size="sm" asChild className={cn("gap-1.5", isActive('/ideer') && "bg-muted text-foreground")}>
              <Link to="/ideer">
                <Lightbulb className="w-4 h-4" />
                App-idéer
              </Link>
            </Button>
            <Button variant="ghost" size="sm" asChild className={cn(isActive('/bygg') && "bg-muted text-foreground")}>
              <Link to="/bygg">Bygg</Link>
            </Button>
            <Button variant="ghost" size="sm" asChild className={cn(isActive('/resurser') && "bg-muted text-foreground")}>
              <Link to="/resurser">Resurser</Link>
            </Button>
            <Button variant="ghost" size="sm" asChild className={cn("hidden lg:inline-flex", isActive('/bladverket') && "bg-muted text-foreground")}>
              <Link to="/bladverket">Arbetsblad</Link>
            </Button>
            <Button variant="ghost" size="sm" asChild className={cn("hidden xl:inline-flex", isActive('/stigen') && "bg-muted text-foreground")}>
              <Link to="/stigen">Stigen</Link>
            </Button>
            <Button variant="ghost" size="sm" asChild className={cn(isActive('/testa-din-app') && "bg-muted text-foreground")}>
              <Link to="/testa-din-app">Testa app</Link>
            </Button>
            <Button size="sm" asChild className="gap-1.5">
              <Link to="/tipsa">
                <Sparkles className="w-4 h-4" />
                Tipsa om en app
              </Link>
            </Button>
            <DarkModeToggle />
          </div>

          {/* Mobile Navigation */}
          <div className="flex sm:hidden items-center gap-2">
            <DarkModeToggle />
            
            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="h-9 w-9">
                  <Menu className="h-5 w-5" />
                  <span className="sr-only">Öppna meny</span>
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-72">
                <SheetHeader>
                  <SheetTitle className="flex items-center gap-2 text-left">
                    <img src={logoImage} alt={branding.brand_name} className="w-6 h-6 transition-transform duration-200 hover:scale-110" />
                    {branding.brand_domain}
                  </SheetTitle>
                </SheetHeader>
                
                <div className="mt-8 flex flex-col gap-2">
                  {/* Main links */}
                  <Link 
                    to="/" 
                    onClick={closeMobileMenu}
                    className={cn(
                      "flex items-center gap-3 px-3 py-3 rounded-xl transition-colors",
                      isActive('/') ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted"
                    )}
                  >
                    <Home className="w-5 h-5" />
                    <span className="font-medium">Startsida</span>
                  </Link>

                  <Link 
                    to="/ideer" 
                    onClick={closeMobileMenu}
                    className={cn(
                      "flex items-center gap-3 px-3 py-3 rounded-xl transition-colors",
                      isActive('/ideer') ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted"
                    )}
                  >
                    <Lightbulb className="w-5 h-5" />
                    <span className="font-medium">App-idéer</span>
                  </Link>
                  
                  <Link
                    to="/bygg"
                    onClick={closeMobileMenu}
                    className={cn(
                      "flex items-center gap-3 px-3 py-3 rounded-xl transition-colors",
                      isActive('/bygg') ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted"
                    )}
                  >
                    <Hammer className="w-5 h-5" />
                    <span className="font-medium">Så bygger du en skolapp</span>
                  </Link>

                  <Link 
                    to="/resurser" 
                    onClick={closeMobileMenu}
                    className={cn(
                      "flex items-center gap-3 px-3 py-3 rounded-xl transition-colors",
                      isActive('/resurser') ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted"
                    )}
                  >
                    <BookOpen className="w-5 h-5" />
                    <span className="font-medium">Resurser</span>
                  </Link>

                  <Link 
                    to="/testa-din-app" 
                    onClick={closeMobileMenu}
                    className={cn(
                      "flex items-center gap-3 px-3 py-3 rounded-xl transition-colors",
                      isActive('/testa-din-app') ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted"
                    )}
                  >
                    <TestTube2 className="w-5 h-5" />
                    <span className="font-medium">Testa app</span>
                  </Link>

                  <Link 
                    to="/bladverket" 
                    onClick={closeMobileMenu}
                    className={cn(
                      "flex items-center gap-3 px-3 py-3 rounded-xl transition-colors",
                      isActive('/bladverket') ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted"
                    )}
                  >
                    <Printer className="w-5 h-5" />
                    <span className="font-medium">Arbetsblad</span>
                  </Link>

                  <Link 
                    to="/stigen" 
                    onClick={closeMobileMenu}
                    className={cn(
                      "flex items-center gap-3 px-3 py-3 rounded-xl transition-colors",
                      isActive('/stigen') ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted"
                    )}
                  >
                    <Route className="w-5 h-5" />
                    <span className="font-medium">Stigen – studieplan F–9</span>
                  </Link>

                  <div className="my-2 border-t border-border" />

                  <Link 
                    to="/tipsa" 
                    onClick={closeMobileMenu}
                    className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-primary text-primary-foreground font-medium hover:bg-primary/90 transition-colors"
                  >
                    <Sparkles className="w-4 h-4" />
                    Tipsa om en app
                  </Link>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </div>
    </nav>
  );
}
