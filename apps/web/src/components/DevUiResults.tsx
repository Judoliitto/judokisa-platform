// The results of a class (design-system.md §5) in the catalogue at /_dev/ui, with the made-up
// classes of the component tests: a knock-out, a pool, two pools and a best of three.
import { ClassResults } from "@judokisa/ui";
import { P11_50, T13_40, T15_36, T18_57 } from "@judokisa/ui/results-fixtures";
import { standingsPoints } from "../lib/class-results";
import { useResultsLabels } from "./results/labels";

export function DevUiResults({ pathname }: { pathname: string }) {
  const labels = useResultsLabels();
  return (
    <div className="flex flex-col gap-10">
      {[T18_57, T15_36, P11_50, T13_40].map((results) => (
        <ClassResults
          key={results.key}
          results={results}
          labels={labels}
          competitorHref={() => pathname}
          standingsPoints={standingsPoints}
        />
      ))}
    </div>
  );
}
