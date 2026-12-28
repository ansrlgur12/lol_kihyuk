import { IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

export class ApproveDto {
  @IsInt()
  @Min(0)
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
