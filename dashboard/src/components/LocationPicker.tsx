// The map pin (FR-07). Leaflet + OpenStreetMap: free and needs no API key.
// This file is loaded lazily (only on the registration page), so the login page stays small.
//
// Note: the public OpenStreetMap tile servers are fine for development and light use. For real
// traffic, switch the TileLayer URL to a tile provider you have an account with.

import 'leaflet/dist/leaflet.css'
import { useEffect } from 'react'
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { DEFAULT_CENTER, type LatLng } from './geo'

interface Props {
  value: LatLng | null
  onChange: (value: LatLng) => void
}

export default function LocationPicker({ value, onChange }: Props) {
  return (
    <MapContainer
      center={value ?? DEFAULT_CENTER}
      zoom={value ? 16 : 13}
      className="h-72 w-full rounded-lg border border-slate-300"
      scrollWheelZoom={false}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <ClickToPlace onChange={onChange} />
      <FollowValue value={value} />
      {value && (
        <CircleMarker center={value} radius={10} pathOptions={{ color: '#0e7490', fillColor: '#22d3ee', fillOpacity: 0.8 }} />
      )}
    </MapContainer>
  )
}

function ClickToPlace({ onChange }: { onChange: (value: LatLng) => void }) {
  useMapEvents({ click: (e) => onChange({ lat: e.latlng.lat, lng: e.latlng.lng }) })
  return null
}

/** When the pin moves (click or "use my location"), keep it in view. */
function FollowValue({ value }: { value: LatLng | null }) {
  const map = useMap()
  useEffect(() => {
    if (value) map.setView(value, Math.max(map.getZoom(), 16))
  }, [map, value])
  return null
}
