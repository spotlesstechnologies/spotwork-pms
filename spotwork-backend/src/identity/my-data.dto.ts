import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';

export class ConfirmPasswordDto {
  @IsString() @Length(1, 128)
  password: string;
}
export class MyDataSectionDto {
  name: string;
  @ApiProperty({ type: 'array', items: { type: 'object', additionalProperties: true } })
  rows: object[];
}
export class MyDataDto {
  madeAt: Date;
  sections: MyDataSectionDto[];
}
