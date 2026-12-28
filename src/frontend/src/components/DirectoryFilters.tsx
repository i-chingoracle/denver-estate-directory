import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CATEGORY_FILTERS } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CategoryFilter } from "@/types/listing";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";

interface DirectoryFiltersProps {
  /** The committed keyword currently reflected in the URL. */
  keyword: string;
  category: CategoryFilter;
  onKeywordChange: (keyword: string) => void;
  onCategoryChange: (category: CategoryFilter) => void;
}

/**
 * Keyword search plus category pills. The draft input is local state so typing
 * stays responsive; it commits to the URL on submit and re-syncs when the URL
 * keyword changes (back/forward navigation, shared links).
 */
export function DirectoryFilters({
  keyword,
  category,
  onKeywordChange,
  onCategoryChange,
}: DirectoryFiltersProps) {
  const [draft, setDraft] = useState(keyword);

  useEffect(() => {
    setDraft(keyword);
  }, [keyword]);

  return (
    <div className="mt-8 flex flex-col items-center gap-5">
      <form
        className="flex w-full max-w-xl items-stretch gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          onKeywordChange(draft.trim());
        }}
      >
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                onKeywordChange(draft.trim());
              }
            }}
            placeholder="Search businesses and sales…"
            aria-label="Search listings by business name or description"
            data-ocid="directory.search_input"
            className="h-11 rounded-md border-input bg-card pl-9 text-base shadow-subtle"
          />
        </div>
        <Button
          type="submit"
          data-ocid="directory.search_button"
          className="h-11 shrink-0 rounded-md px-5"
        >
          Search
        </Button>
      </form>

      <fieldset
        className="flex flex-wrap items-center justify-center gap-2"
        aria-label="Filter listings by category"
      >
        {CATEGORY_FILTERS.map((filter) => {
          const isActive = filter.value === category;
          return (
            <Button
              key={filter.value}
              type="button"
              variant={isActive ? "default" : "outline"}
              aria-pressed={isActive}
              onClick={() => onCategoryChange(filter.value)}
              data-ocid={`directory.filter.${filter.value}`}
              className={cn(
                "h-9 rounded-full px-4 text-sm font-medium",
                !isActive && "bg-card text-foreground hover:bg-secondary",
              )}
            >
              {filter.label}
            </Button>
          );
        })}
      </fieldset>
    </div>
  );
}
