import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  MapPin,
  Search,
  ArrowLeft,
  ChevronRight,
  CloudSun,
  HelpCircle,
  Sparkles,
  Compass,
  LocateFixed,
} from 'lucide-react';
import {
  WeatherWidget,
  getWeatherInfo,
  savePreferredWeatherLocation,
  type WeatherWidgetData,
  type WeatherLocationState,
} from './WeatherWidget';
import {
  SLOVENIAN_WEATHER_CITIES,
  findWeatherCityBySlug,
  getWeatherCitiesByRegion,
  type SlovenianCityWeatherConfig,
} from '../data/weatherCities';
import {
  usePageSeo,
  useWeatherCitySeo,
  resolveWeatherCitySeoConfig,
  DEFAULT_PAGE_SEO,
} from '../services/seoSettingsService';
import { updatePageSeo } from '../utils/seoUtils';
import { buildWeatherUrl, navigateApp } from '../utils/urlUtils';

interface WeatherPageProps {
  citySlug?: string;
  onSelectCity: (citySlug: string) => void;
  onBackToOverview: () => void;
}

interface FaqItem {
  question: string;
  answer: string;
}

export const WeatherPage: React.FC<WeatherPageProps> = ({
  citySlug,
  onSelectCity,
  onBackToOverview,
}) => {
  const { seoMap } = usePageSeo();
  const { weatherSeoMap } = useWeatherCitySeo();

  const selectedCity = useMemo(
    () => (citySlug ? findWeatherCityBySlug(citySlug) : undefined),
    [citySlug]
  );

  const isUnknownCity = Boolean(citySlug && !selectedCity);

  const [cityFilter, setCityFilter] = useState('');
  const [liveWeather, setLiveWeather] = useState<WeatherWidgetData | null>(null);
  const [liveLocation, setLiveLocation] = useState<WeatherLocationState | null>(null);
  const [locateTrigger, setLocateTrigger] = useState(0);

  const handleWeatherDataChange = useCallback(
    (data: WeatherWidgetData, location: WeatherLocationState) => {
      setLiveWeather(data);
      setLiveLocation(location);
    },
    []
  );

  const handleSelectCityNavigate = useCallback(
    (city: SlovenianCityWeatherConfig) => {
      onSelectCity(city.slug);
    },
    [onSelectCity]
  );

  // Resolve active SEO metadata (overview page vs city sub-page)
  const resolvedSeo = useMemo(() => {
    if (selectedCity) {
      return resolveWeatherCitySeoConfig(selectedCity, seoMap, weatherSeoMap);
    }
    const base = seoMap.weather || DEFAULT_PAGE_SEO.weather;
    return {
      slug: '',
      cityName: 'Slovenija',
      region: 'Slovenija',
      h1: base.h1,
      h2: base.h2,
      metaTitle: base.metaTitle,
      metaDescription: base.metaDescription,
      metaKeywords: base.metaKeywords,
      ogImage: base.ogImage || '/favicon.png',
      canonicalUrl: base.canonicalUrl,
      isCustomOverride: false,
    };
  }, [selectedCity, seoMap, weatherSeoMap]);

  // Dynamic AEO direct answer summary & FAQ items (updates with live weather data)
  const { directAnswer, faqItems } = useMemo<{
    directAnswer: string;
    faqItems: FaqItem[];
  }>(() => {
    const placeName = selectedCity ? selectedCity.name : liveWeather?.city || 'Ljubljana';
    const inPlace = selectedCity ? selectedCity.inPhrase : `v kraju ${placeName}`;
    const forPlace = selectedCity ? selectedCity.forPhrase : placeName;
    const regionLabel = selectedCity ? selectedCity.region : liveLocation?.region || 'Slovenija';

    if (liveWeather) {
      const info = getWeatherInfo(liveWeather.weatherCode, liveWeather.isDay ?? true);
      const conditionText = info.description.toLowerCase();
      const forecastSummary = (liveWeather.forecast || [])
        .map(
          (d) =>
            `${d.dayLabel}: ${d.tempMin}–${d.tempMax} °C (${
              typeof d.precipProb === 'number' ? `${d.precipProb}% padavin` : getWeatherInfo(d.weatherCode, true).description.toLowerCase()
            })`
        )
        .join('; ');

      const tomorrow = liveWeather.forecast?.[1];
      const tomorrowSentence = tomorrow
        ? `Jutri bo za ${forPlace} pričakovati temperature med ${tomorrow.tempMin} °C in ${tomorrow.tempMax} °C (${getWeatherInfo(
            tomorrow.weatherCode,
            true
          ).description.toLowerCase()}${
            typeof tomorrow.precipProb === 'number' ? `, ${tomorrow.precipProb}% verjetnost padavin` : ''
          }).`
        : '';

      const rainAnswer =
        liveWeather.precipProbToday >= 50
          ? `Da, danes je ${inPlace} povečana možnost padavin (${liveWeather.precipProbToday}%). Priporočamo dežnik ali ustrezno zaščito pred dežjem.`
          : liveWeather.precipProbToday >= 25
          ? `Danes je ${inPlace} zmerna (${liveWeather.precipProbToday}%) verjetnost padavin. Možna je kakšna kratkotrajna ploha.`
          : `Ne, danes ${inPlace} ni pričakovati večjih padavin (verjetnost padavin je ${liveWeather.precipProbToday}%).`;

      const uvText =
        typeof liveWeather.uvIndexToday === 'number'
          ? ` Maksimalni dnevni UV indeks znaša ${Math.round(liveWeather.uvIndexToday * 10) / 10}.`
          : '';

      const summary = `Trenutno vreme ${inPlace} (${regionLabel}): ${conditionText}, temperatura je ${liveWeather.currentTemp} °C (občutek ${liveWeather.apparentTemp} °C). Verjetnost padavin danes je ${liveWeather.precipProbToday}%, zračna vlaga znaša ${liveWeather.humidity}%, veter pa piha s hitrostjo ${liveWeather.windSpeed} km/h.${uvText}`;

      const faqs: FaqItem[] = selectedCity
        ? [
            {
              question: `Kakšno je trenutno vreme ${selectedCity.inPhrase}?`,
              answer: `${summary} Podatki se osvežujejo iz virov Open-Meteo / ARSO.`,
            },
            {
              question: `Ali bo danes ${selectedCity.inPhrase} deževalo?`,
              answer: rainAnswer,
            },
            {
              question: `Kakšna je vremenska napoved za ${selectedCity.forPhrase} za naslednje dni?`,
              answer: `${tomorrowSentence} 4-dnevni pregled: ${forecastSummary}.`,
            },
            {
              question: `V kateri regiji se nahaja ${selectedCity.name} in od kod prihajajo vremenski podatki?`,
              answer: `${selectedCity.name} leži v regiji ${selectedCity.region} (${selectedCity.lat.toFixed(4)}° N, ${selectedCity.lon.toFixed(4)}° E). Vremenska napoved uporablja aktualne modelske in merilne podatke Open-Meteo ter referenčne povezave na ARSO.`,
            },
          ]
        : [
            {
              question: 'Kakšno je trenutno vreme v Sloveniji?',
              answer: `Za izbrano lokacijo (${placeName}) je trenutno ${conditionText} pri ${liveWeather.currentTemp} °C (občutek ${liveWeather.apparentTemp} °C), z ${liveWeather.precipProbToday}% verjetnostjo padavin in vetrom ${liveWeather.windSpeed} km/h. Izberite poljuben slovenski kraj za podrobno lokalno napoved.`,
            },
            {
              question: 'Za katere slovenske kraje lahko preverim vremensko napoved?',
              answer: `Na portalu Portalko lahko v živo preverite vreme za ${SLOVENIAN_WEATHER_CITIES.length} slovenskih krajev, med drugim Ljubljana, Maribor, Celje, Kranj, Koper, Novo Mesto, Nova Gorica, Murska Sobota, Velenje, Ptuj, Bled in Portorož.`,
            },
            {
              question: 'Kako pogosto se osvežuje vremenska napoved?',
              answer:
                'Trenutne temperature, verjetnost padavin, vlažnost, veter, UV indeks in 4-dnevna napoved se samodejno posodabljajo v realnem času prek meteorološkega vira Open-Meteo / ARSO.',
            },
            {
              question: 'Ali lahko preverim tudi jutrišnje vreme in opozorila?',
              answer: `${tomorrowSentence} Pri povečani nevarnosti neviht, padavin, vetra, megle, poledice ali visokega UV indeksa sistem samodejno prikaže vremenska opozorila.`,
            },
          ];

      return { directAnswer: summary, faqItems: faqs };
    }

    const fallbackSummary = selectedCity
      ? `Vremenska napoved za ${selectedCity.forPhrase} (${selectedCity.region}) v živo: trenutna temperatura, občutek, verjetnost padavin, veter, vlažnost, UV indeks in 4-dnevni obeti.`
      : `Preverite aktualno vreme po celotni Sloveniji v živo: temperature, padavine, veter, UV indeks, vremenska opozorila in 4-dnevna napoved za ${SLOVENIAN_WEATHER_CITIES.length} slovenskih krajev.`;

    const fallbackFaqs: FaqItem[] = selectedCity
      ? [
          {
            question: `Kakšno je trenutno vreme ${selectedCity.inPhrase}?`,
            answer: `Na tej strani najdete ažurne podatke o temperaturi, občutku, padavinah, vetru in vlažnosti ${selectedCity.inPhrase} (${selectedCity.region}).`,
          },
          {
            question: `Kakšna je 4-dnevna vremenska napoved za ${selectedCity.forPhrase}?`,
            answer: `Zgoraj je prikazana pregledna 4-dnevna napoved z najnižjimi in najvišjimi dnevnimi temperaturami ter verjetnostjo padavin za ${selectedCity.forPhrase}.`,
          },
        ]
      : [
          {
            question: 'Za katere slovenske kraje je na voljo vremenska napoved?',
            answer: `Na portalu Portalko so na voljo ločene vremenske strani za ${SLOVENIAN_WEATHER_CITIES.length} slovenskih krajev, vključno z Ljubljano, Mariborom, Celjem, Kranjem, Koprom in Novim Mestom.`,
          },
          {
            question: 'Katere vremenske podatke prikazuje Portalko?',
            answer:
              'Prikazani so trenutna temperatura, občutek temperature, verjetnost padavin, relativna vlažnost, hitrost vetra, UV indeks, vremenska opozorila in 4-dnevna napoved.',
          },
        ];

    return { directAnswer: fallbackSummary, faqItems: fallbackFaqs };
  }, [selectedCity, liveWeather, liveLocation]);

  // Inject SEO, GEO, and AEO (Schema.org @graph with WebPage + Place + BreadcrumbList + FAQPage)
  useEffect(() => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://portalko.net';
    const path = selectedCity ? buildWeatherUrl(selectedCity.slug) : '/vreme';
    const pageUrl = `${origin}${path}`;
    const canonicalUrl = resolvedSeo.canonicalUrl || pageUrl;

    const lat = selectedCity ? selectedCity.lat : 46.1512;
    const lon = selectedCity ? selectedCity.lon : 14.9955;
    const geoPosition = `${lat.toFixed(4)};${lon.toFixed(4)}`;

    const breadcrumbItems = [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Domov',
        item: `${origin}/`,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Vreme',
        item: `${origin}/vreme`,
      },
      ...(selectedCity
        ? [
            {
              '@type': 'ListItem',
              position: 3,
              name: selectedCity.name,
              item: pageUrl,
            },
          ]
        : []),
    ];

    const placeNode: Record<string, any> = {
      '@type': 'Place',
      name: selectedCity ? `${selectedCity.name}, Slovenija` : 'Slovenija',
      address: {
        '@type': 'PostalAddress',
        addressCountry: 'SI',
        ...(selectedCity
          ? {
              addressLocality: selectedCity.name,
              addressRegion: selectedCity.region,
            }
          : {}),
      },
      geo: {
        '@type': 'GeoCoordinates',
        latitude: lat,
        longitude: lon,
      },
    };

    const jsonLd: Record<string, any> = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          '@id': `${canonicalUrl}#webpage`,
          url: canonicalUrl,
          name: resolvedSeo.metaTitle,
          description: resolvedSeo.metaDescription,
          inLanguage: 'sl-SI',
          about: placeNode,
          spatialCoverage: placeNode,
          isPartOf: {
            '@type': 'WebSite',
            name: 'Portalko',
            url: `${origin}/`,
          },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: breadcrumbItems,
        },
        {
          '@type': 'FAQPage',
          mainEntity: faqItems.map((item) => ({
            '@type': 'Question',
            name: item.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: item.answer,
            },
          })),
        },
      ],
    };

    updatePageSeo({
      title: resolvedSeo.metaTitle,
      description: resolvedSeo.metaDescription,
      keywords: resolvedSeo.metaKeywords,
      image: resolvedSeo.ogImage || '/favicon.png',
      url: pageUrl,
      canonicalUrl,
      type: 'website',
      robots: isUnknownCity ? 'noindex, follow' : 'index, follow',
      location: selectedCity ? `${selectedCity.name}, ${selectedCity.region}` : 'Slovenija',
      geoPosition,
      jsonLd,
    });
  }, [selectedCity, resolvedSeo, faqItems, isUnknownCity]);

  const groupedRegions = useMemo(() => {
    const q = cityFilter.trim().toLowerCase();
    const groups = getWeatherCitiesByRegion();
    if (!q) return groups;
    return groups
      .map((g) => ({
        ...g,
        cities: g.cities.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.region.toLowerCase().includes(q) ||
            c.slug.includes(q)
        ),
      }))
      .filter((g) => g.cities.length > 0);
  }, [cityFilter]);

  const handleCityLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, slug: string) => {
    e.preventDefault();
    const matched = findWeatherCityBySlug(slug);
    if (matched) {
      savePreferredWeatherLocation({
        mode: 'manual',
        name: matched.name,
        region: matched.region,
        lat: matched.lat,
        lon: matched.lon,
        detectedVia: 'manual',
      });
    }
    onSelectCity(slug);
  };

  const handleUseCurrentLocation = useCallback(() => {
    if (selectedCity) {
      onBackToOverview();
    }
    setLocateTrigger((prev) => prev + 1);
  }, [selectedCity, onBackToOverview]);

  return (
    <div className="flex flex-col gap-space-md w-full">
      {/* Header & SEO Headings Card */}
      <header className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-sm border border-surface-container/60 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-outline">
            <a
              href="/vreme"
              onClick={(e) => {
                e.preventDefault();
                onBackToOverview();
              }}
              className="hover:text-primary font-semibold transition-colors flex items-center gap-1"
            >
              <CloudSun className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
              <span>Vreme</span>
            </a>
            {selectedCity && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-outline/60" aria-hidden="true" />
                <span className="text-on-surface font-semibold">{selectedCity.name}</span>
              </>
            )}
          </div>

          {selectedCity && (
            <button
              type="button"
              onClick={onBackToOverview}
              className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Vsi slovenski kraji</span>
            </button>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <h1 className="font-headline-lg text-2xl sm:text-3xl font-extrabold text-on-surface tracking-tight leading-tight">
            {resolvedSeo.h1}
          </h1>
          <h2 className="font-body-md text-sm sm:text-base text-on-surface-variant leading-relaxed font-normal">
            {resolvedSeo.h2}
          </h2>
        </div>

        {selectedCity && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-outline pt-1 border-t border-surface-container-low">
            <span className="flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
              <span>Regija: <strong className="text-on-surface font-semibold">{selectedCity.region}</strong></span>
            </span>
            <span className="flex items-center gap-1 tabular-nums">
              <Compass className="w-3.5 h-3.5 text-outline" aria-hidden="true" />
              <span>
                {selectedCity.lat.toFixed(4)}° N, {selectedCity.lon.toFixed(4)}° E
              </span>
            </span>
          </div>
        )}
      </header>

      {isUnknownCity && (
        <div
          role="alert"
          className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 text-sm text-on-surface flex flex-col sm:flex-row sm:items-center justify-between gap-2"
        >
          <span>
            Kraja <strong>{citySlug}</strong> nismo našli na seznamu vremenskih postaj. Izberite enega od spodnjih slovenskih krajev.
          </span>
          <a
            href="/vreme"
            onClick={(e) => {
              e.preventDefault();
              onBackToOverview();
            }}
            className="text-primary font-semibold hover:underline shrink-0 text-xs"
          >
            Nazaj na Vreme
          </a>
        </div>
      )}

      {/* Main Live Weather Widget */}
      <WeatherWidget
        variant="page"
        forcedCity={selectedCity}
        locateTrigger={locateTrigger}
        onSelectCityNavigate={handleSelectCityNavigate}
        onWeatherDataChange={handleWeatherDataChange}
      />

      {/* AEO Direct-Answer Summary */}
      <section
        aria-label="Kratek povzetek vremenske napovedi"
        className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm border border-surface-container/60 flex flex-col gap-2"
      >
        <div className="flex items-center gap-2 text-on-surface font-bold text-sm">
          <Sparkles className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
          <h3>
            {selectedCity
              ? `Hiter odgovor: vreme ${selectedCity.inPhrase}`
              : 'Hiter pregled vremena po Sloveniji'}
          </h3>
        </div>
        <p className="text-sm text-on-surface-variant leading-relaxed">
          {directAnswer}
        </p>
      </section>

      {/* Crawlable Slovenian Towns Directory & Selector */}
      <section
        aria-label="Izbira kraja za vremensko napoved"
        className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-sm border border-surface-container/60 flex flex-col gap-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-headline-sm text-lg font-bold text-on-surface">
              Vreme po slovenskih krajih ({SLOVENIAN_WEATHER_CITIES.length})
            </h2>
            <p className="text-xs text-outline mt-0.5">
              Kliknite kraj za podrobno napoved, opozorila in 4-dnevne obete na lastni podstrani.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-primary/10 hover:bg-primary/15 text-primary border border-primary/20 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              title="Zaznaj mojo trenutno lokacijo"
            >
              <LocateFixed className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Zaznaj mojo trenutno lokacijo</span>
            </button>
            <div className="relative w-full sm:w-64">
              <Search
                className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={cityFilter}
                onChange={(e) => setCityFilter(e.target.value)}
                placeholder="Poišči kraj ali regijo..."
                aria-label="Poišči kraj ali regijo"
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-xs sm:text-sm text-on-surface"
              />
            </div>
          </div>
        </div>

        {groupedRegions.length === 0 ? (
          <div className="text-sm text-outline py-6 text-center">
            Ni najdenih krajev za iskani izraz »{cityFilter}«.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {groupedRegions.map(({ region, cities }) => (
              <div
                key={region}
                className="rounded-xl bg-surface-container-low/50 border border-surface-container/50 p-3.5 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-outline">
                  <span>{region}</span>
                  <span className="tabular-nums font-semibold">{cities.length}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {cities.map((city) => {
                    const isActive = selectedCity?.slug === city.slug;
                    const href = buildWeatherUrl(city.slug);
                    return (
                      <a
                        key={city.slug}
                        href={href}
                        onClick={(e) => handleCityLinkClick(e, city.slug)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors border ${
                          isActive
                            ? 'bg-primary text-on-primary border-primary shadow-xs'
                            : 'bg-surface-container-lowest hover:bg-surface-container text-on-surface border-surface-container/70 hover:border-primary/40'
                        }`}
                      >
                        <MapPin
                          className={`w-3 h-3 shrink-0 ${
                            isActive ? 'text-on-primary' : 'text-primary'
                          }`}
                          aria-hidden="true"
                        />
                        <span>{city.name}</span>
                      </a>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* AEO FAQ Section (synced with Schema.org FAQPage JSON-LD) */}
      <section
        aria-label="Pogosta vprašanja o vremenu"
        className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-sm border border-surface-container/60 flex flex-col gap-3"
      >
        <div className="flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
          <h2 className="font-headline-sm text-lg font-bold text-on-surface">
            Pogosta vprašanja {selectedCity ? `(${selectedCity.name})` : '(Slovenija)'}
          </h2>
        </div>

        <div className="flex flex-col divide-y divide-surface-container-low">
          {faqItems.map((item, idx) => (
            <article key={idx} className="py-3 first:pt-1 last:pb-0 flex flex-col gap-1">
              <h3 className="text-sm font-bold text-on-surface leading-snug">
                {item.question}
              </h3>
              <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                {item.answer}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Footer internal link helper */}
      {selectedCity && (
        <div className="flex justify-center pb-2">
          <button
            type="button"
            onClick={() => navigateApp(buildWeatherUrl())}
            className="text-xs font-semibold text-primary hover:underline cursor-pointer"
          >
            ← Oglejte si pregled vremena za celotno Slovenijo
          </button>
        </div>
      )}
    </div>
  );
};

export default WeatherPage;
