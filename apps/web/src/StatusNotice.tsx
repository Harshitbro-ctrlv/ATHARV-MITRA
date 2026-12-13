import { useEffect, useState } from "react";
import { Check } from "lucide-react";

export default function StatusNotice({ message }: { message: string }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    setVisible(Boolean(message));
    if (!message) return;
    const timer = window.setTimeout(() => setVisible(false), 3500);
    return () => window.clearTimeout(timer);
  }, [message]);
  return (
    <div className="rd-event-notice" role="status" aria-atomic="true">
      {visible && message && (
        <span>
          <Check size={16} aria-hidden="true" />
          {message}
        </span>
      )}
    </div>
  );
}
