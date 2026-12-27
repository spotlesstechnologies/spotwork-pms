import { ArrayMaxSize, ArrayUnique, IsArray, Matches } from 'class-validator';

/** The names of panels belong to the workspace. The API only keeps them. */
const NAME = /^[a-z]{2,20}$/;

export class HomeLayoutDto {
  /** Panels in the order chosen. Those not named keep their usual place, after these. */
  @IsArray() @ArrayMaxSize(30) @ArrayUnique() @Matches(NAME, { each: true })
  order: string[];

  @IsArray() @ArrayMaxSize(30) @ArrayUnique() @Matches(NAME, { each: true })
  hidden: string[];
}
