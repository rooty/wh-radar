export type Units = "metric" | "imperial";

export interface ForecastLocation {
  lat: number;
  lon: number;
  timezone: string;
  utcOffsetSeconds: number;
  elevation?: number;
}

export interface CurrentWeather {
  time: string;
  temperature: number; // °C
  apparentTemperature: number; // °C
  humidity: number; // %
  pressure: number; // hPa
  windSpeed: number; // m/s
  windGusts: number; // m/s
  windDirection: number; // degrees
  precipitation: number; // mm
  cloudCover: number; // %
  uvIndex: number | null;
  isDay: boolean;
  weatherCode: number;
}

export interface HourlyPoint {
  time: string;
  temperature: number; // °C
  apparentTemperature: number; // °C
  precipitationProbability: number; // %
  precipitation: number; // mm
  weatherCode: number;
  windSpeed: number; // m/s
  windGusts: number; // m/s
  humidity: number; // %
  uvIndex: number;
  isDay: boolean;
}

export interface Minutely15Point {
  time: string;
  precipitation: number; // mm per 15 min
  weatherCode: number;
}

export interface DailyPoint {
  date: string; // YYYY-MM-DD
  weatherCode: number;
  tempMax: number; // °C
  tempMin: number; // °C
  apparentTempMax: number; // °C
  apparentTempMin: number; // °C
  sunrise: string;
  sunset: string;
  precipitationSum: number; // mm
  precipitationProbabilityMax: number; // %
  windSpeedMax: number; // m/s
  windGustsMax: number; // m/s
  uvIndexMax: number;
}

export interface PollenData {
  alder: number | null;
  birch: number | null;
  grass: number | null;
  mugwort: number | null;
  ragweed: number | null;
  maxPollen: number | null;
}

export interface AirQuality {
  europeanAqi: number | null;
  usAqi: number | null;
  pm25: number | null;
  pm10: number | null;
  pollen?: PollenData | null;
}

export interface GardenMetrics {
  soilTemp0cm: number | null;
  soilTemp6cm: number | null;
  soilTempMin24h: number | null;
  soilMoisturePct: number | null; // 0..100 %
  evapotranspiration24h: number | null; // mm
  precipNext48h: number; // mm
  frostRisk: boolean;
}

export interface ForecastData {
  location: ForecastLocation;
  fetchedAt: string;
  current: CurrentWeather;
  minutely15?: Minutely15Point[];
  hourly: HourlyPoint[];
  daily: DailyPoint[];
  airQuality: AirQuality | null;
  garden?: GardenMetrics | null;
}

export interface GeoLocationResult {
  id: string;
  name: string;
  country: string;
  countryCode: string;
  admin1?: string;
  lat: number;
  lon: number;
  timezone?: string;
}
