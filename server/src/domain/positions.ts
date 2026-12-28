export const LANES = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const;
export type Lane = (typeof LANES)[number];
export type PositionValue = Lane | 'FILL';
export const POSITIONS: PositionValue[] = [...LANES, 'FILL'];

export const POSITION_LABEL: Record<PositionValue, string> = {
  TOP: '탑',
  JUNGLE: '정글',
  MID: '미드',
  ADC: '원딜',
  SUPPORT: '서폿',
  FILL: '상관없음',
};

/** match-v5 ParticipantDto.teamPosition 값을 사이트 포지션으로 바꾼다. */
export function riotTeamPositionToLane(teamPosition?: string | null): Lane | null {
  switch ((teamPosition || '').toUpperCase()) {
    case 'TOP':
      return 'TOP';
    case 'JUNGLE':
      return 'JUNGLE';
    case 'MIDDLE':
    case 'MID':
      return 'MID';
    case 'BOTTOM':
    case 'ADC':
      return 'ADC';
    case 'UTILITY':
    case 'SUPPORT':
      return 'SUPPORT';
    default:
      return null;
  }
}
