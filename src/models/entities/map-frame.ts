// A map viewport: centre plus the span it shows, as react-native-maps frames it.
export type MapFrame = {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
};
