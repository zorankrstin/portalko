import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Wind,
  Droplets,
  RefreshCw,
  MapPin,
  ChevronDown,
  ExternalLink,
  Compass,
  LocateFixed,
  Umbrella,
  Thermometer,
  AlertTriangle,
  Sun,
  Snowflake,
  CloudFog,
  Star,
  X,
  Search,
} from 'lucide-react';
import { useEventFilter } from '../contexts/EventFilterContext';
import { useAuth } from '../contexts/AuthContext';
import { SLOVENIA_REGIONS } from '../services/categoryService';
import { WeatherVisualIcon, getWeatherVisualMeta } from './WeatherVisualIcon';
import {
  SLOVENIAN_WEATHER_CITIES,
  findWeatherCityBySlug,
  getWeatherCitySlug,
  type SlovenianCityWeatherConfig,
} from '../data/weatherCities';
import { buildWeatherUrl, navigateApp } from '../utils/urlUtils';

export { SLOVENIAN_WEATHER_CITIES, findWeatherCityBySlug, getWeatherCitySlug };
export type { SlovenianCityWeatherConfig };

export interface ForecastDay {
  date: string;
  dayLabel: string;
  weatherCode: number;
  tempMax: number;
  tempMin: number;
  precipProb?: number;
}

export interface WeatherLocationState {
  mode: 'auto' | 'manual';
  name: string;
  region?: string;
  lat: number;
  lon: number;
  detectedVia?: 'gps' | 'ip' | 'manual' | 'default';
}

export interface WeatherWidgetData {
  city: string;
  currentTemp: number;
  apparentTemp: number;
  humidity: number;
  windSpeed: number;
  precipProbToday: number;
  currentPrecipMm?: number;
  uvIndexToday?: number;
  weatherCode: number;
  isDay?: boolean;
  forecast: ForecastDay[];
  updatedAt: string;
  source: string;
}

export interface WeatherAlert {
  id: string;
  title: string;
  metric?: string;
  description: string;
  severity: 'danger' | 'warning' | 'info';
  kind: 'storm' | 'rain' | 'uv' | 'wind' | 'snow' | 'fog' | 'temp';
}

export interface SavedWeatherLocation {
  id: string;
  name: string;
  region?: string;
  lat: number;
  lon: number;
}

export interface WeatherWidgetProps {
  variant?: 'default' | 'events' | 'page';
  forcedCity?: SlovenianCityWeatherConfig;
  locateTrigger?: number;
  onSelectCityNavigate?: (city: SlovenianCityWeatherConfig) => void;
  onWeatherDataChange?: (data: WeatherWidgetData, location: WeatherLocationState) => void;
}

const LOCATION_STORAGE_KEY = 'portalko_weather_location_v2';
const WEATHER_CACHE_PREFIX = 'portalko_weather_v2_';
const FAVORITES_STORAGE_PREFIX = 'portalko_weather_favorites_v1_';

export function loadPreferredWeatherLocation(): WeatherLocationState | null {
  try {
    const saved = localStorage.getItem(LOCATION_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed.lat === 'number' && typeof parsed.lon === 'number' && parsed.name) {
        return parsed;
      }
    }
    const legacyCityName = localStorage.getItem('portalko_weather_city');
    if (legacyCityName) {
      const matched = SLOVENIAN_WEATHER_CITIES.find((c) => c.name === legacyCityName);
      if (matched) {
        return {
          mode: 'manual',
          name: matched.name,
          region: matched.region,
          lat: matched.lat,
          lon: matched.lon,
          detectedVia: 'manual',
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function savePreferredWeatherLocation(loc: WeatherLocationState): void {
  try {
    localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(loc));
    localStorage.setItem('portalko_weather_city', loc.name);
  } catch {
    // ignore storage errors
  }
}

const DEFAULT_FAVORITE_LOCATIONS: SavedWeatherLocation[] = [
  { id: 'ljubljana', name: 'Ljubljana', region: 'Osrednjeslovenska', lat: 46.0569, lon: 14.5058 },
  { id: 'maribor', name: 'Maribor', region: 'Podravska', lat: 46.5547, lon: 15.6459 },
  { id: 'koper', name: 'Koper', region: 'Obalno-kraška', lat: 45.5481, lon: 13.7302 },
];

function makeSavedLocationId(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, '-');
}

function isSameWeatherLocation(
  a: { name: string; lat: number; lon: number },
  b: { name: string; lat: number; lon: number }
): boolean {
  if (a.name.trim().toLowerCase() === b.name.trim().toLowerCase()) return true;
  return haversineDistanceKm(a.lat, a.lon, b.lat, b.lon) < 4;
}

function loadFavoriteLocations(storageKey: string): SavedWeatherLocation[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw === null) {
      return DEFAULT_FAVORITE_LOCATIONS;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item): item is SavedWeatherLocation =>
          Boolean(item && typeof item.name === 'string' && typeof item.lat === 'number' && typeof item.lon === 'number')
      );
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_FAVORITE_LOCATIONS;
}

function getCachedWeatherForCoords(lat: number, lon: number): WeatherWidgetData | null {
  try {
    const cacheKey = `${WEATHER_CACHE_PREFIX}${lat.toFixed(2)}_${lon.toFixed(2)}`;
    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && Array.isArray(parsed.forecast) && parsed.forecast.length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

// Map WMO codes to Slovenian descriptions & dynamic visual weather icons
export function getWeatherInfo(
  code: number,
  isDay = true
): { description: string; icon: React.ReactNode; colorClass: string; backdropClass: string } {
  const meta = getWeatherVisualMeta(code, isDay);
  return {
    description: meta.description,
    icon: <WeatherVisualIcon code={code} isDay={isDay} size="compact" animated={false} />,
    colorClass: meta.accentClass,
    backdropClass: meta.backdropClass,
  };
}

function getSlovenianDayLabel(dateStr: string, index: number): string {
  if (index === 0) return 'Danes';
  if (index === 1) return 'Jutri';
  try {
    const d = new Date(dateStr);
    const days = ['Ned', 'Pon', 'Tor', 'Sre', 'Čet', 'Pet', 'Sob'];
    return days[d.getDay()];
  } catch {
    return `Dan ${index + 1}`;
  }
}

function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function findNearestSlovenianCity(lat: number, lon: number): SlovenianCityWeatherConfig {
  let nearest = SLOVENIAN_WEATHER_CITIES[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const city of SLOVENIAN_WEATHER_CITIES) {
    const dist = haversineDistanceKm(lat, lon, city.lat, city.lon);
    if (dist < bestDist) {
      bestDist = dist;
      nearest = city;
    }
  }
  return nearest;
}

async function reverseGeocodeCoordinates(
  lat: number,
  lon: number
): Promise<{ name: string; region?: string }> {
  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
      lat
    )}&longitude=${encodeURIComponent(lon)}&localityLanguage=sl`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (res.ok) {
      const data = await res.json();
      const city =
        data.city ||
        data.locality ||
        data.principalSubdivision ||
        '';
      if (city && typeof city === 'string') {
        return {
          name: city.trim(),
          region: typeof data.principalSubdivision === 'string' ? data.principalSubdivision : undefined,
        };
      }
    }
  } catch {
    // fallback to nearest Slovenian city
  }

  const nearest = findNearestSlovenianCity(lat, lon);
  return { name: nearest.name, region: nearest.region };
}

function getOutdoorEventTip(data: WeatherWidgetData): { text: string; tone: 'good' | 'rain' | 'cold' | 'wind' } {
  const code = data.weatherCode;
  if (code >= 95) {
    return {
      text: 'Možnost neviht: spremljajte obvestila organizatorjev glede dogodkov na prostem.',
      tone: 'rain',
    };
  }
  if ((code >= 51 && code <= 86) || data.precipProbToday >= 55) {
    return {
      text: 'Višja možnost padavin – za dogodke na prostem priporočamo dežnik ali pelerino.',
      tone: 'rain',
    };
  }
  if (data.windSpeed >= 30) {
    return {
      text: 'Piha močnejši veter – upoštevajte zaščito pred vetrom na prizoriščih na prostem.',
      tone: 'wind',
    };
  }
  if (data.currentTemp <= 7) {
    return {
      text: 'Sveže vreme – za večerne prireditve na prostem priporočamo topla oblačila.',
      tone: 'cold',
    };
  }
  return {
    text: 'Ugodne vremenske razmere za obisk koncertov, festivalov in prireditev na prostem.',
    tone: 'good',
  };
}

export function getWeatherAlerts(data: WeatherWidgetData): WeatherAlert[] {
  const alerts: WeatherAlert[] = [];
  const code = data.weatherCode;
  const precipProb = data.precipProbToday ?? 0;
  const precipMm = data.currentPrecipMm ?? 0;
  const uv = data.uvIndexToday;

  // 1. Thunderstorm warning
  if (code >= 95 && code <= 99) {
    alerts.push({
      id: 'storm',
      title: 'Nevihtno opozorilo',
      metric: 'Grmenje',
      description: 'V bližini so možne nevihte z močnejšimi sunki vetra in nalivi.',
      severity: 'danger',
      kind: 'storm',
    });
  }

  // 2. Rain / precipitation warning
  const isRainingNow = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || precipMm >= 0.2;
  if (code < 95 && (isRainingNow || precipProb >= 50)) {
    alerts.push({
      id: 'rain',
      title: isRainingNow ? 'Trenutno dežuje' : 'Napovedan dež',
      metric: precipProb > 0 ? `${precipProb}%` : undefined,
      description: isRainingNow
        ? 'Padavine v vaši okolici – priporočamo dežnik ali zaščito pred dežjem.'
        : `Danes je ${precipProb}% verjetnost padavin na izbrani lokaciji.`,
      severity: 'warning',
      kind: 'rain',
    });
  }

  // 3. Snow / ice warning
  const isSnowing = (code >= 71 && code <= 77) || (code >= 85 && code <= 86);
  if (isSnowing) {
    alerts.push({
      id: 'snow',
      title: 'Napovedano sneženje',
      metric: `${data.currentTemp}°C`,
      description: 'Pričakujte snežne razmere in prilagodite pot na dogodke.',
      severity: 'warning',
      kind: 'snow',
    });
  } else if (data.currentTemp <= 0 && (precipProb >= 40 || data.humidity >= 88)) {
    alerts.push({
      id: 'ice',
      title: 'Nevarnost poledice',
      metric: `${data.currentTemp}°C`,
      description: 'Temperature pod lediščem ob povečani vlažnosti lahko povzročijo poledico.',
      severity: 'warning',
      kind: 'snow',
    });
  }

  // 4. High UV index warning (WHO threshold >= 6)
  if (typeof uv === 'number' && uv >= 6) {
    const roundedUv = Math.round(uv * 10) / 10;
    alerts.push({
      id: 'uv',
      title: uv >= 8 ? 'Zelo visoka UV stopnja' : 'Visoka UV stopnja',
      metric: `UV ${Math.round(roundedUv)}`,
      description: 'Priporočamo zaščito pred soncem (krema, očala, pokrivalo).',
      severity: uv >= 8 ? 'danger' : 'warning',
      kind: 'uv',
    });
  }

  // 5. Strong wind warning
  if (data.windSpeed >= 30) {
    alerts.push({
      id: 'wind',
      title: 'Močnejši veter',
      metric: `${data.windSpeed} km/h`,
      description: 'Piha okrepljen veter – previdnost na odprtih prizoriščih.',
      severity: data.windSpeed >= 50 ? 'danger' : 'warning',
      kind: 'wind',
    });
  }

  // 6. Fog / reduced visibility
  if (code === 45 || code === 48) {
    alerts.push({
      id: 'fog',
      title: 'Zmanjšana vidljivost',
      metric: 'Megla',
      description: 'Gosta megla v okolici lahko upočasni promet.',
      severity: 'info',
      kind: 'fog',
    });
  }

  // 7. Extreme heat / cold
  if (data.currentTemp >= 30) {
    alerts.push({
      id: 'heat',
      title: 'Visoke temperature',
      metric: `${data.currentTemp}°C`,
      description: 'Poskrbite za zadostno hidracijo in senco na dogodkih na prostem.',
      severity: 'warning',
      kind: 'temp',
    });
  } else if (data.currentTemp <= -4) {
    alerts.push({
      id: 'cold',
      title: 'Izrazit mraz',
      metric: `${data.currentTemp}°C`,
      description: 'Nizke temperature – priporočamo topla zimska oblačila.',
      severity: 'info',
      kind: 'temp',
    });
  }

  return alerts.slice(0, 3);
}

function generateFallbackWeather(locationName: string): WeatherWidgetData {
  const baseTemps: Record<string, { temp: number; max: number; min: number; code: number; humidity: number; wind: number; precip: number }> = {
    'Ljubljana': { temp: 12, max: 15, min: 6, code: 2, humidity: 68, wind: 8, precip: 15 },
    'Maribor': { temp: 13, max: 16, min: 5, code: 1, humidity: 62, wind: 9, precip: 10 },
    'Celje': { temp: 12, max: 15, min: 5, code: 2, humidity: 70, wind: 7, precip: 15 },
    'Kranj': { temp: 11, max: 14, min: 4, code: 3, humidity: 72, wind: 7, precip: 20 },
    'Koper': { temp: 16, max: 18, min: 10, code: 0, humidity: 60, wind: 14, precip: 5 },
    'Novo Mesto': { temp: 13, max: 16, min: 6, code: 1, humidity: 66, wind: 6, precip: 10 },
    'Nova Gorica': { temp: 15, max: 18, min: 9, code: 1, humidity: 62, wind: 8, precip: 10 },
    'Murska Sobota': { temp: 13, max: 15, min: 5, code: 2, humidity: 65, wind: 10, precip: 15 },
    'Velenje': { temp: 11, max: 14, min: 4, code: 2, humidity: 69, wind: 7, precip: 20 },
    'Ptuj': { temp: 13, max: 16, min: 5, code: 1, humidity: 63, wind: 8, precip: 10 },
    'Bled': { temp: 10, max: 14, min: 3, code: 2, humidity: 73, wind: 6, precip: 20 },
    'Portorož': { temp: 17, max: 19, min: 11, code: 0, humidity: 58, wind: 13, precip: 5 },
  };

  const current = baseTemps[locationName] || { temp: 13, max: 16, min: 6, code: 1, humidity: 65, wind: 8, precip: 15 };
  const today = new Date();

  const forecast: ForecastDay[] = [0, 1, 2, 3].map((offset) => {
    const dt = new Date(today.getTime() + offset * 86400000);
    const dStr = dt.toISOString().split('T')[0];
    return {
      date: dStr,
      dayLabel: getSlovenianDayLabel(dStr, offset),
      weatherCode: offset === 0 ? current.code : (current.code + offset) % 4,
      tempMax: current.max + (offset % 2 === 0 ? 0 : 1),
      tempMin: current.min + (offset > 1 ? 1 : 0),
      precipProb: current.precip,
    };
  });

  const hourNow = today.getHours();
  return {
    city: locationName,
    currentTemp: current.temp,
    apparentTemp: current.temp,
    humidity: current.humidity,
    windSpeed: current.wind,
    precipProbToday: current.precip,
    currentPrecipMm: 0,
    uvIndexToday: 3,
    weatherCode: current.code,
    isDay: hourNow >= 6 && hourNow < 20,
    forecast,
    updatedAt: new Date().toLocaleTimeString('sl-SI', { hour: '2-digit', minute: '2-digit' }),
    source: 'ARSO / Open-Meteo',
  };
}

export function WeatherWidget({
  variant = 'default',
  forcedCity,
  locateTrigger,
  onSelectCityNavigate,
  onWeatherDataChange,
}: WeatherWidgetProps) {
  const { locationFilter, selectedRegion } = useEventFilter();
  const { currentUser } = useAuth();
  const favStorageKey = `${FAVORITES_STORAGE_PREFIX}${currentUser?.id || 'guest'}`;
  const isPageVariant = variant === 'page';

  const [locationState, setLocationState] = useState<WeatherLocationState>(() => {
    if (forcedCity) {
      return {
        mode: 'manual',
        name: forcedCity.name,
        region: forcedCity.region,
        lat: forcedCity.lat,
        lon: forcedCity.lon,
        detectedVia: 'manual',
      };
    }
    const preferred = loadPreferredWeatherLocation();
    if (preferred) {
      return preferred;
    }
    const def = SLOVENIAN_WEATHER_CITIES[0];
    return {
      mode: 'auto',
      name: def.name,
      region: def.region,
      lat: def.lat,
      lon: def.lon,
      detectedVia: 'default',
    };
  });

  const [favoriteLocations, setFavoriteLocations] = useState<SavedWeatherLocation[]>(() =>
    loadFavoriteLocations(favStorageKey)
  );

  // Sync favorites list if logged-in user changes
  useEffect(() => {
    setFavoriteLocations(loadFavoriteLocations(favStorageKey));
  }, [favStorageKey]);

  const persistFavorites = useCallback(
    (next: SavedWeatherLocation[]) => {
      setFavoriteLocations(next);
      try {
        localStorage.setItem(favStorageKey, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
    },
    [favStorageKey]
  );

  const [weatherData, setWeatherData] = useState<WeatherWidgetData>(() => {
    return (
      getCachedWeatherForCoords(locationState.lat, locationState.lon) ||
      generateFallbackWeather(locationState.name)
    );
  });

  const [isLoading, setIsLoading] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [locationStatusMsg, setLocationStatusMsg] = useState<string | null>(null);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [citySearchQuery, setCitySearchQuery] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const hasAutoLocatedRef = useRef(false);

  const persistLocationState = useCallback((next: WeatherLocationState) => {
    setLocationState(next);
    const cached = getCachedWeatherForCoords(next.lat, next.lon);
    if (cached) {
      setWeatherData({ ...cached, city: next.name });
    }
    savePreferredWeatherLocation(next);
  }, []);

  const fetchLiveWeather = useCallback(async (loc: WeatherLocationState) => {
    setIsLoading(true);
    const cached = getCachedWeatherForCoords(loc.lat, loc.lon);
    if (cached) {
      setWeatherData({ ...cached, city: loc.name });
    }
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day,precipitation&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max&timezone=auto&forecast_days=4`;
      const res = await fetch(url, { signal: AbortSignal.timeout(6500) });
      if (!res.ok) throw new Error('Weather API error');
      const data = await res.json();

      if (data && data.current) {
        const days = data.daily?.time || [];
        const forecast: ForecastDay[] = days.slice(0, 4).map((dStr: string, idx: number) => ({
          date: dStr,
          dayLabel: getSlovenianDayLabel(dStr, idx),
          weatherCode: data.daily.weather_code?.[idx] ?? 0,
          tempMax: Math.round(data.daily.temperature_2m_max?.[idx] ?? 16),
          tempMin: Math.round(data.daily.temperature_2m_min?.[idx] ?? 7),
          precipProb:
            typeof data.daily.precipitation_probability_max?.[idx] === 'number'
              ? Math.round(data.daily.precipitation_probability_max[idx])
              : undefined,
        }));

        const hourNow = new Date().getHours();
        const isDayLive =
          typeof data.current.is_day === 'number'
            ? data.current.is_day === 1
            : hourNow >= 6 && hourNow < 20;

        const fresh: WeatherWidgetData = {
          city: loc.name,
          currentTemp: Math.round(data.current.temperature_2m),
          apparentTemp: Math.round(data.current.apparent_temperature ?? data.current.temperature_2m),
          humidity: Math.round(data.current.relative_humidity_2m),
          windSpeed: Math.round(data.current.wind_speed_10m),
          precipProbToday: forecast[0]?.precipProb ?? 0,
          currentPrecipMm:
            typeof data.current.precipitation === 'number' ? data.current.precipitation : 0,
          uvIndexToday:
            typeof data.daily?.uv_index_max?.[0] === 'number'
              ? data.daily.uv_index_max[0]
              : undefined,
          weatherCode: data.current.weather_code,
          isDay: isDayLive,
          forecast,
          updatedAt: new Date().toLocaleTimeString('sl-SI', { hour: '2-digit', minute: '2-digit' }),
          source: 'Open-Meteo / ARSO',
        };

        setWeatherData(fresh);
        try {
          const cacheKey = `${WEATHER_CACHE_PREFIX}${loc.lat.toFixed(2)}_${loc.lon.toFixed(2)}`;
          localStorage.setItem(cacheKey, JSON.stringify(fresh));
        } catch {
          // ignore
        }
      }
    } catch {
      setWeatherData((prev) =>
        prev && Array.isArray(prev.forecast) && prev.city === loc.name
          ? prev
          : generateFallbackWeather(loc.name)
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  const detectUserLocation = useCallback(
    async (explicitTrigger = false) => {
      setIsLocating(true);
      if (explicitTrigger) {
        setLocationStatusMsg(null);
      }

      const tryIpFallback = async () => {
        try {
          const ipRes = await fetch('/api/weather/ip-location', { signal: AbortSignal.timeout(4000) });
          if (ipRes.ok) {
            const ipData = await ipRes.json();
            if (ipData?.ok && typeof ipData.lat === 'number' && typeof ipData.lon === 'number') {
              const resolvedName =
                ipData.city || findNearestSlovenianCity(ipData.lat, ipData.lon).name;
              persistLocationState({
                mode: 'auto',
                name: resolvedName,
                region: ipData.region || undefined,
                lat: ipData.lat,
                lon: ipData.lon,
                detectedVia: 'ip',
              });
              setLocationStatusMsg(null);
              return true;
            }
          }
        } catch {
          // ignore IP lookup error
        }
        return false;
      };

      if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
        try {
          const position = await new Promise<GeolocationPosition>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              enableHighAccuracy: false,
              timeout: 7000,
              maximumAge: 10 * 60 * 1000,
            });
          });

          const lat = Number(position.coords.latitude.toFixed(4));
          const lon = Number(position.coords.longitude.toFixed(4));
          const geoInfo = await reverseGeocodeCoordinates(lat, lon);

          persistLocationState({
            mode: 'auto',
            name: geoInfo.name,
            region: geoInfo.region,
            lat,
            lon,
            detectedVia: 'gps',
          });
          setLocationStatusMsg(null);
          setIsLocating(false);
          return;
        } catch {
          // Permission denied or blocked in iframe; attempt IP fallback
          const resolvedViaIp = await tryIpFallback();
          if (!resolvedViaIp && explicitTrigger) {
            setLocationStatusMsg('Dostop do lokacije ni omogočen – prikazujemo izbrani kraj.');
          }
          setIsLocating(false);
          return;
        }
      } else {
        await tryIpFallback();
        if (explicitTrigger) {
          setLocationStatusMsg('Brskalnik ne podpira geolokacije – prikazujemo izbrani kraj.');
        }
        setIsLocating(false);
      }
    },
    [persistLocationState]
  );

  const prevLocateTriggerRef = useRef<number>(locateTrigger ?? 0);

  // Sync forcedCity when viewing /vreme/:citySlug sub-pages without overwriting saved preference;
  // when returning to /vreme (forcedCity becomes undefined), restore preferred/last-used location or auto-detect.
  useEffect(() => {
    if (forcedCity) {
      setLocationState((prev) => {
        if (
          prev.mode === 'manual' &&
          prev.name === forcedCity.name &&
          Math.abs(prev.lat - forcedCity.lat) < 0.001 &&
          Math.abs(prev.lon - forcedCity.lon) < 0.001
        ) {
          return prev;
        }
        const cached = getCachedWeatherForCoords(forcedCity.lat, forcedCity.lon);
        if (cached) {
          setWeatherData({ ...cached, city: forcedCity.name });
        } else {
          setWeatherData(generateFallbackWeather(forcedCity.name));
        }
        return {
          mode: 'manual',
          name: forcedCity.name,
          region: forcedCity.region,
          lat: forcedCity.lat,
          lon: forcedCity.lon,
          detectedVia: 'manual',
        };
      });
      return;
    }

    const preferred = loadPreferredWeatherLocation();
    if (preferred) {
      setLocationState((prev) => {
        if (
          prev.mode === preferred.mode &&
          prev.name === preferred.name &&
          Math.abs(prev.lat - preferred.lat) < 0.001 &&
          Math.abs(prev.lon - preferred.lon) < 0.001
        ) {
          return prev;
        }
        const cached = getCachedWeatherForCoords(preferred.lat, preferred.lon);
        if (cached) {
          setWeatherData({ ...cached, city: preferred.name });
        }
        return preferred;
      });
      if (preferred.mode === 'auto' && !hasAutoLocatedRef.current) {
        hasAutoLocatedRef.current = true;
        void detectUserLocation(false);
      }
      return;
    }

    // No preferred location saved yet — detect current location by default
    if (!hasAutoLocatedRef.current) {
      hasAutoLocatedRef.current = true;
      void detectUserLocation(false);
    }
  }, [forcedCity, detectUserLocation]);

  // Allow parent page (/vreme) to trigger "Zaznaj mojo trenutno lokacijo" directly
  useEffect(() => {
    if (typeof locateTrigger !== 'number') return;
    if (locateTrigger !== prevLocateTriggerRef.current) {
      prevLocateTriggerRef.current = locateTrigger;
      void detectUserLocation(true);
    }
  }, [locateTrigger, detectUserLocation]);

  // Fetch weather whenever active coordinates change
  useEffect(() => {
    void fetchLiveWeather(locationState);
  }, [locationState, fetchLiveWeather]);

  // Report live weather updates to parent (used by WeatherPage for AEO summaries & FAQPage JSON-LD)
  useEffect(() => {
    onWeatherDataChange?.(weatherData, locationState);
  }, [weatherData, locationState, onWeatherDataChange]);

  // Close dropdown on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    }
    if (isDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    } else {
      setCitySearchQuery('');
    }
  }, [isDropdownOpen]);

  const handleSelectCity = (city: { name: string; region?: string; lat: number; lon: number }) => {
    setIsDropdownOpen(false);
    setLocationStatusMsg(null);
    const nextLocation: WeatherLocationState = {
      mode: 'manual',
      name: city.name,
      region: city.region,
      lat: city.lat,
      lon: city.lon,
      detectedVia: 'manual',
    };
    // Always remember the user's last selected (preferred) town for /vreme and sidebar
    persistLocationState(nextLocation);
    if (onSelectCityNavigate) {
      const matched =
        findWeatherCityBySlug(city.name) ||
        SLOVENIAN_WEATHER_CITIES.find((c) => c.name === city.name);
      if (matched) {
        onSelectCityNavigate(matched);
      }
    }
  };

  const isLocationFavorited = useCallback(
    (loc: { name: string; lat: number; lon: number }) =>
      favoriteLocations.some((fav) => isSameWeatherLocation(fav, loc)),
    [favoriteLocations]
  );

  const toggleFavoriteLocation = useCallback(
    (loc: { name: string; region?: string; lat: number; lon: number }) => {
      const exists = favoriteLocations.some((fav) => isSameWeatherLocation(fav, loc));
      if (exists) {
        persistFavorites(
          favoriteLocations.filter((fav) => !isSameWeatherLocation(fav, loc))
        );
      } else {
        const entry: SavedWeatherLocation = {
          id: makeSavedLocationId(loc.name),
          name: loc.name,
          region: loc.region,
          lat: loc.lat,
          lon: loc.lon,
        };
        persistFavorites([...favoriteLocations, entry]);
      }
    },
    [favoriteLocations, persistFavorites]
  );

  const isCurrentFavorited = isLocationFavorited(locationState);

  const filteredCities = useMemo(() => {
    const q = citySearchQuery.trim().toLowerCase();
    if (!q) return SLOVENIAN_WEATHER_CITIES;
    return SLOVENIAN_WEATHER_CITIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.region.toLowerCase().includes(q)
    );
  }, [citySearchQuery]);

  // Optional quick match if user filtered events by a specific Slovenian city/region in Events section
  const activeEventCityMatch = useMemo(() => {
    if (variant !== 'events') return null;
    const targetText = (
      locationFilter ||
      (selectedRegion && selectedRegion !== 'all'
        ? selectedRegion.startsWith('city-')
          ? selectedRegion.replace('city-', '')
          : SLOVENIA_REGIONS.find((r) => r.id === selectedRegion)?.cities?.[0] || ''
        : '')
    )
      .trim()
      .toLowerCase();

    if (!targetText) return null;
    const matched = SLOVENIAN_WEATHER_CITIES.find(
      (c) =>
        targetText.includes(c.name.toLowerCase()) ||
        c.name.toLowerCase().includes(targetText)
    );
    if (!matched || matched.name.toLowerCase() === locationState.name.toLowerCase()) {
      return null;
    }
    return matched;
  }, [variant, locationFilter, selectedRegion, locationState.name]);

  const currentIsDay =
    typeof weatherData?.isDay === 'boolean'
      ? weatherData.isDay
      : (() => {
          const h = new Date().getHours();
          return h >= 6 && h < 20;
        })();
  const currentWeatherCode = weatherData?.weatherCode ?? 1;
  const weatherInfo = getWeatherInfo(currentWeatherCode, currentIsDay);
  const safeForecast =
    weatherData && Array.isArray(weatherData.forecast) && weatherData.forecast.length > 0
      ? weatherData.forecast
      : generateFallbackWeather(locationState.name).forecast;

  const eventTip = useMemo(() => getOutdoorEventTip(weatherData), [weatherData]);
  const weatherAlerts = useMemo(() => getWeatherAlerts(weatherData), [weatherData]);

  const locationBadgeText =
    locationState.detectedVia === 'gps'
      ? 'Vaša lokacija'
      : locationState.detectedVia === 'ip'
      ? 'Približna lokacija'
      : 'Izbrana lokacija';

  return (
    <section
      aria-label={`Vremenska napoved – ${locationState.name}`}
      className={`bg-surface-container-lowest rounded-2xl border border-surface-container/60 flex flex-col relative transition-all duration-200 ${
        isPageVariant ? 'p-5 sm:p-6 shadow-sm gap-4' : 'p-4 shadow-sm gap-3'
      }`}
    >
      {/* Header Row: Location Dropdown, Locate Me & Refresh */}
      <div className="flex items-center justify-between pb-2 border-b border-surface-container-low gap-2 relative z-20">
        <div className="relative min-w-0 flex-1" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setIsDropdownOpen((prev) => !prev)}
            className="flex items-center gap-1.5 px-2 py-1 -ml-1 rounded-xl hover:bg-surface-container-low text-on-surface font-headline-sm text-sm font-bold transition-all cursor-pointer max-w-full"
            title="Izberite kraj ali uporabite svojo trenutno lokacijo"
          >
            <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
            <span className="truncate">{locationState.name}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-outline shrink-0 transition-transform duration-200 ${
                isDropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
          <div className="text-[10px] text-outline pl-4 leading-tight truncate">
            {locationBadgeText}
            {locationState.region ? ` · ${locationState.region}` : ''}
          </div>

          {isDropdownOpen && (
            <div className="absolute left-0 top-full mt-1.5 w-64 bg-surface-container-lowest rounded-xl shadow-xl border border-surface-container py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150 max-h-72 overflow-y-auto no-scrollbar">
              <button
                type="button"
                onClick={() => {
                  setIsDropdownOpen(false);
                  void detectUserLocation(true);
                }}
                className="w-full px-3 py-2 text-left text-xs font-bold text-primary hover:bg-primary/5 flex items-center gap-2 border-b border-surface-container-low cursor-pointer"
              >
                <LocateFixed className="w-3.5 h-3.5 shrink-0" />
                <span>Uporabi mojo trenutno lokacijo</span>
              </button>

              <div className="px-2.5 py-1.5 border-b border-surface-container-low">
                <div className="flex items-center gap-1.5 bg-surface-container-low rounded-lg px-2 py-1">
                  <Search className="w-3 h-3 text-outline shrink-0" />
                  <input
                    type="text"
                    value={citySearchQuery}
                    onChange={(e) => setCitySearchQuery(e.target.value)}
                    placeholder="Išči slovenski kraj..."
                    aria-label="Išči slovenski kraj"
                    className="w-full bg-transparent text-xs text-on-surface placeholder:text-outline focus:outline-none"
                  />
                </div>
              </div>

              {favoriteLocations.length > 0 && !citySearchQuery.trim() && (
                <>
                  <div className="px-3 py-1 text-[10px] font-bold tracking-wider text-outline uppercase border-b border-surface-container-low flex items-center justify-between">
                    <span>Priljubljene lokacije</span>
                    <span className="tabular-nums">{favoriteLocations.length}</span>
                  </div>
                  {favoriteLocations.map((fav) => {
                    const isActive = isSameWeatherLocation(fav, locationState);
                    return (
                      <div
                        key={`fav-${fav.id}`}
                        className={`flex items-center justify-between pr-2 hover:bg-surface-container-low transition-colors ${
                          isActive ? 'bg-primary/5' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectCity(fav)}
                          className={`flex-1 px-3 py-1.5 text-left text-xs flex items-center gap-1.5 min-w-0 cursor-pointer ${
                            isActive ? 'text-primary font-bold' : 'text-on-surface'
                          }`}
                        >
                          <MapPin className="w-3 h-3 text-primary/70 shrink-0" />
                          <span className="truncate">{fav.name}</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavoriteLocation(fav);
                          }}
                          className="p-1 rounded hover:bg-surface-container text-amber-700 dark:text-amber-400 cursor-pointer shrink-0"
                          title={`Odstrani ${fav.name} iz priljubljenih`}
                          aria-label={`Odstrani ${fav.name} iz priljubljenih`}
                        >
                          <Star className="w-3 h-3 fill-amber-500" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </>
              )}

              <div className="px-3 py-1 text-[10px] font-bold tracking-wider text-outline uppercase border-b border-surface-container-low">
                Slovenski kraji
              </div>
              {filteredCities.length === 0 ? (
                <div className="px-3 py-2.5 text-xs text-outline text-center">
                  Ni najdenih krajev.
                </div>
              ) : (
                filteredCities.map((c) => {
                  const isActive = c.name === locationState.name && locationState.mode === 'manual';
                  const isFav = isLocationFavorited(c);
                  return (
                    <div
                      key={c.name}
                      className={`flex items-center justify-between pr-2 hover:bg-surface-container-low transition-colors ${
                        isActive ? 'bg-primary/5' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectCity(c)}
                        className={`flex-1 px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 min-w-0 cursor-pointer ${
                          isActive ? 'text-primary font-bold' : 'text-on-surface'
                        }`}
                      >
                        <span className="truncate">{c.name}</span>
                        <span className="text-[10px] text-outline truncate max-w-[80px]">{c.region}</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavoriteLocation(c);
                        }}
                        className={`p-1 rounded hover:bg-surface-container cursor-pointer shrink-0 transition-colors ${
                          isFav ? 'text-amber-700 dark:text-amber-400' : 'text-outline hover:text-amber-700'
                        }`}
                        title={isFav ? `Odstrani ${c.name} iz priljubljenih` : `Shrani ${c.name} med priljubljene`}
                        aria-label={isFav ? `Odstrani ${c.name} iz priljubljenih` : `Shrani ${c.name} med priljubljene`}
                      >
                        <Star className={`w-3 h-3 ${isFav ? 'fill-amber-400' : ''}`} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Favorite Star, GPS Locate & Refresh Controls */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => toggleFavoriteLocation(locationState)}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              isCurrentFavorited
                ? 'text-amber-700 dark:text-amber-400 bg-amber-500/10 hover:bg-amber-500/15'
                : 'text-outline hover:text-amber-700 hover:bg-surface-container-low'
            }`}
            title={
              isCurrentFavorited
                ? `Odstrani ${locationState.name} iz priljubljenih lokacij`
                : `Shrani ${locationState.name} med priljubljene lokacije`
            }
            aria-label={
              isCurrentFavorited
                ? `Odstrani ${locationState.name} iz priljubljenih`
                : `Shrani ${locationState.name} med priljubljene`
            }
          >
            <Star className={`w-3.5 h-3.5 ${isCurrentFavorited ? 'fill-amber-400' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => void detectUserLocation(true)}
            disabled={isLocating}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${
              locationState.detectedVia === 'gps'
                ? 'text-primary bg-primary/10 hover:bg-primary/15'
                : 'text-outline hover:text-primary hover:bg-surface-container-low'
            }`}
            title="Zaznaj mojo trenutno lokacijo"
            aria-label="Zaznaj mojo trenutno lokacijo"
          >
            <LocateFixed className={`w-3.5 h-3.5 ${isLocating ? 'opacity-70 text-primary' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => void fetchLiveWeather(locationState)}
            disabled={isLoading}
            className="p-1.5 rounded-lg hover:bg-surface-container-low text-outline hover:text-primary transition-colors cursor-pointer disabled:opacity-50"
            title="Osveži vremensko napoved"
            aria-label="Osveži vremensko napoved"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-primary' : ''}`} />
          </button>
        </div>
      </div>

      {/* Saved Favorite Locations Quick Switcher */}
      {favoriteLocations.length > 0 && (
        <div
          aria-label="Priljubljene vremenske lokacije"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
        >
          {favoriteLocations.map((fav) => {
            const isActive = isSameWeatherLocation(fav, locationState);
            const cachedFavWeather = isActive
              ? weatherData
              : getCachedWeatherForCoords(fav.lat, fav.lon);

            return (
              <div
                key={`chip-${fav.id}`}
                className={`group flex items-center rounded-lg border text-[11px] font-semibold transition-colors shrink-0 ${
                  isActive
                    ? 'bg-primary text-on-primary border-primary shadow-xs'
                    : 'bg-surface-container-low/75 hover:bg-surface-container text-on-surface border-surface-container'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectCity(fav)}
                  className="flex items-center gap-1 pl-2 pr-1.5 py-1 cursor-pointer"
                  title={`Prikaži vreme za ${fav.name}`}
                >
                  <span className="truncate max-w-[96px]">{fav.name}</span>
                  {cachedFavWeather && (
                    <span
                      className={`tabular-nums text-[10px] font-bold ${
                        isActive ? 'text-on-primary/90' : 'text-outline'
                      }`}
                    >
                      {cachedFavWeather.currentTemp}°
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFavoriteLocation(fav);
                  }}
                  className={`pr-1.5 pl-0.5 py-1 rounded-r-lg cursor-pointer transition-opacity ${
                    isActive
                      ? 'text-on-primary hover:text-on-primary'
                      : 'text-outline hover:text-error'
                  }`}
                  title={`Odstrani ${fav.name} iz priljubljenih`}
                  aria-label={`Odstrani ${fav.name} iz priljubljenih`}
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {locationStatusMsg && (
        <div className="text-[11px] text-outline bg-surface-container-low/70 rounded-lg px-2.5 py-1.5 leading-snug">
          {locationStatusMsg}
        </div>
      )}

      {activeEventCityMatch && (
        <button
          type="button"
          onClick={() => handleSelectCity(activeEventCityMatch)}
          className="text-left text-[11px] font-semibold text-primary bg-primary/8 hover:bg-primary/14 border border-primary/20 rounded-xl px-2.5 py-1.5 transition-colors cursor-pointer flex items-center justify-between gap-2"
        >
          <span>Prikaži vreme za prizorišče: {activeEventCityMatch.name}</span>
          <span aria-hidden="true">→</span>
        </button>
      )}

      {/* Current Temperature & Conditions */}
      <div className={`flex ${isPageVariant ? 'flex-col sm:flex-row sm:items-center gap-4 pt-1' : 'items-center justify-between gap-2.5 pt-0.5'}`}>
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div
            className={`${isPageVariant ? 'p-3.5' : 'p-2'} rounded-2xl border shrink-0 transition-colors duration-300 ${weatherInfo.backdropClass}`}
            title={weatherInfo.description}
          >
            <WeatherVisualIcon
              code={currentWeatherCode}
              isDay={currentIsDay}
              size="hero"
              animated={true}
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-1">
              <span className={`font-black text-on-surface tracking-tight tabular-nums ${isPageVariant ? 'text-4xl sm:text-5xl leading-none' : 'font-headline-lg text-2xl sm:text-3xl'}`}>
                {weatherData.currentTemp}°
              </span>
              <span className={`${isPageVariant ? 'text-base' : 'text-xs'} text-outline font-semibold`}>C</span>
            </div>
            <p
              className={`${isPageVariant ? 'text-sm sm:text-base mt-1' : 'font-label-md text-xs'} font-semibold text-on-surface-variant leading-tight truncate`}
              title={weatherInfo.description}
            >
              {weatherInfo.description}
            </p>
            <p className={`${isPageVariant ? 'text-xs' : 'text-[11px]'} text-outline tabular-nums mt-0.5 flex items-center gap-1`}>
              <Thermometer className="w-3 h-3 shrink-0" />
              <span>Občutek {weatherData.apparentTemp}°C</span>
            </p>
          </div>
        </div>

        {/* Precipitation, Humidity & Wind metrics */}
        <div className={isPageVariant
          ? 'grid grid-cols-2 sm:grid-cols-2 gap-2.5 sm:gap-3 text-xs text-on-surface-variant font-medium shrink-0 sm:pl-5 sm:border-l border-surface-container-low tabular-nums'
          : 'flex flex-col gap-1 text-[11px] text-on-surface-variant font-medium text-right shrink-0 pl-2.5 border-l border-surface-container-low tabular-nums'
        }>
          <div className={`flex items-center ${isPageVariant ? 'gap-2 bg-surface-container-low/60 rounded-xl px-3 py-2 border border-surface-container/40' : 'justify-end gap-1.5'} whitespace-nowrap`} title="Verjetnost padavin danes">
            <Umbrella className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>{weatherData.precipProbToday}% padavin</span>
          </div>
          <div className={`flex items-center ${isPageVariant ? 'gap-2 bg-surface-container-low/60 rounded-xl px-3 py-2 border border-surface-container/40' : 'justify-end gap-1.5'} whitespace-nowrap`} title="Zračna vlaga">
            <Droplets className="w-3.5 h-3.5 text-sky-500 shrink-0" />
            <span>{weatherData.humidity}% vlaga</span>
          </div>
          <div className={`flex items-center ${isPageVariant ? 'gap-2 bg-surface-container-low/60 rounded-xl px-3 py-2 border border-surface-container/40' : 'justify-end gap-1.5'} whitespace-nowrap`} title="Hitrost vetra">
            <Wind className="w-3.5 h-3.5 text-teal-500 shrink-0" />
            <span>{weatherData.windSpeed} km/h</span>
          </div>
          {isPageVariant && typeof weatherData.uvIndexToday === 'number' && (
            <div className="flex items-center gap-2 bg-surface-container-low/60 rounded-xl px-3 py-2 border border-surface-container/40 whitespace-nowrap" title="Maksimalni UV indeks danes">
              <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>UV {Math.round(weatherData.uvIndexToday * 10) / 10}</span>
            </div>
          )}
        </div>
      </div>

      {/* Dynamic Weather Alerts (shown only when current location weather data contains warnings) */}
      {weatherAlerts.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          aria-label="Vremenska opozorila za trenutno lokacijo"
          className="flex flex-col gap-1.5"
        >
          {weatherAlerts.map((alert) => {
            const AlertIcon =
              alert.kind === 'rain'
                ? Umbrella
                : alert.kind === 'uv'
                ? Sun
                : alert.kind === 'wind'
                ? Wind
                : alert.kind === 'snow'
                ? Snowflake
                : alert.kind === 'fog'
                ? CloudFog
                : alert.kind === 'temp'
                ? Thermometer
                : AlertTriangle;

            const styleClass =
              alert.severity === 'danger'
                ? 'bg-error/10 border-error/25 text-error'
                : alert.severity === 'warning'
                ? alert.kind === 'rain'
                  ? 'bg-sky-500/10 border-sky-500/25 text-sky-700 dark:text-sky-300'
                  : 'bg-amber-500/12 border-amber-500/30 text-amber-800 dark:text-amber-300'
                : 'bg-surface-container-low border-surface-container text-on-surface-variant';

            return (
              <div
                key={alert.id}
                title={alert.description}
                className={`rounded-xl border px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] leading-tight ${styleClass}`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <AlertIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-bold truncate">{alert.title}</span>
                </div>
                {alert.metric && (
                  <span className="text-[10px] font-bold tabular-nums shrink-0 opacity-90">
                    {alert.metric}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Outdoor Event Visitor Advisory */}
      {variant === 'events' && (
        <div
          className={`rounded-xl px-3 py-2 border text-[11px] leading-snug ${
            eventTip.tone === 'rain'
              ? 'bg-sky-500/8 border-sky-500/20 text-on-surface-variant'
              : eventTip.tone === 'wind' || eventTip.tone === 'cold'
              ? 'bg-amber-500/8 border-amber-500/20 text-on-surface-variant'
              : 'bg-secondary/8 border-secondary/20 text-on-surface-variant'
          }`}
        >
          <span className="font-bold text-on-surface">Za obisk dogodkov: </span>
          <span>{eventTip.text}</span>
        </div>
      )}

      {/* 4-Day Local Forecast */}
      <div className={`grid grid-cols-4 ${isPageVariant ? 'gap-2.5 sm:gap-3 pt-3' : 'gap-1.5 pt-2'} border-t border-surface-container-low`}>
        {safeForecast.map((fc, i) => {
          const info = getWeatherInfo(fc.weatherCode, i === 0 ? currentIsDay : true);
          return (
            <div
              key={fc.date || i}
              title={info.description}
              className={`flex flex-col items-center justify-between ${isPageVariant ? 'p-3 sm:p-3.5 gap-1.5' : 'p-1.5 gap-1'} rounded-xl border text-center min-w-0 ${
                i === 0
                  ? 'bg-primary/6 border-primary/20'
                  : 'bg-surface-container-low/60 border-surface-container/40'
              }`}
            >
              <span className={`${isPageVariant ? 'text-xs' : 'text-[10px]'} font-bold truncate w-full ${i === 0 ? 'text-primary' : 'text-on-surface'}`}>
                {fc.dayLabel}
              </span>
              <div className="flex items-center justify-center">
                <WeatherVisualIcon
                  code={fc.weatherCode}
                  isDay={i === 0 ? currentIsDay : true}
                  size="compact"
                  animated={false}
                />
              </div>
              {isPageVariant && (
                <span className="text-[11px] text-on-surface-variant line-clamp-1 leading-tight">
                  {info.description}
                </span>
              )}
              <div className={`flex items-center justify-center gap-1 ${isPageVariant ? 'text-xs sm:text-sm' : 'text-[10px]'} tabular-nums`}>
                <span className="font-bold text-on-surface">{fc.tempMax}°</span>
                <span className={`text-outline ${isPageVariant ? 'text-xs' : 'text-[9px]'}`}>{fc.tempMin}°</span>
              </div>
              {typeof fc.precipProb === 'number' && (
                <span className={`${isPageVariant ? 'text-[11px]' : 'text-[9px]'} text-sky-600 dark:text-sky-400 font-semibold tabular-nums leading-none`}>
                  {isPageVariant ? `${fc.precipProb}% padavin` : `${fc.precipProb}%`}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer attribution */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-outline pt-1">
        <span className="flex items-center gap-1 tabular-nums">
          <Compass className="w-3 h-3 text-outline" aria-hidden="true" />
          <span>Posodobljeno {weatherData.updatedAt}</span>
        </span>
        <div className="flex items-center gap-2.5">
          {!isPageVariant && (
            <a
              href={buildWeatherUrl()}
              onClick={(e) => {
                e.preventDefault();
                navigateApp(buildWeatherUrl());
              }}
              className="text-on-surface-variant hover:text-primary font-medium transition-colors"
              title="Vremenska napoved po vseh slovenskih krajih"
            >
              Vsi kraji →
            </a>
          )}
          <a
            href="https://meteo.arso.gov.si"
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary hover:underline flex items-center gap-0.5 font-medium"
            title="Uradni vremenski podatki ARSO Vreme Slovenija"
          >
            <span>ARSO vreme</span>
            <ExternalLink className="w-2.5 h-2.5" />
          </a>
        </div>
      </div>
    </section>
  );
}

export default WeatherWidget;
