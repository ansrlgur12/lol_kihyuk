import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsObject, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
import { LANES } from '../domain/positions';
import { PICK_TYPES } from '../riot/tournament.service';

export class CreateMatchDto {
  @IsString()
  @Length(1, 100)
  title: string;

  @IsOptional()
  @IsDateString()
  scheduledAt?: string;

  /** 모바시(모이면 바로 시작) */
  @IsOptional()
  @IsBoolean()
  startWhenFull?: boolean;

  /** 디스코드 알림 (기본 켬) */
  @IsOptional()
  @IsBoolean()
  discordNotify?: boolean;

  @IsOptional()
  @IsString()
  @Length(0, 1000)
  memo?: string;

  @IsOptional()
  @IsIn(PICK_TYPES as unknown as string[])
  pickType?: string;

  @IsOptional()
  @IsIn([5, 10, 20, 30, 40])
  capacity?: number;

  @IsOptional()
  @IsIn(['AUTO', 'RELAY'])
  teamMode?: 'AUTO' | 'RELAY';

  @IsOptional()
  @IsIn(['SUMMONERS_RIFT', 'HOWLING_ABYSS'])
  mapType?: 'SUMMONERS_RIFT' | 'HOWLING_ABYSS';

  @IsOptional()
  @IsIn(['SCRIM', 'TOURNAMENT', 'PARTY'])
  kind?: 'SCRIM' | 'TOURNAMENT' | 'PARTY';
}

export class UpdateMatchDto {
  @IsOptional()
  @IsString()
  @Length(1, 100)
  title?: string;

  @IsOptional()
  @IsDateString()
  scheduledAt?: string;

  @IsOptional()
  @IsBoolean()
  startWhenFull?: boolean;

  @IsOptional()
  @IsString()
  @Length(0, 1000)
  memo?: string;

  @IsOptional()
  @IsIn(PICK_TYPES as unknown as string[])
  pickType?: string;

  @IsOptional()
  @IsIn([10, 20, 30, 40])
  capacity?: number;

  @IsOptional()
  @IsIn(['AUTO', 'RELAY'])
  teamMode?: 'AUTO' | 'RELAY';

  @IsOptional()
  @IsIn(['SUMMONERS_RIFT', 'HOWLING_ABYSS'])
  mapType?: 'SUMMONERS_RIFT' | 'HOWLING_ABYSS';
}

export class SlotDto {
  @IsString()
  @Matches(/^\d+$/)
  userId: string;

  /** 팀 번호 1~8 (홀수 팀은 블루, 짝수 팀은 레드) */
  @IsInt()
  @Min(1)
  @Max(8)
  teamNo: number;

  @IsIn(LANES as unknown as string[])
  position: string;
}

export class TeamsDto {
  @ValidateNested({ each: true })
  @Type(() => SlotDto)
  @ArrayMinSize(10)
  @ArrayMaxSize(40)
  slots: SlotDto[];
}

export class CaptainsDto {
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @Matches(/^\d+$/, { each: true })
  userIds: string[];
}

export class ApplyResultDto {
  /** 포지션을 고칠 회원만 { userId: "TOP" } */
  @IsOptional()
  @IsObject()
  positions?: Record<string, string>;

  /** 3판 2선: 몇 번째 경기의 미리 보기인지 (1 = 방 자체, 2·3 = 같은 팀으로 더 한 경기) */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3)
  game?: number;

  /** 반영할 때 2·3경기 포지션 수정 { "2": { userId: "TOP" } } */
  @IsOptional()
  @IsObject()
  games?: Record<string, Record<string, string>>;
}

export class EditResultDto {
  @IsIn(['BLUE', 'RED'])
  winnerTeam: 'BLUE' | 'RED';

  @IsOptional()
  @IsObject()
  positions?: Record<string, string>;

  @IsString()
  @Length(1, 300)
  reason: string;
}
