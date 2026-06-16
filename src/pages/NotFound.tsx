import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

export function NotFound() {
  return (
    <div className="py-24 text-center space-y-4">
      <h1 className="text-3xl font-semibold">404</h1>
      <p className="text-muted-foreground">That page doesn't exist.</p>
      <Button asChild>
        <Link to="/">Back to overview</Link>
      </Button>
    </div>
  );
}
