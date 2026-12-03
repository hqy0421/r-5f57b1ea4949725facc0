import * as Location from 'expo-location';
import type { Fix } from './origin';

export async function readDeviceFix(): Promise<Fix> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) throw new Error('Allow location access or use the training fix.');
  const { coords, timestamp } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  if (coords.accuracy == null) throw new Error('The device did not report location accuracy.');
  return {
    latitude: coords.latitude, longitude: coords.longitude, accuracyM: coords.accuracy,
    takenAt: new Date(timestamp).toISOString(), source: 'gps',
  };
}
