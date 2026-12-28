import { IsIn, IsString, Length, Matches } from 'class-validator';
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
  @Matches(/^[\p{L}\p{N}_ ]{2,16}$/u, { message: '닉네임은 2~16자, 글자·숫자·밑줄·띄어쓰기만 돼요' })
  nickname: string;

  @IsString()
  @Length(5, 30)
  riotId: string;

  @IsIn(POSITIONS)
  mainPosition: string;

  @IsIn(POSITIONS)
  subPosition: string;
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
