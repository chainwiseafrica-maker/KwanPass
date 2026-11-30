import { Link } from "react-router-dom";
import { useDialog } from "../feedback";

export type HomeMenuItem = {
  key: string;
  to?: string;
  label: string;
  copy: string;
  onSelect?: () => void;
  testId?: string;
};

export function HomeMenuDrawer({
  open,
  onClose,
  items,
}: {
  open: boolean;
  onClose: () => void;
  items: readonly HomeMenuItem[];
}) {
  const ref = useDialog(open, onClose);
  if (!open) return null;

  return (
    <>
      <button type="button" className="sheet-scrim how-scrim" aria-label="Dismiss" onClick={onClose} />
      <div
        className="home-menu"
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="home-menu-title"
        data-testid="home-menu"
      >
        <div className="how-overlay-head">
          <div>
            <p className="eyebrow">Menu</p>
            <h2 id="home-menu-title">More on KwanPass</h2>
          </div>
          <button type="button" className="icon-button" data-sheet-focus aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <nav className="home-menu-list" aria-label="More on KwanPass">
          {items.map((item) => {
            const body = (
              <>
                <strong>{item.label}</strong>
                <span>{item.copy}</span>
                <span className="staff-go" aria-hidden="true">Open</span>
              </>
            );
            if (item.to) {
              return (
                <Link
                  key={item.key}
                  className="staff-job"
                  to={item.to}
                  data-testid={item.testId}
                  onClick={onClose}
                >
                  {body}
                </Link>
              );
            }
            return (
              <button
                key={item.key}
                type="button"
                className="staff-job"
                data-testid={item.testId}
                onClick={() => item.onSelect?.()}
              >
                {body}
              </button>
            );
          })}
        </nav>
      </div>
    </>
  );
}
