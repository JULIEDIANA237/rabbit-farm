import { Field, ID, InputType } from '@nestjs/graphql';

import { BreedingStatus } from '../graphql/breeding-status.enum.js';

/** Correction d'un accouplement (date, mâle, statut, observation). */
@InputType()
export class UpdateBreedingInput {
  @Field(() => ID)
  id: string;

  @Field(() => ID, { nullable: true })
  maleId?: string;

  @Field({ nullable: true })
  breedingDate?: Date;

  @Field({ nullable: true })
  observation?: string;

  @Field({ nullable: true, defaultValue: false })
  acknowledgeWarnings?: boolean;

  @Field(() => BreedingStatus, {
    nullable: true,
    description: 'Statut corrigé à la main (palpation à faire, gestante, vide, à repalper, annulé)',
  })
  status?: BreedingStatus;
}
