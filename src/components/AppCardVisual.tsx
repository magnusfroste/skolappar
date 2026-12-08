import { Link, useNavigate } from 'react-router-dom';
import { ChevronUp, MessageCircle, Eye } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { AppThumbnail } from '@/components/AppThumbnail';
import { NeedsInternet } from '@/components/NeedsInternet';

interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
  type: string;
}

interface AppCardVisualProps {
  id: string;
  /** the readable address: /app/<slug> */
  slug?: string | null;
  title: string;
  description: string;
  url: string;
  imageUrl?: string;
  upvotesCount: number;
  commentsCount: number;
  clicksCount: number;
  creatorId?: string;
  creatorName?: string;
  categories: Category[];
  hasUpvoted?: boolean;
  onUpvote?: () => void;
  needsInternet?: string[];
}

export function AppCardVisual({
  id,
  slug,
  title,
  description,
  url,
  imageUrl,
  upvotesCount,
  commentsCount,
  clicksCount,
  creatorId,
  creatorName,
  categories,
  hasUpvoted,
  onUpvote,
  needsInternet,
}: AppCardVisualProps) {
  const navigate = useNavigate();

  return (
    <Link to={`/app/${slug || id}`} className="block group">
      <Card className="overflow-hidden border-0 bg-card/90 backdrop-blur-sm shadow-playful hover:shadow-playful-lg transition-all duration-300 hover:-translate-y-2 hover:border-primary/20">
        {/* Thumbnail */}
        <div className="relative aspect-video overflow-hidden">
          <AppThumbnail
            title={title}
            imageUrl={imageUrl}
            appUrl={url}
            categories={categories}
            imageClassName="group-hover:scale-110 transition-transform duration-500 ease-out"
          />
          
          {/* Gradient overlay on hover */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
          
          {/* Upvote overlay */}
          <Button
            variant={hasUpvoted ? "default" : "secondary"}
            size="sm"
            className={`absolute top-3 right-3 flex-col h-auto py-1.5 px-2.5 gap-0 transition-all duration-200 hover:scale-110 ${
              hasUpvoted 
                ? 'bg-primary text-primary-foreground shadow-lg' 
                : 'border border-border bg-card text-card-foreground opacity-100 shadow-playful'
            }`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onUpvote?.();
            }}
          >
            <ChevronUp className={`w-4 h-4 transition-transform duration-200 ${hasUpvoted ? 'animate-bounce' : ''}`} />
            <span className="text-xs font-bold">{upvotesCount}</span>
          </Button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-3">
          <div>
            <h3 className="font-heading font-bold text-base line-clamp-1 group-hover:text-primary transition-colors duration-200">
              {title}
            </h3>
            <p className="text-sm text-muted-foreground line-clamp-2 mt-1 group-hover:text-muted-foreground/80 transition-colors duration-200">
              {description}
            </p>
          </div>

          {/* Categories */}
          <div className="flex flex-wrap gap-1.5">
            {categories.slice(0, 3).map((cat, index) => (
              <Badge
                key={cat.id}
                variant="secondary"
                className="text-xs font-medium px-2 py-0.5 transition-all duration-200 hover:scale-105"
                style={{
                  backgroundColor: `${cat.color}15`,
                  color: cat.color,
                  transitionDelay: `${index * 50}ms`,
                }}
              >
                {cat.icon} {cat.name}
              </Badge>
            ))}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between pt-1 text-sm text-muted-foreground">
            <div className="flex items-center gap-3 min-w-0">
              {creatorName && creatorId ? (
                <button
                  type="button"
                  className="truncate hover:text-primary transition-colors text-xs font-medium"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    navigate(`/profil/${creatorId}`);
                  }}
                >
                  {creatorName}
                </button>
              ) : creatorName ? (
                <span className="truncate text-xs">{creatorName}</span>
              ) : null}
              <span className="flex items-center gap-1 text-xs group-hover:text-foreground/70 transition-colors">
                <Eye className="w-3 h-3" />
                {clicksCount}
              </span>
              <NeedsInternet needs={needsInternet} />
            </div>
          </div>
        </div>
      </Card>
    </Link>
  );
}
