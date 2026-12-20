import { cn } from "@/lib/utils";

export const isProblemLine = (line: string) =>
  /FAILED|ERROR|SKIPPING|Failed to place|Generation failed/.test(line);

/** Generator output, one line each, problems in red. */
export function GenerationLogLines({ logs }: { logs: string[] }) {
  return (
    <>
      {logs.map((log, i) => (
        <div
          key={i}
          className={cn(
            "border-l-2 pl-3 py-0.5",
            isProblemLine(log)
              ? "border-rose-500 text-rose-300 bg-rose-500/5"
              : "border-emerald-500/50 text-emerald-300/90 hover:bg-emerald-500/5 transition-colors",
          )}
        >
          {log}
        </div>
      ))}
    </>
  );
}
