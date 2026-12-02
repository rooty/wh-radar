import type { Units } from "../../shared/weather";

export type ThemeMode = "auto" | "light" | "dark" | "amber";
export type TimeFormat = "24" | "12";

export interface SavedLocation {
  id: string;
  dbId?: number;
  name: string;
  country?: string;
  admin1?: string;
  lat: number;
  lon: number;
  isCurrent?: boolean;
}

export interface UserPreferences {
  units: Units;
  theme: ThemeMode;
  timeFormat: TimeFormat;
  savedLocations: SavedLocation[];
  activeLocation: SavedLocation;
}
