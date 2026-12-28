import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsDateString, IsIn, IsObject, IsOptional, IsString, Length, Matches, ValidateNested } from 'class-validator';
import { LANES } from '../domain/positions';
import { PICK_TYPES } from '../riot/tournament.service';

export class CreateMatchDto {
  @IsString()
  @Length(1, 100)
  title: string;

  @IsDateString()
  scheduledAt: string;

  @IsOptional()
  @IsString()
  @Length(0, 1000)
  memo?: string;

  @IsOptional()
  @IsIn(PICK_TYPES as unknown as string[])
  pickType?: string;
}

export class SlotDto {
  @IsString()
  @Matches(/^\d+$/)
  userId: string;

  @IsIn(['BLUE', 'RED'])
  team: 'BLUE' | 'RED';

  @IsIn(LANES as unknown as string[])
  position: string;
}

export class TeamsDto {
  @ValidateNested({ each: true })
  @Type(() => SlotDto)
  @ArrayMinSize(10)
  @ArrayMaxSize(10)
  slots: SlotDto[];
}

export class ApplyResultDto {
  /** 포지션을 고칠 회원만 { userId: "TOP" } */
  @IsOptional()
  @IsObject()
  positions?: Record<string, string>;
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
