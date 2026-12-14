// 서울의 날씨와 일출·일몰. Open-Meteo 예보 모델을 30분마다 조회합니다.
export const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?latitude=37.5665&longitude=126.9780&current=weather_code,temperature_2m&daily=sunrise,sunset&timezone=Asia%2FSeoul&forecast_days=1';
export const WEATHER_INTERVAL = 30 * 60 * 1000;
export const WEATHER_CACHE_KEY = 'board.garden.seoul-weather.v1';

export function parseWeather(data, now = Date.now()) {
  const code = data?.current?.weather_code, temperature = data?.current?.temperature_2m;
  const sunrise = data?.daily?.sunrise?.[0], sunset = data?.daily?.sunset?.[0];
  if (!Number.isInteger(code) || code < 0 || code > 99 || !Number.isFinite(temperature) ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(sunrise ?? '') || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(sunset ?? '')) return null;
  const rise = Date.parse(sunrise + ':00+09:00'), set = Date.parse(sunset + ':00+09:00');
  if (!Number.isFinite(rise) || !Number.isFinite(set) || rise >= set) return null;
  return { code, temperature, rise, set, fetchedAt: now };
}
export function weatherKind(code) {
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain';
  if (code >= 1) return 'cloudy';
  return 'clear';
}
export function daylight(now, weather) {
  // 전날 일출·일몰을 재사용하지 않고 서울 시각 기준 기본값을 사용합니다.
  const seoul = new Date(now + 9 * 3600000), day = Math.floor((now + 9 * 3600000) / 86400000) * 86400000 - 9 * 3600000;
  const valid = weather && weather.rise >= day && weather.rise < day + 86400000 && weather.set > weather.rise && weather.set < day + 86400000;
  const rise = valid ? weather.rise : day + 6 * 3600000, set = valid ? weather.set : day + 18 * 3600000;
  const hour = seoul.getUTCHours();
  if (now >= rise && now < rise + 3600000) return { phase: 'morning', progress: 0.06 };
  if (now >= set - 3600000 && now < set) return { phase: 'evening', progress: 0.86 };
  if (now >= rise && now < set) return { phase: 'day', progress: Math.max(0, Math.min(1, (now - rise) / (set - rise))) };
  return { phase: 'night', progress: hour / 24 };
}
