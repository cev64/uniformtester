// Super Bowl logos for the chest patch (src/three/patch.js), newest first.
//
//   id      as fans write it ('LX', '50'); it is what `player.patch.id` holds
//   year    the year the game was played
//   img     artwork: public/logos/<img>.webp (sources in research/logos_manifest.json)
//   thumb   small picture for the interface
//   worn    whether the teams wore this logo as a patch in the game. Only from XXV (1991, a one-off) and
//           then every game from XXXII (1998); LXI is the upcoming game
//   chrome  whether the real patch was the moulded, metallized plastic kind: every game since XLV (2011)
//   real    what the real patch was: 'chrome' | 'woven' (embroidered cloth, XXV and XXXII to XLIV) | 'none'
//   engrave, rim, smooth  how photos show that year's plastic: silver engraved with fine 'lines' or 'sand' grain,
//           a 'black' outline in place of the silver one, and boxes (x0, y0, x1, y1 of the picture) left smooth
//
// Every patch is shown in chrome unless `player.patch.finish` asks for 'woven'.

const sb = (id, n, year, worn, real, look) => ({
  id, n, year, name: `Super Bowl ${id}`, img: `SB_${id}`, thumb: `public/thumbs/sb/${id}.webp`, worn, chrome: real === 'chrome', real, ...look,
});

export const SUPER_BOWLS = [
  sb('LXI', 61, 2027, true, 'chrome'),
  sb('LX', 60, 2026, true, 'chrome'),
  sb('LIX', 59, 2025, true, 'chrome'),
  sb('LVIII', 58, 2024, true, 'chrome'),
  sb('LVII', 57, 2023, true, 'chrome'),
  sb('LVI', 56, 2022, true, 'chrome'),
  sb('LV', 55, 2021, true, 'chrome'),
  sb('LIV', 54, 2020, true, 'chrome'),
  sb('LIII', 53, 2019, true, 'chrome'),
  sb('LII', 52, 2018, true, 'chrome'),
  sb('LI', 51, 2017, true, 'chrome', { engrave: 'lines', smooth: [[0.28, 0, 0.76, 0.35], [0.36, 0, 0.66, 1]] }),
  sb('50', 50, 2016, true, 'chrome', { engrave: 'lines', rim: 'black' }),
  sb('XLIX', 49, 2015, true, 'chrome', { engrave: 'sand', rim: 'black' }),
  sb('XLVIII', 48, 2014, true, 'chrome'),
  sb('XLVII', 47, 2013, true, 'chrome'),
  sb('XLVI', 46, 2012, true, 'chrome'),
  sb('XLV', 45, 2011, true, 'chrome'),
  sb('XLIV', 44, 2010, true, 'woven'),
  sb('XLIII', 43, 2009, true, 'woven'),
  sb('XLII', 42, 2008, true, 'woven'),
  sb('XLI', 41, 2007, true, 'woven'),
  sb('XL', 40, 2006, true, 'woven'),
  sb('XXXIX', 39, 2005, true, 'woven'),
  sb('XXXVIII', 38, 2004, true, 'woven'),
  sb('XXXVII', 37, 2003, true, 'woven'),
  sb('XXXVI', 36, 2002, true, 'woven'),
  sb('XXXV', 35, 2001, true, 'woven'),
  sb('XXXIV', 34, 2000, true, 'woven'),
  sb('XXXIII', 33, 1999, true, 'woven'),
  sb('XXXII', 32, 1998, true, 'woven'),
  sb('XXXI', 31, 1997, false, 'none'),
  sb('XXX', 30, 1996, false, 'none'),
  sb('XXIX', 29, 1995, false, 'none'),
  sb('XXVIII', 28, 1994, false, 'none'),
  sb('XXVII', 27, 1993, false, 'none'),
  sb('XXVI', 26, 1992, false, 'none'),
  sb('XXV', 25, 1991, true, 'woven'),
  sb('XXIV', 24, 1990, false, 'none'),
  sb('XXIII', 23, 1989, false, 'none'),
  sb('XXII', 22, 1988, false, 'none'),
  sb('XXI', 21, 1987, false, 'none'),
  sb('XX', 20, 1986, false, 'none'),
  sb('XIX', 19, 1985, false, 'none'),
  sb('XVIII', 18, 1984, false, 'none'),
  sb('XVII', 17, 1983, false, 'none'),
  sb('XVI', 16, 1982, false, 'none'),
  sb('XV', 15, 1981, false, 'none'),
  sb('XIV', 14, 1980, false, 'none'),
  sb('XIII', 13, 1979, false, 'none'),
  sb('XII', 12, 1978, false, 'none'),
  sb('XI', 11, 1977, false, 'none'),
  sb('X', 10, 1976, false, 'none'),
  sb('IX', 9, 1975, false, 'none'),
  sb('VIII', 8, 1974, false, 'none'),
  sb('VII', 7, 1973, false, 'none'),
  sb('VI', 6, 1972, false, 'none'),
  sb('V', 5, 1971, false, 'none'),
  sb('IV', 4, 1970, false, 'none'),
  sb('III', 3, 1969, false, 'none'),
  sb('II', 2, 1968, false, 'none'),
  sb('I', 1, 1967, false, 'none'),
];

export const SUPER_BOWL_BY_ID = Object.fromEntries(SUPER_BOWLS.map((s) => [s.id, s]));
