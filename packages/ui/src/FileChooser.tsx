import { DropZone, FileTrigger, Text, type DropZoneProps } from "react-aria-components";
import { Button } from "./Button.tsx";

export interface FileChooserProps {
  /** The button, e.g. "Valitse tiedostot". */
  label: string;
  /** That files can also be dropped on the area; shown on the web only. */
  dropHint: string;
  /** Which files to choose. */
  hint: string;
  /** Every file chosen or dropped, with those at the top of a dropped folder. */
  onSelect: (files: File[]) => void;
}

type DropEvent = Parameters<NonNullable<DropZoneProps["onDrop"]>>[0];

/** The files of a drop: dropped files, and the files of a dropped folder. */
async function droppedFiles({ items }: DropEvent): Promise<File[]> {
  const files: File[] = [];
  for (const item of items) {
    if (item.kind === "file") files.push(await item.getFile());
    else if (item.kind === "directory") {
      for await (const entry of item.getEntries()) {
        if (entry.kind === "file") files.push(await entry.getFile());
      }
    }
  }
  return files;
}

/**
 * Chooses files with a button, or takes them dropped or pasted on the area
 * (design-system.md §5).
 */
export function FileChooser({ label, dropHint, hint, onSelect }: FileChooserProps) {
  return (
    <DropZone
      onDrop={(event) => {
        void droppedFiles(event).then((files) => {
          if (files.length > 0) onSelect(files);
        });
      }}
      className="flex flex-col items-center gap-3 rounded-sm border-2 border-dashed border-border bg-surface px-5 py-8 text-center data-drop-target:border-navy-600 data-drop-target:bg-sky-50 data-focus-visible:focus-ring"
    >
      <FileTrigger
        allowsMultiple
        onSelect={(list) => {
          if (list && list.length > 0) onSelect([...list]);
        }}
      >
        <Button>{label}</Button>
      </FileTrigger>
      {/* The drop area's name, also for those who paste files into it. */}
      <Text slot="label" className="hidden text-body lg:block">
        {dropHint}
      </Text>
      <p className="text-meta text-muted">{hint}</p>
    </DropZone>
  );
}
