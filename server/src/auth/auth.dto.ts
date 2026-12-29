import { Type } from 'class-transformer';
import { Equals, IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, Min , IsBoolean} from 'class-validator';

export const PEAK_TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];
export const DIVISIONS = ['I', 'II', 'III', 'IV'];
const APEX_TIERS = ['MASTER', 'GRANDMASTER', 'CHALLENGER'];

/** 최고 티어 입력값을 DB 값으로 */
export function peakTierData(peakTier: string, peakRank?: string, peakLp?: number) {
  if (!peakTier || peakTier === 'NONE') return { peakTier: null, peakRank: null, peakLp: null };
  const apex = APEX_TIERS.includes(peakTier);
  return { peakTier: peakTier as any, peakRank: apex ? null : ((peakRank || 'IV') as any), peakLp: apex ? Math.max(0, Math.round(peakLp ?? 0)) : null };
}
import { POSITIONS, SUB_POSITIONS } from '../domain/positions';

export class RiotLookupDto {
  @IsString()
  @Length(5, 30)
  riotId: string;
}

export class SignupDto {
  @IsString()
  @Matches(/^[a-zA-Z0-9_]{4,20}$/, { message: '아이디는 영문·숫자·밑줄 4~20자예요' })
  loginId: string;

  @IsString()
  @Length(8, 72, { message: '비밀번호는 8자 이상이에요' })
  password: string;

  @IsString()
  @Length(5, 30)
  riotId: string;

  @IsIn(POSITIONS)
  mainPosition: string;

  @IsIn(SUB_POSITIONS)
  subPosition: string;

  /** 직전 3시즌 최고 티어. 기록이 없으면 NONE */
  @IsIn([...PEAK_TIERS, 'NONE'], { message: '최고 티어를 골라 주세요' })
  peakTier: string;

  @IsOptional()
  @IsIn(DIVISIONS)
  peakRank?: string;

  /** 마스터 이상일 때 최고 LP */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: '최고 점수는 숫자로 적어 주세요' })
  @Min(0, { message: '최고 점수는 0 이상이에요' })
  @Max(5000, { message: '최고 점수가 너무 커요' })
  peakLp?: number;

  @Equals(true, { message: '이용약관에 동의해 주세요' })
  agreeTerms: boolean;

  @Equals(true, { message: '개인정보처리방침에 동의해 주세요' })
  agreePrivacy: boolean;

  @Equals(true, { message: '내 내전 기록과 라이엇 정보 공개에 동의해 주세요' })
  agreeRecords: boolean;
}

export class PeakTierDto {
  @IsIn([...PEAK_TIERS, 'NONE'], { message: '최고 티어를 골라 주세요' })
  peakTier: string;

  @IsOptional()
  @IsIn(DIVISIONS)
  peakRank?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: '최고 점수는 숫자로 적어 주세요' })
  @Min(0, { message: '최고 점수는 0 이상이에요' })
  @Max(5000, { message: '최고 점수가 너무 커요' })
  peakLp?: number;
}

export class ConsentDto {
  @Equals(true, { message: '이용약관에 동의해 주세요' })
  agreeTerms: boolean;

  @Equals(true, { message: '개인정보처리방침에 동의해 주세요' })
  agreePrivacy: boolean;

  @Equals(true, { message: '내 내전 기록과 라이엇 정보 공개에 동의해 주세요' })
  agreeRecords: boolean;
}

export class WithdrawDto {
  @IsString()
  @Length(1, 100)
  password: string;
}

export class LoginDto {
  @IsString()
  @Length(1, 40)
  loginId: string;

  @IsString()
  @Length(1, 100)
  password: string;

  /** 자동 로그인: 30일 동안 로그인 유지. 끄면 브라우저를 닫을 때까지만 */
  @IsOptional()
  @IsBoolean()
  remember?: boolean;
}

export class ChangePasswordDto {
  @IsString()
  @Length(1, 100)
  currentPassword: string;

  @IsString()
  @Length(8, 72, { message: '새 비밀번호는 8자 이상이에요' })
  newPassword: string;
}
