import { POSITIONS, SUB_POSITIONS } from '../domain/positions';
import { IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

export class ApproveDto {
  @IsInt()
  @Min(100, { message: '처음 레이팅을 적어 주세요' })
  @Max(5000)
  initialMmr: number;
}

export class ReasonDto {
  @IsString()
  @Length(1, 300)
  reason: string;
}

export class OptionalReasonDto {
  @IsOptional()
  @IsString()
  @Length(0, 300)
  reason?: string;
}

export class RoleDto {
  @IsIn(['MEMBER', 'ADMIN'])
  role: 'MEMBER' | 'ADMIN';
}

export class MmrAdjustDto {
  @IsInt()
  @Min(-1000)
  @Max(1000)
  delta: number;

  @IsString()
  @Length(1, 300)
  reason: string;
}

export class PositionsDto {
  @IsIn(POSITIONS)
  mainPosition: string;

  @IsIn(SUB_POSITIONS)
  subPosition: string;
}

export class ResetPasswordDto {
  @IsString()
  @Length(8, 72, { message: '임시 비밀번호는 8자 이상이에요' })
  password: string;
}
