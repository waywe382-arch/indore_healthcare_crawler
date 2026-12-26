import { useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  Building2,
  Compass,
  Database,
  Download,
  FileSpreadsheet,
  Globe,
  Layers,
  LayoutGrid,
  Lock,
  MapPin,
  Phone,
  Play,
  ShieldCheck,
  Star,
  Tag,
  Workflow,
} from "lucide-react";
import heroIllustration from "../assets/images/about_leadforge_hero_1798286586368.jpg";

interface AboutUsPageProps {
  onOpenScraper: () => void;
  onOpenResults: () => void;
}

const COLLECTED_FIELDS = [
  {
    title: "Business names",
    description:
      "Publicly displayed titles to identify each listing across your search results.",
    Icon: Building2,
  },
  {
    title: "Business categories",
    description:
      "Primary and searched categories so listings stay grouped by industry or keyword.",
    Icon: Tag,
  },
  {
    title: "Addresses and locations",
    description:
      "City, area, postal code, and full street address details from public listings.",
    Icon: MapPin,
  },
  {
    title: "Publicly listed phone numbers",
    description:
      "Contact numbers published directly on business profiles when available.",
    Icon: Phone,
  },
  {
    title: "Website links",
    description:
      "Associated business website URLs normalized for straightforward review and export.",
    Icon: Globe,
  },
  {
    title: "Ratings and reviews",
    description:
      "Summary star ratings and review counts where provided by the listing.",
    Icon: Star,
  },
];

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Select Business Categories",
    description:
      "Enter any business type or keyword to define what LeadForge should search for.",
    Icon: Building2,
  },
  {
    step: "02",
    title: "Choose Locations",
    description:
      "Add one or multiple cities to target your research across specific regions.",
    Icon: MapPin,
  },
  {
    step: "03",
    title: "Automated Data Collection",
    description:
      "LeadForge dispatches its Python-based scraping workflow through GitHub Actions.",
    Icon: Workflow,
  },
  {
    step: "04",
    title: "Export Results",
    description:
      "Review organized listings and download your dataset in CSV, Excel, or JSON format.",
    Icon: Download,
  },
];

const WHY_LEADFORGE = [
  {
    title: "Multiple business categories",
    description:
      "Run focused or broad keyword searches across different types of businesses in a single job.",
    Icon: Tag,
  },
  {
    title: "Multiple city searches",
    description:
      "Combine several cities with your chosen categories to organize regional research efficiently.",
    Icon: MapPin,
  },
  {
    title: "Automated data collection",
    description:
      "Execute repeatable Python crawler workflows on GitHub Actions with live job tracking.",
    Icon: Workflow,
  },
  {
    title: "Organized business information",
    description:
      "Listings are normalized into structured fields ready for searching, filtering, and inspection.",
    Icon: Layers,
  },
  {
    title: "CSV, Excel, and JSON exports",
    description:
      "Download clean spreadsheets or structured JSON files compatible with common analysis tools.",
    Icon: FileSpreadsheet,
  },
  {
    title: "Simple, user-friendly interface",
    description:
      "Configure jobs, monitor progress, and browse collected results from one straightforward workspace.",
    Icon: LayoutGrid,
  },
];

const PRIMARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary-hover whitespace-nowrap shrink-0";
const SECONDARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-border-strong bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0";

export function AboutUsPage({
  onOpenScraper,
  onOpenResults,
}: AboutUsPageProps) {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <div className="space-y-8">
      <header>
        <h1 className="font-display text-2xl font-bold tracking-tight text-foreground text-balance sm:text-[28px]">
          About LeadForge
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          How our platform simplifies discovering, organizing, and exporting
          publicly available business information.
        </p>
      </header>

      {/* Section 1: About LeadForge Hero */}
      <section
        aria-labelledby="about-intro-heading"
        className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card"
      >
        <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
          <div className="flex flex-col justify-center px-6 py-8 sm:px-8 lg:col-span-7 lg:py-10">
            <p className="text-xs font-semibold tracking-wide text-primary">
              Business Data Discovery Platform
            </p>
            <h2
              id="about-intro-heading"
              className="mt-2 font-display text-2xl font-bold leading-snug tracking-tight text-foreground text-balance sm:text-3xl"
            >
              Structured business research across categories and cities.
            </h2>
            <p className="mt-4 max-w-[62ch] text-[15px] leading-relaxed text-muted-foreground">
              LeadForge is a business data discovery platform designed to help
              users collect and organize publicly available business information
              from Google Maps through automated data extraction.
            </p>
            <p className="mt-3 max-w-[62ch] text-[15px] leading-relaxed text-muted-foreground">
              Instead of manually copying listings across searches and regions,
              LeadForge lets you enter categories and cities once, run an
              automated collection workflow, and work with clean, structured
              datasets ready for export.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onOpenScraper}
                className={PRIMARY_BUTTON}
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                Open Live Scraper
              </button>
              <button
                type="button"
                onClick={onOpenResults}
                className={SECONDARY_BUTTON}
              >
                <Database className="h-4 w-4" aria-hidden="true" />
                View Scraped Results
              </button>
            </div>
          </div>

          <div className="relative flex items-center justify-center border-t border-border bg-background/70 lg:col-span-5 lg:border-t-0 lg:border-l">
            {imageFailed ? (
              <div className="flex h-64 w-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-primary-soft via-background to-muted px-6 text-center lg:h-full">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-surface text-primary shadow-sm">
                  <MapPin className="h-6 w-6" aria-hidden="true" />
                </span>
                <p className="font-display text-sm font-semibold text-foreground">
                  Structured Map-to-Table Workflow
                </p>
                <p className="text-xs text-muted-foreground">
                  Categories &amp; cities organized into CSV, Excel, and JSON
                  exports
                </p>
              </div>
            ) : (
              <img
                src={heroIllustration}
                alt="Illustration showing city map location pins connected into a structured business data table with CSV, Excel, and JSON export icons"
                referrerPolicy="no-referrer"
                onError={() => setImageFailed(true)}
                className="h-64 w-full object-cover sm:h-72 lg:h-full"
              />
            )}
          </div>
        </div>
      </section>

      {/* Section 2: What We Do */}
      <section
        aria-labelledby="what-we-do-heading"
        className="rounded-2xl border border-border bg-surface shadow-card"
      >
        <div className="border-b border-border px-6 py-5 sm:px-8">
          <h2
            id="what-we-do-heading"
            className="font-display text-lg font-bold tracking-tight text-foreground"
          >
            What We Do
          </h2>
          <p className="mt-1 max-w-[68ch] text-sm leading-relaxed text-muted-foreground">
            LeadForge runs automated scraping workflows to collect publicly
            available business listing details and normalize them into a
            consistent format for review and export.
          </p>
        </div>

        <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3">
          {COLLECTED_FIELDS.map(({ title, description, Icon }, index) => (
            <div
              key={title}
              className={`flex items-start gap-3.5 px-6 py-5 sm:px-8 ${
                index >= 2 ? "sm:border-t sm:border-border" : ""
              } ${index >= 3 ? "lg:border-t lg:border-border" : "lg:border-t-0"} ${
                index % 2 === 1 ? "sm:border-l sm:border-border" : ""
              } ${
                index % 3 !== 0
                  ? "lg:border-l lg:border-border"
                  : "lg:border-l-0"
              }`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-foreground">
                  {title}
                </h3>
                <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                  {description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 3: How LeadForge Works */}
      <section
        aria-labelledby="how-it-works-heading"
        className="rounded-2xl border border-border bg-surface shadow-card"
      >
        <div className="border-b border-border px-6 py-5 sm:px-8">
          <h2
            id="how-it-works-heading"
            className="font-display text-lg font-bold tracking-tight text-foreground"
          >
            How LeadForge Works
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            From search keywords to downloadable business datasets in four
            straightforward steps.
          </p>
        </div>

        <div className="px-6 py-6 sm:px-8 sm:py-8">
          <ol className="grid grid-cols-1 gap-6 lg:grid-cols-4 lg:gap-4">
            {WORKFLOW_STEPS.map(({ step, title, description, Icon }, idx) => {
              const isLast = idx === WORKFLOW_STEPS.length - 1;
              return (
                <li
                  key={step}
                  className="relative flex flex-col lg:pr-5"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="font-mono text-xs font-semibold text-subtle-foreground tabular-nums">
                      Step {step}
                    </span>
                  </div>

                  <h3 className="mt-4 font-display text-[15px] font-semibold text-foreground">
                    {title}
                  </h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                    {description}
                  </p>

                  {!isLast && (
                    <>
                      <span
                        aria-hidden="true"
                        className="mt-4 flex items-center text-border-strong lg:hidden"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </span>
                      <span
                        aria-hidden="true"
                        className="absolute right-0 top-3 hidden text-border-strong lg:flex"
                      >
                        <ArrowRight className="h-4 w-4" />
                      </span>
                    </>
                  )}
                </li>
              );
            })}
          </ol>

          <div className="mt-8 flex flex-col gap-4 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                <Lock className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Collection limit per search combination
                </h3>
                <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
                  LeadForge limits collection to a maximum of five unique
                  business results per category per city to keep automated runs
                  predictable, focused, and easy to review.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3 self-start rounded-xl bg-primary-soft px-4 py-2.5 sm:self-auto">
              <span className="font-display text-2xl font-bold leading-none text-primary tabular-nums">
                5
              </span>
              <span className="text-xs font-medium leading-tight text-primary">
                <span className="block">max unique</span>
                <span className="block">per category / city</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Our Mission & Section 5: Why LeadForge? */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section
          aria-labelledby="mission-heading"
          className="flex flex-col justify-between rounded-2xl border border-border bg-primary-soft/60 px-6 py-7 shadow-card sm:px-8 lg:col-span-5"
        >
          <div>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface text-primary shadow-sm">
              <Compass className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2
              id="mission-heading"
              className="mt-5 font-display text-xl font-bold tracking-tight text-foreground"
            >
              Our Mission
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-foreground/85">
              Our mission is to simplify business data discovery by providing an
              accessible, organized, and efficient platform for collecting
              publicly available business listing information.
            </p>
          </div>
          <p className="mt-6 border-t border-primary/15 pt-4 text-[13px] leading-relaxed text-muted-foreground">
            Built to turn repetitive manual searches into clear, repeatable
            workflows across categories and locations.
          </p>
        </section>

        <section
          aria-labelledby="why-heading"
          className="rounded-2xl border border-border bg-surface shadow-card lg:col-span-7"
        >
          <div className="border-b border-border px-6 py-5 sm:px-8">
            <h2
              id="why-heading"
              className="font-display text-lg font-bold tracking-tight text-foreground"
            >
              Why LeadForge?
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Practical features designed for everyday business research and
              list organization.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-x-6 gap-y-5 px-6 py-6 sm:grid-cols-2 sm:px-8">
            {WHY_LEADFORGE.map(({ title, description, Icon }) => (
              <div key={title} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-primary">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-foreground">
                    {title}
                  </h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                    {description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Section 6: Responsible Data Collection */}
      <section
        aria-labelledby="responsible-heading"
        className="rounded-2xl border border-border bg-surface px-6 py-6 shadow-card sm:px-8 sm:py-7"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-2.5">
            <h2
              id="responsible-heading"
              className="font-display text-lg font-bold tracking-tight text-foreground"
            >
              Responsible Data Collection
            </h2>
            <p className="max-w-[75ch] text-sm leading-relaxed text-muted-foreground">
              LeadForge is intended for responsible business research and data
              organization using publicly available listing information. Users
              are responsible for ensuring their use of the platform respects
              Google Maps terms of service, applicable laws, privacy
              requirements, and restrictions on automated access.
            </p>
            <p className="max-w-[75ch] text-[13px] leading-relaxed text-subtle-foreground">
              Independence notice: LeadForge is an independent software tool and
              is not affiliated with, endorsed by, sponsored by, or officially
              partnered with Google or Google Maps.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
