import * as Location from 'expo-location';
import type { LatLng } from '../entities';

type AddressParts = Pick<
  Location.LocationGeocodedAddress,
  'name' | 'street' | 'streetNumber' | 'district' | 'city' | 'subregion' | 'region'
>;

function title(address: AddressParts | undefined, fallback: string): string {
  if (address === undefined) return fallback;
  const street = [address.street, address.streetNumber].filter(Boolean).join(' ');
  return address.name ?? (street.length > 0 ? street : fallback);
}

function area(address: AddressParts | undefined): string {
  if (address === undefined) return '';
  return [address.district, address.city ?? address.subregion ?? address.region].filter(Boolean).join(', ');
}

// Human label for a coordinate, e.g. for "Current location" or a dropped pin.
export async function describePlace(position: LatLng): Promise<{ name: string; area: string } | null> {
  try {
    const [address] = await Location.reverseGeocodeAsync({ latitude: position.lat, longitude: position.lng });
    return address === undefined ? null : { name: title(address, 'Dropped pin'), area: area(address) };
  } catch {
    return null;
  }
}
