export type RiverGaugeStation = {
  id: string;
  riverName: string;
  stationName: string;
  basin: string;
  district: string;
  currentLevelM: number;
  warningLevelM: number;
  dangerLevelM: number;
  trend: "Rising" | "Steady" | "Falling";
  stationCoords: { lat: number; lng: number };
  path: Array<[number, number]>;
};

export const RIVER_GAUGE_STATIONS: RiverGaugeStation[] = [
  {
    id: "ganga-gandhi-ghat",
    riverName: "Ganga River",
    stationName: "Gandhi Ghat (Patna)",
    basin: "Middle Ganga Basin",
    district: "Patna",
    currentLevelM: 49.05,
    warningLevelM: 47.6,
    dangerLevelM: 48.6,
    trend: "Rising",
    stationCoords: { lat: 25.622, lng: 85.171 },
    path: [
      [25.665, 84.995],
      [25.645, 85.055],
      [25.628, 85.125],
      [25.622, 85.171],
      [25.605, 85.235],
    ],
  },
  {
    id: "punpun-sripalpur",
    riverName: "Punpun River",
    stationName: "Sripalpur Gauge",
    basin: "Punpun Sub-Basin",
    district: "Patna",
    currentLevelM: 50.45,
    warningLevelM: 49.6,
    dangerLevelM: 50.6,
    trend: "Rising",
    stationCoords: { lat: 25.518, lng: 85.145 },
    path: [
      [25.455, 85.085],
      [25.492, 85.118],
      [25.518, 85.145],
      [25.545, 85.215],
    ],
  },
  {
    id: "son-koelwar",
    riverName: "Son River",
    stationName: "Koelwar Barrage",
    basin: "Son Basin",
    district: "Bhojpur",
    currentLevelM: 54.85,
    warningLevelM: 54.5,
    dangerLevelM: 55.52,
    trend: "Steady",
    stationCoords: { lat: 25.575, lng: 84.795 },
    path: [
      [25.475, 84.765],
      [25.535, 84.782],
      [25.575, 84.795],
      [25.655, 84.895],
    ],
  },
  {
    id: "gandak-rewa",
    riverName: "Gandak River",
    stationName: "Rewa Ghat Bridge",
    basin: "Gandak Basin",
    district: "Saran",
    currentLevelM: 54.55,
    warningLevelM: 53.4,
    dangerLevelM: 54.41,
    trend: "Rising",
    stationCoords: { lat: 25.785, lng: 84.995 },
    path: [
      [25.865, 84.925],
      [25.785, 84.995],
      [25.685, 85.145],
      [25.655, 85.225],
    ],
  },
];

export function riverGaugeStatus(
  station: RiverGaugeStation,
): "DANGER" | "WARNING" | "NORMAL" {
  if (station.currentLevelM >= station.dangerLevelM) return "DANGER";
  if (station.currentLevelM >= station.warningLevelM) return "WARNING";
  return "NORMAL";
}
