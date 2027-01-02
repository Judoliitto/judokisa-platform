import type { ReactNode } from "react";

export interface PageHeroProps {
  /** The page's main heading. */
  heading: string;
  /** One sentence under the heading. */
  intro: string;
  /** The photo's addresses: a wide one, and one cropped for the phone. Decorative. */
  image: { web: string; phone: string };
  /** What sits over the band's lower edge, e.g. the search. */
  children?: ReactNode;
}

/**
 * The band at the top of the front page (prototype F1): a photo across the window, the page's
 * heading and one sentence on skewed blocks, and the search over its lower edge. The blocks are
 * opaque, so the text's contrast doesn't depend on the photo.
 */
export function PageHero({ heading, intro, image, children }: PageHeroProps) {
  return (
    <div className="flex flex-col">
      <div className="relative flex min-h-hero flex-col justify-end overflow-hidden bg-navy-800 pb-12 lg:pb-20">
        <picture>
          {/* The same width as the `lg` breakpoint. */}
          <source media="(width >= 64rem)" srcSet={image.web} />
          <img
            src={image.phone}
            alt=""
            fetchPriority="high"
            className="absolute inset-0 size-full object-cover object-hero"
          />
        </picture>
        <div className="relative mx-auto flex w-full max-w-page flex-col items-start px-4 lg:px-10">
          <h1 className="max-w-full skew-band bg-navy-600 px-4 py-2 font-display text-display font-extrabold text-on-navy uppercase italic lg:px-8 lg:py-3">
            <span className="block unskew-band wrap-anywhere">{heading}</span>
          </h1>
          <p className="mt-2 max-w-full skew-band bg-bg px-4 py-1 text-meta font-semibold text-navy-800 lg:px-8 lg:text-body">
            <span className="block unskew-band">{intro}</span>
          </p>
        </div>
      </div>
      {children && (
        <div className="relative mx-auto -mt-8 w-full max-w-page px-4 lg:px-10">{children}</div>
      )}
    </div>
  );
}
