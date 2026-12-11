import React, { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Bike, CheckCircle2, Clock, MapPin, Navigation, Phone, Store } from 'lucide-react';
import { calculateDistanceKm, type LiveTrackingSnapshot, type OrderRecord } from '../../types/akz';

interface Coordinates {
  lat: number;
  lng: number;
}

interface LiveOrderTrackingMapProps {
  order: OrderRecord;
  kitchenCoords: Coordinates;
  kitchenName: string;
  language?: 'en' | 'ta';
  heightClass?: string;
}

const DELIVERY_STEPS: Array<{ key: string; label: string; statuses: string[] }> = [
  { key: 'confirmed', label: 'Confirmed', statuses: ['placed', 'confirmed'] },
  { key: 'cooking', label: 'Cooking', statuses: ['assigned', 'preparing', 'quality_check'] },
  { key: 'packed', label: 'Packed & Ready', statuses: ['packed', 'ready'] },
  { key: 'enroute', label: 'Out for Delivery', statuses: ['out_for_delivery'] },
  { key: 'delivered', label: 'Delivered', statuses: ['delivered', 'completed'] },
];

function getStepIndex(status: string): number {
  const idx = DELIVERY_STEPS.findIndex((s) => s.statuses.includes(status));
  return idx >= 0 ? idx : 0;
}

const TrackingRouteOverlay: React.FC<{
  kitchenCoords: Coordinates;
  driverCoords: Coordinates | null;
  customerCoords: Coordinates;
  kitchenName: string;
  driverName?: string;
}> = ({ kitchenCoords, driverCoords, customerCoords, kitchenName, driverName }) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastKeyRef = useRef<string>('');
  const [routeStats, setRouteStats] = useState<{ distanceKm?: string; durationMins?: number } | null>(null);

  const originLat = driverCoords ? driverCoords.lat : kitchenCoords.lat;
  const originLng = driverCoords ? driverCoords.lng : kitchenCoords.lng;
  const routeKey = `${originLat.toFixed(4)},${originLng.toFixed(4)}->${customerCoords.lat.toFixed(4)},${customerCoords.lng.toFixed(4)}`;

  useEffect(() => {
    if (!map) return;
    const bounds = new google.maps.LatLngBounds();
    bounds.extend({ lat: kitchenCoords.lat, lng: kitchenCoords.lng });
    bounds.extend({ lat: customerCoords.lat, lng: customerCoords.lng });
    if (driverCoords) {
      bounds.extend({ lat: driverCoords.lat, lng: driverCoords.lng });
    }
    map.fitBounds(bounds, 48);
  }, [
    map,
    kitchenCoords.lat,
    kitchenCoords.lng,
    customerCoords.lat,
    customerCoords.lng,
    driverCoords?.lat,
    driverCoords?.lng,
  ]);

  useEffect(() => {
    if (!map || !routesLib) return;
    if (lastKeyRef.current === routeKey) return;

    let cancelled = false;
    const compute = async () => {
      try {
        const RouteClass = (
          routesLib as unknown as {
            Route?: {
              computeRoutes: (req: unknown) => Promise<{
                routes?: Array<{
                  distanceMeters?: number;
                  durationMillis?: number;
                  createPolylines?: (opts?: unknown) => google.maps.Polyline[];
                }>;
              }>;
            };
          }
        ).Route;

        if (!RouteClass || typeof RouteClass.computeRoutes !== 'function') return;

        const res = await RouteClass.computeRoutes({
          origin: { lat: originLat, lng: originLng },
          destination: { lat: customerCoords.lat, lng: customerCoords.lng },
          travelMode: 'DRIVING',
          fields: ['path', 'distanceMeters', 'durationMillis'],
        });
        if (cancelled) return;
        lastKeyRef.current = routeKey;

        polylinesRef.current.forEach((p) => p.setMap(null));
        polylinesRef.current = [];

        const first = res?.routes?.[0];
        if (first) {
          if (typeof first.createPolylines === 'function') {
            const lines = first.createPolylines({
              strokeColor: '#0284C7',
              strokeOpacity: 0.9,
              strokeWeight: 4,
            });
            lines.forEach((l) => l.setMap(map));
            polylinesRef.current = lines;
          }
          setRouteStats({
            distanceKm: first.distanceMeters ? `${(first.distanceMeters / 1000).toFixed(1)} km` : undefined,
            durationMins: first.durationMillis ? Math.max(3, Math.round(first.durationMillis / 60000)) : undefined,
          });
        }
      } catch (err) {
        if (cancelled) return;
        lastKeyRef.current = routeKey;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429') || msg.includes('OVER_QUERY_LIMIT')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        // Fallback straight dashed line so user always sees the live route visually
        polylinesRef.current.forEach((p) => p.setMap(null));
        const fallbackLine = new google.maps.Polyline({
          map,
          path: [
            { lat: originLat, lng: originLng },
            { lat: customerCoords.lat, lng: customerCoords.lng },
          ],
          strokeColor: '#0284C7',
          strokeOpacity: 0.75,
          strokeWeight: 3,
        });
        polylinesRef.current = [fallbackLine];
      }
    };

    compute();
    return () => {
      cancelled = true;
    };
  }, [map, routesLib, routeKey, originLat, originLng, customerCoords.lat, customerCoords.lng]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return (
    <>
      <AdvancedMarker position={kitchenCoords} title={kitchenName}>
        <Pin background="#15803D" borderColor="#FFFFFF" glyphColor="#FFFFFF" />
      </AdvancedMarker>

      <AdvancedMarker position={customerCoords} title="Customer Delivery Point">
        <Pin background="#DB2777" borderColor="#FFFFFF" glyphColor="#FFFFFF" />
      </AdvancedMarker>

      {driverCoords && (
        <AdvancedMarker position={driverCoords} title={driverName || 'Delivery Partner (Live)'}>
          <div className="flex items-center gap-1 rounded-full border-2 border-white bg-[#0284C7] px-2.5 py-1 text-[11px] font-bold text-white shadow-lg">
            <Bike className="h-3.5 w-3.5" />
            <span>{driverName ? driverName.split(' ')[0] : 'Rider'}</span>
          </div>
        </AdvancedMarker>
      )}

      {routeStats?.distanceKm && (
        <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-lg border border-sky-200 bg-white/95 px-3 py-1.5 text-xs font-medium text-[#0C4A6E] shadow-sm font-mono tabular-nums">
          Remaining: {routeStats.distanceKm} · ~{routeStats.durationMins} mins
        </div>
      )}
    </>
  );
};

export const LiveOrderTrackingMap: React.FC<LiveOrderTrackingMapProps> = ({
  order,
  kitchenCoords,
  kitchenName,
  language = 'en',
  heightClass = 'h-[280px]',
}) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const customerCoords: Coordinates = order.addressSnapshot
    ? { lat: order.addressSnapshot.lat, lng: order.addressSnapshot.lng }
    : { lat: kitchenCoords.lat + 0.014, lng: kitchenCoords.lng - 0.012 };

  const live: LiveTrackingSnapshot | undefined = order.liveTracking;
  const driverCoords: Coordinates | null = live
    ? { lat: live.lat, lng: live.lng }
    : order.status === 'out_for_delivery'
      ? {
          lat: Number(((kitchenCoords.lat + customerCoords.lat) / 2).toFixed(5)),
          lng: Number(((kitchenCoords.lng + customerCoords.lng) / 2).toFixed(5)),
        }
      : null;

  const remainingKm = driverCoords
    ? calculateDistanceKm(driverCoords.lat, driverCoords.lng, customerCoords.lat, customerCoords.lng)
    : calculateDistanceKm(kitchenCoords.lat, kitchenCoords.lng, customerCoords.lat, customerCoords.lng);

  const etaMins = live?.etaMins ?? Math.max(4, Math.round(remainingKm * 4 + 4));
  const currentStepIdx = getStepIndex(order.status);

  const directionsHref = `https://www.google.com/maps/dir/?api=1&origin=${driverCoords ? `${driverCoords.lat},${driverCoords.lng}` : `${kitchenCoords.lat},${kitchenCoords.lng}`}&destination=${customerCoords.lat},${customerCoords.lng}`;

  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50/30 p-3.5 space-y-3">
      {/* Live Status Timeline */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bike className="h-4 w-4 text-[#0284C7]" />
          <span className="text-xs font-bold uppercase tracking-wider text-[#0C4A6E]">
            Live Delivery Map & Status
          </span>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-[#0369A1]">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" />
            ETA ~{order.status === 'delivered' || order.status === 'completed' ? '0' : etaMins} mins
          </span>
          <span>·</span>
          <span>{remainingKm} km away</span>
        </div>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-5 gap-1.5">
        {DELIVERY_STEPS.map((step, idx) => {
          const done = idx <= currentStepIdx && order.status !== 'cancelled';
          return (
            <div key={step.key} className="space-y-1">
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  done ? 'bg-[#15803D]' : 'bg-sky-200/80'
                }`}
              />
              <p
                className={`text-[10px] font-semibold leading-tight ${
                  done ? 'text-[#15803D]' : 'text-slate-400'
                }`}
              >
                {step.label}
              </p>
            </div>
          );
        })}
      </div>

      {/* Assigned Delivery Partner Card */}
      {order.assignedDeliveryName && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-100 text-[#0284C7]">
              <Bike className="h-4 w-4" />
            </div>
            <div>
              <p className="font-semibold text-[#0C4A6E]">
                {order.assignedDeliveryName}
                {order.assignedDeliveryVehicle ? ` · ${order.assignedDeliveryVehicle}` : ''}
              </p>
              <p className="text-[11px] text-slate-600">
                {live?.statusNote || (order.status === 'out_for_delivery' ? 'On the way to your doorstep' : 'Assigned for pickup')}
              </p>
            </div>
          </div>
          {order.assignedDeliveryPhone && (
            <a
              href={`tel:${order.assignedDeliveryPhone.replace(/\s+/g, '')}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#15803D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#166534] transition"
            >
              <Phone className="h-3.5 w-3.5" />
              {order.assignedDeliveryPhone}
            </a>
          )}
        </div>
      )}

      {/* Map Canvas */}
      {apiKey ? (
        <div className={`relative w-full overflow-hidden rounded-xl border border-sky-200 bg-sky-50 ${heightClass}`}>
          <APIProvider apiKey={apiKey} language={language} region="IN">
            <GoogleMap
              mapId="DEMO_MAP_ID"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              defaultCenter={driverCoords || kitchenCoords}
              defaultZoom={13}
              gestureHandling="greedy"
              streetViewControl={false}
              mapTypeControl={false}
              style={{ width: '100%', height: '100%' }}
            >
              <TrackingRouteOverlay
                kitchenCoords={kitchenCoords}
                driverCoords={driverCoords}
                customerCoords={customerCoords}
                kitchenName={kitchenName}
                driverName={order.assignedDeliveryName}
              />
            </GoogleMap>
          </APIProvider>
        </div>
      ) : (
        <div className="rounded-xl border border-sky-200 bg-white p-4 text-xs text-slate-600">
          Map preview unavailable without API key. Live coordinates: {driverCoords ? `${driverCoords.lat.toFixed(4)}, ${driverCoords.lng.toFixed(4)}` : 'At Kitchen'}.
        </div>
      )}

      {/* Legend & External Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <Store className="h-3.5 w-3.5 text-[#15803D]" />
            Green: AKZ Kitchen
          </span>
          <span className="inline-flex items-center gap-1">
            <Bike className="h-3.5 w-3.5 text-[#0284C7]" />
            Blue: Delivery Partner
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-[#DB2777]" />
            Pink: Customer Drop
          </span>
        </div>
        <div className="flex items-center gap-3">
          {live?.updatedAt && (
            <span className="inline-flex items-center gap-1 text-[#15803D] font-medium">
              <CheckCircle2 className="h-3 w-3" />
              Updated {new Date(live.updatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          <a
            href={directionsHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[#0284C7] hover:underline"
          >
            <Navigation className="h-3 w-3" />
            Google Maps Route
          </a>
        </div>
      </div>
    </div>
  );
};
