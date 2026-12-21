import { Link } from "@tanstack/react-router";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRoutineSemester } from "@/hooks/use-routine-semester";

/** Opens Generate Routine; disabled unless the semester on screen is the active one. */
export function GenerateRoutineButton() {
  const { blocked } = useRoutineSemester();
  if (blocked) {
    // A disabled button takes no pointer events, so the reason sits on a wrapper.
    return (
      <span title={blocked} className="inline-flex cursor-not-allowed">
        <Button size="sm" disabled>
          <Play className="h-4 w-4 mr-1.5 fill-current" /> Generate Routine
        </Button>
      </span>
    );
  }
  return (
    <Link to="/generate-routine">
      <Button size="sm" className="bg-primary hover:bg-primary/90">
        <Play className="h-4 w-4 mr-1.5 fill-current" /> Generate Routine
      </Button>
    </Link>
  );
}
