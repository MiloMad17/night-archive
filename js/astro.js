/**
 * Night Archive — astronomy maths.
 *
 * Pure functions only (no page code), so they can be tested on their own.
 * Accuracy: Sun ~0.01°, Moon ~0.3°. More than enough for planning a night.
 * Target coordinates are J2000; precession since 2000 (~0.35°) is ignored.
 *
 * Angles are in DEGREES unless the name says otherwise.
 */
(function () {
  const RAD = Math.PI / 180;

  const sin = (d) => Math.sin(d * RAD);
  const cos = (d) => Math.cos(d * RAD);
  const asin = (x) => Math.asin(Math.max(-1, Math.min(1, x))) / RAD;
  const acos = (x) => Math.acos(Math.max(-1, Math.min(1, x))) / RAD;
  const atan2 = (y, x) => Math.atan2(y, x) / RAD;
  const norm360 = (d) => ((d % 360) + 360) % 360;

  /** Julian Date: a continuous day count used by astronomers. */
  function julianDate(date) {
    return date.getTime() / 86400000 + 2440587.5;
  }

  /** Days since the J2000.0 epoch (1 Jan 2000, 12:00 UT). */
  function daysSinceJ2000(date) {
    return julianDate(date) - 2451545.0;
  }

  /**
   * Local Sidereal Time in degrees: which right ascension is on the
   * meridian (due south) right now at this longitude (east = positive).
   */
  function localSiderealTime(date, lonDeg) {
    const d = daysSinceJ2000(date);
    const gmst = 280.46061837 + 360.98564736629 * d;
    return norm360(gmst + lonDeg);
  }

  /**
   * Convert sky coordinates (RA, Dec) to altitude and azimuth
   * for an observer at (lat, lon) at a given moment.
   */
  function altAz(raDeg, decDeg, date, latDeg, lonDeg) {
    const ha = localSiderealTime(date, lonDeg) - raDeg; // hour angle
    const alt = asin(sin(latDeg) * sin(decDeg) + cos(latDeg) * cos(decDeg) * cos(ha));
    const az = norm360(
      atan2(-cos(decDeg) * sin(ha), sin(decDeg) * cos(latDeg) - cos(decDeg) * sin(latDeg) * cos(ha))
    );
    return { alt, az };
  }

  /** Tilt of Earth's axis (obliquity of the ecliptic). */
  function obliquity(d) {
    return 23.439 - 0.0000004 * d;
  }

  /** Ecliptic (lon, lat) → equatorial (RA, Dec). */
  function eclipticToEquatorial(lonDeg, latDeg, eps) {
    const ra = norm360(atan2(sin(lonDeg) * cos(eps) - Math.tan(latDeg * RAD) * sin(eps), cos(lonDeg)));
    const dec = asin(sin(latDeg) * cos(eps) + cos(latDeg) * sin(eps) * sin(lonDeg));
    return { ra, dec };
  }

  /** Sun position (low-precision formula from the Astronomical Almanac). */
  function sunPosition(date) {
    const d = daysSinceJ2000(date);
    const L = norm360(280.46 + 0.9856474 * d); // mean longitude
    const g = norm360(357.528 + 0.9856003 * d); // mean anomaly
    const lon = L + 1.915 * sin(g) + 0.02 * sin(2 * g); // ecliptic longitude
    const eq = eclipticToEquatorial(lon, 0, obliquity(d));
    return { ra: eq.ra, dec: eq.dec, eclLon: norm360(lon) };
  }

  /** Moon position (simplified lunar theory, ~0.3° accuracy). */
  function moonPosition(date) {
    const d = daysSinceJ2000(date);
    const T = d / 36525;
    const lon =
      218.32 +
      481267.881 * T +
      6.29 * sin(135.0 + 477198.87 * T) -
      1.27 * sin(259.3 - 413335.36 * T) +
      0.66 * sin(235.7 + 890534.22 * T) +
      0.21 * sin(269.9 + 954397.74 * T) -
      0.19 * sin(357.5 + 35999.05 * T) -
      0.11 * sin(186.5 + 966404.03 * T);
    const lat =
      5.13 * sin(93.3 + 483202.02 * T) +
      0.28 * sin(228.2 + 960400.89 * T) -
      0.28 * sin(318.3 + 6003.15 * T) -
      0.17 * sin(217.6 - 407332.21 * T);
    // Horizontal parallax: the Moon is close, so it looks ~1° lower than
    // the geocentric formula says when near the horizon.
    const parallax =
      0.9508 +
      0.0518 * cos(135.0 + 477198.87 * T) +
      0.0095 * cos(259.3 - 413335.36 * T) +
      0.0078 * cos(235.7 + 890534.22 * T) +
      0.0028 * cos(269.9 + 954397.74 * T);
    const eq = eclipticToEquatorial(norm360(lon), lat, obliquity(d));
    return { ra: eq.ra, dec: eq.dec, eclLon: norm360(lon), eclLat: lat, parallax };
  }

  /** Moon altitude/azimuth seen from the Earth's surface (topocentric). */
  function moonAltAz(date, latDeg, lonDeg) {
    const m = moonPosition(date);
    const p = altAz(m.ra, m.dec, date, latDeg, lonDeg);
    return { alt: p.alt - m.parallax * cos(p.alt), az: p.az, ra: m.ra, dec: m.dec };
  }

  /** Fraction of the Moon's disc that is lit (0 = new, 1 = full). */
  function moonIllumination(date) {
    const s = sunPosition(date);
    const m = moonPosition(date);
    const elong = acos(cos(m.eclLat) * cos(m.eclLon - s.eclLon)); // Sun–Moon angle
    const phaseAngle = 180 - elong;
    const waxing = norm360(m.eclLon - s.eclLon) < 180;
    return { fraction: (1 + cos(phaseAngle)) / 2, waxing };
  }

  /** Angular distance between two sky positions. */
  function separation(ra1, dec1, ra2, dec2) {
    return acos(sin(dec1) * sin(dec2) + cos(dec1) * cos(dec2) * cos(ra1 - ra2));
  }

  /** RA from hours, minutes → degrees.  Dec from sign, deg, arcmin → degrees. */
  function raToDeg(h, m) {
    return (h + m / 60) * 15;
  }
  function decToDeg(d, m) {
    const sign = d < 0 || Object.is(d, -0) ? -1 : 1;
    return sign * (Math.abs(d) + m / 60);
  }

  /** Field of view in degrees for a sensor dimension and focal length. */
  function fieldOfView(sensorMm, focalMm) {
    return 2 * Math.atan(sensorMm / (2 * focalMm)) / RAD;
  }

  window.Astro = {
    julianDate,
    localSiderealTime,
    altAz,
    sunPosition,
    moonPosition,
    moonAltAz,
    moonIllumination,
    separation,
    raToDeg,
    decToDeg,
    fieldOfView,
  };
})();
