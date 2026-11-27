import { Link } from "react-router-dom";

export function NotFoundPage() {
  return (
    <main id="content" className="not-found">
      <p className="eyebrow">404</p>
      <h1>Page not found</h1>
      <p className="lede">That address is not part of the KwanPass demo.</p>
      <Link className="button" to="/">Back to the start</Link>
    </main>
  );
}
