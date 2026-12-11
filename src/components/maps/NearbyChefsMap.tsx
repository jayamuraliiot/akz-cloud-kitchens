import React, { useEffect, useRef } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import { ChefHat } from 'lucide-react';
import type { ChefProfile } from '../../types/akz';

interface NearbyChefsMapProps {
  customerCoords: { lat: number; lng: number };
  radiusKm: number;
  chefs: Array<ChefProfile & { distanceKm: number }>;
  selectedChefId: string | null;
  onSelectChef: (chefId: string) => void;
  onMoveCustomerPin?: (coords: { lat: number; lng: number }) => void;
  language?: 'en' | 'ta';
}

const RadiusRingLayer: React.FC<{
  customerCoords: { lat: number; lng: number };
  radiusKm: number;
}> = ({ customerCoords, radiusKm }) => {
  const map = useMap();
  const circleRef = useRef<google.maps.Circle | null>(null);

  useEffect(() => {
    if (!map) return;
    if (circleRef.current) {
      circleRef.current.setMap(null);
    }
    circleRef.current = new google.maps.Circle({
      map,
      center: { lat: customerCoords.lat, lng: customerCoords.lng },
      radius: radiusKm * 1000,
      strokeColor: '#0284C7',
      strokeOpacity: 0.6,
      strokeWeight: 1.5,
      fillColor: '#0284C7',
      fillOpacity: 0.08,
      clickable: false,
    });
    map.panTo({ lat: customerCoords.lat, lng: customerCoords.lng });
    return () => {
      if (circleRef.current) {
        circleRef.current.setMap(null);
        circleRef.current = null;
      }
    };
  }, [map, customerCoords.lat, customerCoords.lng, radiusKm]);

  return null;
};

export const NearbyChefsMap: React.FC<NearbyChefsMapProps> = ({
  customerCoords,
  radiusKm,
  chefs,
  selectedChefId,
  onSelectChef,
  onMoveCustomerPin,
  language = 'en',
}) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  if (!apiKey) {
    return null;
  }

  return (
    <div className="space-y-2">
      <div className="h-[260px] w-full overflow-hidden rounded-xl border border-sky-200 bg-sky-50">
        <APIProvider apiKey={apiKey} language={language} region="IN">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            defaultCenter={customerCoords}
            defaultZoom={11}
            gestureHandling="greedy"
            streetViewControl={false}
            mapTypeControl={false}
            style={{ width: '100%', height: '100%' }}
            onClick={(e) => {
              if (onMoveCustomerPin && e.detail.latLng) {
                onMoveCustomerPin({ lat: e.detail.latLng.lat, lng: e.detail.latLng.lng });
              }
            }}
          >
            <RadiusRingLayer customerCoords={customerCoords} radiusKm={radiusKm} />

            {/* Customer Point Marker */}
            <AdvancedMarker position={customerCoords} title="Your Location (Click map to move)">
              <Pin background="#DB2777" borderColor="#FFFFFF" glyphColor="#FFFFFF" />
            </AdvancedMarker>

            {/* Available Chefs within 12 km */}
            {chefs.map((chef) => {
              const isSelected = selectedChefId === chef.id;
              return (
                <AdvancedMarker
                  key={chef.id}
                  position={{ lat: chef.lat, lng: chef.lng }}
                  title={`${chef.nameEn} (${chef.distanceKm} km)`}
                  onClick={() => onSelectChef(chef.id)}
                >
                  <div
                    className={`flex items-center gap-1 rounded-full border-2 border-white px-2.5 py-1 text-[11px] font-bold shadow-md transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#0284C7] text-white scale-105'
                        : 'bg-[#15803D] text-white hover:bg-[#166534]'
                    }`}
                  >
                    <ChefHat className="h-3 w-3" />
                    <span>{chef.nameEn.replace(/^Chef\s+/i, '').split(' ')[0]}</span>
                    <span className="font-mono text-[10px] opacity-90">{chef.distanceKm}km</span>
                  </div>
                </AdvancedMarker>
              );
            })}
          </GoogleMap>
        </APIProvider>
      </div>
      <p className="text-[11px] text-slate-600">
        Pink pin: Your location (click anywhere on map to move) · Blue circle: {radiusKm} km chef discovery radius · Green pins: Available AKZ chefs within {radiusKm} km.
      </p>
    </div>
  );
};
