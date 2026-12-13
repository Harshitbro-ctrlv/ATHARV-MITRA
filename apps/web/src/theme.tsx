import { Sun, Moon } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

type Theme = "system" | "light" | "dark";
const ThemeContext = createContext<{
  dark: boolean;
  setChoice: (value: Theme) => void;
}>({ dark: false, setChoice: () => {} });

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
  const [systemDark, setSystemDark] = useState(
    () => matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const dark = choice === "dark" || (choice === "system" && systemDark);
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => setSystemDark(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    try {
      localStorage.setItem("reading-theme", choice);
    } catch {
      /* Keep the current theme for this tab. */
    }
  }, [choice, dark]);
  return (
    <ThemeContext.Provider value={{ dark, setChoice }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useDarkTheme() {
  return useContext(ThemeContext).dark;
}

export function ThemeToggle() {
  const { dark, setChoice } = useContext(ThemeContext);
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={label}
      title={label}
      onClick={() => setChoice(dark ? "light" : "dark")}
    >
      <Sun className="theme-sun" size={20} aria-hidden="true" />
      <Moon className="theme-moon" size={20} aria-hidden="true" />
    </button>
  );
}
