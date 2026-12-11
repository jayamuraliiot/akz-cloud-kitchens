import React, { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { LocateFixed, MapPin, Navigation, Search } from 'lucide-react';
import { Button, Input } from '../ui/primitives';

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface DeliveryQuote {
  distanceKm: number;
  serviceable: boolean;
  serviceableRadiusKm: number;
  deliveryFee: number;
  freeDeliveryEligible: boolean;
  estimatedMins: number;
}

interface AKZDeliveryMapProps {
  kitchenCoords: Coordinates;
  kitchenName: string;
  customerCoords: Coordinates;
  serviceableRadiusKm: number;
  baseDeliveryFee: number;
  perKmFee: number;
  freeDeliveryAbove: number;
  subtotal: number;
  language: 'en' | 'ta';
  mode: 'delivery' | 'pickup';
  onLocationChange?: (coords: Coordinates, formattedAddress?: string) => void;
  onQuoteChange?: (quote: DeliveryQuote) => void;
  heightClass?: string;
}

interface SuggestionItem {
  placeId: string;
  text: string;
  toPlace: () => google.maps.places.Place;
}

const InnerMapController: React.FC<{
  kitchenCoords: Coordinates;
  kitchenName: string;
  customerCoords: Coordinates;
  serviceableRadiusKm: number;
  mode: 'delivery' | 'pickup';
  onLocationChange?: (coords: Coordinates, formattedAddress?: string) => void;
}> = ({
  kitchenCoords,
  kitchenName,
  customerCoords,
  serviceableRadiusKm,
  mode,
  onLocationChange,
}) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const placesLib = useMapsLibrary('places');

  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeMeta, setRouteMeta] = useState<{ distanceText?: string; durationText?: string } | null>(null);

  const circleRef = useRef<google.maps.Circle | null>(null);
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastRouteKeyRef = useRef<string>('');
  const inFlightRouteRef = useRef<{ key: string; promise: Promise<void> } | null>(null);

  // Render serviceable delivery radius circle imperatively
  useEffect(() => {
    if (!map) return;
    if (circleRef.current) {
      circleRef.current.setMap(null);
    }
    circleRef.current = new google.maps.Circle({
      map,
      center: { lat: kitchenCoords.lat, lng: kitchenCoords.lng },
      radius: serviceableRadiusKm * 1000,
      strokeColor: '#14532D',
      strokeOpacity: 0.45,
      strokeWeight: 1.5,
      fillColor: '#14532D',
      fillOpacity: 0.06,
      clickable: false,
    });
    return () => {
      if (circleRef.current) {
        circleRef.current.setMap(null);
        circleRef.current = null;
      }
    };
  }, [map, kitchenCoords.lat, kitchenCoords.lng, serviceableRadiusKm]);

  // Modern Routes API (Route.computeRoutes) — zero legacy DirectionsService
  const routeKey = `${kitchenCoords.lat.toFixed(4)},${kitchenCoords.lng.toFixed(4)}->${customerCoords.lat.toFixed(4)},${customerCoords.lng.toFixed(4)}`;

  useEffect(() => {
    if (!map || !routesLib) return;
    if (lastRouteKeyRef.current === routeKey) return;

    let cancelled = false;

    const runCompute = async () => {
      try {
        const RouteClass = (routesLib as unknown as { Route?: { computeRoutes: (req: unknown) => Promise<{ routes?: Array<{ distanceMeters?: number; durationMillis?: number; createPolylines?: (opts?: unknown) => google.maps.Polyline[] }> }> } }).Route;
        if (!RouteClass || typeof RouteClass.computeRoutes !== 'function') {
          return;
        }
        const res = await RouteClass.computeRoutes({
          origin: { lat: kitchenCoords.lat, lng: kitchenCoords.lng },
          destination: { lat: customerCoords.lat, lng: customerCoords.lng },
          travelMode: 'DRIVING',
          fields: ['path', 'distanceMeters', 'durationMillis'],
        });

        if (cancelled) return;
        lastRouteKeyRef.current = routeKey;
        setRouteError(null);

        polylinesRef.current.forEach((p) => p.setMap(null));
        polylinesRef.current = [];

        const firstRoute = res?.routes?.[0];
        if (firstRoute) {
          if (typeof firstRoute.createPolylines === 'function') {
            const lines = firstRoute.createPolylines({
              strokeColor: '#14532D',
              strokeOpacity: 0.85,
              strokeWeight: 4,
            });
            lines.forEach((l) => l.setMap(map));
            polylinesRef.current = lines;
          }
          const km = firstRoute.distanceMeters ? `${(firstRoute.distanceMeters / 1000).toFixed(1)} km` : undefined;
          const mins = firstRoute.durationMillis ? `${Math.max(5, Math.round(firstRoute.durationMillis / 60000))} mins` : undefined;
          setRouteMeta({ distanceText: km, durationText: mins });
        }
      } catch (err) {
        if (cancelled) return;
        lastRouteKeyRef.current = routeKey;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429') || msg.includes('OVER_QUERY_LIMIT')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setRouteError('Road polyline preview unavailable; using direct distance calculation.');
      }
    };

    if (inFlightRouteRef.current?.key === routeKey) {
      inFlightRouteRef.current.promise.catch(() => {});
    } else {
      const p = runCompute();
      inFlightRouteRef.current = { key: routeKey, promise: p };
    }

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, routeKey, kitchenCoords.lat, kitchenCoords.lng, customerCoords.lat, customerCoords.lng]);

  // Modern Places API (New) AutocompleteSuggestion with debounce & session token
  useEffect(() => {
    if (!placesLib || searchInput.trim().length < 3) {
      setSuggestions([]);
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        if (!sessionTokenRef.current && placesLib.AutocompleteSessionToken) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const AutocompleteSuggestion = (
          placesLib as unknown as {
            AutocompleteSuggestion?: {
              fetchAutocompleteSuggestions: (req: unknown) => Promise<{
                suggestions?: Array<{
                  placePrediction?: {
                    placeId: string;
                    text?: { text?: string };
                    toPlace: () => google.maps.places.Place;
                  };
                }>;
              }>;
            };
          }
        ).AutocompleteSuggestion;

        if (!AutocompleteSuggestion) return;

        const { suggestions: raw } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: searchInput.trim(),
          sessionToken: sessionTokenRef.current || undefined,
          includedRegionCodes: ['in'],
        });

        const parsed: SuggestionItem[] = (raw || [])
          .filter((s) => s.placePrediction)
          .slice(0, 5)
          .map((s) => ({
            placeId: s.placePrediction!.placeId,
            text: s.placePrediction!.text?.text || '',
            toPlace: () => s.placePrediction!.toPlace(),
          }));
        setSuggestions(parsed);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSuggestions([]);
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [placesLib, searchInput]);

  const handleSelectSuggestion = async (item: SuggestionItem) => {
    try {
      const place = item.toPlace();
      await place.fetchFields({ fields: ['location', 'formattedAddress'] });
      sessionTokenRef.current = null;
      setSuggestions([]);
      setSearchInput(place.formattedAddress || item.text);
      if (place.location) {
        const coords = { lat: place.location.lat(), lng: place.location.lng() };
        onLocationChange?.(coords, place.formattedAddress || item.text);
        map?.panTo(coords);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    }
  };

  const handleDetectGPS = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        onLocationChange?.(coords);
        map?.panTo(coords);
      },
      () => {
        // User denied geolocation; keep current pin
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  return (
    <div className="space-y-3">
      {mode === 'delivery' && onLocationChange && (
        <div className="relative flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search street or neighborhood in Chennai..."
              className="pl-9"
            />
            {suggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-11 z-30 rounded-lg border border-stone-200 bg-white shadow-lg divide-y divide-stone-100">
                {suggestions.map((s) => (
                  <button
                    key={s.placeId}
                    type="button"
                    onClick={() => handleSelectSuggestion(s)}
                    className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-xs text-stone-800 hover:bg-stone-50 cursor-pointer"
                  >
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#14532D]" />
                    <span className="truncate">{s.text}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <Button type="button" variant="outline" size="md" onClick={handleDetectGPS}>
            <LocateFixed className="h-4 w-4" />
            GPS
          </Button>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-stone-200 bg-stone-100 h-[300px] w-full relative">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={kitchenCoords}
          defaultZoom={12}
          gestureHandling="greedy"
          streetViewControl={false}
          mapTypeControl={false}
          style={{ width: '100%', height: '100%' }}
          onClick={(e) => {
            if (mode === 'delivery' && onLocationChange && e.detail.latLng) {
              onLocationChange({ lat: e.detail.latLng.lat, lng: e.detail.latLng.lng });
            }
          }}
        >
          <AdvancedMarker position={kitchenCoords} title={kitchenName}>
            <Pin background="#14532D" borderColor="#FFFFFF" glyphColor="#FFFFFF" />
          </AdvancedMarker>
          {mode === 'delivery' && (
            <AdvancedMarker position={customerCoords} title="Delivery Destination">
              <Pin background="#B45309" borderColor="#FFFFFF" glyphColor="#FFFFFF" />
            </AdvancedMarker>
          )}
        </GoogleMap>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
        <div className="flex items-center gap-3">
          <span>Green Pin: {kitchenName}</span>
          {mode === 'delivery' && <span>· Amber Pin: Delivery Point (click map to adjust)</span>}
        </div>
        {routeMeta?.distanceText && (
          <span className="font-mono tabular-nums text-stone-800">
            Route: {routeMeta.distanceText} · {routeMeta.durationText}
          </span>
        )}
        {routeError && <span className="text-stone-500">{routeError}</span>}
      </div>
    </div>
  );
};

export const AKZDeliveryMap: React.FC<AKZDeliveryMapProps> = ({
  kitchenCoords,
  kitchenName,
  customerCoords,
  serviceableRadiusKm,
  baseDeliveryFee,
  perKmFee,
  freeDeliveryAbove,
  subtotal,
  language,
  mode,
  onLocationChange,
  onQuoteChange,
}) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const [quote, setQuote] = useState<DeliveryQuote | null>(null);
  const onQuoteRef = useRef(onQuoteChange);
  onQuoteRef.current = onQuoteChange;

  useEffect(() => {
    let cancelled = false;
    const calc = async () => {
      try {
        const res = await fetch('/api/v1/delivery/calculate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kitchenLat: kitchenCoords.lat,
            kitchenLng: kitchenCoords.lng,
            customerLat: customerCoords.lat,
            customerLng: customerCoords.lng,
            serviceableRadiusKm,
            baseDeliveryFee,
            perKmFee,
            subtotal,
            freeDeliveryAbove,
          }),
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as DeliveryQuote;
        if (!cancelled) {
          setQuote(data);
          onQuoteRef.current?.(data);
        }
      } catch {
        // ignore transient errors
      }
    };
    calc();
    return () => {
      cancelled = true;
    };
  }, [
    kitchenCoords.lat,
    kitchenCoords.lng,
    customerCoords.lat,
    customerCoords.lng,
    serviceableRadiusKm,
    baseDeliveryFee,
    perKmFee,
    subtotal,
    freeDeliveryAbove,
  ]);

  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${kitchenCoords.lat},${kitchenCoords.lng}`;

  return (
    <div className="space-y-3">
      {apiKey ? (
        <APIProvider apiKey={apiKey} language={language} region="IN">
          <InnerMapController
            kitchenCoords={kitchenCoords}
            kitchenName={kitchenName}
            customerCoords={customerCoords}
            serviceableRadiusKm={serviceableRadiusKm}
            mode={mode}
            onLocationChange={onLocationChange}
          />
        </APIProvider>
      ) : (
        <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-600">
          Google Maps API key not detected in environment. Delivery radius calculation remains active via server coordinates.
        </div>
      )}

      {quote && mode === 'delivery' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-3 font-mono tabular-nums text-stone-800">
            <span>Distance: {quote.distanceKm} km</span>
            <span>·</span>
            <span>ETA: ~{quote.estimatedMins} mins</span>
            <span>·</span>
            <span>
              Fee: {quote.deliveryFee === 0 ? 'FREE' : `₹${quote.deliveryFee}`}
            </span>
          </div>
          <span
            className={
              quote.serviceable ? 'font-semibold text-[#14532D]' : 'font-semibold text-[#B91C1C]'
            }
          >
            {quote.serviceable
              ? `Within ${quote.serviceableRadiusKm} km Service Zone`
              : `Outside ${quote.serviceableRadiusKm} km Radius`}
          </span>
        </div>
      )}

      {mode === 'pickup' && (
        <div className="flex items-center justify-between rounded-lg border border-stone-200 bg-stone-50 px-4 py-2.5 text-xs text-stone-700">
          <span>Self-pickup from {kitchenName} (₹0 delivery fee)</span>
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold text-[#14532D] hover:underline"
          >
            <Navigation className="h-3.5 w-3.5" />
            Pickup Directions
          </a>
        </div>
      )}
    </div>
  );
};
