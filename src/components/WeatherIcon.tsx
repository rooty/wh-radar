import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudHail,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
} from "lucide-react";
import type { WeatherIconName } from "../../shared/wmo";

interface WeatherIconProps {
  name: WeatherIconName;
  className?: string;
}

export function WeatherIcon({ name, className = "h-6 w-6" }: WeatherIconProps) {
  switch (name) {
    case "clear-day":
      return <Sun className={`${className} text-amber-500`} aria-hidden="true" />;
    case "clear-night":
      return <Moon className={`${className} text-indigo-300`} aria-hidden="true" />;
    case "partly-cloudy-day":
      return <CloudSun className={`${className} text-amber-400`} aria-hidden="true" />;
    case "partly-cloudy-night":
      return <CloudMoon className={`${className} text-slate-300`} aria-hidden="true" />;
    case "cloudy":
      return <Cloud className={`${className} text-slate-400 dark:text-slate-300`} aria-hidden="true" />;
    case "fog":
      return <CloudFog className={`${className} text-slate-400`} aria-hidden="true" />;
    case "drizzle":
      return <CloudDrizzle className={`${className} text-sky-500`} aria-hidden="true" />;
    case "rain":
    case "showers":
      return <CloudRain className={`${className} text-sky-500`} aria-hidden="true" />;
    case "freezing-rain":
      return <CloudHail className={`${className} text-cyan-500`} aria-hidden="true" />;
    case "snow":
      return <CloudSnow className={`${className} text-sky-300`} aria-hidden="true" />;
    case "storm":
      return <CloudLightning className={`${className} text-amber-500`} aria-hidden="true" />;
  }
}
