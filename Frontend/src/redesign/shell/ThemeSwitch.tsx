import { useState } from 'react';
import { readTheme, saveTheme, type ThemePreference } from '../theme';

const CHOICES: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export function ThemeSwitch() {
  const [theme, setTheme] = useState<ThemePreference>(() => readTheme());
  return (
    <div className="theme-switch" role="group" aria-label="Theme">
      <span className="dim">Theme</span>
      <div className="segments">
        {CHOICES.map((choice) => (
          <button
            key={choice.value}
            type="button"
            aria-pressed={theme === choice.value}
            onClick={() => {
              saveTheme(choice.value);
              setTheme(choice.value);
            }}
          >
            {choice.label}
          </button>
        ))}
      </div>
    </div>
  );
}
