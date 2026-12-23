import type { Equipo } from "../contrato";

const FILAS = [
  ["ATL", "Hawks", "Atlanta", "c8102e", "fdb927"], ["BOS", "Celtics", "Boston", "007a33", "ffffff"],
  ["NOP", "Pelicans", "New Orleans", "0c2340", "c8102e"], ["CHI", "Bulls", "Chicago", "ce1141", "000000"],
  ["CLE", "Cavaliers", "Cleveland", "860038", "bc945c"], ["DAL", "Mavericks", "Dallas", "0064b1", "bbc4ca"],
  ["DEN", "Nuggets", "Denver", "0e2240", "fec524"], ["DET", "Pistons", "Detroit", "1d42ba", "c8102e"],
  ["GSW", "Warriors", "Golden State", "fdb927", "1d428a"], ["HOU", "Rockets", "Houston", "ce1141", "000000"],
  ["IND", "Pacers", "Indiana", "0c2340", "ffd520"], ["LAC", "Clippers", "Los Angeles", "12173f", "c8102e"],
  ["LAL", "Lakers", "Los Angeles", "552583", "fdb927"], ["MIA", "Heat", "Miami", "98002e", "000000"],
  ["MIL", "Bucks", "Milwaukee", "00471b", "eee1c6"], ["MIN", "Timberwolves", "Minnesota", "266092", "79bc43"],
  ["BKN", "Nets", "Brooklyn", "000000", "ffffff"], ["NYK", "Knicks", "New York", "1d428a", "f58426"],
  ["ORL", "Magic", "Orlando", "0150b5", "9ca0a3"], ["PHI", "76ers", "Philadelphia", "1d428a", "e01234"],
  ["PHX", "Suns", "Phoenix", "29127a", "e56020"], ["POR", "Trail Blazers", "Portland", "e03a3e", "000000"],
  ["SAC", "Kings", "Sacramento", "5a2d81", "6a7a82"], ["SAS", "Spurs", "San Antonio", "000000", "c4ced4"],
  ["OKC", "Thunder", "Oklahoma City", "007ac1", "ef3b24"], ["UTA", "Jazz", "Utah", "4e008e", "79a3dc"],
  ["WAS", "Wizards", "Washington", "e31837", "002b5c"], ["TOR", "Raptors", "Toronto", "d91244", "000000"],
  ["MEM", "Grizzlies", "Memphis", "5d76a9", "12173f"], ["CHA", "Hornets", "Charlotte", "008ca8", "1d1060"],
] as const;

export const EQUIPOS: Equipo[] = FILAS.map(([abrev, nombre, ciudad, color, colorAlt], i) => ({
  id: i + 1, abrev, nombre, ciudad, color: `#${color}`, colorAlt: `#${colorAlt}`,
}));

export function equipoDemo(abrev: string): Equipo {
  const equipo = EQUIPOS.find((candidato) => candidato.abrev === abrev);
  if (!equipo) throw new Error(`Equipo de ejemplo desconocido: ${abrev}`);
  return equipo;
}
