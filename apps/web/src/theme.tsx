import { Sun, Moon, Monitor } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

type Theme = "system" | "light" | "dark";
const ThemeContext = createContext<{
  choice: Theme;
  setChoice: (value: Theme) => void;
}>({ choice: "system", setChoice: () => {} });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState<Theme>(() => {
    try {
      const value = localStorage.getItem("reading-theme");
      if (value === "light" || value === "dark") return value;
    } catch {
      /* Storage can be unavailable in private browsing. */
    }
    return "system";
  });
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme =
        choice === "system" ? (media.matches ? "dark" : "light") : choice;
    };
    apply();
    media.addEventListener("change", apply);
    try {
      localStorage.setItem("reading-theme", choice);
    } catch {
      /* Keep the current theme for this tab. */
    }
    return () => media.removeEventListener("change", apply);
  }, [choice]);
  return (
    <ThemeContext.Provider value={{ choice, setChoice }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function ThemeSelect() {
  const { choice, setChoice } = useContext(ThemeContext);
  const Icon = choice === "light" ? Sun : choice === "dark" ? Moon : Monitor;
  return (
    <span className="theme-control">
      <Icon aria-hidden="true" size={16} />
      <select
        className="theme-select"
        aria-label="Color theme"
        title="Color theme"
        value={choice}
        onChange={(event) => setChoice(event.target.value as Theme)}
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </span>
  );
}
