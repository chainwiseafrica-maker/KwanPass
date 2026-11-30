import { Link } from "react-router-dom";

export function NotFoundPage() {
  return (
    <main id="content" className="not-found">
      <p className="eyebrow">404</p>
      <h1>Page not found</h1>
      <p className="lede">That address is not part of KwanPass.</p>
      <div className="row">
        <Link className="button" to="/">Back to home</Link>
        <Link className="button secondary" to="/start">Get your card</Link>
      </div>
    </main>
  );
}
