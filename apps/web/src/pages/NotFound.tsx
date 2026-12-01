import { Link } from "react-router-dom";
import { Shell } from "./Shell";

export function NotFoundPage() {
  return (
    <Shell role="Home" title="Missing page" lede="We could not find that page." crumbs={false}>
      <div className="row" data-testid="not-found">
        <Link className="button" to="/">Home</Link>
        <Link className="button secondary" to="/card">Your card</Link>
      </div>
    </Shell>
  );
}
