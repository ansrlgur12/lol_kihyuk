import { Equals, IsIn, IsString, Length, Matches } from 'class-validator';
import { POSITIONS } from '../domain/positions';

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

  @IsIn(POSITIONS)
  subPosition: string;

  @Equals(true, { message: '이용약관에 동의해 주세요' })
  agreeTerms: boolean;

  @Equals(true, { message: '개인정보처리방침에 동의해 주세요' })
  agreePrivacy: boolean;

  @Equals(true, { message: '내 내전 기록과 라이엇 정보 공개에 동의해 주세요' })
  agreeRecords: boolean;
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
}

export class ChangePasswordDto {
  @IsString()
  @Length(1, 100)
  currentPassword: string;

  @IsString()
  @Length(8, 72, { message: '새 비밀번호는 8자 이상이에요' })
  newPassword: string;
}
