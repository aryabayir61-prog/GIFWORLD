export type LonLatPoint = [number, number];

/**
 * Simplified yet geographically faithful [longitude, latitude] polygons
 * for Earth's continents and major islands, used to clip the 3D globe's
 * live GIF mosaic strictly to real world geography.
 */
export const WORLD_LAND_POLYGONS: LonLatPoint[][] = [
  // North America
  [
    [-168, 66], [-162, 71], [-140, 70], [-125, 72], [-105, 73],
    [-82, 70], [-64, 62], [-55, 52], [-66, 44], [-75, 36],
    [-81, 25], [-84, 30], [-90, 29], [-97, 26], [-96, 19],
    [-87, 21], [-83, 10], [-78, 8], [-85, 11], [-94, 15],
    [-106, 22], [-114, 31], [-122, 37], [-125, 48], [-136, 58],
    [-152, 60], [-164, 56],
  ],
  // Greenland
  [
    [-56, 76], [-32, 82], [-18, 76], [-24, 68], [-44, 60],
    [-52, 66],
  ],
  // South America
  [
    [-78, 9], [-71, 12], [-61, 10], [-50, 1], [-35, -6],
    [-38, -14], [-41, -23], [-52, -33], [-62, -40], [-67, -54],
    [-74, -52], [-73, -40], [-71, -28], [-71, -18], [-81, -5],
  ],
  // Great Britain & Ireland
  [
    [-6, 58], [-1, 57], [1, 52], [-5, 50], [-10, 52], [-8, 56],
  ],
  // Continental Europe + Anatolia + Scandinavia
  [
    [-9, 37], [-9, 43], [-2, 43], [-4, 48], [2, 51], [8, 54],
    [6, 61], [16, 69], [28, 71], [42, 67], [58, 68], [62, 55],
    [48, 46], [42, 41], [36, 36], [27, 36], [26, 41], [23, 37],
    [18, 40], [13, 45], [15, 38], [9, 44], [3, 42], [-5, 36],
  ],
  // Africa
  [
    [-17, 15], [-13, 28], [-5, 36], [10, 37], [25, 32], [33, 31],
    [43, 12], [51, 11], [41, -2], [40, -15], [33, -26], [20, -35],
    [14, -22], [12, -6], [8, 4], [-8, 5], [-16, 11],
  ],
  // Madagascar
  [
    [49, -12], [50, -19], [46, -25], [44, -22], [45, -15],
  ],
  // Asia + Arabian Peninsula + India + SE Asia
  [
    [27, 41], [42, 42], [52, 46], [62, 55], [64, 68], [95, 75],
    [135, 72], [175, 67], [168, 60], [155, 52], [141, 53],
    [135, 44], [129, 35], [122, 37], [120, 24], [109, 20],
    [108, 11], [102, 2], [98, 12], [90, 22], [80, 9],
    [72, 20], [62, 25], [56, 26], [48, 30], [44, 13],
    [35, 29], [35, 36],
  ],
  // Japan
  [
    [130, 32], [136, 34], [141, 38], [145, 44], [140, 42], [135, 36],
  ],
  // Maritime SE Asia (Sumatra, Borneo, Java, Philippines clusters)
  [
    [96, 5], [105, -6], [114, -8], [118, 4], [116, 7], [104, -1],
  ],
  [
    [121, 18], [126, 8], [123, 6], [120, 14],
  ],
  // Australia
  [
    [114, -22], [129, -14], [142, -11], [153, -27], [149, -38],
    [138, -35], [124, -34], [115, -34],
  ],
  // New Zealand
  [
    [173, -35], [178, -38], [170, -46], [167, -44],
  ],
];

export interface GlobeTrendHub {
  name: string;
  latDeg: number;
  lonDeg: number;
}

export const GLOBAL_TREND_HUBS: GlobeTrendHub[] = [
  { name: 'İstanbul', latDeg: 41.0, lonDeg: 29.0 },
  { name: 'Londra', latDeg: 51.5, lonDeg: -0.1 },
  { name: 'New York', latDeg: 40.7, lonDeg: -74.0 },
  { name: 'Tokyo', latDeg: 35.7, lonDeg: 139.7 },
  { name: 'Rio', latDeg: -22.9, lonDeg: -43.2 },
  { name: 'Los Angeles', latDeg: 34.0, lonDeg: -118.2 },
  { name: 'Berlin', latDeg: 52.5, lonDeg: 13.4 },
  { name: 'Seul', latDeg: 37.5, lonDeg: 127.0 },
  { name: 'Kahire', latDeg: 30.0, lonDeg: 31.2 },
  { name: 'Sidney', latDeg: -33.9, lonDeg: 151.2 },
  { name: 'Toronto', latDeg: 43.7, lonDeg: -79.4 },
  { name: 'Paris', latDeg: 48.8, lonDeg: 2.3 },
  { name: 'Meksiko', latDeg: 19.4, lonDeg: -99.1 },
  { name: 'Singapur', latDeg: 1.3, lonDeg: 103.8 },
  { name: 'Reykjavik', latDeg: 64.1, lonDeg: -21.9 },
  { name: 'Cape Town', latDeg: -33.9, lonDeg: 18.4 },
  { name: 'Mumbai', latDeg: 19.0, lonDeg: 72.8 },
  { name: 'Buenos Aires', latDeg: -34.6, lonDeg: -58.4 },
  { name: 'Stockholm', latDeg: 59.3, lonDeg: 18.1 },
  { name: 'Bangkok', latDeg: 13.7, lonDeg: 100.5 },
  { name: 'Chicago', latDeg: 41.8, lonDeg: -87.6 },
  { name: 'Madrid', latDeg: 40.4, lonDeg: -3.7 },
  { name: 'Dubai', latDeg: 25.2, lonDeg: 55.3 },
  { name: 'Osaka', latDeg: 34.7, lonDeg: 135.5 },
];

export function projectLonLatToCanvas(
  lonDeg: number,
  latDeg: number,
  width: number,
  height: number
): [number, number] {
  const x = ((lonDeg + 180) / 360) * width;
  const y = ((90 - latDeg) / 180) * height;
  return [x, y];
}

function pointInPolygon(lon: number, lat: number, poly: LonLatPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isPointInWorldLand(lonDeg: number, latDeg: number): boolean {
  for (const poly of WORLD_LAND_POLYGONS) {
    if (pointInPolygon(lonDeg, latDeg, poly)) return true;
  }
  return false;
}
